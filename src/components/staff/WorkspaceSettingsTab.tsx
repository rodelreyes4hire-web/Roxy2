import { Link } from "@tanstack/react-router";
import {
  Database,
  ExternalLink,
  Fingerprint,
  Globe,
  ImagePlus,
  Paintbrush,
  Receipt,
  Settings,
  Shield,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { FooterCustomizerPanel } from "@/components/home/FooterCustomizerPanel";
import { MenuGridResizerPanel } from "@/components/home/MenuGridResizerPanel";
import { StorefrontFooter } from "@/components/home/StorefrontFooter";
import { DataBackupCard } from "@/components/staff/DataBackupCard";
import {
  DeliveryPartnerCard,
  type LalamoveApiStatus,
} from "@/components/staff/DeliveryPartnerCard";
import { HeroBannerManager } from "@/components/staff/HeroBannerManager";
import { PaymentMethodsManager } from "@/components/staff/PaymentMethodsManager";
import { PosSecuritySettingsCard } from "@/components/staff/PosSecuritySettingsCard";
import { NavLayoutSelectorCard, type NavLayoutMode } from "@/components/staff/StaffNavigation";
import {
  isPlatformBiometricAvailable,
  loadLocalBiometricPreference,
  setLocalBiometricAutoLogin,
  type LocalBiometricPreference,
} from "@/lib/admin-biometric";
import {
  applyDocumentFavicon,
  compressFaviconImage,
  resolveCrawlableFaviconUrl,
  resolveEffectiveFavicon,
} from "@/lib/favicon";
import type { BackupRestorePayload, BackupRestoreResult } from "@/lib/data-backup";
import {
  DEFAULT_HOME_CONTENT,
  resolvePaymentMethods,
  resolveSeoMetadata,
  type CafeSettings,
  type CafeSnapshot,
  type FeaturedBanner,
  type HomeContentSettings,
  type PosAuditLogEntry,
  type PublicManagerPin,
} from "@/lib/shop";

export interface EnrolledAdminPasskey {
  credentialId: string;
  label: string;
  createdAt: string;
  lastUsedAt?: string;
}

interface WorkspaceCustomizerTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSaveSettings: (patch: Partial<CafeSettings>) => Promise<unknown>;
  onPublishBanner: (featuredBanner: FeaturedBanner) => void;
}

