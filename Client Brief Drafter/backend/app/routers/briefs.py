import json
from datetime import datetime, timezone
from io import BytesIO
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BriefRecord
from app.rbac import (
    apply_brief_rbac,
    get_current_role,
    require_approve_permission,
    require_generate_permission,
)
from app.schemas import (
    AgentTraceEvent,
    BriefGenerateRequest,
    BriefOut,
    BriefStatus,
    Citation,
    Role,
    StructuredBrief,
)
from app.services.agents import MultiAgentOrchestrator
from app.services.docx_assembler import assemble_brief_docx

router = APIRouter(prefix="/api/briefs", tags=["Briefs"])


def _record_to_out(record: BriefRecord, role: Role) -> BriefOut:
    structured = StructuredBrief.model_validate_json(record.brief_json)
    filtered_brief = apply_brief_rbac(structured, role)
    trace = [
        AgentTraceEvent.model_validate(t)
        for t in json.loads(record.agent_trace_json or "[]")
    ]
    citations = [
        Citation.model_validate(c)
        for c in json.loads(record.citations_json or "[]")
    ]
    if role != Role.EXECUTIVE:
        citations = [
            c.model_copy(
                update={
                    "excerpt": "[REDACTED — Executive Clearance Required]"
                    if c.sensitivity == "Confidential"
                    else c.excerpt
                }
            )
            for c in citations
        ]

    return BriefOut(
        id=record.id,
        client_name=record.client_name,
        topic=record.topic,
        status=BriefStatus(record.status),
        provider_used=record.provider_used,
        brief=filtered_brief,
        agent_trace=trace,
        citations=citations,
        grounding_score=record.grounding_score,
        created_by_role=record.created_by_role,
        approved_by_role=record.approved_by_role,
        created_at=record.created_at,
        approved_at=record.approved_at,
    )


def _save_brief_record(
    db: Session,
    client_name: str,
    topic: str,
    provider_used: str,
    brief: StructuredBrief,
    trace: List[AgentTraceEvent],
    citations: List[Citation],
    role: Role,
) -> BriefRecord:
    record = BriefRecord(
        client_name=client_name.strip(),
        topic=topic.strip(),
        status=BriefStatus.DRAFT.value,
        provider_used=provider_used,
        brief_json=brief.model_dump_json(),
        agent_trace_json=json.dumps([t.model_dump() for t in trace]),
        citations_json=json.dumps([c.model_dump() for c in citations]),
        grounding_score=brief.grounding_summary.grounding_score,
        created_by_role=role.value,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.get("", response_model=List[BriefOut])
def list_briefs(
    role: Role = Depends(get_current_role),
    db: Session = Depends(get_db),
):
    query = db.query(BriefRecord).order_by(BriefRecord.created_at.desc())
    if role == Role.VIEWER:
        query = query.filter(BriefRecord.status == BriefStatus.APPROVED.value)
    records = query.all()
    return [_record_to_out(r, role) for r in records]


@router.get("/{brief_id}", response_model=BriefOut)
def get_brief(
    brief_id: int,
    role: Role = Depends(get_current_role),
    db: Session = Depends(get_db),
):
    record = db.query(BriefRecord).filter(BriefRecord.id == brief_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Brief not found.")
    if role == Role.VIEWER and record.status != BriefStatus.APPROVED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewer role can only access Approved briefs.",
        )
    return _record_to_out(record, role)


@router.post("/generate", response_model=BriefOut, status_code=status.HTTP_201_CREATED)
async def generate_brief(
    payload: BriefGenerateRequest,
    role: Role = Depends(require_generate_permission),
    db: Session = Depends(get_db),
):
    orchestrator = MultiAgentOrchestrator(provider_override=payload.provider)
    final_data = None
    async for _event, result in orchestrator.stream_pipeline(
        client_name=payload.client_name,
        topic=payload.topic,
    ):
        if result is not None:
            final_data = result

    if not final_data:
        raise HTTPException(status_code=500, detail="Agent pipeline produced no output.")

    record = _save_brief_record(
        db=db,
        client_name=payload.client_name,
        topic=payload.topic,
        provider_used=final_data["provider_used"],
        brief=final_data["brief"],
        trace=final_data["trace"],
        citations=final_data["citations"],
        role=role,
    )
    return _record_to_out(record, role)


@router.post("/generate-stream")
async def generate_brief_stream(
    payload: BriefGenerateRequest,
    role: Role = Depends(require_generate_permission),
    db: Session = Depends(get_db),
):
    """Stream real-time Server-Sent Events (SSE) for each agent step, then emit the saved brief."""
    orchestrator = MultiAgentOrchestrator(provider_override=payload.provider)

    async def event_generator():
        final_data = None
        async for event, result in orchestrator.stream_pipeline(
            client_name=payload.client_name,
            topic=payload.topic,
        ):
            yield f"event: trace\ndata: {event.model_dump_json()}\n\n"
            if result is not None:
                final_data = result

        if final_data is not None:
            record = _save_brief_record(
                db=db,
                client_name=payload.client_name,
                topic=payload.topic,
                provider_used=final_data["provider_used"],
                brief=final_data["brief"],
                trace=final_data["trace"],
                citations=final_data["citations"],
                role=role,
            )
            out = _record_to_out(record, role)
            yield f"event: result\ndata: {out.model_dump_json()}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{brief_id}/approve", response_model=BriefOut)
def approve_brief(
    brief_id: int,
    role: Role = Depends(require_approve_permission),
    db: Session = Depends(get_db),
):
    record = db.query(BriefRecord).filter(BriefRecord.id == brief_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Brief not found.")
    record.status = BriefStatus.APPROVED.value
    record.approved_by_role = role.value
    record.approved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(record)
    return _record_to_out(record, role)


@router.get("/{brief_id}/download")
def download_brief_docx(
    brief_id: int,
    role: Role = Depends(get_current_role),
    db: Session = Depends(get_db),
):
    record = db.query(BriefRecord).filter(BriefRecord.id == brief_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Brief not found.")
    if role == Role.VIEWER and record.status != BriefStatus.APPROVED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewer role can only download Approved briefs.",
        )

    out = _record_to_out(record, role)
    docx_bytes = assemble_brief_docx(
        brief=out.brief,
        citations=out.citations,
        status=out.status.value,
        approved_by=out.approved_by_role,
    )
    safe_client = "".join(c if c.isalnum() else "_" for c in out.client_name).strip("_")
    filename = f"ClientBrief_{safe_client}_{out.id}.docx"
    return StreamingResponse(
        BytesIO(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
