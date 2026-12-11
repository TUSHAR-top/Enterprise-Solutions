import { Shield, Sparkles, UserCheck } from "lucide-react";
import type { Role, RolePermissions } from "../types/api";

interface HeaderProps {
  role: Role;
  onRoleChange: (role: Role) => void;
  permissions: RolePermissions | null;
  indexedChunks: number;
  defaultProvider: string;
}

const ROLES: { value: Role; label: string; desc: string }[] = [
  {
    value: "Executive",
    label: "Executive",
    desc: "Full access: confidential risks & brief approval",
  },
  {
    value: "Consultant",
    label: "Consultant",
    desc: "Upload docs & generate drafts (confidential redacted)",
  },
  {
    value: "Viewer",
    label: "Viewer",
    desc: "Read & download approved briefs only",
  },
];

export function Header({
  role,
  onRoleChange,
  permissions,
  indexedChunks,
  defaultProvider,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                ClientBrief AI
              </h1>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-700/15">
                {defaultProvider.toUpperCase()} MODE
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Autonomous Multi-Agent Briefing • {indexedChunks} vector chunks indexed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Shield className="h-4 w-4 text-slate-400" />
            <span>RBAC Role:</span>
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 p-1 ring-1 ring-slate-200">
            {ROLES.map((item) => {
              const active = role === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  title={item.desc}
                  onClick={() => onRoleChange(item.value)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-navy-900 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && <UserCheck className="h-3.5 w-3.5" />}
                  {item.label}
                </button>
              );
            })}
          </div>
          {permissions && (
            <span className="hidden rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 lg:inline-block">
              {permissions.can_approve_briefs
                ? "Clearance: Full + Approval"
                : permissions.can_generate_briefs
                ? "Clearance: Draft & Upload"
                : "Clearance: Approved Read-Only"}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