export function WorkspaceCustomizerTab({
  cafe,
  busy,
  onSaveSettings,
  onPublishBanner,
}: WorkspaceCustomizerTabProps) {
  const hc: HomeContentSettings = { ...DEFAULT_HOME_CONTENT, ...(cafe.settings.homeContent ?? {}) };
  const [heroEyebrow, setHeroEyebrow] = useState(hc.heroEyebrow);
  const [heroTitle, setHeroTitle] = useState(hc.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(hc.heroSubtitle);
  const [announcementEnabled, setAnnouncementEnabled] = useState(hc.announcementEnabled);
  const [announcementText, setAnnouncementText] = useState(hc.announcementText);

  const [seoSiteName, setSeoSiteName] = useState(hc.seoSiteName ?? "");
  const [seoTitle, setSeoTitle] = useState(hc.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(hc.seoDescription ?? "");
  const [uploadingSeoFavicon, setUploadingSeoFavicon] = useState(false);
  const seoFaviconInputRef = useRef<HTMLInputElement>(null);

  const [footerDraft, setFooterDraft] = useState<HomeContentSettings>(hc);
  const [footerDirty, setFooterDirty] = useState(false);

  const [gridDraft, setGridDraft] = useState<HomeContentSettings>(hc);
  const [gridDirty, setGridDirty] = useState(false);

  useEffect(() => {
    const next: HomeContentSettings = {
      ...DEFAULT_HOME_CONTENT,
      ...(cafe.settings.homeContent ?? {}),
    };
    setHeroEyebrow(next.heroEyebrow);
    setHeroTitle(next.heroTitle);
    setHeroSubtitle(next.heroSubtitle);
    setAnnouncementEnabled(next.announcementEnabled);
    setAnnouncementText(next.announcementText);
    setSeoSiteName(next.seoSiteName ?? "");
    setSeoTitle(next.seoTitle ?? "");
    setSeoDescription(next.seoDescription ?? "");
    setFooterDraft(next);
    setFooterDirty(false);
    setGridDraft(next);
    setGridDirty(false);
  }, [cafe.settings.homeContent]);

  async function handleSaveCopy() {
    await onSaveSettings({
      homeContent: {
        ...hc,
        heroEyebrow: heroEyebrow.trim() || DEFAULT_HOME_CONTENT.heroEyebrow,
        heroTitle: heroTitle.trim() || DEFAULT_HOME_CONTENT.heroTitle,
        heroSubtitle: heroSubtitle.trim() || DEFAULT_HOME_CONTENT.heroSubtitle,
        announcementEnabled,
        announcementText: announcementText.trim(),
      },
    });
    toast.success("Storefront copy published!");
  }

  async function handleSaveSeo() {
    await onSaveSettings({
      homeContent: {
        ...hc,
        seoSiteName: seoSiteName.trim(),
        seoTitle: seoTitle.trim(),
        seoDescription: seoDescription.trim(),
      },
    });
    toast.success("Google Search title & tagline updated!");
  }

  async function handleSeoFaviconUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingSeoFavicon(true);
    try {
      const dataUrl = await compressFaviconImage(file);
      await onSaveSettings({ faviconDataUrl: dataUrl });
      applyDocumentFavicon(
        resolveCrawlableFaviconUrl({
          faviconDataUrl: dataUrl,
          logoDataUrl: cafe.settings.logoDataUrl,
        }),
      );
      toast.success("Favicon updated & published at /api/favicon!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not process favicon image.");
    } finally {
      setUploadingSeoFavicon(false);
    }
  }

  function patchFooterDraft(patch: Partial<HomeContentSettings>) {
    setFooterDraft((prev) => ({
      ...prev,
      ...patch,
    }));
    setFooterDirty(true);
  }

  async function handleSaveFooter() {
    await onSaveSettings({
      homeContent: {
        ...hc,
        footerEnabled: footerDraft.footerEnabled,
        footerTagline: footerDraft.footerTagline,
        footerHours: footerDraft.footerHours,
        footerLocation: footerDraft.footerLocation,
        footerConfig: footerDraft.footerConfig,
      },
    });
    setFooterDirty(false);
    toast.success("Storefront footer published!");
  }

  function patchGridDraft(patch: Partial<HomeContentSettings>) {
    setGridDraft((prev) => ({
      ...prev,
      ...patch,
    }));
    setGridDirty(true);
  }

  async function handleSaveGridLayout() {
    const scale = gridDraft.menuGridScale ?? 50;
    const mappedMenuSize = scale < 34 ? "compact" : scale > 66 ? "large" : "regular";
    await onSaveSettings({
      menuSize: mappedMenuSize,
      homeContent: {
        ...hc,
        menuGridScale: gridDraft.menuGridScale,
        menuGridDensity: gridDraft.menuGridDensity,
      },
    });
    setGridDirty(false);
    toast.success("Menu grid size & density published!");
  }

  const seoPreview = resolveSeoMetadata(cafe.settings.cafeName, {
    ...hc,
    seoSiteName,
    seoTitle,
    seoDescription,
  });
  const activeFaviconPreview = resolveEffectiveFavicon(cafe.settings);
  const previewOrigin =
    typeof window !== "undefined" && window.location.origin
      ? window.location.origin
      : "https://roxpresso.vercel.app";

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1B3B]">Visual Website Customizer</h2>
          <p className="text-xs text-[#64748B]">
            Update your storefront hero banner, Google Search snippet, favicon, and customizable
            footer live.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/"
            search={{ customize: true }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#0B1B3B] whitespace-nowrap hover:border-[#0057FF] hover:text-[#0057FF]"
          >
            <Paintbrush className="size-3.5 text-[#0057FF]" />
            Open Full Live Page Editor
          </Link>
          <Link
            to="/"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0057FF] px-4 text-xs font-bold text-white whitespace-nowrap hover:opacity-95"
          >
            View Live Website
            <ExternalLink className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Google Search Appearance & Crawlable Favicon */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#0057FF]">
              <Globe className="size-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-[#0B1B3B]">
                Google Search Appearance &amp; Favicon
              </h3>
              <p className="text-xs text-[#64748B]">
                Control the icon, site name, headline, and tagline shown when customers find your
                site on Google.
              </p>
            </div>
          </div>
          <div>
            <input
              ref={seoFaviconInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
              onChange={(e) => void handleSeoFaviconUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy || uploadingSeoFavicon}
              onClick={() => seoFaviconInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
            >
              <ImagePlus className="size-3.5 text-[#0057FF]" />
              {uploadingSeoFavicon ? "Uploading…" : "Upload Google Favicon"}
            </button>
          </div>
        </div>

        {/* Live Google Search Snippet Preview */}
        <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
            Live Google Search Preview
          </p>
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E2E8F0] bg-[#F8FAFC]">
                <img
                  src={activeFaviconPreview}
                  alt="Site favicon preview"
                  className="size-5 object-contain"
                />
              </div>
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[13px] font-medium text-[#202124]">
                  {seoPreview.siteName}
                </p>
                <p className="truncate text-[11px] text-[#4D5156]">{previewOrigin}</p>
              </div>
            </div>
            <p className="mt-2 line-clamp-1 text-lg font-medium leading-snug text-[#1A0DAB]">
              {seoPreview.title}
            </p>
            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[#4D5156]">
              {seoPreview.description}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">
              Google Site Name (replaces &ldquo;Vercel&rdquo;)
            </label>
            <input
              type="text"
              value={seoSiteName}
              onChange={(e) => setSeoSiteName(e.target.value)}
              placeholder={cafe.settings.cafeName || "Roxpresso"}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#64748B]">Google Search Title</label>
              <span
                className={`font-mono text-[11px] ${
                  seoPreview.title.length > 60 ? "text-amber-600" : "text-[#64748B]"
                }`}
              >
                {seoPreview.title.length}/60 chars
              </span>
            </div>
            <input
              type="text"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              placeholder={`${cafe.settings.cafeName || "Roxpresso"} — Specialty Coffee & Order Ahead`}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#64748B]">
                Google Search Tagline / Meta Description
              </label>
              <span
                className={`font-mono text-[11px] ${
                  seoPreview.description.length > 160 ? "text-amber-600" : "text-[#64748B]"
                }`}
              >
                {seoPreview.description.length}/160 chars
              </span>
            </div>
            <textarea
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="Order craft coffee, matcha, and freshly baked pastries ahead for counter pickup."
              className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-[11px] leading-relaxed text-[#64748B]">
            Your favicon is served at a Google-crawlable URL (
            <code className="font-mono">/api/favicon</code>) at 144×144px with Schema.org Site Name
            markup. After saving, open{" "}
            <strong className="text-[#0B1B3B]">
              Google Search Console → URL Inspection → Request Indexing
            </strong>{" "}
            to refresh Google&apos;s cached snippet faster.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveSeo()}
            className="h-11 shrink-0 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            Save SEO Settings
          </button>
        </div>
      </section>

      {/* Homepage Text & Promo Copy */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <h3 className="text-base font-bold text-[#0B1B3B]">Homepage Copy &amp; Announcement</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">Hero Eyebrow</label>
            <input
              type="text"
              value={heroEyebrow}
              onChange={(e) => setHeroEyebrow(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">Hero Headline</label>
            <input
              type="text"
              value={heroTitle}
              onChange={(e) => setHeroTitle(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-semibold text-[#64748B]">Website Hero Tagline</label>
            <input
              type="text"
              value={heroSubtitle}
              onChange={(e) => setHeroSubtitle(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-[#0B1B3B]">
              <input
                type="checkbox"
                checked={announcementEnabled}
                onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                className="size-4 rounded border-[#CBD5E1] accent-[#0057FF]"
              />
              Show announcement strip on storefront
            </label>
            {announcementEnabled ? (
              <input
                type="text"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder="e.g. Free upsize on 2+ Spanish Lattes today!"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            ) : null}
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveCopy()}
            className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            Save &amp; Publish Copy
          </button>
        </div>
      </section>

      {/* Admin-Only Liquid-Gooey Menu Grid Size & Density */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0B1B3B]">Menu Grid Resizer &amp; Density</h3>
            <p className="text-xs text-[#64748B]">
              Admin-only liquid sliders to resize storefront menu cards from Smallest to Biggest.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveGridLayout()}
            className="h-10 rounded-xl bg-[#0057FF] px-5 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {gridDirty ? "Save Grid Layout *" : "Save Grid Layout"}
          </button>
        </div>

        <MenuGridResizerPanel
          homeContent={gridDraft}
          onPatchHome={patchGridDraft}
          layout="inline"
          showMiniPreview
          disabled={busy}
        />
      </section>

      {/* Customizable Statement Footer Designer */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0B1B3B]">Storefront Footer Designer</h3>
            <p className="text-xs text-[#64748B]">
              Customize colors, newsletter signup bar, navigation columns, payment badges, and the
              oversized brand wordmark.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveFooter()}
            className="h-10 rounded-xl bg-[#0057FF] px-5 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {footerDirty ? "Save & Publish Footer *" : "Save & Publish Footer"}
          </button>
        </div>

        {/* Live Preview */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-[#E2E8F0]">
          <StorefrontFooter
            cafeName={cafe.settings.cafeName}
            homeContent={footerDraft}
            paymentMethods={resolvePaymentMethods(cafe.settings)}
            reviewRewardsEnabled={cafe.settings.reviewRewards?.enabled !== false}
            directionsHref="#"
            previewOnly
          />
        </div>

        {/* Full Controls */}
        <div className="mt-5">
          <FooterCustomizerPanel homeContent={footerDraft} onPatchHome={patchFooterDraft} />
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveFooter()}
            className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            Save &amp; Publish Footer
          </button>
        </div>
      </section>

      {/* Promo Banner Slides Manager */}
      <HeroBannerManager cafe={cafe} busy={busy} onPublish={onPublishBanner} />
    </div>
  );
}

interface WorkspaceSettingsTabProps {
  cafe?: CafeSnapshot | undefined;
  settings: CafeSettings;
  busy: boolean;
  navLayout: NavLayoutMode;
  onChangeNavLayout: (mode: NavLayoutMode) => void;
  passkeys?: EnrolledAdminPasskey[];
  passkeysBusy?: boolean;
  onEnrollPasskey?: () => Promise<boolean>;
  onRemovePasskey?: (credentialId: string) => Promise<void>;
  managerPins?: PublicManagerPin[];
  auditLogs?: PosAuditLogEntry[];
  posOpsBusy?: boolean;
  onSaveManagerPin?: (input: { name: string; pin: string }) => Promise<boolean>;
  onDeleteManagerPin?: (id: string) => Promise<void>;
  lalamoveStatus?: LalamoveApiStatus | undefined;
  onSaveSettings: (patch: Partial<CafeSettings>) => Promise<unknown>;
  onRestoreBackup?: ((payload: BackupRestorePayload) => Promise<BackupRestoreResult>) | undefined;
  onResetExamples: () => void;
  onOpenAdvancedSettings: () => void;
}

export function WorkspaceSettingsTab({
  cafe,
  settings,
  busy,
  navLayout,
  onChangeNavLayout,
  passkeys = [],
  passkeysBusy = false,
  onEnrollPasskey,
  onRemovePasskey,
  managerPins = [],
  auditLogs = [],
  posOpsBusy = false,
  onSaveManagerPin,
  onDeleteManagerPin,
  lalamoveStatus,
  onSaveSettings,
  onRestoreBackup,
  onResetExamples,
  onOpenAdvancedSettings,
}: WorkspaceSettingsTabProps) {
  const hc: HomeContentSettings = { ...DEFAULT_HOME_CONTENT, ...(settings.homeContent ?? {}) };
  const [heroTagline, setHeroTagline] = useState(hc.heroSubtitle);
  const [storeHours, setStoreHours] = useState(hc.footerHours);
  const [receiptFooter, setReceiptFooter] = useState(hc.footerTagline);
  const [shopOpen, setShopOpen] = useState(settings.shopOpen);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState<boolean | null>(null);
  const [localBiometric, setLocalBiometric] = useState<LocalBiometricPreference | null>(null);
  const faviconInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const next: HomeContentSettings = { ...DEFAULT_HOME_CONTENT, ...(settings.homeContent ?? {}) };
    setHeroTagline(next.heroSubtitle);
    setStoreHours(next.footerHours);
    setReceiptFooter(next.footerTagline);
    setShopOpen(settings.shopOpen);
  }, [settings]);

  useEffect(() => {
    let active = true;
    setLocalBiometric(loadLocalBiometricPreference());
    void isPlatformBiometricAvailable().then((ok) => {
      if (active) setBiometricSupported(ok);
    });
    return () => {
      active = false;
    };
  }, [passkeys]);

  async function handleEnrollClick() {
    if (!onEnrollPasskey) return;
    const ok = await onEnrollPasskey();
    if (ok) {
      setLocalBiometric(loadLocalBiometricPreference());
    }
  }

  function handleToggleAutoLogin(checked: boolean) {
    const updated = setLocalBiometricAutoLogin(checked);
    setLocalBiometric(updated);
    toast.success(
      checked
        ? "Mobile fingerprint auto-login enabled on this device."
        : "Mobile fingerprint auto-login turned off.",
    );
  }

  async function handleFaviconUpload(e: ChangeEvent<HTMLInputElement>) {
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

  async function handleFaviconReset() {
    try {
      await onSaveSettings({ faviconDataUrl: null });
      applyDocumentFavicon(resolveEffectiveFavicon({ logoDataUrl: settings.logoDataUrl }));
      toast.success("Favicon reset.");
    } catch {
      // Handled by caller
    }
  }

  async function handleSave() {
    await onSaveSettings({
      shopOpen,
      homeContent: {
        ...hc,
        heroSubtitle: heroTagline.trim() || DEFAULT_HOME_CONTENT.heroSubtitle,
        footerHours: storeHours.trim() || DEFAULT_HOME_CONTENT.footerHours,
        footerTagline: receiptFooter.trim() || DEFAULT_HOME_CONTENT.footerTagline,
      },
    });
    toast.success("Website & receipt settings saved!");
  }

  const thisDeviceEnrolled = Boolean(
    localBiometric && passkeys.some((p) => p.credentialId === localBiometric.credentialId),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Navigation Layout Switcher Card */}
      <NavLayoutSelectorCard mode={navLayout} onChange={onChangeNavLayout} />

      {/* POS Role Permissions: Manager Override PINs & Permanent Audit Log */}
      {onSaveManagerPin && onDeleteManagerPin ? (
        <PosSecuritySettingsCard
          currency={settings.currency}
          managerPins={managerPins}
          auditLogs={auditLogs}
          busy={busy || posOpsBusy}
          onSaveManagerPin={onSaveManagerPin}
          onDeleteManagerPin={onDeleteManagerPin}
        />
      ) : null}

      {/* Fingerprint & Mobile Biometric Auto-Login Card */}
      {onEnrollPasskey ? (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <Fingerprint className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0B1B3B]">
                  Fingerprint &amp; Mobile Auto-Login
                </h2>
                <p className="text-sm text-[#64748B]">
                  Register your phone&apos;s fingerprint or Face ID to unlock the Admin Console
                  automatically on mobile without typing your passcode.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={passkeysBusy || biometricSupported === false}
              onClick={() => void handleEnrollClick()}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#0057FF] px-4 text-xs font-bold text-white whitespace-nowrap transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              <Fingerprint className="size-4" />
              {passkeysBusy
                ? "Waiting for sensor…"
                : thisDeviceEnrolled
                  ? "Re-register This Device"
                  : "Enable Fingerprint on This Device"}
            </button>
          </div>

          {biometricSupported === false ? (
            <p className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
              This browser or device does not expose a built-in fingerprint/Face ID sensor. Open
              this Admin page directly on your mobile phone (Chrome or Safari) to register
              fingerprint login.
            </p>
          ) : null}

          {thisDeviceEnrolled && localBiometric ? (
            <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="size-4 shrink-0 text-[#0057FF]" />
                <div>
                  <p className="text-sm font-semibold text-[#0B1B3B]">
                    Auto-login with fingerprint on mobile
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Automatically prompt your fingerprint scanner when opening Admin on this phone.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={localBiometric.autoLoginOnMobile}
                onChange={(e) => handleToggleAutoLogin(e.target.checked)}
                className="size-5 shrink-0 rounded border-[#CBD5E1] accent-[#0057FF]"
              />
            </label>
          ) : null}

          {passkeys.length > 0 ? (
            <div className="mt-4 space-y-2 border-t border-[#E2E8F0] pt-4">
              <p className="text-xs font-semibold text-[#64748B]">
                Enrolled Devices ({passkeys.length})
              </p>
              <ul className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                {passkeys.map((pk) => {
                  const isCurrent = localBiometric?.credentialId === pk.credentialId;
                  return (
                    <li
                      key={pk.credentialId}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B1B3B]">
                          {pk.label}
                          {isCurrent ? (
                            <span className="ml-2 text-xs font-semibold text-[#0057FF]">
                              · This device
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          Added {new Date(pk.createdAt).toLocaleDateString()}
                          {pk.lastUsedAt
                            ? ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}`
                            : ""}
                        </p>
                      </div>
                      {onRemovePasskey ? (
                        <button
                          type="button"
                          disabled={passkeysBusy}
                          onClick={() => void onRemovePasskey(pk.credentialId)}
                          aria-label={`Remove ${pk.label}`}
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Online Website & Receipts Card */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center gap-2.5">
          <Globe className="size-5 text-[#0057FF]" />
          <h2 className="text-lg font-bold text-[#0B1B3B]">Online Website &amp; Receipts</h2>
        </div>

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">Website Hero Tagline</label>
            <input
              type="text"
              value={heroTagline}
              onChange={(e) => setHeroTagline(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">
              Store Hours / Pickup Info
            </label>
            <input
              type="text"
              value={storeHours}
              onChange={(e) => setStoreHours(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Receipt className="size-3.5 text-[#64748B]" />
              Receipt Footer Message
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              placeholder="Thank you for brewing your day with Roxpresso!"
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
            <p className="text-[11px] text-[#64748B]">
              Displayed at the bottom of every customer digital receipt on POS and online orders.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-3 pt-1">
            <input
              type="checkbox"
              checked={shopOpen}
              onChange={(e) => setShopOpen(e.target.checked)}
              className="size-5 rounded border-[#CBD5E1] accent-[#0057FF]"
            />
            <span className="text-sm font-semibold text-[#0B1B3B]">
              Accept online pickup orders on customer website
            </span>
          </label>

          {/* Browser Tab Favicon */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-[#0B1B3B]">Browser Tab Favicon</p>
                <p className="text-[11px] text-[#64748B]">
                  Upload a square PNG, ICO, or SVG icon for browser tabs &amp; bookmarks. Uses your
                  Cafe logo automatically if left unset.
                </p>
              </div>
              {settings.faviconDataUrl ? (
                <button
                  type="button"
                  disabled={busy || uploadingFavicon}
                  onClick={() => void handleFaviconReset()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#64748B] hover:text-destructive"
                >
                  <X className="size-3.5" />
                  Reset
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <img
                  src={resolveEffectiveFavicon(settings)}
                  alt="Current site favicon"
                  className="size-5 rounded object-contain"
                />
                <span className="max-w-[160px] truncate text-xs font-semibold text-[#0B1B3B]">
                  {settings.cafeName || "Roxpresso"}
                </span>
              </div>
              <input
                ref={faviconInputRef}
                type="file"
                accept="image/*,.ico"
                onChange={(e) => void handleFaviconUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy || uploadingFavicon}
                onClick={() => faviconInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 text-xs font-bold text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
              >
                <ImagePlus className="size-4" />
                {uploadingFavicon
                  ? "Uploading…"
                  : settings.faviconDataUrl
                    ? "Change Favicon"
                    : "Upload Favicon"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
          className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          Save Settings
        </button>
      </div>

      {/* Multi-Payment Methods & Digital Banks Manager */}
      <PaymentMethodsManager settings={settings} busy={busy} onSaveSettings={onSaveSettings} />

      {/* Delivery Partner (Lalamove) Configuration Card */}
      <DeliveryPartnerCard
        settings={settings}
        busy={busy}
        lalamoveApiStatus={lalamoveStatus}
        onSaveSettings={onSaveSettings}
      />

      {/* Brand, GCash, Theme & Admin Security Card */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Shield className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0B1B3B]">
                Brand Logo, GCash, Theme &amp; Admin Passcode
              </h2>
              <p className="text-sm text-[#64748B]">
                Configure your cafe name, custom logo, GCash QR &amp; number, brand color palette,
                and admin passcode.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdvancedSettings}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#0057FF] px-5 text-sm font-bold text-white whitespace-nowrap hover:opacity-95"
          >
            <Settings className="size-4" />
            Manage Store &amp; Security
          </button>
        </div>
      </section>

      {/* Data Backup & One-Click Export Card */}
      {cafe ? <DataBackupCard cafe={cafe} onRestoreBackup={onRestoreBackup} /> : null}

      {/* Sample Store Data Card */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-start gap-2.5">
          <Database className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0B1B3B]">Sample Store Data</h2>
            <p className="text-sm text-[#64748B]">
              Restore default Roxpresso coffee menu, ingredients, recipes, and sample sales records.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onResetExamples}
          className="mt-5 h-11 w-full rounded-xl border border-[#E2E8F0] bg-white text-sm font-bold text-[#0B1B3B] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50"
        >
          Restore Sample Data
        </button>
      </section>
    </div>
  );
}
