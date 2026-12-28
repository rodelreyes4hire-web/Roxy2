import { Link } from "@tanstack/react-router";
import { Check, Clock, CreditCard, ExternalLink, MapPin } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  resolveFooterConfig,
  sanitizeHttpUrl,
  type FooterConfig,
  type FooterLinkItem,
  type HomeContentSettings,
  type PaymentMethodConfig,
} from "@/lib/shop";

interface StorefrontFooterProps {
  cafeName: string;
  homeContent: HomeContentSettings;
  paymentMethods: PaymentMethodConfig[];
  reviewRewardsEnabled: boolean;
  directionsHref: string;
  customizing?: boolean;
  onPatchHome?: (patch: Partial<HomeContentSettings>) => void;
  onFocusFooterField?: (fieldId: string) => void;
  onOpenOrders?: () => void;
  onJumpToSection?: (sectionId: string) => void;
  /** Preview mode inside staff settings (disables page navigation side-effects). */
  previewOnly?: boolean;
}

const NEWSLETTER_STORAGE_KEY = "roxpresso_club_subscribers_v1";

function paymentTileStyle(method: PaymentMethodConfig): {
  bg: string;
  fg: string;
  short: string;
} {
  const id = method.id.toLowerCase();
  if (id === "gcash") return { bg: "#007DFE", fg: "#FFFFFF", short: "GCash" };
  if (id === "maya") return { bg: "#00B14F", fg: "#FFFFFF", short: "Maya" };
  if (id === "maribank") return { bg: "#EA580C", fg: "#FFFFFF", short: "MariBank" };
  if (id === "gotyme") return { bg: "#0EA5E9", fg: "#FFFFFF", short: "GoTyme" };
  if (id === "cash") return { bg: "#FFD400", fg: "#0B1B3B", short: "CASH" };
  if (id === "card") return { bg: "#1E293B", fg: "#FFFFFF", short: "CARD" };
  return {
    bg: method.accentColor || "#FFFFFF",
    fg: "#0B1B3B",
    short: method.name.slice(0, 10),
  };
}

