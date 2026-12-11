from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class Role(str, Enum):
    EXECUTIVE = "Executive"
    CONSULTANT = "Consultant"
    VIEWER = "Viewer"


class SensitivityLevel(str, Enum):
    PUBLIC = "Public"
    INTERNAL = "Internal"
    CONFIDENTIAL = "Confidential"


class BriefStatus(str, Enum):
    DRAFT = "Draft"
    APPROVED = "Approved"


class DocumentOut(BaseModel):
    id: int
    filename: str
    client_name: str
    sensitivity: SensitivityLevel
    file_type: str
    chunk_count: int
    uploaded_by_role: str
    uploaded_at: datetime
    content_preview: str

    model_config = {"from_attributes": True}


class SampleLoadResponse(BaseModel):
    loaded_count: int
    documents: List[DocumentOut]
    message: str


class Citation(BaseModel):
    citation_id: str
    document_name: str
    chunk_id: str
    sensitivity: str
    excerpt: str
    relevance_score: float = 0.0


class ClaimItem(BaseModel):
    statement: str
    citations: List[str] = Field(default_factory=list)
    grounded: bool = True
    review_note: Optional[str] = None


class RiskItem(BaseModel):
    title: str
    severity: str = Field(description="HIGH, MEDIUM, or LOW")
    sensitivity: SensitivityLevel = SensitivityLevel.INTERNAL
    description: str
    mitigation: str
    citations: List[str] = Field(default_factory=list)
    grounded: bool = True
    redacted: bool = False


class AccountHealth(BaseModel):
    overall_rating: str = Field(description="Green, Amber, or Red")
    summary: str
    metrics: List[ClaimItem] = Field(default_factory=list)


class GroundingSummary(BaseModel):
    total_claims: int
    grounded_claims: int
    flagged_claims: int
    grounding_score: float
    reviewer_verdict: str


class StructuredBrief(BaseModel):
    client_name: str
    topic: str
    executive_summary: List[ClaimItem]
    account_health: AccountHealth
    key_risks: List[RiskItem]
    strategic_opportunities: List[ClaimItem]
    recommended_next_steps: List[ClaimItem]
    grounding_summary: GroundingSummary


class AgentTraceEvent(BaseModel):
    step: int
    agent: str
    status: str  # "started" | "completed" | "warning"
    message: str
    timestamp: str
    details: Optional[Dict[str, Any]] = None


class BriefGenerateRequest(BaseModel):
    client_name: str = Field(..., min_length=2, max_length=200)
    topic: str = Field(..., min_length=3, max_length=500)
    provider: Optional[str] = Field(
        default=None,
        description="Optional override: 'mock', 'gemini', or 'openai'",
    )


class BriefOut(BaseModel):
    id: int
    client_name: str
    topic: str
    status: BriefStatus
    provider_used: str
    brief: StructuredBrief
    agent_trace: List[AgentTraceEvent]
    citations: List[Citation]
    grounding_score: float
    created_by_role: str
    approved_by_role: Optional[str] = None
    created_at: datetime
    approved_at: Optional[datetime] = None


class RolePermissionsOut(BaseModel):
    role: Role
    can_upload_docs: bool
    can_generate_briefs: bool
    can_view_drafts: bool
    can_approve_briefs: bool
    can_access_confidential_risks: bool
