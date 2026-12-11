import { useState, type FormEvent } from "react";
import {
  Database,
  FileText,
  Lock,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { DocumentOut, Role, SensitivityLevel } from "../types/api";

interface DocumentRepositoryProps {
  role: Role;
  documents: DocumentOut[];
  loadingSample: boolean;
  uploading: boolean;
  onLoadSample: () => Promise<void>;
  onUpload: (
    file: File,
    clientName: string,
    sensitivity: SensitivityLevel
  ) => Promise<void>;
  onDelete: (docId: number) => Promise<void>;
}

const SENSITIVITY_BADGE: Record<SensitivityLevel, string> = {
  Public: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  Internal: "bg-blue-50 text-blue-700 ring-blue-600/20",
  Confidential: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

export function DocumentRepository({
  role,
  documents,
  loadingSample,
  uploading,
  onLoadSample,
  onUpload,
  onDelete,
}: DocumentRepositoryProps) {
  const [file, setFile] = useState<File | null>(null);
  const [clientName, setClientName] = useState("Meridian Logistics Global");
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>("Internal");

  const canModify = role !== "Viewer";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !clientName.trim()) return;
    await onUpload(file, clientName.trim(), sensitivity);
    setFile(null);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-navy-900" />
          <h2 className="text-base font-bold text-slate-900">
            Enterprise Repository (RAG)
          </h2>
        </div>
        <button
          type="button"
          disabled={!canModify || loadingSample}
          onClick={onLoadSample}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {loadingSample ? "Indexing Sample..." : "Load Sample Client"}
        </button>
      </div>

      {!canModify ? (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Viewer role is read-only. Switch to Consultant or Executive to upload
            or index documents.
          </span>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mb-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Client Name
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Meridian Logistics Global"
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Sensitivity Level
              </label>
              <select
                value={sensitivity}
                onChange={(e) =>
                  setSensitivity(e.target.value as SensitivityLevel)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="Public">Public</option>
                <option value="Internal">Internal</option>
                <option value="Confidential">Confidential</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="file"
              accept=".pdf,.txt,.md"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block max-w-full text-xs text-slate-600 file:mr-2.5 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-300"
            />
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? "Ingesting..." : "Upload & Index"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
          <span>Indexed Documents ({documents.length})</span>
        </div>

        {documents.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            No documents indexed yet. Click <strong>Load Sample Client</strong>{" "}
            above to ingest Meridian Logistics Global.
          </p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {documents.map((doc) => (
              <li
                key={doc.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 transition hover:border-slate-300"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {doc.filename}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {doc.client_name} • {doc.chunk_count} chunks
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                      SENSITIVITY_BADGE[doc.sensitivity]
                    }`}
                  >
                    {doc.sensitivity}
                  </span>
                  {canModify && (
                    <button
                      type="button"
                      onClick={() => onDelete(doc.id)}
                      title="Delete document"
                      className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
