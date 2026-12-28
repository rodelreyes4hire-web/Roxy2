import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setAdminToken } from "@/lib/admin-token";
import { loginAdmin, setupAdminPasscode, type AdminSessionStatus } from "@/lib/shop.functions";
import { useServerFn } from "@tanstack/react-start";

interface CustomizeUnlockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: AdminSessionStatus | undefined;
  onUnlocked: () => void;
}

export function CustomizeUnlockDialog({
  open,
  onOpenChange,
  status,
  onUnlocked,
}: CustomizeUnlockDialogProps) {
  const isSetup = status ? !status.configured : false;
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const callLogin = useServerFn(loginAdmin);
  const callSetup = useServerFn(setupAdminPasscode);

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
      const res = isSetup
        ? await callSetup({ data: { passcode: trimmed } })
        : await callLogin({ data: { passcode: trimmed } });
      if (!res.ok) {
        setError(res.reason);
        return;
      }
      setAdminToken(res.token);
      setPasscode("");
      setConfirmPasscode("");
      onOpenChange(false);
      onUnlocked();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              {isSetup ? <ShieldCheck className="size-5" /> : <Lock className="size-5" />}
            </span>
            <div>
              <DialogTitle className="font-display text-lg">
                {isSetup ? "Create Staff Passcode" : "Unlock Home Editor"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {isSetup
                  ? "Set a passcode to edit your home page, menu, and staff console."
                  : "Enter your staff passcode to edit text, layers, and theme on the home page."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 pt-1">
          <div className="grid gap-1.5">
            <Label htmlFor="home-unlock-pass">
              {isSetup ? "New staff passcode" : "Staff passcode"}
            </Label>
            <div className="relative">
              <Input
                id="home-unlock-pass"
                type={showPasscode ? "text" : "password"}
                autoComplete={isSetup ? "new-password" : "current-password"}
                autoFocus
                placeholder={isSetup ? "At least 4 characters" : "Enter passcode"}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="h-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
              >
                {showPasscode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          {isSetup ? (
            <div className="grid gap-1.5">
              <Label htmlFor="home-unlock-confirm">Confirm passcode</Label>
              <Input
                id="home-unlock-confirm"
                type={showPasscode ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter passcode"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                className="h-10"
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

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || passcode.trim().length === 0}
              className="flex-[1.5]"
            >
              <KeyRound className="size-4" />
              {busy ? "Checking…" : isSetup ? "Create & Edit" : "Unlock Editor"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
