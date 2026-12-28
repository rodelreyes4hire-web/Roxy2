import {
  Award,
  Check,
  Coffee,
  Gift,
  KeyRound,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";

import { StampQrCode } from "@/components/StampQrCode";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_LOYALTY_SETTINGS,
  formatClaimQrPayload,
  formatStampQrPayload,
  isValidPin,
  phoneGroups,
  rewardsAvailable,
  type LoyaltyCustomer,
  type LoyaltySettings,
} from "@/lib/shop";

interface LoyaltyCardProps {
  customer: LoyaltyCustomer;
  settings?: LoyaltySettings | undefined;
  compact?: boolean;
  enableClaimControls?: boolean;
  onSetPin?: (
    pin: string,
  ) => Promise<{ ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string }>;
  onGenerateClaimCode?: (
    pin: string,
  ) => Promise<
    | { ok: true; code: string; expiresAt: string; customer: LoyaltyCustomer }
    | { ok: false; reason: string }
  >;
}

function ClaimVerificationPanel({
  customer,
  mode,
  hasReward,
  onSetPin,
  onGenerateClaimCode,
}: {
  customer: LoyaltyCustomer;
  mode: LoyaltySettings["mode"];
  hasReward: boolean;
  onSetPin?: LoyaltyCardProps["onSetPin"];
  onGenerateClaimCode?: LoyaltyCardProps["onGenerateClaimCode"];
}) {
  const [pinInput, setPinInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimCode, setClaimCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  if (!onSetPin && !onGenerateClaimCode) return null;

  const cleanDigits = pinInput.replace(/\D/g, "").slice(0, 4);

  async function handleSetPin(e: React.FormEvent) {
    e.preventDefault();
    if (!onSetPin) return;
    if (!isValidPin(cleanDigits)) {
      setError("Enter a 4-digit PIN.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onSetPin(cleanDigits);
      if (res.ok) {
        setPinInput("");
      } else {
        setError(res.reason);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGetCode(e: React.FormEvent) {
    e.preventDefault();
    if (!onGenerateClaimCode) return;
    if (!isValidPin(cleanDigits)) {
      setError("Enter your 4-digit PIN.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onGenerateClaimCode(cleanDigits);
      if (res.ok) {
        setClaimCode({ code: res.code, expiresAt: res.expiresAt });
        setPinInput("");
      } else {
        setError(res.reason);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!customer.hasPin && onSetPin) {
    return (
      <div className="mt-3 rounded-xl border border-current/15 bg-background/70 p-3 text-foreground">
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          <Lock className="size-3.5 text-primary" aria-hidden />
          Protect your {mode === "stamps" ? "stamps" : "points"} with a 4-digit PIN
        </p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Only you will be able to claim free rewards on this number.
        </p>
        <form onSubmit={(e) => void handleSetPin(e)} className="mt-2 flex items-center gap-2">
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="4-digit PIN"
            value={cleanDigits}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="h-9 max-w-[140px] text-center font-mono text-sm tracking-[0.25em]"
            aria-label="Choose a 4-digit PIN"
          />
          <Button
            type="submit"
            size="sm"
            disabled={busy || cleanDigits.length !== 4}
            className="h-9"
          >
            {busy ? "Saving…" : "Save PIN"}
          </Button>
        </form>
        {error ? <p className="mt-1.5 text-[11px] font-medium text-destructive">{error}</p> : null}
      </div>
    );
  }

  if (customer.hasPin && onGenerateClaimCode) {
    return (
      <div className="mt-3 rounded-xl border border-current/15 bg-background/70 p-3 text-foreground">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
            {hasReward ? "Get your one-time claim code" : "PIN protected"}
          </p>
          {claimCode ? (
            <button
              type="button"
              onClick={() => setClaimCode(null)}
              className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              Hide
            </button>
          ) : null}
        </div>

        {claimCode ? (
          <div className="mt-2 flex flex-col items-center gap-2 rounded-lg bg-primary px-3 py-3 text-center text-primary-foreground">
            <p className="text-[10px] font-semibold uppercase tracking-wider opacity-85">
              Show this QR or code at the counter
            </p>
            <StampQrCode
              value={formatClaimQrPayload(customer.phone, claimCode.code, origin)}
              size={160}
              alt="One-time reward claim QR code"
            />
            <p className="font-mono text-3xl font-bold leading-none tracking-[0.35em] tabular-nums text-accent">
              {claimCode.code}
            </p>
            <p className="text-[10px] opacity-80" suppressHydrationWarning>
              Expires at{" "}
              {new Date(claimCode.expiresAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              · One-time use
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleGetCode(e)} className="mt-2 flex items-center gap-2">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={4}
              placeholder="Enter PIN"
              value={cleanDigits}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
              className="h-9 max-w-[130px] text-center font-mono text-sm tracking-[0.25em]"
              aria-label="Enter your 4-digit PIN to get a claim code"
            />
            <Button
              type="submit"
              size="sm"
              disabled={busy || cleanDigits.length !== 4}
              className="h-9"
            >
              <KeyRound className="size-3.5" />
              {busy ? "Verifying…" : "Get claim code"}
            </Button>
          </form>
        )}
        {error ? <p className="mt-1.5 text-[11px] font-medium text-destructive">{error}</p> : null}
      </div>
    );
  }

  return null;
}

export function LoyaltyCard({
  customer,
  settings,
  compact = false,
  enableClaimControls = false,
  onSetPin,
  onGenerateClaimCode,
}: LoyaltyCardProps) {
  const cfg = settings ?? DEFAULT_LOYALTY_SETTINGS;
  const freeCount = rewardsAvailable(customer, cfg);
  const hasReward = freeCount > 0;
  const [showQr, setShowQr] = useState(false);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const qrButton = (
    <button
      type="button"
      onClick={() => setShowQr(true)}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-current/15 bg-background/85 px-2.5 py-1.5 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-background"
    >
      <QrCode className="size-3.5 text-primary" />
      Show QR
    </button>
  );

  const qrDialog = (
    <Dialog open={showQr} onOpenChange={setShowQr}>
      <DialogContent className="max-w-xs text-center">
        <DialogHeader className="items-center text-center">
          <DialogTitle className="font-display">
            {cfg.mode === "stamps" ? "My Stamp QR" : "My Rewards QR"}
          </DialogTitle>
          <DialogDescription>
            Show this to the cashier to earn {cfg.mode === "stamps" ? "stamps" : "points"} on your
            order.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3 py-2">
          <StampQrCode
            value={formatStampQrPayload(customer.phone, origin)}
            size={210}
            alt={`${customer.name || "Customer"} stamp QR code`}
          />
          <div>
            <p className="font-display text-lg font-bold text-foreground">
              {customer.name || "Valued Customer"}
            </p>
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              {phoneGroups(customer.phone)}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (cfg.mode === "stamps") {
    const needed = Math.max(1, cfg.stampsNeeded);
    const filled = hasReward ? needed : Math.min(needed, customer.stamps % needed);
    const remaining = hasReward ? 0 : Math.max(0, needed - filled);
    const stamps = Array.from({ length: Math.min(needed, 12) }, (_, i) => i < filled);

    return (
      <div
        className={`rounded-2xl border p-4 transition-colors ${
          hasReward
            ? "border-primary bg-accent text-accent-foreground"
            : "border-border bg-card text-card-foreground"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-80">
              {hasReward ? <Gift className="size-3.5" /> : <Coffee className="size-3.5" />}
              <span>{hasReward ? "Free reward unlocked!" : "Stamp card"}</span>
            </p>
            <p className="font-display mt-0.5 truncate text-lg font-bold">
              {customer.name || "Valued Customer"}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-display text-2xl font-bold leading-none tabular-nums">
              {customer.stamps}
              <span className="text-sm font-medium opacity-70">/{needed}</span>
            </p>
            <p className="mt-0.5 text-[11px] opacity-80">stamps</p>
          </div>
        </div>

        <div
          className={`mt-3 grid gap-1.5 ${needed <= 6 ? "grid-cols-6" : needed <= 8 ? "grid-cols-4 sm:grid-cols-8" : "grid-cols-5"}`}
        >
          {stamps.map((done, idx) => (
            <div
              key={idx}
              className={`flex aspect-square items-center justify-center rounded-full border transition-colors ${
                done
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-dashed border-current/25 bg-background/40 text-current/40"
              }`}
              aria-hidden
            >
              {done ? (
                <Check className={compact ? "size-3.5 stroke-[3]" : "size-4 stroke-[3]"} />
              ) : (
                <Coffee className={compact ? "size-3" : "size-3.5"} />
              )}
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium opacity-90">
            {hasReward
              ? `Show your ${customer.hasPin ? "PIN, claim code, or QR" : "QR or number"} at the counter for ${freeCount}× ${cfg.rewardLabel}!`
              : `${remaining} more ${remaining === 1 ? "stamp" : "stamps"} to unlock: ${cfg.rewardLabel}.`}
          </p>
          {qrButton}
        </div>

        {enableClaimControls ? (
          <ClaimVerificationPanel
            customer={customer}
            mode={cfg.mode}
            hasReward={hasReward}
            onSetPin={onSetPin}
            onGenerateClaimCode={onGenerateClaimCode}
          />
        ) : null}
        {qrDialog}
      </div>
    );
  }

  const target = Math.max(1, cfg.pointsToRedeem);
  const progressPct = Math.min(100, Math.round((customer.points / target) * 100));
  const neededPts = Math.max(0, target - customer.points);

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        hasReward
          ? "border-primary bg-accent text-accent-foreground"
          : "border-border bg-card text-card-foreground"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide opacity-80">
            {hasReward ? <Sparkles className="size-3.5" /> : <Award className="size-3.5" />}
            <span>{hasReward ? "Free reward unlocked!" : "Rewards points"}</span>
          </p>
          <p className="font-display mt-0.5 truncate text-lg font-bold">
            {customer.name || "Valued Customer"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-2xl font-bold leading-none tabular-nums">
            {customer.points}
          </p>
          <p className="mt-0.5 text-[11px] opacity-80">/ {target} pts</p>
        </div>
      </div>

      <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-background/60">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium opacity-90">
          {hasReward
            ? `Ready to redeem ${freeCount}× ${cfg.rewardLabel} at the counter!`
            : `${neededPts} more pts until: ${cfg.rewardLabel}.`}
        </p>
        {qrButton}
      </div>

      {enableClaimControls ? (
        <ClaimVerificationPanel
          customer={customer}
          mode={cfg.mode}
          hasReward={hasReward}
          onSetPin={onSetPin}
          onGenerateClaimCode={onGenerateClaimCode}
        />
      ) : null}
      {qrDialog}
    </div>
  );
}
