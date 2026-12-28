import {
  ImagePlus,
  KeyRound,
  LayoutGrid,
  Link2,
  Monitor,
  Moon,
  Paintbrush,
  Palette,
  QrCode,
  RotateCcw,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import { ColorWheelPicker } from "@/components/staff/ColorWheelPicker";
import { compressLogoImage, prepareHeroBannerImage } from "@/components/staff/photo-upload";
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
import {
  DEFAULT_GCASH_NUMBER,
  DEFAULT_HOME_CONTENT,
  HEADER_HEIGHT_MAX,
  HEADER_HEIGHT_MIN,
  LOGO_HEIGHT_MAX,
  LOGO_HEIGHT_MIN,
  phoneGroups,
  resolveHeaderMetrics,
  sanitizeHttpUrl,
  type CafeSettings,
  type HomeContentSettings,
  type LogoSize,
  type MenuSize,
} from "@/lib/shop";
import { applyDocumentFavicon, compressFaviconImage, resolveEffectiveFavicon } from "@/lib/favicon";
import { uploadHeroBannerAsset } from "@/lib/shop.functions";
import {
  ACCENT_PRESETS,
  DEFAULT_CUSTOM_COLORS,
  contrastTextForHex,
  readThemePreference,
  saveThemePreference,
  type AccentId,
  type CustomBrandColors,
  type ThemeMode,
  type ThemePreference,
} from "@/lib/theme";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: CafeSettings;
  busy: boolean;
  onSaveSettings: (patch: {
    cafeName?: string;
    gcashNumber?: string | null;
    gcashName?: string | null;
    gcashQrDataUrl?: string | null;
    gcashPaymentUrl?: string | null;
    logoDataUrl?: string | null;
    faviconDataUrl?: string | null;
    logoSize?: LogoSize;
    menuSize?: MenuSize;
    homeContent?: HomeContentSettings;
  }) => Promise<unknown> | void;
  onClearOrders?: () => void;
  onClearExamples: () => void;
  onResetExamples: () => void;
  adminManagedByEnv?: boolean;
  passcodeEphemeral?: boolean;
  databaseEphemeral?: boolean;
  onChangeAdminPasscode?: (
    currentPasscode: string,
    newPasscode: string,
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
  onOpenHomeEditor?: (() => void) | undefined;
  onOpenBannerEditor?: (() => void) | undefined;
}

const MODE_OPTIONS: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Default", icon: Monitor },
];

const MENU_SIZE_OPTIONS: Array<{ id: MenuSize; label: string; desc: string }> = [
  { id: "compact", label: "Compact", desc: "More items" },
  { id: "regular", label: "Regular", desc: "Balanced" },
  { id: "large", label: "Large", desc: "Big photos" },
];

const LOGO_SIZE_OPTIONS: Array<{ id: LogoSize; label: string }> = [
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium" },
  { id: "large", label: "Large" },
];

