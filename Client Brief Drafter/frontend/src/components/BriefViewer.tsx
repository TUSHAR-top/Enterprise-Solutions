import {
  AlertOctagon,
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type { BriefOut, ClaimItem, Role } from "../types/api";

interface BriefViewerProps {
  briefOut: BriefOut | null;
  role: Role;
  approving: boolean;
  onApprove: (briefId: number) => Promise<void>;
  onDownload: (briefId: number, clientName: string) => Promise<void>;
}

const HEALTH_STYLE: Record<string, string> = {
  Green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  Amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  Red: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

const SEVERITY_STYLE: Record<string, string> = {
  HIGH: "bg-rose-100 text-rose-800",
  MEDIUM: "bg-amber-100 text-amber-800",
  LOW: "bg-slate-100 text-slate-700",
};

function ClaimList({ items }: { items: ClaimItem[] }) {
  if (!items.length) {
    return <p className="text-xs italic text-slate-500">No items recorded.</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((item, idx) => (
        <li
          key={idx}
          className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs text-slate-800"
        >
          {item.grounded ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          )}
          <div className="flex-1">
            <span>{item.statement}</span>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {item.citations.map((cid) => (
                <span
                  key={cid}
                  className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800"
                >
                  [{cid}]
                </span>
              ))}
              {!item.grounded && item.review_note && (
                <span className="text-[10px] font-semibold text-amber-700">
                  {item.review_note}
                </span>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BriefViewer({
  briefOut,
  role,
  approving,
  onApprove,
  onDownload,
}: BriefViewerProps) {
  if (!briefOut) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <FileCheck2 className="mb-3 h-10 w-10 text-slate-300" />
        <h3 className="text-sm font-bold text-slate-700">
          No Client Brief Selected
        </h3>
        <p className="mt-1 max-w-md text-xs text-slate-500">
          Load the sample client or upload documents, then run the Multi-Agent
          Pipeline to synthesize a grounded executive brief and export it to
          OpenXML (.docx).
        </p>
      </div>
    );
  }

  const { brief, status, citations } = briefOut;
  const scorePct = Math.round(brief.grounding_summary.grounding_score * 100);
  const canApprove = role === "Executive" && status !== "Approved";

  return (
    <article className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {/* Top Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${
                status === "Approved"
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                  : "bg-slate-100 text-slate-700 ring-slate-600/15"
              }`}
            >
              {status.toUpperCase()}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${
                HEALTH_STYLE[brief.account_health.overall_rating] ||
                HEALTH_STYLE.Amber
              }`}
            >
              Health: {brief.account_health.overall_rating}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 ring-1 ring-inset ring-blue-700/15">
              <ShieldCheck className="h-3.5 w-3.5" />
              Grounding: {scorePct}% ({brief.grounding_summary.grounded_claims}/
              {brief.grounding_summary.total_claims})
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold text-slate-900">
            {brief.client_name}
          </h2>
          <p className="text-xs font-medium text-slate-500">{brief.topic}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canApprove && (
            <button
              type="button"
              disabled={approving}
              onClick={() => onApprove(briefOut.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {approving ? "Approving..." : "Approve Brief"}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload(briefOut.id, brief.client_name)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-navy-800"
          >
            <Download className="h-4 w-4" />
            Export .docx
          </button>
        </div>
      </div>

      {/* 1. Executive Summary */}
      <section>
        <h3 className="mb-2 text-sm font-bold text-navy-900">
          1. Executive Summary
        </h3>
        <ClaimList items={brief.executive_summary} />
      </section>

      {/* 2. Account Health */}
      <section>
        <h3 className="mb-2 text-sm font-bold text-navy-900">
          2. Account Health Assessment
        </h3>
        <p className="mb-2.5 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          {brief.account_health.summary}
        </p>
        <ClaimList items={brief.account_health.metrics} />
      </section>

      {/* 3. Key Risks */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
            <AlertOctagon className="h-4 w-4 text-rose-600" />
            3. Key Risks & Mitigations
          </h3>
          {role !== "Executive" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Lock className="h-3 w-3" />
              Confidential risks redacted for {role}
            </span>
          )}
        </div>
        <div className="space-y-2.5">
          {brief.key_risks.map((risk, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-3.5 text-xs ${
                risk.redacted
                  ? "border-slate-200 bg-slate-100/80 text-slate-500"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{risk.title}</span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      SEVERITY_STYLE[risk.severity] || SEVERITY_STYLE.MEDIUM
                    }`}
                  >
                    {risk.severity}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {risk.sensitivity}
                  </span>
                </div>
              </div>
              {risk.redacted ? (
                <p className="mt-2 flex items-center gap-1.5 font-medium text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  {risk.description}
                </p>
              ) : (
                <>
                  <p className="mt-1.5 text-slate-700">{risk.description}</p>
                  <p className="mt-1.5 text-slate-600">
                    <strong className="text-slate-800">Mitigation:</strong>{" "}
                    {risk.mitigation}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 4. Strategic Opportunities */}
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-navy-900">
          <TrendingUp className="h-4 w-4 text-emerald-600" />
          4. Strategic Opportunities
        </h3>
        <ClaimList items={brief.strategic_opportunities} />
      </section>

      {/* 5. Recommended Next Steps */}
      <section>
        <h3 className="mb-2 text-sm font-bold text-navy-900">
          5. Recommended Next Steps
        </h3>
        <ClaimList items={brief.recommended_next_steps} />
      </section>

      {/* 6. Source Citations */}
      <section className="border-t border-slate-200 pt-4">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          Verified Source Citations ({citations.length})
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {citations.map((cit) => (
            <div
              key={cit.citation_id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]"
            >
              <div className="flex items-center justify-between font-semibold text-slate-800">
                <span>
                  [{cit.citation_id}] {cit.document_name}
                </span>
                <span className="text-[10px] text-slate-500">
                  {cit.sensitivity}
                </span>
              </div>
              <p className="mt-1 line-clamp-3 text-slate-600">{cit.excerpt}</p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
