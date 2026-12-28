import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import {
  backupDueLabel,
  buildBackupSummary,
  exportAllCsvBundle,
  exportFullBackupJson,
  exportSingleCsv,
  isBackupDue,
  loadBackupPrefs,
  parseBackupJson,
  saveBackupPrefs,
  type BackupPreferences,
  type BackupRestorePayload,
  type BackupRestoreResult,
  type BackupSchedule,
  type ParsedBackupFile,
} from "@/lib/data-backup";
import type { CafeSnapshot } from "@/lib/shop";

interface DataBackupCardProps {
  cafe: CafeSnapshot;
  onRestoreBackup?: ((payload: BackupRestorePayload) => Promise<BackupRestoreResult>) | undefined;
}

const SCHEDULE_OPTIONS: Array<{ value: BackupSchedule; label: string }> = [
  { value: "off", label: "Off" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

export function DataBackupCard({ cafe, onRestoreBackup }: DataBackupCardProps) {
  const [prefs, setPrefs] = useState<BackupPreferences>(() => loadBackupPrefs());
  const [pendingFile, setPendingFile] = useState<{
    filename: string;
    parsed: ParsedBackupFile;
  } | null>(null);
  const [selected, setSelected] = useState({
    inventory: true,
    menuItems: true,
    settings: true,
    customers: true,
    orders: true,
  });
  const [restoring, setRestoring] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const due = isBackupDue(prefs);
  const dueText = backupDueLabel(prefs);
  const summary = buildBackupSummary(cafe);

  function handleScheduleChange(schedule: BackupSchedule) {
    const next: BackupPreferences = { ...prefs, schedule };
    setPrefs(next);
    saveBackupPrefs(next);
    toast.success(
      schedule === "off" ? "Backup reminder turned off." : `Backup reminder set to ${schedule}.`,
    );
  }

  function handleFullJson() {
    const next = exportFullBackupJson(cafe);
    setPrefs(next);
    toast.success(`Full JSON backup downloaded (${next.lastBackupSummary}).`);
  }

  function handleAllCsvs() {
    const next = exportAllCsvBundle(cafe);
    setPrefs(next);
    toast.success("Downloading 4 CSV backups: Orders, Customers, Recipes, and Inventory.");
  }

  function handleOneCsv(kind: "orders" | "customers" | "recipes" | "inventory", label: string) {
    const next = exportSingleCsv(cafe, kind);
    setPrefs(next);
    toast.success(`${label} CSV downloaded.`);
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setParseError(null);
    setPendingFile(null);

    if (file.size > 20 * 1024 * 1024) {
      setParseError("File is too large (max 20 MB).");
      return;
    }

    try {
      const text = await file.text();
      const result = parseBackupJson(text);
      if (!result.ok) {
        setParseError(result.error);
        return;
      }
      const d = result.backup.data;
      setSelected({
        inventory: Boolean(d.inventory?.length),
        menuItems: Boolean(d.menuItems?.length),
        settings: Boolean(d.settings),
        customers: Boolean(d.customers?.length),
        orders: Boolean(d.orders?.length),
      });
      setPendingFile({ filename: file.name, parsed: result.backup });
    } catch {
      setParseError("Could not read this file. Make sure it is a valid .json backup.");
    }
  }

  async function handleConfirmRestore() {
    if (!pendingFile || !onRestoreBackup) return;
    const src = pendingFile.parsed.data;
    const payload: BackupRestorePayload = {};
    if (selected.inventory && src.inventory?.length) payload.inventory = src.inventory;
    if (selected.menuItems && src.menuItems?.length) payload.menuItems = src.menuItems;
    if (selected.settings && src.settings) payload.settings = src.settings;
    if (selected.customers && src.customers?.length) payload.customers = src.customers;
    if (selected.orders && src.orders?.length) payload.orders = src.orders;

    if (Object.keys(payload).length === 0) {
      toast.error("Select at least one section to restore.");
      return;
    }

    setRestoring(true);
    try {
      const res = await onRestoreBackup(payload);
      const parts: string[] = [];
      if (res.inventoryRestored > 0) parts.push(`${res.inventoryRestored} stock`);
      if (res.menuRestored > 0) parts.push(`${res.menuRestored} menu/recipes`);
      if (res.settingsRestored) parts.push("settings");
      if (res.customersRestored > 0) parts.push(`${res.customersRestored} customers`);
      if (res.ordersImported > 0 || res.ordersSkipped > 0) {
        parts.push(
          `${res.ordersImported} order${res.ordersImported === 1 ? "" : "s"} imported${
            res.ordersSkipped > 0 ? ` (${res.ordersSkipped} duplicates skipped)` : ""
          }`,
        );
      }
      toast.success(`Backup restored: ${parts.join(" · ") || "Complete"}.`);
      setPendingFile(null);
      setParseError(null);
    } catch (err) {
      toast.error(
        err instanceof Error && err.message ? err.message : "Could not restore backup file.",
      );
    } finally {
      setRestoring(false);
    }
  }

  const lastBackupFormatted = prefs.lastBackupAt
    ? new Date(prefs.lastBackupAt).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Never";

  const previewData = pendingFile?.parsed.data;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Download className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0B1B3B]">Data Backup &amp; One-Click Export</h2>
            <p className="text-sm text-[#64748B]">
              Save a complete JSON or CSV copy of your orders, customers, recipes, and inventory
              before updates or changes.
            </p>
            <p className="font-mono text-xs text-[#64748B] tabular-nums">{summary}</p>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
            due ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-[#F1F5F9] text-[#475569]"
          }`}
        >
          <CalendarClock className="size-3.5" />
          {dueText}
        </span>
      </div>

      {/* Primary one-tap full backups */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleFullJson}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0057FF] px-4 text-sm font-bold text-white transition-opacity hover:opacity-95"
        >
          <FileJson className="size-4" />
          Download Full Backup (JSON)
        </button>
        <button
          type="button"
          onClick={handleAllCsvs}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm font-bold text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF]"
        >
          <FileSpreadsheet className="size-4" />
          Export All CSVs (4 files)
        </button>
      </div>

      {/* Individual CSV exports */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            { id: "orders", label: "Orders", count: cafe.sales.length },
            { id: "customers", label: "Customers", count: cafe.customers?.length ?? 0 },
            { id: "recipes", label: "Recipes", count: cafe.items.length },
            { id: "inventory", label: "Inventory", count: cafe.ingredients.length },
          ] as const
        ).map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => handleOneCsv(entry.id, entry.label)}
            className="flex flex-col items-start rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left transition-colors hover:border-[#0057FF]/50 hover:bg-white"
          >
            <span className="text-xs font-bold text-[#0B1B3B]">{entry.label} (.csv)</span>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {entry.count} row{entry.count === 1 ? "" : "s"}
            </span>
          </button>
        ))}
      </div>

      {/* Import / Restore JSON Backup */}
      {onRestoreBackup ? (
        <div className="mt-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B1B3B]">Import / Restore Backup (JSON)</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Choose a previously exported <span className="font-mono">.json</span> backup file to
                restore safely. Existing orders are skipped automatically so nothing duplicates.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleFileSelect(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={restoring}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 text-xs font-bold text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
            >
              <Upload className="size-3.5" />
              Choose .json Backup
            </button>
          </div>

          {parseError ? (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {parseError}
            </p>
          ) : null}

          {pendingFile && previewData ? (
            <div className="mt-3 space-y-3 rounded-xl border border-[#CBD5E1] bg-white p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#0B1B3B]">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    Ready to restore: <span className="font-mono">{pendingFile.filename}</span>
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {pendingFile.parsed.app}
                    {pendingFile.parsed.exportedAt
                      ? ` · Exported ${new Date(pendingFile.parsed.exportedAt).toLocaleString()}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => setPendingFile(null)}
                  aria-label="Cancel backup import"
                  className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0B1B3B]"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="grid gap-1.5 sm:grid-cols-2">
                {(
                  [
                    {
                      key: "inventory",
                      label: "Inventory & stock",
                      count: previewData.inventory?.length ?? 0,
                      available: Boolean(previewData.inventory?.length),
                    },
                    {
                      key: "menuItems",
                      label: "Menu & recipes",
                      count: previewData.menuItems?.length ?? 0,
                      available: Boolean(previewData.menuItems?.length),
                    },
                    {
                      key: "settings",
                      label: "Settings & bean yields",
                      count: previewData.settings ? 1 : 0,
                      available: Boolean(previewData.settings),
                    },
                    {
                      key: "customers",
                      label: "Customers & rewards",
                      count: previewData.customers?.length ?? 0,
                      available: Boolean(previewData.customers?.length),
                    },
                    {
                      key: "orders",
                      label: "Orders history (skips duplicates)",
                      count: previewData.orders?.length ?? 0,
                      available: Boolean(previewData.orders?.length),
                    },
                  ] as const
                ).map((sec) => (
                  <label
                    key={sec.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                      sec.available
                        ? "cursor-pointer border-[#E2E8F0] text-[#0B1B3B]"
                        : "cursor-not-allowed border-[#F1F5F9] bg-[#F8FAFC] text-[#94A3B8]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!sec.available || restoring}
                      checked={sec.available && selected[sec.key]}
                      onChange={(e) =>
                        setSelected((cur) => ({ ...cur, [sec.key]: e.target.checked }))
                      }
                      className="size-3.5 accent-[#0057FF]"
                    />
                    <span className="flex-1 font-medium">{sec.label}</span>
                    {sec.key !== "settings" ? (
                      <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                        {sec.count}
                      </span>
                    ) : null}
                  </label>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => setPendingFile(null)}
                  className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-semibold text-[#0B1B3B] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => void handleConfirmRestore()}
                  className="h-9 rounded-lg bg-[#0057FF] px-4 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  {restoring ? "Restoring…" : "Restore selected data"}
                </button>
              </div>
            </div>
          ) : null}

          <p className="mt-2.5 text-[11px] text-[#64748B]">
            CSV exports are for Excel or Google Sheets viewing and accounting. Use the{" "}
            <span className="font-semibold text-[#0B1B3B]">.json</span> backup file here to restore
            data into the app.
          </p>
        </div>
      ) : null}

      {/* Scheduled reminder & status */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
        <div className="space-y-0.5 text-xs text-[#64748B]">
          <p>
            Last backup: <span className="font-semibold text-[#0B1B3B]">{lastBackupFormatted}</span>
          </p>
          <p className="flex items-center gap-1 text-[11px]">
            <ShieldCheck className="size-3.5 text-emerald-600" />
            Admin passcodes, manager PINs, and login tokens are never exported or overwritten.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#475569]">Reminder:</span>
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            {SCHEDULE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleScheduleChange(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  prefs.schedule === opt.value
                    ? "bg-white text-[#0B1B3B] shadow-2xs"
                    : "text-[#64748B] hover:text-[#0B1B3B]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
