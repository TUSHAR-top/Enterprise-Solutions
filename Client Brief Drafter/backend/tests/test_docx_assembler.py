from io import BytesIO
from pathlib import Path

from docx import Document

from app.schemas import (
    AccountHealth,
    Citation,
    ClaimItem,
    GroundingSummary,
    RiskItem,
    SensitivityLevel,
    StructuredBrief,
)
from app.services.docx_assembler import assemble_brief_docx, create_corporate_template


def test_create_corporate_template(tmp_path: Path):
    tpl_path = tmp_path / "client_brief_template.docx"
    result_path = create_corporate_template(tpl_path)
    assert result_path.exists()

    doc = Document(str(result_path))
    all_text = "\n".join(p.text for p in doc.paragraphs)
    assert "{{CLIENT_NAME}}" in all_text
    assert "{{EXECUTIVE_SUMMARY}}" in all_text
    assert "{{STRATEGIC_OPPORTUNITIES}}" in all_text
    assert len(doc.tables) == 2


def test_assemble_brief_docx_binds_all_sections(tmp_path: Path):
    tpl_path = tmp_path / "tpl.docx"
    create_corporate_template(tpl_path)

    brief = StructuredBrief(
        client_name="Acme Corp",
        topic="Q3 Cloud Renewal",
        executive_summary=[
            ClaimItem(statement="Revenue grew 12% YoY.", citations=["C1"], grounded=True),
        ],
        account_health=AccountHealth(
            overall_rating="Green",
            summary="Strong executive alignment.",
            metrics=[ClaimItem(statement="99.95% SLA achieved.", citations=["C1"], grounded=True)],
        ),
        key_risks=[
            RiskItem(
                title="API Latency Spike",
                severity="HIGH",
                sensitivity=SensitivityLevel.CONFIDENTIAL,
                description="Peak load exceeds gateway limits.",
                mitigation="Scale gateway cluster before Q3.",
                citations=["C2"],
                grounded=True,
            ),
            RiskItem(
                title="Staffing Gap",
                severity="MEDIUM",
                sensitivity=SensitivityLevel.INTERNAL,
                description="Two lead engineers transitioning.",
                mitigation="Backfill by May 1.",
                citations=["C1"],
                grounded=True,
            ),
        ],
        strategic_opportunities=[
            ClaimItem(statement="Expand AI analytics module ($2M ACV).", citations=["C1"], grounded=True),
        ],
        recommended_next_steps=[
            ClaimItem(statement="Schedule architecture review.", citations=["C2"], grounded=True),
        ],
        grounding_summary=GroundingSummary(
            total_claims=6,
            grounded_claims=6,
            flagged_claims=0,
            grounding_score=1.0,
            reviewer_verdict="Verified & Fully Grounded",
        ),
    )
    citations = [
        Citation(
            citation_id="C1",
            document_name="acme_annual.md",
            chunk_id="doc1_chunk1",
            sensitivity="Internal",
            excerpt="Revenue grew 12% YoY with 99.95% SLA.",
            relevance_score=0.91,
        ),
        Citation(
            citation_id="C2",
            document_name="acme_risks.txt",
            chunk_id="doc2_chunk1",
            sensitivity="Confidential",
            excerpt="Peak load exceeds gateway limits.",
            relevance_score=0.88,
        ),
    ]

    docx_bytes = assemble_brief_docx(
        brief=brief,
        citations=citations,
        status="Approved",
        approved_by="Executive",
        template_path_override=tpl_path,
    )
    assert len(docx_bytes) > 5000

    out_doc = Document(BytesIO(docx_bytes))
    body_text = "\n".join(p.text for p in out_doc.paragraphs)
    assert "Acme Corp" in body_text
    assert "Q3 Cloud Renewal" in body_text
    assert "Revenue grew 12% YoY." in body_text
    assert "{{CLIENT_NAME}}" not in body_text
    assert "{{EXECUTIVE_SUMMARY}}" not in body_text

    # Risk table should have 1 header row + 2 risk rows
    risk_table = out_doc.tables[1]
    assert len(risk_table.rows) == 3
    assert "API Latency Spike" in risk_table.rows[1].cells[0].text
    assert "Staffing Gap" in risk_table.rows[2].cells[0].text
