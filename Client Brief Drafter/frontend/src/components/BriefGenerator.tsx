import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
} from "lucide-react";
import type { AgentTraceEvent, Role } from "../types/api";

interface BriefGeneratorProps {
  role: Role;
  generating: boolean;
  traceEvents: AgentTraceEvent[];
  suggestedClients: string[];
  onGenerate: (
    clientName: string,
    topic: string,
    provider: string
  ) => Promise<void>;
}

export function BriefGenerator({
  role,
  generating,
  traceEvents,
  suggestedClients,
  onGenerate,
}: BriefGeneratorProps) {
  const [clientName, setClientName] = useState("Meridian Logistics Global");
  const [topic, setTopic] = useState(
    "Q2 Account Renewal, Customs Risk Readiness & Expansion Strategy"
  );
  const [provider, setProvider] = useState("mock");

  const canGenerate = role !== "Viewer";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !topic.trim()) return;
    await onGenerate(clientName.trim(), topic.trim(), provider);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2">
        <Bot className="h-5 w-5 text-navy-900" />
        <h2 className="text-base font-bold text-slate-900">
          Multi-Agent Briefing Pipeline
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Target Client
          </label>
          <input
            type="text"
            list="client-suggestions"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            disabled={!canGenerate || generating}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
          />
          <datalist id="client-suggestions">
            {suggestedClients.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Briefing Topic / Objective
          </label>
          <textarea
            rows={2}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            disabled={!canGenerate || generating}
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">
              LLM Provider:
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              disabled={!canGenerate || generating}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="mock">Mock / Demo Mode (No Key)</option>
              <option value="gemini">Google Gemini API</option>
              <option value="openai">OpenAI API</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={!canGenerate || generating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Orchestrating...
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Generate Brief
              </>
            )}
          </button>
        </div>
      </form>

      {traceEvents.length > 0 && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-slate-100">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Live Agent Execution Trace
            </span>
            <span className="text-[11px] text-slate-400">
              {traceEvents.length} events
            </span>
          </div>
          <ol className="space-y-2">
            {traceEvents.map((ev) => (
              <li
                key={`${ev.step}-${ev.timestamp}`}
                className="flex items-start gap-2.5 rounded-lg bg-slate-900/90 px-2.5 py-2 text-xs"
              >
                {ev.status === "started" ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-blue-400" />
                ) : ev.status === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-blue-300">
                      {ev.agent}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Step {ev.step}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-300">{ev.message}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
