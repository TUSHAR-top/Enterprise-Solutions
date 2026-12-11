export type Role = "Executive" | "Consultant" | "Viewer";

export type SensitivityLevel = "Public" | "Internal" | "Confidential";

export type BriefStatus = "Draft" | "Approved";

export interface RolePermissions {
  role: Role;
  can_upload_docs: boolean;
  can_generate_briefs: boolean;
  can_view_drafts: boolean;
  can_approve_briefs: boolean;
  can_access_confidential_risks: boolean;
}

export interface DocumentOut {
  id: number;
  filename: string;
  client_name: string;
  sensitivity: SensitivityLevel;
  file_type: string;
  chunk_count: number;
  uploaded_by_role: string;
  uploaded_at: string;
  content_preview: string;
}

export interface SampleLoadResponse {
  loaded_count: number;
  documents: DocumentOut[];
  message: string;
}

export interface Citation {
  citation_id: string;
  document_name: string;
  chunk_id: string;
  sensitivity: string;
  excerpt: string;
  relevance_score: number;
}

export interface ClaimItem {
  statement: string;
  citations: string[];
  grounded: boolean;
  review_note?: string | null;
}

export interface RiskItem {
  title: string;
  severity: string;
  sensitivity: SensitivityLevel;
  description: string;
  mitigation: string;
  citations: string[];
  grounded: boolean;
  redacted: boolean;
}

export interface AccountHealth {
  overall_rating: string;
  summary: string;
  metrics: ClaimItem[];
}

export interface GroundingSummary {
  total_claims: number;
  grounded_claims: number;
  flagged_claims: number;
  grounding_score: number;
  reviewer_verdict: string;
}

export interface StructuredBrief {
  client_name: string;
  topic: string;
  executive_summary: ClaimItem[];
  account_health: AccountHealth;
  key_risks: RiskItem[];
  strategic_opportunities: ClaimItem[];
  recommended_next_steps: ClaimItem[];
  grounding_summary: GroundingSummary;
}

export interface AgentTraceEvent {
  step: number;
  agent: string;
  status: "started" | "completed" | "warning";
  message: string;
  timestamp: string;
  details?: Record<string, unknown> | null;
}

export interface BriefOut {
  id: number;
  client_name: string;
  topic: string;
  status: BriefStatus;
  provider_used: string;
  brief: StructuredBrief;
  agent_trace: AgentTraceEvent[];
  citations: Citation[];
  grounding_score: number;
  created_by_role: string;
  approved_by_role?: string | null;
  created_at: string;
  approved_at?: string | null;
}

export interface HealthResponse {
  status: string;
  app: string;
  version: string;
  llm_provider: string;
  indexed_chunks: number;
}
