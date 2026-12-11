import type {
  AgentTraceEvent,
  BriefOut,
  DocumentOut,
  HealthResponse,
  Role,
  RolePermissions,
  SampleLoadResponse,
  SensitivityLevel,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";

async function apiFetch<T>(
  path: string,
  role: Role,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("X-User-Role", role);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = String(err.detail);
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  getHealth: () => apiFetch<HealthResponse>("/api/health", "Consultant"),

  getPermissions: (role: Role) =>
    apiFetch<RolePermissions>("/api/auth/permissions", role),

  listDocuments: (role: Role) =>
    apiFetch<DocumentOut[]>("/api/documents", role),

  uploadDocument: (
    role: Role,
    file: File,
    clientName: string,
    sensitivity: SensitivityLevel
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("client_name", clientName);
    formData.append("sensitivity", sensitivity);
    return apiFetch<DocumentOut>("/api/documents/upload", role, {
      method: "POST",
      body: formData,
    });
  },

  loadSampleClient: (role: Role) =>
    apiFetch<SampleLoadResponse>("/api/documents/load-sample", role, {
      method: "POST",
    }),

  deleteDocument: (role: Role, docId: number) =>
    apiFetch<void>(`/api/documents/${docId}`, role, { method: "DELETE" }),

  listBriefs: (role: Role) => apiFetch<BriefOut[]>("/api/briefs", role),

  approveBrief: (role: Role, briefId: number) =>
    apiFetch<BriefOut>(`/api/briefs/${briefId}/approve`, role, {
      method: "POST",
    }),

  downloadBriefDocx: async (role: Role, briefId: number, clientName: string) => {
    const res = await fetch(`${API_BASE}/api/briefs/${briefId}/download`, {
      headers: { "X-User-Role": role },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe = clientName.replace(/[^a-zA-Z0-9]+/g, "_");
    a.download = `ClientBrief_${safe}_${briefId}.docx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  generateBriefStream: async (
    role: Role,
    payload: { client_name: string; topic: string; provider?: string },
    onTrace: (event: AgentTraceEvent) => void,
    onResult: (brief: BriefOut) => void
  ) => {
    const res = await fetch(`${API_BASE}/api/briefs/generate-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-Role": role,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Generation failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";

      for (const frame of frames) {
        if (!frame.trim()) continue;
        let eventType = "message";
        let dataStr = "";
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) {
            eventType = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataStr += line.slice(5).trim();
          }
        }
        if (!dataStr) continue;
        if (eventType === "trace") {
          onTrace(JSON.parse(dataStr) as AgentTraceEvent);
        } else if (eventType === "result") {
          onResult(JSON.parse(dataStr) as BriefOut);
        }
      }
    }
  },
};
