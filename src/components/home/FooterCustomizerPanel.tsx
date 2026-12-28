import { Plus, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_FOOTER_CONFIG,
  FOOTER_THEME_PRESETS,
  resolveFooterConfig,
  type FooterConfig,
  type FooterLinkColumn,
  type HomeContentSettings,
} from "@/lib/shop";

interface FooterCustomizerPanelProps {
  homeContent: HomeContentSettings;
  onPatchHome: (patch: Partial<HomeContentSettings>) => void;
  focusedField?: string | null;
}

const LINK_DESTINATION_PRESETS: Array<{ label: string; href: string }> = [
  { label: "Menu section (#menu)", href: "#menu" },
  { label: "Featured banner (#featured)", href: "#featured" },
  { label: "Rewards section (#rewards)", href: "#rewards" },
  { label: "My orders drawer (#orders)", href: "#orders" },
  { label: "Directions map (#directions)", href: "#directions" },
  { label: "Reviews & Perks (/reviews)", href: "/reviews" },
  { label: "Staff portal (/staff)", href: "/staff" },
];

export function FooterCustomizerPanel({
  homeContent,
  onPatchHome,
  focusedField,
}: FooterCustomizerPanelProps) {
  const fc = resolveFooterConfig(homeContent);

  function patchFooter(patch: Partial<FooterConfig>) {
    onPatchHome({
      footerConfig: {
        ...fc,
        ...patch,
      },
    });
  }

  function updateColumn(colId: string, updater: (col: FooterLinkColumn) => FooterLinkColumn) {
    patchFooter({
      columns: fc.columns.map((c) => (c.id === colId ? updater(c) : c)),
    });
  }

  function addLinkToColumn(colId: string) {
    updateColumn(colId, (col) => ({
      ...col,
      links: [
        ...col.links,
        {
          id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          label: "New link",
          href: "#menu",
        },
      ],
    }));
  }

  function removeLinkFromColumn(colId: string, linkId: string) {
    updateColumn(colId, (col) => ({
      ...col,
      links: col.links.filter((l) => l.id !== linkId),
    }));
  }

  return (
    <div className="space-y-4">
      {/* Enable toggle + Style Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-foreground">Storefront Footer</p>
          <p className="text-[11px] text-muted-foreground">
            Show customizable statement footer at the bottom of your website
          </p>
        </div>
        <Switch
          checked={homeContent.footerEnabled}
          onCheckedChange={(checked) => onPatchHome({ footerEnabled: checked })}
          aria-label="Show storefront footer"
        />
      </div>

      {homeContent.footerEnabled ? (
        <div className="space-y-4">
          {/* Style variant */}
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/60 p-1">
            {(
              [
                { id: "statement", label: "Statement Banner" },
                { id: "classic", label: "Minimal Classic" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchFooter({ style: opt.id })}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  fc.style === opt.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {fc.style === "statement" ? (
            <>
              {/* Color Themes */}
              <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Color Theme</Label>
                  <button
                    type="button"
                    onClick={() =>
                      patchFooter({
                        ...DEFAULT_FOOTER_CONFIG,
                        columns: DEFAULT_FOOTER_CONFIG.columns.map((c) => ({
                          ...c,
                          links: c.links.map((l) => ({ ...l })),
                        })),
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="size-3" />
                    Reset defaults
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {FOOTER_THEME_PRESETS.map((preset) => {
                    const active =
                      fc.bgColor.toLowerCase() === preset.bgColor.toLowerCase() &&
                      fc.accentColor.toLowerCase() === preset.accentColor.toLowerCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          patchFooter({
                            bgColor: preset.bgColor,
                            textColor: preset.textColor,
                            accentColor: preset.accentColor,
                            accentTextColor: preset.accentTextColor,
                          })
                        }
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                          active
                            ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary"
                            : "border-border bg-background text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <span
                          className="flex size-5 shrink-0 items-center justify-center rounded-md border border-black/15"
                          style={{ backgroundColor: preset.bgColor }}
                        >
                          <span
                            className="size-2.5 rounded-full"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </span>
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Hex Pickers */}
                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
                  {(
                    [
                      { key: "bgColor", label: "Background" },
                      { key: "textColor", label: "Text" },
                      { key: "accentColor", label: "Accent / Logo" },
                      { key: "accentTextColor", label: "Button Text" },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground"
                    >
                      <span>{item.label}</span>
                      <div className="flex items-center gap-1.5 rounded-md border border-border bg-background px-1.5 py-1">
                        <input
                          type="color"
                          value={fc[item.key]}
                          onChange={(e) => patchFooter({ [item.key]: e.target.value })}
                          className="size-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                        <span className="truncate font-mono text-[10px] uppercase text-foreground">
                          {fc[item.key]}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Newsletter Bar */}
              <div
                className={`space-y-2.5 rounded-xl border border-border bg-card p-3 ${
                  focusedField === "footerNewsletter" ? "ring-2 ring-primary" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-foreground">Newsletter / Club Signup</p>
                    <p className="text-[11px] text-muted-foreground">
                      Top headline and email signup bar
                    </p>
                  </div>
                  <Switch
                    checked={fc.newsletterEnabled}
                    onCheckedChange={(checked) => patchFooter({ newsletterEnabled: checked })}
                    aria-label="Show newsletter signup"
                  />
                </div>
                {fc.newsletterEnabled ? (
                  <div className="grid gap-2">
                    <div className="grid gap-1">
                      <Label className="text-[11px]">Headline</Label>
                      <Input
                        value={fc.newsletterHeading}
                        onChange={(e) => patchFooter({ newsletterHeading: e.target.value })}
                        placeholder="Stay in the brew."
                        maxLength={100}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label className="text-[11px]">Subtitle</Label>
                      <Input
                        value={fc.newsletterSubtitle}
                        onChange={(e) => patchFooter({ newsletterSubtitle: e.target.value })}
                        placeholder="New drinks, seasonal flavors, and perks..."
                        maxLength={220}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="grid gap-1">
                        <Label className="text-[11px]">Input Placeholder</Label>
                        <Input
                          value={fc.newsletterPlaceholder}
                          onChange={(e) => patchFooter({ newsletterPlaceholder: e.target.value })}
                          placeholder="Enter your email"
                          maxLength={60}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label className="text-[11px]">Button Label</Label>
                        <Input
                          value={fc.newsletterButtonText}
                          onChange={(e) => patchFooter({ newsletterButtonText: e.target.value })}
                          placeholder="Join the club →"
                          maxLength={40}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Navigation Link Columns */}
              <div className="space-y-2.5 rounded-xl border border-border bg-card p-3">
                <p className="text-xs font-bold text-foreground">Navigation Columns</p>
                <div className="space-y-3">
                  {fc.columns.map((col, idx) => (
                    <div
                      key={col.id}
                      className="space-y-2 rounded-lg border border-border/80 bg-muted/25 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Input
                          value={col.title}
                          onChange={(e) =>
                            updateColumn(col.id, (c) => ({ ...c, title: e.target.value }))
                          }
                          placeholder={`Column ${idx + 1} heading`}
                          maxLength={40}
                          className="h-8 text-xs font-semibold"
                        />
                        {col.links.length < 6 ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 shrink-0 px-2 text-[11px]"
                            onClick={() => addLinkToColumn(col.id)}
                          >
                            <Plus className="mr-1 size-3" />
                            Link
                          </Button>
                        ) : null}
                      </div>

                      <div className="space-y-1.5">
                        {col.links.map((link) => (
                          <div key={link.id} className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
                            <Input
                              value={link.label}
                              onChange={(e) =>
                                updateColumn(col.id, (c) => ({
                                  ...c,
                                  links: c.links.map((l) =>
                                    l.id === link.id ? { ...l, label: e.target.value } : l,
                                  ),
                                }))
                              }
                              placeholder="Link text"
                              maxLength={60}
                              className="h-7 text-xs"
                            />
                            <Input
                              value={link.href}
                              onChange={(e) =>
                                updateColumn(col.id, (c) => ({
                                  ...c,
                                  links: c.links.map((l) =>
                                    l.id === link.id ? { ...l, href: e.target.value } : l,
                                  ),
                                }))
                              }
                              list={`footer-dest-${col.id}-${link.id}`}
                              placeholder="#menu, /reviews, or https://..."
                              maxLength={300}
                              className="h-7 font-mono text-[11px]"
                            />
                            <datalist id={`footer-dest-${col.id}-${link.id}`}>
                              {LINK_DESTINATION_PRESETS.map((opt) => (
                                <option key={opt.href} value={opt.href}>
                                  {opt.label}
                                </option>
                              ))}
                            </datalist>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-destructive"
                              onClick={() => removeLinkFromColumn(col.id, link.id)}
                              aria-label={`Remove ${link.label}`}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payments & Monumental Wordmark */}
              <div
                className={`space-y-3 rounded-xl border border-border bg-card p-3 ${
                  focusedField === "footerWordmark" ? "ring-2 ring-primary" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-foreground">Payments Column</p>
                    <p className="text-[11px] text-muted-foreground">
                      Shows badges for your active payment methods
                    </p>
                  </div>
                  <Switch
                    checked={fc.showPayments}
                    onCheckedChange={(checked) => patchFooter({ showPayments: checked })}
                    aria-label="Show payment badges"
                  />
                </div>
                {fc.showPayments ? (
                  <Input
                    value={fc.paymentsHeading}
                    onChange={(e) => patchFooter({ paymentsHeading: e.target.value })}
                    placeholder="Payments"
                    maxLength={40}
                    className="h-8 text-xs"
                  />
                ) : null}

                <div className="border-t border-border/70 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-foreground">Giant Brand Wordmark</p>
                      <p className="text-[11px] text-muted-foreground">
                        Oversized display title across the footer
                      </p>
                    </div>
                    <Switch
                      checked={fc.showWordmark}
                      onCheckedChange={(checked) => patchFooter({ showWordmark: checked })}
                      aria-label="Show giant brand wordmark"
                    />
                  </div>
                  {fc.showWordmark ? (
                    <div className="mt-2 space-y-2">
                      <Input
                        value={fc.wordmarkText}
                        onChange={(e) => patchFooter({ wordmarkText: e.target.value })}
                        placeholder="Leave blank to use your cafe name"
                        maxLength={40}
                        className="h-8 text-xs"
                      />
                      <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          Show decorative flanking bubble marks
                        </span>
                        <Switch
                          checked={fc.showWordmarkOrnaments}
                          onCheckedChange={(checked) =>
                            patchFooter({ showWordmarkOrnaments: checked })
                          }
                          aria-label="Show flanking marks"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {/* Store Details & Bottom Bar */}
          <div className="grid gap-2.5 rounded-xl border border-border bg-card p-3">
            <p className="text-xs font-bold text-foreground">Hours, Location &amp; Legal</p>
            <div className="grid gap-1">
              <Label htmlFor="hc-footer-hours" className="text-[11px]">
                Opening hours
              </Label>
              <Input
                id="hc-footer-hours"
                value={homeContent.footerHours}
                onChange={(e) => onPatchHome({ footerHours: e.target.value })}
                className={`h-8 text-xs ${focusedField === "footerHours" ? "ring-2 ring-primary" : ""}`}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="hc-footer-loc" className="text-[11px]">
                Address / pickup note
              </Label>
              <Input
                id="hc-footer-loc"
                value={homeContent.footerLocation}
                onChange={(e) => onPatchHome({ footerLocation: e.target.value })}
                className={`h-8 text-xs ${focusedField === "footerLocation" ? "ring-2 ring-primary" : ""}`}
              />
            </div>
            {fc.style === "classic" ? (
              <div className="grid gap-1">
                <Label htmlFor="hc-footer-tag" className="text-[11px]">
                  Footer tagline
                </Label>
                <Input
                  id="hc-footer-tag"
                  value={homeContent.footerTagline}
                  onChange={(e) => onPatchHome({ footerTagline: e.target.value })}
                  className={`h-8 text-xs ${focusedField === "footerTagline" ? "ring-2 ring-primary" : ""}`}
                />
              </div>
            ) : (
              <>
                <div className="grid gap-1">
                  <Label className="text-[11px]">Copyright text (optional)</Label>
                  <Input
                    value={fc.copyrightText}
                    onChange={(e) => patchFooter({ copyrightText: e.target.value })}
                    placeholder="Defaults to © 2026 Your Cafe"
                    maxLength={100}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1">
                    <Label className="text-[11px]">Bottom policy label</Label>
                    <Input
                      value={fc.bottomLinkLabel}
                      onChange={(e) => patchFooter({ bottomLinkLabel: e.target.value })}
                      placeholder="Privacy policy"
                      maxLength={50}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-[11px]">Policy URL (optional)</Label>
                    <Input
                      value={fc.bottomLinkUrl}
                      onChange={(e) => patchFooter({ bottomLinkUrl: e.target.value })}
                      placeholder="Opens modal if blank"
                      maxLength={300}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
