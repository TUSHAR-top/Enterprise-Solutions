import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, FileText, X } from "lucide-react";
import { api } from "./api/client";
import { BriefGenerator } from "./components/BriefGenerator";
import { BriefViewer } from "./components/BriefViewer";
import { DocumentRepository } from "./components/DocumentRepository";
import { Header } from "./components/Header";
import type {
  AgentTraceEvent,
  BriefOut,
  DocumentOut,
  Role,
  RolePermissions,
  SensitivityLevel,
} from "./types/api";

export default function App() {
  const [role, setRole] = useState<Role>("Consultant");
  const [permissions, setPermissions] = useState<RolePermissions | null>(null);
  const [indexedChunks, setIndexedChunks] = useState(0);
  const [defaultProvider, setDefaultProvider] = useState("mock");

  const [documents, setDocuments] = useState<DocumentOut[]>([]);
  const [briefs, setBriefs] = useState<BriefOut[]>([]);
  const [selectedBriefId, setSelectedBriefId] = useState<number | null>(null);

  const [loadingSample, setLoadingSample] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [approving, setApproving] = useState(false);
  const [traceEvents, setTraceEvents] = useState<AgentTraceEvent[]>([]);

  const [banner, setBanner] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const refreshAll = useCallback(async (activeRole: Role) => {
    try {
      const [health, perms, docs, briefList] = await Promise.all([
        api.getHealth(),
        api.getPermissions(activeRole),
        api.listDocuments(activeRole),
        api.listBriefs(activeRole),
      ]);
      setIndexedChunks(health.indexed_chunks);
      setDefaultProvider(health.llm_provider);
      setPermissions(perms);
      setDocuments(docs);
      setBriefs(briefList);
      setSelectedBriefId((prev) => {
        if (prev && briefList.some((b) => b.id === prev)) return prev;
        return briefList[0]?.id ?? null;
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load workspace",
      });
    }
  }, []);

  useEffect(() => {
    refreshAll(role);
  }, [role, refreshAll]);

  const suggestedClients = useMemo(() => {
    const names = new Set(documents.map((d) => d.client_name));
    names.add("Meridian Logistics Global");
    return Array.from(names);
  }, [documents]);

  const selectedBrief = useMemo(
    () => briefs.find((b) => b.id === selectedBriefId) ?? null,
    [briefs, selectedBriefId]
  );

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setBanner(null);
    try {
      const res = await api.loadSampleClient(role);
      setBanner({ type: "success", text: res.message });
      await refreshAll(role);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load sample",
      });
    } finally {
      setLoadingSample(false);
    }
  };

  const handleUpload = async (
    file: File,
    clientName: string,
    sensitivity: SensitivityLevel
  ) => {
    setUploading(true);
    setBanner(null);
    try {
      const doc = await api.uploadDocument(role, file, clientName, sensitivity);
      setBanner({
        type: "success",
        text: `Indexed '${doc.filename}' (${doc.chunk_count} chunks) for ${doc.client_name}.`,
      });
      await refreshAll(role);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Upload failed",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    setBanner(null);
    try {
      await api.deleteDocument(role, docId);
      await refreshAll(role);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed",
      });
    }
  };

  const handleGenerate = async (
    clientName: string,
    topic: string,
    provider: string
  ) => {
    setGenerating(true);
    setTraceEvents([]);
    setBanner(null);
    try {
      await api.generateBriefStream(
        role,
        { client_name: clientName, topic, provider },
        (ev) => setTraceEvents((prev) => [...prev, ev]),
        (created) => {
          setBriefs((prev) => [created, ...prev]);
          setSelectedBriefId(created.id);
          setBanner({
            type: "success",
            text: `Generated brief #${created.id} for ${created.client_name} (${Math.round(
              created.grounding_score * 100
            )}% grounded).`,
          });
        }
      );
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Generation failed",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = async (briefId: number) => {
    setApproving(true);
    setBanner(null);
    try {
      const updated = await api.approveBrief(role, briefId);
      setBriefs((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setBanner({
        type: "success",
        text: `Brief #${updated.id} approved by Executive and unlocked for Viewers.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Approval failed",
      });
    } finally {
      setApproving(false);
    }
  };

  const handleDownload = async (briefId: number, clientName: string) => {
    try {
      await api.downloadBriefDocx(role, briefId, clientName);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Download failed",
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Header
        role={role}
        onRoleChange={setRole}
        permissions={permissions}
        indexedChunks={indexedChunks}
        defaultProvider={defaultProvider}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {banner && (
          <div
            className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
              banner.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="rounded p-1 hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Repository, Pipeline, History */}
          <div className="space-y-6 lg:col-span-5">
            <DocumentRepository
              role={role}
              documents={documents}
              loadingSample={loadingSample}
              uploading={uploading}
              onLoadSample={handleLoadSample}
              onUpload={handleUpload}
              onDelete={handleDeleteDoc}
            />

            <BriefGenerator
              role={role}
              generating={generating}
              traceEvents={traceEvents}
              suggestedClients={suggestedClients}
              onGenerate={handleGenerate}
            />

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Clock className="h-4 w-4 text-navy-900" />
                <h2 className="text-sm font-bold text-slate-900">
                  Brief History ({briefs.length})
                </h2>
              </div>
              {briefs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {role === "Viewer"
                    ? "No approved briefs available yet."
                    : "No briefs generated yet."}
                </p>
              ) : (
                <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {briefs.map((b) => {
                    const selected = b.id === selectedBriefId;
                    return (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedBriefId(b.id)}
                          className={`flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                            selected
                              ? "border-navy-900 bg-blue-50/50"
                              : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {b.client_name}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {b.topic}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.status === "Approved"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {b.status}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right Column: Executive Brief Viewer */}
          <div className="lg:col-span-7">
            <BriefViewer
              briefOut={selectedBrief}
              role={role}
              approving={approving}
              onApprove={handleApprove}
              onDownload={handleDownload}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