const COLOR_SLOTS: Array<{ id: keyof CustomBrandColors; label: string }> = [
  { id: "primary", label: "Main" },
  { id: "accent", label: "Highlight" },
  { id: "orange", label: "Badges" },
];

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  busy,
  onSaveSettings,
  onClearOrders,
  onClearExamples,
  onResetExamples,
  adminManagedByEnv = false,
  passcodeEphemeral = false,
  databaseEphemeral = false,
  onChangeAdminPasscode,
  onOpenHomeEditor,
  onOpenBannerEditor,
}: SettingsDialogProps) {
  const [cafeName, setCafeName] = useState(settings.cafeName);
  const [gcashNumber, setGcashNumber] = useState(settings.gcashNumber ?? DEFAULT_GCASH_NUMBER);
  const [gcashName, setGcashName] = useState(settings.gcashName ?? "");
  const [gcashPaymentUrl, setGcashPaymentUrl] = useState(settings.gcashPaymentUrl ?? "");
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());
  const [colorSlot, setColorSlot] = useState<keyof CustomBrandColors>("primary");
  const [showWheel, setShowWheel] = useState(() => readThemePreference().accent === "custom");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [nextPasscode, setNextPasscode] = useState("");
  const [confirmNextPasscode, setConfirmNextPasscode] = useState("");
  const [updatingPasscode, setUpdatingPasscode] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setCafeName(settings.cafeName);
      setGcashNumber(settings.gcashNumber ?? DEFAULT_GCASH_NUMBER);
      setGcashName(settings.gcashName ?? "");
      setGcashPaymentUrl(settings.gcashPaymentUrl ?? "");
      const saved = readThemePreference();
      setTheme(saved);
      setShowWheel(saved.accent === "custom");
    }
    wasOpenRef.current = open;
  }, [open, settings.cafeName, settings.gcashNumber, settings.gcashName, settings.gcashPaymentUrl]);

  const activeLogoSize: LogoSize = settings.logoSize ?? theme.logoSize;
  const activeMenuSize: MenuSize = settings.menuSize ?? theme.menuSize;
  const activeHomeContent: HomeContentSettings = {
    ...DEFAULT_HOME_CONTENT,
    ...(settings.homeContent ?? {}),
  };
  const headerMetrics = resolveHeaderMetrics(activeHomeContent, activeLogoSize);

  function saveHeaderMetrics(patch: Partial<HomeContentSettings>) {
    void Promise.resolve(
      onSaveSettings({
        homeContent: {
          ...activeHomeContent,
          ...patch,
        },
      }),
    ).catch(() => undefined);
  }

  function updateTheme(patch: Partial<ThemePreference>) {
    setTheme((prev) => {
      const next: ThemePreference = { ...prev, ...patch };
      saveThemePreference(next);
      return next;
    });
  }

  function updateCustomColor(slot: keyof CustomBrandColors, hex: string) {
    const upper = hex.toUpperCase();
    setTheme((prev) => {
      if (prev.accent === "custom" && prev.customColors[slot].toUpperCase() === upper) {
        return prev;
      }
      const next: ThemePreference = {
        ...prev,
        accent: "custom",
        customColors: { ...prev.customColors, [slot]: upper },
      };
      saveThemePreference(next);
      return next;
    });
  }

  function resetColorsToDefault() {
    setShowWheel(false);
    updateTheme({
      accent: "roxpresso",
      customColors: { ...DEFAULT_CUSTOM_COLORS },
    });
    toast.success("Colors reset to Roxpresso default.");
  }

  function handleMenuSizeChange(size: MenuSize) {
    updateTheme({ menuSize: size });
    void Promise.resolve(onSaveSettings({ menuSize: size })).catch(() => undefined);
  }

  function handleLogoSizeChange(size: LogoSize) {
    updateTheme({ logoSize: size });
    void Promise.resolve(onSaveSettings({ logoSize: size })).catch(() => undefined);
  }

  async function handleLogoFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (PNG, JPG, WebP, or SVG).");
      return;
    }
    setUploadingLogo(true);
    try {
      const dataUrl = await compressLogoImage(file);
      await onSaveSettings({ logoDataUrl: dataUrl });
      if (!settings.faviconDataUrl) {
        applyDocumentFavicon(dataUrl);
      }
      toast.success("Logo updated across the app and menu!");
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.includes("ADMIN_AUTH_REQUIRED")) {
        toast.error(err.message);
      }
    } finally {
      setUploadingLogo(false);
    }
  }

  async function removeLogo() {
    try {
      await onSaveSettings({ logoDataUrl: null });
      if (!settings.faviconDataUrl) {
        applyDocumentFavicon(null);
      }
      toast.success("Logo removed.");
    } catch {
      // Error toast/sign-out handled by caller
    }
  }

  async function handleFaviconFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingFavicon(true);
    try {
      const dataUrl = await compressFaviconImage(file);
      await onSaveSettings({ faviconDataUrl: dataUrl });
      applyDocumentFavicon(dataUrl);
      toast.success("Browser favicon updated!");
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.includes("ADMIN_AUTH_REQUIRED")) {
        toast.error(err.message);
      }
    } finally {
      setUploadingFavicon(false);
    }
  }

  async function removeFavicon() {
    try {
      await onSaveSettings({ faviconDataUrl: null });
      applyDocumentFavicon(resolveEffectiveFavicon({ logoDataUrl: settings.logoDataUrl }));
      toast.success("Custom favicon removed.");
    } catch {
      // Error toast/sign-out handled by caller
    }
  }

  async function handleGcashQrFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingQr(true);
    try {
      const prepared = await prepareHeroBannerImage(file, "mobile");
      const uploaded = await uploadHeroBannerAsset({
        data: { variant: "gcash-qr", dataUrl: prepared },
      });
      await onSaveSettings({ gcashQrDataUrl: uploaded.url });
      toast.success("GCash QR code saved.");
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.includes("ADMIN_AUTH_REQUIRED")) {
        toast.error(err.message);
      }
    } finally {
      setUploadingQr(false);
    }
  }

  async function removeGcashQr() {
    try {
      await onSaveSettings({ gcashQrDataUrl: null });
      toast.success("GCash QR code removed.");
    } catch {
      // Error toast/sign-out handled by caller
    }
  }

  async function saveCafe() {
    const digits = gcashNumber.replace(/\D/g, "");
    if (digits && (digits.length < 10 || digits.length > 13)) {
      toast.error("Enter a valid 10–13 digit GCash number.");
      return;
    }
    const rawUrl = gcashPaymentUrl.trim();
    const validUrl = rawUrl ? sanitizeHttpUrl(rawUrl) : null;
    if (rawUrl && !validUrl) {
      toast.error("GCash payment link must start with https:// or http://.");
      return;
    }
    try {
      await onSaveSettings({
        cafeName: cafeName.trim() || "Roxpresso",
        gcashNumber: digits || null,
        gcashName: gcashName.trim() || null,
        gcashPaymentUrl: validUrl,
      });
      toast.success("Cafe settings saved.");
    } catch {
      // Error toast/sign-out handled by caller
    }
  }

  async function handlePasscodeUpdate() {
    if (!onChangeAdminPasscode) return;
    if (!currentPasscode.trim()) {
      toast.error("Enter your current passcode.");
      return;
    }
    if (nextPasscode.trim().length < 4) {
      toast.error("New passcode must be at least 4 characters.");
      return;
    }
    if (nextPasscode.trim() !== confirmNextPasscode.trim()) {
      toast.error("New passcodes do not match.");
      return;
    }
    setUpdatingPasscode(true);
    try {
      const res = await onChangeAdminPasscode(currentPasscode.trim(), nextPasscode.trim());
      if (res.ok) {
        setCurrentPasscode("");
        setNextPasscode("");
        setConfirmNextPasscode("");
        toast.success("Admin passcode updated.");
      } else {
        toast.error(res.reason);
      }
    } finally {
      setUpdatingPasscode(false);
    }
  }

  const previewPrimary = theme.accent === "custom" ? theme.customColors.primary : "var(--primary)";
  const previewPrimaryFg =
    theme.accent === "custom"
      ? contrastTextForHex(theme.customColors.primary)
      : "var(--primary-foreground)";
  const previewAccent = theme.accent === "custom" ? theme.customColors.accent : "var(--accent)";
  const previewAccentFg =
    theme.accent === "custom"
      ? contrastTextForHex(theme.customColors.accent)
      : "var(--accent-foreground)";
  const previewBadge =
    theme.accent === "custom" ? theme.customColors.orange : "var(--color-brand-orange)";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">Storefront & Cafe Settings</DialogTitle>
          <DialogDescription>
            Customize your brand identity, menu grid density, payment details, and staff access.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-1">
          {databaseEphemeral ? (
            <div
              role="note"
              className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200"
            >
              <p className="font-semibold">Temporary storage active on Vercel</p>
              <p className="mt-1">
                Set <code className="font-mono font-semibold">SUPABASE_URL</code> and{" "}
                <code className="font-mono font-semibold">SUPABASE_SERVICE_ROLE_KEY</code> in Vercel
                → Settings → Environment Variables (for Production, Preview, Development) and{" "}
                <span className="font-semibold">Redeploy</span> so your logo, cafe name, and orders
                stay saved permanently.
              </p>
            </div>
          ) : null}

          {/* Storefront Header Preview */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Storefront header preview
            </p>
            <div
              className="flex items-center justify-between gap-3 rounded-xl border border-black/10 px-4 py-2 shadow-xs"
              style={{
                backgroundColor: previewPrimary,
                color: previewPrimaryFg,
                minHeight: `${Math.min(headerMetrics.headerHeightPx, 112)}px`,
              }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {settings.logoDataUrl ? (
                  <img
                    src={settings.logoDataUrl}
                    alt="Logo preview"
                    className="w-auto shrink-0 object-contain"
                    style={{
                      height: `${Math.min(headerMetrics.logoHeightPx, 92)}px`,
                      maxWidth: `${Math.min(headerMetrics.logoMaxWidthPx, 280)}px`,
                    }}
                  />
                ) : (
                  <span
                    className="font-display truncate font-bold tracking-tight"
                    style={{
                      color: previewAccent,
                      fontSize: `${headerMetrics.brandTextSizePx}px`,
                    }}
                  >
                    {cafeName.trim() || settings.cafeName}
                  </span>
                )}
              </div>
              <span
                className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold"
                style={{ backgroundColor: previewAccent, color: previewAccentFg }}
              >
                Order online
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">Home page text &amp; banner</p>
              <p className="text-[11px] text-muted-foreground">
                Edit hero headlines, announcements, footer info, and full-size banner live.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenBannerEditor ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onOpenBannerEditor}
                  className="h-8 gap-1 rounded-lg px-2.5 text-xs font-semibold"
                >
                  <ImagePlus className="size-3.5" />
                  Banner
                </Button>
              ) : null}
              {onOpenHomeEditor ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenHomeEditor();
                  }}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  <Paintbrush className="size-3.5" />
                  Edit Home
                </Button>
              ) : (
                <a
                  href="/?customize=true"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-95"
                >
                  <Paintbrush className="size-3.5" />
                  Edit Home
                </a>
              )}
            </div>
          </div>

          {/* Logo Upload & Size */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Cafe logo</Label>
              {settings.logoDataUrl ? (
                <button
                  type="button"
                  onClick={() => void removeLogo()}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="size-3.5" />
                  Remove
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleLogoFile(e)}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                disabled={busy || uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="h-10 flex-1 rounded-lg"
              >
                <ImagePlus className="size-4" />
                {uploadingLogo
                  ? "Uploading…"
                  : settings.logoDataUrl
                    ? "Change logo"
                    : "Upload logo"}
              </Button>
            </div>
            {settings.logoDataUrl ? (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Logo size presets</p>
                <div className="grid grid-cols-3 gap-2">
                  {LOGO_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleLogoSizeChange(opt.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        activeLogoSize === opt.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-2.5 rounded-xl border border-border bg-secondary/35 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Resizable header &amp; logo</p>
                <button
                  type="button"
                  onClick={() =>
                    saveHeaderMetrics({
                      headerHeightPx: 64,
                      logoHeightPx: undefined,
                      brandTextSizePx: 20,
                    })
                  }
                  className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Reset size
                </button>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="settings-header-height" className="text-muted-foreground">
                    Header height
                  </label>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {headerMetrics.headerHeightPx}px
                  </span>
                </div>
                <input
                  id="settings-header-height"
                  type="range"
                  min={HEADER_HEIGHT_MIN}
                  max={HEADER_HEIGHT_MAX}
                  step={2}
                  value={headerMetrics.headerHeightPx}
                  onChange={(e) => {
                    const nextH = Number(e.target.value);
                    saveHeaderMetrics({
                      headerHeightPx: nextH,
                      logoHeightPx: Math.min(
                        headerMetrics.logoHeightPx,
                        Math.max(LOGO_HEIGHT_MIN, nextH - 12),
                      ),
                    });
                  }}
                  className="w-full accent-primary"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="settings-logo-height" className="text-muted-foreground">
                    Logo height
                  </label>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {headerMetrics.logoHeightPx}px
                  </span>
                </div>
                <input
                  id="settings-logo-height"
                  type="range"
                  min={LOGO_HEIGHT_MIN}
                  max={LOGO_HEIGHT_MAX}
                  step={2}
                  value={headerMetrics.logoHeightPx}
                  onChange={(e) => {
                    const nextLogo = Number(e.target.value);
                    saveHeaderMetrics({
                      logoHeightPx: nextLogo,
                      headerHeightPx: Math.min(
                        HEADER_HEIGHT_MAX,
                        Math.max(headerMetrics.headerHeightPx, nextLogo + 14),
                      ),
                    });
                  }}
                  className="w-full accent-primary"
                />
              </div>
            </div>
          </section>

          {/* Browser Tab Favicon */}
          <section className="space-y-3 border-t border-border pt-5">
            <div className="flex items-center justify-between">
              <div>
                <Label>Browser tab favicon</Label>
                <p className="text-[11px] text-muted-foreground">
                  Icon shown in browser tabs &amp; bookmarks (defaults to your Cafe logo if blank).
                </p>
              </div>
              {settings.faviconDataUrl ? (
                <button
                  type="button"
                  onClick={() => void removeFavicon()}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="size-3.5" />
                  Reset
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2">
                <img
                  src={resolveEffectiveFavicon(settings)}
                  alt="Browser favicon preview"
                  className="size-5 rounded object-contain"
                />
                <span className="max-w-[120px] truncate text-xs font-semibold text-foreground">
                  {settings.cafeName || "Roxpresso"}
                </span>
              </div>
              <input
                ref={faviconInputRef}
                type="file"
                accept="image/*,.ico"
                onChange={(e) => void handleFaviconFile(e)}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                disabled={busy || uploadingFavicon}
                onClick={() => faviconInputRef.current?.click()}
                className="h-10 flex-1 rounded-lg"
              >
                <ImagePlus className="size-4" />
                {uploadingFavicon
                  ? "Uploading…"
                  : settings.faviconDataUrl
                    ? "Change favicon"
                    : "Upload favicon"}
              </Button>
            </div>
          </section>

          {/* Menu Card Sizes */}
          <section className="space-y-3 border-t border-border pt-5">
            <Label className="flex items-center gap-1.5">
              <LayoutGrid className="size-4 text-muted-foreground" />
              Menu grid density
            </Label>
            <div className="grid grid-cols-3 gap-2">
              {MENU_SIZE_OPTIONS.map((opt) => {
                const active = activeMenuSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleMenuSizeChange(opt.id)}
                    className={`flex flex-col items-center rounded-lg border px-2 py-2.5 text-center transition-colors ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-secondary"
                    }`}
                  >
                    <span className="text-sm font-semibold">{opt.label}</span>
                    <span className="text-[11px] opacity-80">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Theme Mode & Color Wheel */}
          <section className="space-y-3 border-t border-border pt-5">
            <Label>Theme & brand colors</Label>
            <div className="grid grid-cols-3 gap-2">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = theme.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateTheme({ mode: opt.id })}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-secondary"
                    }`}
                  >
                    <Icon className="size-4" />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Color palette</p>
                <button
                  type="button"
                  onClick={resetColorsToDefault}
                  className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active = theme.accent === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setShowWheel(false);
                        updateTheme({ accent: preset.id as AccentId });
                      }}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "border-primary bg-secondary text-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary/60"
                      }`}
                    >
                      <span
                        className="relative size-4 shrink-0 overflow-hidden rounded-full border border-black/15"
                        style={{
                          background: preset.secondarySwatch
                            ? `linear-gradient(135deg, ${preset.swatch} 55%, ${preset.secondarySwatch} 55%)`
                            : preset.swatch,
                        }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowWheel((prev) => !prev);
                  if (theme.accent !== "custom") {
                    updateTheme({ accent: "custom" });
                  }
                }}
                className={`mt-1 flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors ${
                  theme.accent === "custom"
                    ? "border-primary bg-secondary text-foreground"
                    : "border-border bg-background text-foreground hover:bg-secondary/60"
                }`}
              >
                <Palette className="size-4" />
                <span>{showWheel ? "Hide color wheel" : "Customize with color wheel"}</span>
                <span
                  aria-hidden
                  className="ml-1 inline-flex size-4 rounded-full border border-black/15"
                  style={{
                    background:
                      "conic-gradient(from 0deg, #ff3b30, #ffd10f, #34c759, #1c6ffa, #af52de, #ff3b30)",
                  }}
                />
              </button>

              {showWheel ? (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-3 gap-2">
                    {COLOR_SLOTS.map((slot) => {
                      const active = colorSlot === slot.id;
                      const hex = theme.customColors[slot.id];
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setColorSlot(slot.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? "border-primary bg-secondary text-foreground"
                              : "border-border bg-background text-muted-foreground hover:bg-secondary/60"
                          }`}
                        >
                          <span
                            className="size-3.5 shrink-0 rounded-full border border-black/20"
                            style={{ backgroundColor: hex }}
                          />
                          <span>{slot.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <ColorWheelPicker
                    label={COLOR_SLOTS.find((s) => s.id === colorSlot)?.label}
                    value={theme.customColors[colorSlot]}
                    onChange={(hex) => updateCustomColor(colorSlot, hex)}
                  />
                  <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <span>Notification badge:</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums text-white"
                      style={{ backgroundColor: previewBadge }}
                    >
                      3 waiting
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* Cafe Details */}
          <section className="space-y-3 border-t border-border pt-5">
            <div className="grid gap-1.5">
              <Label htmlFor="set-cafe-name">Cafe name</Label>
              <Input
                id="set-cafe-name"
                value={cafeName}
                onChange={(e) => setCafeName(e.target.value)}
                className="rounded-lg"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="set-gcash">GCash number</Label>
              <PhilippinePhoneInput
                id="set-gcash"
                placeholder="09089289389"
                value={gcashNumber}
                optional
                onValueChange={setGcashNumber}
                className="rounded-lg"
              />
              <p className="text-xs text-muted-foreground">
                Shown on both the till and the website:{" "}
                <span className="font-mono tabular-nums">
                  {gcashNumber.replace(/\D/g, "") ? phoneGroups(gcashNumber) : "not set"}
                </span>
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="set-gcash-name">GCash account name</Label>
              <Input
                id="set-gcash-name"
                placeholder="Roxpresso"
                value={gcashName}
                onChange={(e) => setGcashName(e.target.value)}
                className="rounded-lg"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="set-gcash-link" className="flex items-center gap-1.5">
                <Link2 className="size-3.5 text-muted-foreground" />
                Direct GCash payment link (optional)
              </Label>
              <Input
                id="set-gcash-link"
                type="url"
                placeholder="https://..."
                value={gcashPaymentUrl}
                onChange={(e) => setGcashPaymentUrl(e.target.value)}
                className="rounded-lg"
              />
              <p className="text-xs text-muted-foreground">
                Optional merchant checkout link. If left blank, tapping{" "}
                <span className="font-semibold text-foreground">Open GCash App</span> launches GCash
                directly and copies your number.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-secondary/35 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5 text-xs font-semibold">
                  <QrCode className="size-3.5 text-primary" />
                  GCash QR code image (optional)
                </Label>
                {settings.gcashQrDataUrl ? (
                  <button
                    type="button"
                    onClick={() => void removeGcashQr()}
                    disabled={busy || uploadingQr}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3.5" />
                    Remove
                  </button>
                ) : null}
              </div>
              <div className="flex items-center gap-3">
                {settings.gcashQrDataUrl ? (
                  <img
                    src={settings.gcashQrDataUrl}
                    alt="GCash QR preview"
                    className="size-16 shrink-0 rounded-lg border border-border bg-white object-contain p-1"
                  />
                ) : null}
                <div className="flex-1 space-y-1.5">
                  <input
                    ref={qrInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleGcashQrFile(e)}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy || uploadingQr}
                    onClick={() => qrInputRef.current?.click()}
                    className="h-9 w-full rounded-lg text-xs"
                  >
                    <ImagePlus className="size-3.5" />
                    {uploadingQr
                      ? "Uploading QR…"
                      : settings.gcashQrDataUrl
                        ? "Replace GCash QR"
                        : "Upload GCash QR code"}
                  </Button>
                  <p className="text-[11px] text-muted-foreground">
                    Customers can scan or save this QR directly on their order page.
                  </p>
                </div>
              </div>
            </div>

            <Button disabled={busy} onClick={() => void saveCafe()} className="w-full rounded-lg">
              Save cafe details
            </Button>
          </section>

          {/* Store Data Controls */}
          <section className="space-y-2.5 border-t border-border pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Store data
            </p>
            {onClearOrders ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onClearOrders}
                className="w-full rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-4" />
                Remove all sales history & orders
              </Button>
            ) : null}
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onResetExamples}
                className="flex-1 rounded-lg"
              >
                <RotateCcw className="size-4" />
                Reset examples
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={onClearExamples}
                className="flex-1 rounded-lg"
              >
                <Trash2 className="size-4" />
                Clear all
              </Button>
            </div>
          </section>

          {/* Admin Passcode Security */}
          {onChangeAdminPasscode ? (
            <section className="space-y-3 border-t border-border pt-5">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-muted-foreground" />
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Admin security
                </p>
              </div>
              {adminManagedByEnv ? (
                <p className="text-xs text-muted-foreground">
                  Admin passcode is managed via server environment settings (ADMIN_PASSCODE).
                </p>
              ) : (
                <div className="space-y-2.5">
                  {passcodeEphemeral ? (
                    <p className="rounded-lg border border-border bg-secondary/70 px-3 py-2 text-xs text-muted-foreground">
                      Tip: Set{" "}
                      <code className="font-mono font-semibold text-foreground">
                        ADMIN_PASSCODE
                      </code>{" "}
                      in Vercel Environment Variables and Redeploy so your passcode stays saved
                      across server restarts.
                    </p>
                  ) : null}
                  <div className="grid gap-1">
                    <Label htmlFor="set-cur-pass">Current passcode</Label>
                    <Input
                      id="set-cur-pass"
                      type="password"
                      autoComplete="current-password"
                      value={currentPasscode}
                      onChange={(e) => setCurrentPasscode(e.target.value)}
                      className="rounded-lg"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="set-new-pass">New passcode</Label>
                    <Input
                      id="set-new-pass"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 4 characters"
                      value={nextPasscode}
                      onChange={(e) => setNextPasscode(e.target.value)}
                      className="rounded-lg"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="set-confirm-pass">Confirm new passcode</Label>
                    <Input
                      id="set-confirm-pass"
                      type="password"
                      autoComplete="new-password"
                      value={confirmNextPasscode}
                      onChange={(e) => setConfirmNextPasscode(e.target.value)}
                      className="rounded-lg"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || updatingPasscode}
                    onClick={() => void handlePasscodeUpdate()}
                    className="w-full rounded-lg"
                  >
                    {updatingPasscode ? "Updating passcode…" : "Update admin passcode"}
                  </Button>
                </div>
              )}
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
