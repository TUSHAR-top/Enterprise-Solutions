import shutil
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import DocumentRecord
from app.rbac import get_current_role, require_upload_permission
from app.schemas import DocumentOut, Role, SampleLoadResponse, SensitivityLevel
from app.services.rag import chunk_text, extract_text_from_file, get_vector_store

router = APIRouter(prefix="/api/documents", tags=["Documents"])

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}


def _ingest_file_to_store(
    db: Session,
    file_path: Path,
    filename: str,
    client_name: str,
    sensitivity: SensitivityLevel,
    role: Role,
) -> DocumentRecord:
    text = extract_text_from_file(file_path)
    if not text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{filename}' contains no extractable text.",
        )

    chunks = chunk_text(text)
    doc_record = DocumentRecord(
        filename=filename,
        client_name=client_name.strip(),
        sensitivity=sensitivity.value,
        file_type=file_path.suffix.lower().lstrip("."),
        chunk_count=len(chunks),
        uploaded_by_role=role.value,
        content_preview=text[:280],
    )
    db.add(doc_record)
    db.commit()
    db.refresh(doc_record)

    vs = get_vector_store()
    vs.add_document_chunks(
        doc_id=doc_record.id,
        filename=doc_record.filename,
        client_name=doc_record.client_name,
        sensitivity=doc_record.sensitivity,
        uploaded_at=doc_record.uploaded_at.isoformat(),
        chunks=chunks,
    )
    return doc_record


@router.get("", response_model=List[DocumentOut])
def list_documents(
    role: Role = Depends(get_current_role),
    db: Session = Depends(get_db),
):
    query = db.query(DocumentRecord).order_by(DocumentRecord.uploaded_at.desc())
    docs = query.all()
    if role == Role.VIEWER:
        docs = [d for d in docs if d.sensitivity != SensitivityLevel.CONFIDENTIAL.value]
    return docs


@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    client_name: str = Form(...),
    sensitivity: SensitivityLevel = Form(SensitivityLevel.INTERNAL),
    role: Role = Depends(require_upload_permission),
    db: Session = Depends(get_db),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")
    suffix = Path(file.filename).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{suffix}'. Allowed: .pdf, .txt, .md",
        )

    settings = get_settings()
    dest_path = Path(settings.upload_dir) / Path(file.filename).name
    with dest_path.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    return _ingest_file_to_store(
        db=db,
        file_path=dest_path,
        filename=Path(file.filename).name,
        client_name=client_name,
        sensitivity=sensitivity,
        role=role,
    )


@router.post("/load-sample", response_model=SampleLoadResponse)
def load_sample_client(
    role: Role = Depends(require_upload_permission),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    sample_dir = Path(settings.sample_data_dir)
    if not sample_dir.exists():
        raise HTTPException(status_code=404, detail="Sample data directory not found.")

    sample_specs = [
        (
            "meridian_annual_report_summary.md",
            "Meridian Logistics Global",
            SensitivityLevel.INTERNAL,
        ),
        (
            "meridian_project_risk_log.txt",
            "Meridian Logistics Global",
            SensitivityLevel.CONFIDENTIAL,
        ),
        (
            "meridian_steering_meeting_notes.md",
            "Meridian Logistics Global",
            SensitivityLevel.INTERNAL,
        ),
    ]

    existing_names = {
        d.filename
        for d in db.query(DocumentRecord)
        .filter(DocumentRecord.client_name == "Meridian Logistics Global")
        .all()
    }

    loaded: List[DocumentRecord] = []
    for fname, client, sens in sample_specs:
        if fname in existing_names:
            continue
        fpath = sample_dir / fname
        if fpath.exists():
            rec = _ingest_file_to_store(
                db=db,
                file_path=fpath,
                filename=fname,
                client_name=client,
                sensitivity=sens,
                role=role,
            )
            loaded.append(rec)

    all_meridian = (
        db.query(DocumentRecord)
        .filter(DocumentRecord.client_name == "Meridian Logistics Global")
        .order_by(DocumentRecord.id.asc())
        .all()
    )

    msg = (
        f"Loaded {len(loaded)} new sample document(s) for Meridian Logistics Global."
        if loaded
        else "Sample client 'Meridian Logistics Global' is already loaded."
    )
    return SampleLoadResponse(
        loaded_count=len(loaded),
        documents=[DocumentOut.model_validate(d) for d in all_meridian],
        message=msg,
    )


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int,
    role: Role = Depends(require_upload_permission),
    db: Session = Depends(get_db),
):
    doc = db.query(DocumentRecord).filter(DocumentRecord.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    get_vector_store().delete_document(doc_id)
    db.delete(doc)
    db.commit()
    return None
