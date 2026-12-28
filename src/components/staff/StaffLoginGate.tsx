import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Database,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isMobileViewportOrTouch,
  isPlatformBiometricAvailable,
  loadLocalBiometricPreference,
  type LocalBiometricPreference,
} from "@/lib/admin-biometric";
import { isFirebaseConfigured } from "@/lib/firebase";
import type { AdminSessionStatus } from "@/lib/shop.functions";

interface StaffLoginGateProps {
  status: AdminSessionStatus;
  onLogin: (passcode: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  onSetup: (passcode: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  onPasskeyLogin?: () => Promise<{ ok: true } | { ok: false; cancelled?: boolean; reason: string }>;
  onGoogleLogin?: () => Promise<{ ok: true } | { ok: false; cancelled?: boolean; reason: string }>;
}

function GoogleMark() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function StaffLoginGate({
  status,
  onLogin,
  onSetup,
  onPasskeyLogin,
  onGoogleLogin,
}: StaffLoginGateProps) {
  const isSetup = !status.configured;
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);
  const [localPref, setLocalPref] = useState<LocalBiometricPreference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    let active = true;
    const pref = loadLocalBiometricPreference();
    setLocalPref(pref);

    void isPlatformBiometricAvailable().then((available) => {
      if (!active) return;
      setBiometricReady(available);

      // Automatically prompt fingerprint sign-in on mobile when enrolled and enabled
      if (
        available &&
        !isSetup &&
        status.hasPasskeys &&
        onPasskeyLogin &&
        pref?.autoLoginOnMobile &&
        isMobileViewportOrTouch() &&
        !autoTriggeredRef.current
      ) {
        autoTriggeredRef.current = true;
        setBiometricBusy(true);
        void onPasskeyLogin()
          .then((res) => {
            if (!active) return;
            if (!res.ok && !res.cancelled) {
              setError(res.reason);
            }
          })
          .catch(() => {
            // Silently fall back to manual tap/passcode
          })
          .finally(() => {
            if (active) setBiometricBusy(false);
          });
      }
    });

    return () => {
      active = false;
    };
  }, [isSetup, onPasskeyLogin, status.hasPasskeys]);

  const anyBusy = busy || biometricBusy || googleBusy;

  async function handleBiometricUnlock() {
    if (!onPasskeyLogin || anyBusy) return;
    setError(null);
    setBiometricBusy(true);
    try {
      const res = await onPasskeyLogin();
      if (!res.ok) {
        setError(res.reason);
      }
    } catch {
      setError("Could not verify fingerprint. Please try again or use another sign-in option.");
    } finally {
      setBiometricBusy(false);
    }
  }

  async function handleGoogleUnlock() {
    if (!onGoogleLogin || anyBusy) return;
    setError(null);
    setGoogleBusy(true);
    try {
      const res = await onGoogleLogin();
      if (!res.ok && !res.cancelled) {
        setError(res.reason);
      }
    } catch {
      setError("Could not sign in with Google. Please try again.");
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = passcode.trim();
    if (trimmed.length < 4) {
      setError("Passcode must be at least 4 characters.");
      return;
    }
    if (isSetup && trimmed !== confirmPasscode.trim()) {
      setError("Passcodes do not match.");
      return;
    }

    setBusy(true);
    try {
      const result = isSetup ? await onSetup(trimmed) : await onLogin(trimmed);
      if (!result.ok) {
        setError(result.reason);
      } else {
        setPasscode("");
        setConfirmPasscode("");
      }
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const showFingerprintOption =
    !isSetup && status.hasPasskeys && biometricReady && Boolean(onPasskeyLogin);
  const showGoogleOption = isFirebaseConfigured() && Boolean(onGoogleLogin);
  const hasQuickLoginOptions = showFingerprintOption || showGoogleOption;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border bg-primary text-primary-foreground">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {status.logoDataUrl ? (
              <>
                <h1 className="sr-only">{status.cafeName}</h1>
                <img
                  src={status.logoDataUrl}
                  alt={`${status.cafeName} logo`}
                  className={`w-auto shrink-0 object-contain ${
                    status.logoSize === "small"
                      ? "h-8 max-w-[120px]"
                      : status.logoSize === "large"
                        ? "h-12 max-w-[190px]"
                        : "h-10 max-w-[155px]"
                  }`}
                />
              </>
            ) : (
              <h1 className="font-display truncate text-2xl font-bold tracking-tight text-accent">
                {status.cafeName}
              </h1>
            )}
          </div>
          <Link
            to="/"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 text-sm font-medium text-primary-foreground whitespace-nowrap transition-colors hover:bg-white/20"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to menu</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10 sm:px-6">
        <div className="w-full rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              {isSetup ? <ShieldCheck className="size-5" /> : <Lock className="size-5" />}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Admin Console
              </p>
              <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                {isSetup ? "Admin sign in or setup" : "Admin sign in"}
              </h2>
            </div>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {isSetup
              ? "Sign in with your authorized Google account, or create a backup passcode for your POS till and store controls."
              : "Unlock with Google, your device fingerprint, or your admin passcode."}
          </p>

          {status.serverlessConfigMissing ? (
            <div
              role="note"
              className="mt-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
            >
              <p className="font-semibold">Vercel session settings needed</p>
              <p className="mt-1">
                Add <code className="font-mono font-semibold">ADMIN_PASSCODE</code> and{" "}
                <code className="font-mono font-semibold">ADMIN_SESSION_SECRET</code> (16+ random
                characters) in Vercel → Settings → Environment Variables, then{" "}
                <span className="font-semibold">Redeploy</span> so sign-ins stay active across
                actions.
              </p>
            </div>
          ) : status.passcodeEphemeral ? (
            <div
              role="note"
              className="mt-4 rounded-lg border border-border bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
            >
              Tip: Add{" "}
              <code className="font-mono font-semibold text-foreground">ADMIN_PASSCODE</code> in
              Vercel → Settings → Environment Variables and Redeploy so your passcode never resets
              after a server restart.
            </div>
          ) : null}

          {status.databaseEphemeral ? (
            <div
              role="note"
              className="mt-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
            >
              <p className="font-semibold">Database not connected on Vercel</p>
              <p className="mt-1">
                Add <code className="font-mono font-semibold">SUPABASE_URL</code> and{" "}
                <code className="font-mono font-semibold">SUPABASE_SERVICE_ROLE_KEY</code> in Vercel
                → Settings → Environment Variables and{" "}
                <span className="font-semibold">Redeploy</span>, or your cafe name, logo, and orders
                will reset after reloads.
              </p>
            </div>
          ) : status.databaseTablesMissing ? (
            <div
              role="note"
              className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
            >
              <Database className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Supabase connected — database tables needed</p>
                <p className="mt-0.5">
                  Sign in below to get your one-click SQL setup script and paste it into the
                  Supabase SQL Editor.
                </p>
              </div>
            </div>
          ) : null}

          {hasQuickLoginOptions ? (
            <div className="mt-5 space-y-2.5">
              {showFingerprintOption ? (
                <Button
                  type="button"
                  onClick={() => void handleBiometricUnlock()}
                  disabled={anyBusy}
                  className="h-11 w-full rounded-lg bg-[#0057FF] font-semibold text-white hover:bg-[#0057FF]/95"
                >
                  <Fingerprint className="size-4" />
                  {biometricBusy
                    ? "Checking fingerprint…"
                    : localPref
                      ? `Unlock with ${localPref.label}`
                      : "Sign in with Fingerprint / Biometrics"}
                </Button>
              ) : null}

              {showGoogleOption ? (
                <Button
                  type="button"
                  variant={showFingerprintOption ? "outline" : "default"}
                  onClick={() => void handleGoogleUnlock()}
                  disabled={anyBusy}
                  className={
                    showFingerprintOption
                      ? "h-11 w-full rounded-lg border-[#CBD5E1] bg-white font-semibold text-[#0B1B3B] hover:bg-[#F8FAFC]"
                      : "h-11 w-full rounded-lg bg-[#0057FF] font-semibold text-white hover:bg-[#0057FF]/95"
                  }
                >
                  <span className="flex size-5 items-center justify-center rounded-full bg-white">
                    <GoogleMark />
                  </span>
                  {googleBusy ? "Verifying Google account…" : "Sign in with Google"}
                </Button>
              ) : null}

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-border" />
                <span className="px-2.5 text-[11px] font-medium text-muted-foreground">
                  {isSetup ? "or create a backup passcode" : "or enter passcode"}
                </span>
                <div className="flex-1 border-t border-border" />
              </div>
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="admin-passcode">
                {isSetup ? "New admin passcode" : "Admin passcode"}
              </Label>
              <div className="relative">
                <Input
                  id="admin-passcode"
                  type={showPasscode ? "text" : "password"}
                  autoComplete={isSetup ? "new-password" : "current-password"}
                  autoFocus={!hasQuickLoginOptions}
                  placeholder={isSetup ? "At least 4 characters" : "Enter passcode"}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="h-11 rounded-lg pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                >
                  {showPasscode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {isSetup ? (
              <div className="grid gap-1.5">
                <Label htmlFor="admin-passcode-confirm">Confirm passcode</Label>
                <Input
                  id="admin-passcode-confirm"
                  type={showPasscode ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter passcode"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  className="h-11 rounded-lg"
                />
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              variant={hasQuickLoginOptions ? "outline" : "default"}
              disabled={anyBusy || passcode.trim().length === 0}
              className="h-11 w-full rounded-lg font-semibold"
            >
              <KeyRound className="size-4" />
              {busy
                ? isSetup
                  ? "Saving passcode…"
                  : "Signing in…"
                : isSetup
                  ? "Save passcode & unlock"
                  : "Unlock admin console"}
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
