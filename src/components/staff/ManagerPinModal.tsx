import { Delete, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { POS_OVERRIDE_REASONS, type PosRestrictedAction } from "@/lib/shop";

export interface ManagerPinRequest {
  action: PosRestrictedAction;
  title: string;
  description: string;
  orderId?: string | undefined;
  orderNumber?: number | undefined;
  amount?: number | undefined;
  details?: string | undefined;
  defaultReason?: string | undefined;
}

interface ManagerPinModalProps {
  request: ManagerPinRequest | null;
  cashierOnDuty: string;
  hasConfiguredPins: boolean;
  onCancel: () => void;
  onAuthorize: (payload: {
    pin: string;
    reason: string;
    cashierOnDuty: string;
  }) => Promise<
    { ok: true; approvingManager: string; reason: string } | { ok: false; reason: string }
  >;
}

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function ManagerPinModal({
  request,
  cashierOnDuty,
  hasConfiguredPins,
  onCancel,
  onAuthorize,
}: ManagerPinModalProps) {
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState<string>(POS_OVERRIDE_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!request) return;
    setPin("");
    setError(null);
    setSubmitting(false);
    if (request.defaultReason) {
      const preset = POS_OVERRIDE_REASONS.find((r) => r === request.defaultReason);
      if (preset) {
        setReason(preset);
        setCustomReason("");
      } else {
        setReason("custom");
        setCustomReason(request.defaultReason);
      }
    } else if (request.action === "open_cash_drawer") {
      setReason("Cash drop / change needed");
      setCustomReason("");
    } else if (request.action === "manual_discount") {
      setReason("Promo / loyalty adjustment");
      setCustomReason("");
    } else if (request.action === "switch_to_owner") {
      setReason("Manager shift handoff");
      setCustomReason("");
    } else {
      setReason(POS_OVERRIDE_REASONS[0]);
      setCustomReason("");
    }
  }, [request]);

  const effectiveReason = (reason === "custom" ? customReason : reason).trim();

  function appendDigit(digit: string) {
    setError(null);
    setPin((prev) => (prev.length >= 6 ? prev : `${prev}${digit}`));
  }

  function handleBackspace() {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }

  async function handleSubmit() {
    if (!request || submitting) return;
    if (!effectiveReason) {
      setError("Please select or enter a reason for the audit log.");
      return;
    }
    if (pin.length < 4 || pin.length > 6) {
      setError("Enter a 4 to 6 digit Manager PIN.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await onAuthorize({
        pin,
        reason: effectiveReason,
        cashierOnDuty: cashierOnDuty.trim() || "Barista / Cashier",
      });
      if (!res.ok) {
        setError(res.reason);
        setPin("");
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not verify Manager PIN.");
      setPin("");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!request) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === "Enter" && pin.length >= 4 && effectiveReason) {
        e.preventDefault();
        void handleSubmit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request, pin, effectiveReason, submitting]);

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && !submitting && onCancel()}>
      <DialogContent className="max-w-md rounded-2xl border-[#E2E8F0] bg-white p-5 sm:p-6">
        <DialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#0057FF]">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EFF6FF]">
              <KeyRound className="size-4" />
            </span>
            <DialogTitle className="font-display text-lg font-bold text-[#0B1B3B]">
              {request?.title ?? "Manager PIN Override"}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs leading-relaxed text-[#64748B]">
            {request?.description ??
              "Enter a Manager PIN to authorize this single action without switching the active cashier session."}
          </DialogDescription>
        </DialogHeader>

        {!hasConfiguredPins ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <p>
              No Manager PIN is configured yet. An Owner must add a 4–6 digit Manager PIN under{" "}
              <span className="font-bold">Settings → Manager Override PINs</span> before overrides
              can be approved.
            </p>
          </div>
        ) : null}

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
            <span className="font-medium text-[#64748B]">Cashier on duty</span>
            <span className="font-bold text-[#0B1B3B]">
              {cashierOnDuty.trim() || "Barista / Cashier"}
            </span>
          </div>

          {/* Required Audit Reason */}
          <div className="space-y-2">
            <Label className="text-xs font-bold text-[#0B1B3B]">
              Audit Reason <span className="text-destructive">*</span>
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {(request?.action === "switch_to_owner"
                ? ["Manager shift handoff", "End-of-day reports", "Price / stock update"]
                : POS_OVERRIDE_REASONS
              ).map((preset) => {
                const selected = reason === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setError(null);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
                        : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setReason("custom");
                  setError(null);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  reason === "custom"
                    ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
                    : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                }`}
              >
                Other…
              </button>
            </div>
            {reason === "custom" ? (
              <Input
                value={customReason}
                onChange={(e) => {
                  setCustomReason(e.target.value);
                  setError(null);
                }}
                maxLength={240}
                placeholder="Describe reason (recorded in permanent audit log)"
                className="h-9 text-sm"
                autoFocus
              />
            ) : null}
          </div>

          {/* PIN Dots Indicator */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-[#0B1B3B]">Manager PIN (4–6 digits)</Label>
              <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                {pin.length}/6 digits
              </span>
            </div>
            <div
              aria-label={`Entered ${pin.length} PIN digits`}
              className="flex h-12 items-center justify-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            >
              {Array.from({ length: 6 }, (_, i) => {
                const filled = i < pin.length;
                const requiredSlot = i < 4;
                return (
                  <span
                    key={i}
                    className={`size-3 rounded-full transition-all ${
                      filled
                        ? "scale-110 bg-[#0057FF]"
                        : requiredSlot
                          ? "border-2 border-[#CBD5E1] bg-white"
                          : "border border-dashed border-[#CBD5E1] bg-transparent"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Tactile Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting || pin.length >= 6}
                onClick={() => appendDigit(digit)}
                className="flex h-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white font-mono text-lg font-bold text-[#0B1B3B] transition-colors hover:border-[#0057FF]/40 hover:bg-[#F8FAFC] active:scale-[0.98] disabled:opacity-50"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={() => {
                setPin("");
                setError(null);
              }}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-bold text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1B3B] disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={submitting || pin.length >= 6}
              onClick={() => appendDigit("0")}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white font-mono text-lg font-bold text-[#0B1B3B] transition-colors hover:border-[#0057FF]/40 hover:bg-[#F8FAFC] active:scale-[0.98] disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Delete last digit"
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1B3B] disabled:opacity-40"
            >
              <Delete className="size-5" />
            </button>
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
            >
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter className="mt-2 gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onCancel}
            className="h-10 rounded-xl"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={submitting || pin.length < 4 || !effectiveReason}
            onClick={() => void handleSubmit()}
            className="h-10 flex-1 rounded-xl bg-[#0057FF] font-bold text-white hover:bg-[#0057FF]/95 sm:flex-none sm:px-6"
          >
            <ShieldCheck className="size-4" />
            {submitting ? "Verifying…" : "Authorize Action"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