function WordmarkOrnaments({ color, flip = false }: { color: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 110 120"
      aria-hidden="true"
      className={`h-[clamp(3.2rem,9.5vw,7.4rem)] w-auto shrink-0 select-none ${flip ? "-scale-x-100" : ""}`}
    >
      <circle cx="24" cy="24" r="14" fill={color} />
      <circle cx="80" cy="28" r="22" fill={color} />
      <circle cx="48" cy="82" r="34" fill={color} />
      <path
        d="M32 76 C33 64 42 58 50 58"
        stroke="rgba(0,0,0,0.22)"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function StorefrontFooter({
  cafeName,
  homeContent,
  paymentMethods,
  reviewRewardsEnabled,
  directionsHref,
  customizing = false,
  onFocusFooterField,
  onOpenOrders,
  onJumpToSection,
  previewOnly = false,
}: StorefrontFooterProps) {
  const fc: FooterConfig = resolveFooterConfig(homeContent);
  const [email, setEmail] = useState("");
  const [subscribedEmail, setSubscribedEmail] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);

  const enabledPayments = paymentMethods.filter((m) => m.enabledOnline || m.enabledPos);
  const year = new Date().getFullYear();
  const displayWordmark = (fc.wordmarkText || cafeName || "Roxpresso").trim();
  const displayCopyright = (fc.copyrightText || `© ${year} ${cafeName}`).trim();

  function handleNewsletterSubmit(e: FormEvent) {
    e.preventDefault();
    if (previewOnly) {
      toast.success("Newsletter preview submitted!");
      return;
    }
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast.error("Enter a valid email address.");
      return;
    }
    try {
      const raw = window.localStorage.getItem(NEWSLETTER_STORAGE_KEY);
      const existing = raw ? (JSON.parse(raw) as string[]) : [];
      if (!existing.includes(trimmed)) {
        window.localStorage.setItem(
          NEWSLETTER_STORAGE_KEY,
          JSON.stringify([...existing, trimmed].slice(-200)),
        );
      }
    } catch {
      // Ignore storage errors
    }
    setSubscribedEmail(trimmed);
    setEmail("");
    toast.success(`You're in! Updates will go to ${trimmed}.`);
  }

  function renderFooterLink(link: FooterLinkItem) {
    const label = link.label.trim();
    if (!label) return null;
    const href = link.href.trim();
    const linkClass =
      "inline-block text-sm leading-snug underline decoration-current/60 underline-offset-4 transition-opacity duration-150 hover:opacity-100 opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2";

    if (previewOnly) {
      return (
        <span key={link.id} className={`${linkClass} cursor-default`}>
          {label}
        </span>
      );
    }

    if (href === "#orders") {
      return (
        <button
          key={link.id}
          type="button"
          onClick={() => onOpenOrders?.()}
          className={`${linkClass} text-left`}
        >
          {label}
        </button>
      );
    }

    if (href === "#directions") {
      return (
        <a
          key={link.id}
          href={directionsHref}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {label}
        </a>
      );
    }

    if (href === "/reviews" || href === "/staff" || href === "/") {
      return (
        <Link key={link.id} to={href} className={linkClass}>
          {label}
        </Link>
      );
    }

    if (href.startsWith("#")) {
      const targetId = href.slice(1);
      return (
        <a
          key={link.id}
          href={href}
          onClick={(e) => {
            if (onJumpToSection) {
              e.preventDefault();
              onJumpToSection(targetId);
            }
          }}
          className={linkClass}
        >
          {label}
        </a>
      );
    }

    const safeExternal = sanitizeHttpUrl(href);
    if (safeExternal) {
      return (
        <a
          key={link.id}
          href={safeExternal}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {label}
        </a>
      );
    }

    return (
      <a
        key={link.id}
        href="#menu"
        onClick={(e) => {
          if (onJumpToSection) {
            e.preventDefault();
            onJumpToSection("menu");
          }
        }}
        className={linkClass}
      >
        {label}
      </a>
    );
  }

  // Disabled minimal utility footer
  if (!homeContent.footerEnabled) {
    return (
      <footer className="mt-12 border-t border-border/60 py-5">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 text-xs text-muted-foreground sm:px-6">
          <span>{cafeName}</span>
          <div className="flex items-center gap-4">
            {reviewRewardsEnabled && !previewOnly ? (
              <Link
                to="/reviews"
                className="font-semibold text-muted-foreground/90 underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                Reviews &amp; Rewards
              </Link>
            ) : null}
            {!previewOnly ? (
              <Link
                to="/staff"
                className="font-semibold text-muted-foreground/90 underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                Admin
              </Link>
            ) : null}
          </div>
        </div>
      </footer>
    );
  }

  // Optional Classic minimal footer style
  if (fc.style === "classic") {
    return (
      <footer className="mt-14 border-t border-border bg-card">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="font-display text-lg font-extrabold tracking-tight text-foreground">
                {cafeName}
              </p>
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                {homeContent.footerTagline}
              </p>
            </div>
            <div className="space-y-2.5 text-sm text-muted-foreground">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 size-4 shrink-0 text-[#0052FF]" aria-hidden />
                <span>{homeContent.footerHours}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CreditCard className="mt-0.5 size-4 shrink-0 text-[#0052FF]" aria-hidden />
                <span>
                  {enabledPayments.length > 0
                    ? `${enabledPayments.map((m) => m.name).join(" · ")} accepted`
                    : "Cash & GCash accepted"}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-[#0052FF]" aria-hidden />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{homeContent.footerLocation}</span>
                  {!previewOnly ? (
                    <a
                      href={directionsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0052FF] underline-offset-2 hover:underline"
                    >
                      <span>Directions</span>
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-4 text-xs text-muted-foreground">
            <span>{displayCopyright}</span>
            <div className="flex items-center gap-4">
              {reviewRewardsEnabled && !previewOnly ? (
                <Link
                  to="/reviews"
                  className="font-semibold text-muted-foreground/90 underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Reviews &amp; Rewards
                </Link>
              ) : null}
              {!previewOnly ? (
                <Link
                  to="/staff"
                  className="font-semibold text-muted-foreground/90 underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  Admin
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </footer>
    );
  }

  // Editorial Statement Footer (Dots-inspired bold customizable footer)
  const visibleColumns = fc.columns.filter((col) => col.title.trim() || col.links.length > 0);
  const safePolicyUrl = fc.bottomLinkUrl.trim() ? sanitizeHttpUrl(fc.bottomLinkUrl.trim()) : null;

  return (
    <>
      <footer
        className={`${previewOnly ? "rounded-2xl" : "mt-16"} w-full overflow-hidden`}
        style={{
          backgroundColor: fc.bgColor,
          color: fc.textColor,
        }}
      >
        <div
          className={`mx-auto max-w-7xl ${
            previewOnly ? "px-5 py-7 sm:px-7" : "px-5 py-10 sm:px-8 sm:py-12 lg:py-14"
          }`}
        >
          {/* Customizer quick-focus hint when editing live */}
          {customizing ? (
            <div className="mb-5 flex items-center justify-between rounded-xl border border-white/20 bg-black/20 px-3.5 py-2 text-xs">
              <span className="font-medium opacity-90">
                Statement Footer · Live editable in the Customizer panel
              </span>
              <button
                type="button"
                onClick={() => onFocusFooterField?.("footerConfig")}
                className="rounded-md bg-white/15 px-2.5 py-1 font-semibold transition-colors hover:bg-white/25"
              >
                Customize Footer
              </button>
            </div>
          ) : null}

          {/* 1. Top Newsletter / Club Row */}
          {fc.newsletterEnabled ? (
            <div className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:pb-10">
              <div className="max-w-xl space-y-1.5">
                <h2
                  onClick={customizing ? () => onFocusFooterField?.("footerNewsletter") : undefined}
                  className={`font-display text-3xl font-black leading-[1.05] tracking-tight text-balance sm:text-4xl ${
                    customizing
                      ? "cursor-pointer rounded-md hover:outline hover:outline-white/40"
                      : ""
                  }`}
                >
                  {fc.newsletterHeading || "Stay in the brew."}
                </h2>
                {fc.newsletterSubtitle ? (
                  <p className="text-sm leading-relaxed opacity-85 sm:text-[15px]">
                    {fc.newsletterSubtitle}
                  </p>
                ) : null}
              </div>

              <form
                onSubmit={handleNewsletterSubmit}
                className="w-full max-w-lg shrink-0"
                noValidate
              >
                {subscribedEmail ? (
                  <div
                    className="flex items-center justify-between gap-3 rounded-full px-5 py-3 text-sm font-semibold"
                    style={{
                      backgroundColor: "rgba(255,255,255,0.12)",
                      color: fc.textColor,
                    }}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Check className="size-4 shrink-0" style={{ color: fc.accentColor }} />
                      <span className="truncate">Joined with {subscribedEmail}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSubscribedEmail(null)}
                      className="shrink-0 text-xs underline underline-offset-2 opacity-80 hover:opacity-100"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center rounded-full bg-white p-1.5 shadow-sm ring-1 ring-black/5 focus-within:ring-2 focus-within:ring-white/70">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={fc.newsletterPlaceholder || "Enter your email"}
                      aria-label={fc.newsletterPlaceholder || "Enter your email"}
                      className="min-w-0 flex-1 bg-transparent px-4 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="shrink-0 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold tracking-tight transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
                      style={{
                        backgroundColor: fc.accentColor,
                        color: fc.accentTextColor,
                      }}
                    >
                      {fc.newsletterButtonText || "Join the club →"}
                    </button>
                  </div>
                )}
              </form>
            </div>
          ) : null}

          {/* Hairline Divider */}
          <div className="h-px w-full" style={{ backgroundColor: "currentColor", opacity: 0.16 }} />

          {/* 2. Multi-Column Navigation & Payments Grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 py-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10 lg:py-10">
            {visibleColumns.map((col) => (
              <div key={col.id} className="space-y-3">
                <h3 className="font-display text-base font-extrabold tracking-tight sm:text-lg">
                  {col.title}
                </h3>
                <ul className="space-y-2.5">
                  {col.links.map((link) => (
                    <li key={link.id}>{renderFooterLink(link)}</li>
                  ))}
                </ul>
              </div>
            ))}

            {fc.showPayments ? (
              <div className="space-y-3">
                <h3 className="font-display text-base font-extrabold tracking-tight sm:text-lg">
                  {fc.paymentsHeading || "Payments"}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {(enabledPayments.length > 0
                    ? enabledPayments
                    : [
                        {
                          id: "gcash",
                          name: "GCash",
                          kind: "ewallet" as const,
                          enabledOnline: true,
                          enabledPos: true,
                        },
                        {
                          id: "cash",
                          name: "Cash",
                          kind: "cash" as const,
                          enabledOnline: true,
                          enabledPos: true,
                        },
                      ]
                  ).map((method) => {
                    const tile = paymentTileStyle(method);
                    return (
                      <span
                        key={method.id}
                        className="inline-flex h-7 min-w-[46px] items-center justify-center rounded-[5px] px-2 text-[11px] font-extrabold tracking-tight shadow-xs"
                        style={{
                          backgroundColor: tile.bg,
                          color: tile.fg,
                        }}
                      >
                        {tile.short}
                      </span>
                    );
                  })}
                </div>
                {homeContent.footerHours || homeContent.footerLocation ? (
                  <div className="space-y-1 pt-2 text-xs leading-relaxed opacity-75">
                    {homeContent.footerHours ? <p>{homeContent.footerHours}</p> : null}
                    {homeContent.footerLocation ? <p>{homeContent.footerLocation}</p> : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* 3. Monumental Statement Brand Wordmark */}
          {fc.showWordmark ? (
            <div
              onClick={customizing ? () => onFocusFooterField?.("footerWordmark") : undefined}
              className={`flex items-center justify-center gap-3 py-4 sm:gap-6 sm:py-6 lg:py-8 ${
                customizing ? "cursor-pointer rounded-xl hover:outline hover:outline-white/30" : ""
              }`}
            >
              {fc.showWordmarkOrnaments ? <WordmarkOrnaments color={fc.accentColor} /> : null}
              <p
                className="min-w-0 truncate text-center font-display font-black leading-[0.88] tracking-[-0.04em] select-none"
                style={{
                  color: fc.accentColor,
                  fontSize: previewOnly
                    ? "clamp(2.4rem, 6vw, 4.5rem)"
                    : "clamp(3rem, 11.5vw, 9.25rem)",
                }}
              >
                {displayWordmark}
              </p>
              {fc.showWordmarkOrnaments ? <WordmarkOrnaments color={fc.accentColor} flip /> : null}
            </div>
          ) : null}

          {/* Bottom Hairline Divider & Legal Row */}
          <div
            className="mt-4 h-px w-full"
            style={{ backgroundColor: "currentColor", opacity: 0.16 }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 pt-5 text-xs opacity-80">
            <span>{displayCopyright}</span>
            <div className="flex flex-wrap items-center gap-4">
              {fc.bottomLinkLabel.trim() ? (
                safePolicyUrl && !previewOnly ? (
                  <a
                    href={safePolicyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline-offset-4 transition-opacity hover:underline hover:opacity-100"
                  >
                    {fc.bottomLinkLabel}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => !previewOnly && setPolicyOpen(true)}
                    className="underline-offset-4 transition-opacity hover:underline hover:opacity-100"
                  >
                    {fc.bottomLinkLabel}
                  </button>
                )
              ) : null}
              {reviewRewardsEnabled && !previewOnly ? (
                <Link
                  to="/reviews"
                  className="underline-offset-4 transition-opacity hover:underline hover:opacity-100"
                >
                  Reviews &amp; Rewards
                </Link>
              ) : null}
              {!previewOnly ? (
                <Link
                  to="/staff"
                  className="underline-offset-4 transition-opacity hover:underline hover:opacity-100"
                >
                  Admin
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </footer>

      {/* Clean Store Policy Modal when no external policy URL is configured */}
      {!previewOnly ? (
        <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {cafeName} · {fc.bottomLinkLabel || "Privacy & Store Policy"}
              </DialogTitle>
              <DialogDescription>
                How we handle your order details, pickup info, and loyalty rewards.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                We only use your name, phone number, or email to prepare your counter pickup order,
                verify GCash/e-wallet payments, and track your loyalty stamps or points.
              </p>
              {homeContent.footerHours ? (
                <p>
                  <strong className="text-foreground">Pickup Hours:</strong>{" "}
                  {homeContent.footerHours}
                </p>
              ) : null}
              {homeContent.footerLocation ? (
                <p>
                  <strong className="text-foreground">Location:</strong>{" "}
                  {homeContent.footerLocation}
                </p>
              ) : null}
              <p>We never sell or share customer contact information with third parties.</p>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
