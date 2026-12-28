import { ClipboardList, KeyRound, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import {
  money,
  type PosAuditLogEntry,
  type PosRestrictedAction,
  type PublicManagerPin,
} from "@/lib/shop";

interface PosSecuritySettingsCardProps {
  currency: string;
  managerPins: PublicManagerPin[];
  auditLogs: PosAuditLogEntry[];
  busy: boolean;
  onSaveManagerPin: (input: { name: string; pin: string }) => Promise<boolean>;
  onDeleteManagerPin: (id: string) => Promise<void>;
}

const AUDIT_FILTERS: Array<{ id: "all" | PosRestrictedAction; label: string }> = [
  { id: "all", label: "All Actions" },
  { id: "void_order", label: "Voids" },
  { id: "refund_order", label: "Refunds" },
  { id: "manual_discount", label: "Discounts" },
  { id: "open_cash_drawer", label: "Cash Drawer" },
  { id: "switch_to_owner", label: "Role Switches" },
];

export function PosSecuritySettingsCard({
  currency,
  managerPins,
  auditLogs,
  busy,
  onSaveManagerPin,
  onDeleteManagerPin,
}: PosSecuritySettingsCardProps) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [actionFilter, setActionFilter] = useState<"all" | PosRestrictedAction>("all");
  const [logSearch, setLogSearch] = useState("");

  async function handleCreatePin() {
    const cleanName = name.trim();
    const cleanPin = pin.replace(/\D/g, "");
    if (!cleanName) {
      toast.error("Enter the manager or owner name.");
      return;
    }
    if (!/^\d{4,6}$/.test(cleanPin)) {
      toast.error("Manager PIN must be 4 to 6 digits.");
      return;
    }
    setSavingPin(true);
    try {
      const ok = await onSaveManagerPin({ name: cleanName, pin: cleanPin });
      if (ok) {
        setName("");
        setPin("");
      }
    } finally {
      setSavingPin(false);
    }
  }

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (actionFilter !== "all" && entry.action !== actionFilter) return false;
      if (!q) return true;
      return (
        entry.actionLabel.toLowerCase().includes(q) ||
        entry.cashierOnDuty.toLowerCase().includes(q) ||
        entry.approvingManager.toLowerCase().includes(q) ||
        entry.reason.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, actionFilter, logSearch]);

  return (
    <div className="space-y-6">
      {/* Manager Override PINs */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0B1B3B]">
              Manager Override PINs (POS Permissions)
            </h2>
            <p className="text-xs leading-relaxed text-[#64748B]">
              Add 4-to-6-digit PINs for Managers or Owners. When the till is in Barista / Cashier
              mode, restricted actions (voids, refunds, manual discounts, cash drawer no-sale, or
              switching back to Owner) require one of these PINs without signing out.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_160px_auto]">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Manager name (e.g. Roxanne)"
            maxLength={60}
            className="h-10 rounded-xl text-sm"
          />
          <Input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="4–6 digit PIN"
            maxLength={6}
            className="h-10 rounded-xl font-mono text-sm tracking-widest"
          />
          <button
            type="button"
            disabled={busy || savingPin || !name.trim() || pin.length < 4}
            onClick={() => void handleCreatePin()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#0057FF] px-4 text-xs font-bold text-white whitespace-nowrap transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            <Plus className="size-4" />
            {savingPin ? "Saving…" : "Add PIN"}
          </button>
        </div>

        {managerPins.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
            No Manager PINs set yet. Add at least one PIN before switching staff into Cashier mode.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
            {managerPins.map((mp) => (
              <li key={mp.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-bold text-[#0B1B3B]">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-600" />
                    <span className="truncate">{mp.name}</span>
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Added {new Date(mp.createdAt).toLocaleDateString()}
                    {mp.lastUsedAt
                      ? ` · Last used ${new Date(mp.lastUsedAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}`
                      : " · Never used yet"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDeleteManagerPin(mp.id)}
                  aria-label={`Remove Manager PIN for ${mp.name}`}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Permanent Staff Audit Log */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ClipboardList className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0B1B3B]">Permanent Staff Audit Log</h2>
              <p className="text-xs text-[#64748B]">
                Every PIN-authorized void, refund, manual discount, cash drawer no-sale, and role
                switch is permanently logged here.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-[#64748B]">
            {auditLogs.length} {auditLogs.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {AUDIT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActionFilter(f.id)}
              className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                actionFilter === f.id
                  ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
                  : "border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0B1B3B]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#94A3B8]" />
          <Input
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Filter by action, cashier, approving manager, or reason…"
            className="h-9 rounded-xl pl-9 text-sm"
          />
        </div>

        {filteredLogs.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#64748B]">
            {auditLogs.length === 0
              ? "No audit log entries recorded yet."
              : "No audit entries match your current filter."}
          </p>
        ) : (
          <div className="mt-4 max-h-[380px] overflow-y-auto rounded-xl border border-[#E2E8F0]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Cashier</th>
                  <th className="px-3 py-2.5">Approved By</th>
                  <th className="px-3 py-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                      {new Date(entry.at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#0B1B3B]">
                      {entry.actionLabel}
                      {typeof entry.amount === "number" && entry.amount > 0 ? (
                        <span className="ml-1.5 font-mono text-[11px] text-[#0057FF] tabular-nums">
                          ({money(entry.amount, currency)})
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#334155]">
                      {entry.cashierOnDuty}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-emerald-700">
                      {entry.approvingManager}
                    </td>
                    <td className="max-w-[220px] px-3 py-2.5 text-[#475569]">{entry.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
