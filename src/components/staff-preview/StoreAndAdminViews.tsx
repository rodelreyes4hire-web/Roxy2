import {
  Check,
  Database,
  ExternalLink,
  Gift,
  Globe,
  History,
  ImagePlus,
  Plus,
  QrCode,
  Receipt,
  Search,
  Shield,
  ShoppingBag,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  peso,
  type PreviewLoyaltyAudit,
  type PreviewLoyaltyMember,
  type PreviewProduct,
} from "@/components/staff-preview/preview-data";
import { Switch } from "@/components/ui/switch";
import { menuImages } from "@/lib/menu-images";

/* -------------------------------------------------------------------------- */
/* 6. VISUAL WEBSITE CUSTOMIZER                                               */
/* -------------------------------------------------------------------------- */
type CustomizerTab = "brand" | "hero" | "promo" | "texts";

const PRESET_HERO_GALLERY = [
  { id: "spanish", label: "Spanish Latte", src: menuImages["spanish-latte"] ?? "" },
  { id: "caramel", label: "Caramel Macchiato", src: menuImages["caramel-macchiato"] ?? "" },
  { id: "matcha", label: "Matcha Craft", src: menuImages["matcha-latte"] ?? "" },
  { id: "ube", label: "Ube Signature", src: menuImages["ube-latte"] ?? "" },
];

export function PreviewWebsiteCustomizerView({ products }: { products: PreviewProduct[] }) {
  const [activeTab, setActiveTab] = useState<CustomizerTab>("hero");
  const [brandName, setBrandName] = useState("ROXPRESSO");
  const [eyebrow, setEyebrow] = useState("ORDER AHEAD · COUNTER PICKUP");
  const [headline, setHeadline] = useState("Roxpresso, ready when you walk in.");
  const [subcopy, setSubcopy] = useState(
    "Pick your drinks and pastries, pay via GCash or at the counter, and skip the morning queue.",
  );
  const [ctaText, setCtaText] = useState("Browse menu");
  const [heroImage, setHeroImage] = useState(PRESET_HERO_GALLERY[0]?.src ?? "");
  const [overlayOpacity, setOverlayOpacity] = useState(65);
  const [promoEnabled, setPromoEnabled] = useState(true);
  const [promoText, setPromoText] = useState("Holiday Treat · Free upsize on 2+ Spanish Lattes");

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5">
        <div>
          <h2 className="text-base font-bold text-[#0B1B3B]">Visual Website Customizer</h2>
          <p className="text-xs text-[#64748B]">Edits update the storefront preview in real time</p>
        </div>
        <div className="flex items-center gap-2.5">
          <a
            href="/"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#0B1B3B] whitespace-nowrap hover:bg-[#F8FAFC]"
          >
            View Live Website
            <ExternalLink className="size-4" />
          </a>
          <button
            type="button"
            onClick={() => toast.success("Storefront design saved & published (preview)")}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0057FF] px-5 text-sm font-bold text-white whitespace-nowrap hover:opacity-95"
          >
            Save &amp; Publish
          </button>
        </div>
      </div>

      {/* Split-Screen Builder (~42% Controls / ~58% Live Preview) */}
      <div className="grid gap-6 lg:grid-cols-[minmax(320px,42%)_minmax(0,58%)]">
        {/* Left: Tabbed Controls */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center gap-4 overflow-x-auto border-b border-[#E2E8F0]">
            {(
              [
                { id: "brand", label: "Logo & Brand" },
                { id: "hero", label: "Hero Banner" },
                { id: "promo", label: "Promo Banner" },
                { id: "texts", label: "Homepage Texts" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`h-10 shrink-0 border-b-2 text-xs font-bold whitespace-nowrap transition-colors ${
                  activeTab === t.id
                    ? "border-[#0057FF] text-[#0057FF]"
                    : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-4">
            {activeTab === "brand" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">Brand Wordmark</label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm font-bold text-[#0B1B3B]"
                  />
                </div>
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                  <ImagePlus className="mx-auto size-6 text-[#0057FF]" />
                  <p className="mt-2 text-xs font-semibold text-[#0B1B3B]">
                    Drag &amp; drop custom logo PNG/SVG
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    Transparent background recommended · Max 2MB
                  </p>
                </div>
              </>
            ) : activeTab === "hero" ? (
              <>
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center">
                  <ImagePlus className="mx-auto size-5 text-[#0057FF]" />
                  <p className="mt-1.5 text-xs font-semibold text-[#0B1B3B]">
                    Upload hero background photo
                  </p>
                  <p className="text-[11px] text-[#64748B]">Or pick from studio presets below</p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#0B1B3B]">Preset Gallery</p>
                  <div className="grid grid-cols-4 gap-2">
                    {PRESET_HERO_GALLERY.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setHeroImage(preset.src)}
                        className={`overflow-hidden rounded-lg border-2 ${
                          heroImage === preset.src ? "border-[#0057FF]" : "border-transparent"
                        }`}
                      >
                        <img
                          src={preset.src}
                          alt={preset.label}
                          className="aspect-square w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-semibold text-[#0B1B3B]">
                      Electric Blue Overlay Contrast
                    </label>
                    <span className="font-mono font-bold text-[#0057FF]">{overlayOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={95}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                    className="w-full accent-[#0057FF]"
                  />
                </div>
              </>
            ) : activeTab === "promo" ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#0B1B3B]">Show Top Promo Strip</p>
                    <p className="text-xs text-[#64748B]">Highlights active deals above the menu</p>
                  </div>
                  <Switch checked={promoEnabled} onCheckedChange={setPromoEnabled} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">Promo Copy</label>
                  <input
                    type="text"
                    value={promoText}
                    onChange={(e) => setPromoText(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">Eyebrow Label</label>
                  <input
                    type="text"
                    value={eyebrow}
                    onChange={(e) => setEyebrow(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">Hero Headline</label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">Subheadline</label>
                  <textarea
                    rows={3}
                    value={subcopy}
                    onChange={(e) => setSubcopy(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8F0] p-3 text-sm text-[#0B1B3B]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0B1B3B]">
                    Primary Button Text
                  </label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right: Real-Time Storefront Preview */}
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#64748B]">
            <span className="font-mono">roxpresso.app</span>
            <span>Live Storefront Preview</span>
          </div>

          <div className="p-4 sm:p-5">
            <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
              {/* Mock Storefront Header */}
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                <span className="text-sm font-extrabold tracking-tight text-[#0057FF]">
                  {brandName || "ROXPRESSO"}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3B]">
                  <ShoppingBag className="size-4 text-[#0057FF]" />
                  Cart (2)
                </span>
              </div>

              {promoEnabled ? (
                <div className="bg-[#FFD400] px-4 py-2 text-center text-xs font-bold text-[#0B1B3B]">
                  {promoText}
                </div>
              ) : null}

              {/* Live Hero Banner */}
              <div className="relative overflow-hidden p-6 text-white">
                {heroImage ? (
                  <img
                    src={heroImage}
                    alt="Hero background"
                    className="absolute inset-0 size-full object-cover"
                  />
                ) : null}
                <div
                  className="absolute inset-0"
                  style={{ backgroundColor: `rgba(0, 87, 255, ${overlayOpacity / 100})` }}
                />
                <div className="relative z-10 space-y-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#FFD400]">
                    {eyebrow}
                  </p>
                  <h3 className="text-2xl font-extrabold leading-tight">{headline}</h3>
                  <p className="text-xs leading-relaxed text-white/90">{subcopy}</p>
                  <span className="mt-2 inline-flex h-10 items-center rounded-full bg-[#FFD400] px-5 text-xs font-extrabold text-[#0B1B3B]">
                    {ctaText} ↓
                  </span>
                </div>
              </div>

              {/* Sample Menu Items */}
              <div className="space-y-2.5 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Coffee</p>
                {products.slice(0, 2).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 rounded-xl border border-[#E2E8F0] p-2.5"
                  >
                    <img src={p.image} alt={p.name} className="size-14 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#0B1B3B]">{p.name}</p>
                      <p className="font-mono text-xs font-bold text-[#0057FF]">{peso(p.price)}</p>
                    </div>
                    <span className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-bold text-[#0B1B3B]">
                      + Add
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7A. REWARDS / LOYALTY DIRECTORY + QR PREVIEW + AUDIT LOG                   */
/* -------------------------------------------------------------------------- */
export function PreviewRewardsView({
  members,
  audits,
  onAddStamp,
  onRedeem,
}: {
  members: PreviewLoyaltyMember[];
  audits: PreviewLoyaltyAudit[];
  onAddStamp: (memberId: string) => void;
  onRedeem: (memberId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(members[0]?.id ?? "");

  const filtered = members.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.phone.includes(q.replace(/\D/g, ""));
  });

  const selected = members.find((m) => m.id === selectedId) ?? members[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_360px]">
        {/* Left: Customer Directory */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by mobile number or name…"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>
            <p className="text-xs text-[#64748B]">
              {members.length} members · {members.filter((m) => m.stamps >= m.stampsGoal).length}{" "}
              ready to redeem
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <ul className="divide-y divide-[#E2E8F0]">
              {filtered.map((m) => {
                const ready = m.stamps >= m.stampsGoal;
                const active = selected?.id === m.id;
                return (
                  <li
                    key={m.id}
                    onClick={() => setSelectedId(m.id)}
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors ${
                      active ? "bg-[#0057FF]/[0.05]" : "hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#0B1B3B]">
                        {m.name} ·{" "}
                        <span className="font-mono text-xs font-medium text-[#64748B]">
                          {m.phone}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        <strong className="font-mono text-[#0B1B3B]">
                          {m.stamps}/{m.stampsGoal} stamps
                        </strong>{" "}
                        · {m.points} pts · {m.visits} visits · Last: {m.lastVisit}
                      </p>
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onAddStamp(m.id)}
                        className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF]"
                      >
                        <Plus className="size-3.5" />
                        Stamp
                      </button>
                      {ready ? (
                        <button
                          type="button"
                          onClick={() => onRedeem(m.id)}
                          className="inline-flex h-10 items-center gap-1 rounded-lg bg-[#FFD400] px-3.5 text-xs font-bold text-[#0B1B3B]"
                        >
                          <Gift className="size-3.5" />
                          Redeem
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Manual Earn / Redeem Audit Log */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
              <History className="size-4 text-[#0057FF]" />
              <h3 className="text-sm font-bold text-[#0B1B3B]">Earn &amp; Redeem Audit Log</h3>
            </div>
            <ul className="divide-y divide-[#E2E8F0]">
              {audits.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0B1B3B]">
                      {a.memberName} · <span className="font-mono text-[#64748B]">{a.phone}</span>
                    </p>
                    <p className="text-[#64748B]">{a.action}</p>
                  </div>
                  <span className="text-[#64748B]">
                    {a.staff} · {a.at}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right: QR Code Loyalty Card Preview */}
        <aside className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:sticky lg:top-6 lg:self-start">
          {selected ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Member Card Preview</h3>
                <QrCode className="size-4 text-[#0057FF]" />
              </div>

              <div className="rounded-xl bg-[#0057FF] p-5 text-white">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-extrabold tracking-widest text-[#FFD400]">
                    ROXPRESSO REWARDS
                  </span>
                  <span className="font-mono text-xs text-white/80">
                    {selected.stamps}/{selected.stampsGoal}
                  </span>
                </div>
                <p className="mt-3 text-lg font-bold">{selected.name}</p>
                <p className="font-mono text-xs text-white/80">{selected.phone}</p>

                <div className="mt-4 grid grid-cols-4 gap-2">
                  {Array.from({ length: selected.stampsGoal }).map((_, idx) => {
                    const filled = idx < selected.stamps;
                    return (
                      <div
                        key={idx}
                        className={`flex h-9 items-center justify-center rounded-lg border text-xs font-bold ${
                          filled
                            ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B]"
                            : "border-white/25 bg-white/10 text-white/60"
                        }`}
                      >
                        {filled ? <Check className="size-4" /> : idx + 1}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Clean QR Code Visual */}
              <div className="flex items-center gap-4 rounded-xl border border-[#E2E8F0] p-4">
                <div className="grid size-20 shrink-0 grid-cols-5 gap-0.5 rounded-lg border border-[#E2E8F0] bg-white p-2">
                  {[1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1].map(
                    (cell, i) => (
                      <span
                        key={i}
                        className={cell ? "rounded-[1px] bg-[#0B1B3B]" : "bg-transparent"}
                      />
                    ),
                  )}
                </div>
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-[#0B1B3B]">Counter Scan Pass</p>
                  <p className="mt-0.5 text-[#64748B]">
                    Staff scans this pass at the POS register to credit stamps or verify free drink
                    redemptions.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7B. SETTINGS — ONLINE WEBSITE & RECEIPTS, STAFF PERMISSIONS, SAMPLE DATA   */
/* -------------------------------------------------------------------------- */
type StaffRole = "Admin" | "Manager" | "Barista";

interface StaffAccount {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  isOwner?: boolean;
}

export function PreviewSettingsView({
  onlineOpen,
  onToggleOnline,
  heroTagline,
  onChangeHeroTagline,
  pickupPrepMins,
  onChangePickupPrepMins,
  receiptFooterMessage,
  onChangeReceiptFooterMessage,
  onRestoreSampleData,
}: {
  onlineOpen: boolean;
  onToggleOnline: (open: boolean) => void;
  heroTagline: string;
  onChangeHeroTagline: (val: string) => void;
  pickupPrepMins: number;
  onChangePickupPrepMins: (mins: number) => void;
  receiptFooterMessage: string;
  onChangeReceiptFooterMessage: (val: string) => void;
  onRestoreSampleData: () => void;
}) {
  const [draftTagline, setDraftTagline] = useState(heroTagline);
  const [draftPrepMins, setDraftPrepMins] = useState(String(pickupPrepMins));
  const [draftFooter, setDraftFooter] = useState(receiptFooterMessage);
  const [draftOnlineOpen, setDraftOnlineOpen] = useState(onlineOpen);

  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([
    {
      id: "owner",
      name: "Rodel Reyes",
      email: "rodel1996reyes@gmail.com",
      role: "Admin",
      isOwner: true,
    },
    {
      id: "st-2",
      name: "Andrea Cruz",
      email: "andrea@roxpresso.ph",
      role: "Manager",
    },
    {
      id: "st-3",
      name: "Jules Navarro",
      email: "jules@roxpresso.ph",
      role: "Barista",
    },
  ]);

  const [addingStaff, setAddingStaff] = useState(false);
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffEmail, setNewStaffEmail] = useState("");
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>("Barista");

  function handleSaveSettings() {
    const mins = Math.max(1, Math.min(120, Math.round(Number(draftPrepMins) || 10)));
    onChangeHeroTagline(
      draftTagline.trim() || "Order ahead and pick up at the counter when it's ready.",
    );
    onChangePickupPrepMins(mins);
    onChangeReceiptFooterMessage(
      draftFooter.trim() || "Thank you for brewing your day with Roxpresso!",
    );
    onToggleOnline(draftOnlineOpen);
    toast.success("Website & receipt settings saved!");
  }

  function handleAddStaff() {
    if (!newStaffName.trim() || !newStaffEmail.trim()) {
      toast.error("Enter staff name and email address");
      return;
    }
    setStaffAccounts((cur) => [
      ...cur,
      {
        id: `st-${Date.now()}`,
        name: newStaffName.trim(),
        email: newStaffEmail.trim(),
        role: newStaffRole,
      },
    ]);
    setNewStaffName("");
    setNewStaffEmail("");
    setNewStaffRole("Barista");
    setAddingStaff(false);
    toast.success("Staff account added (preview)");
  }

  function handleRoleChange(id: string, role: StaffRole) {
    setStaffAccounts((cur) => cur.map((s) => (s.id === id ? { ...s, role } : s)));
    toast.success(`Role updated to ${role}`);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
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
              value={draftTagline}
              onChange={(e) => setDraftTagline(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">
              Estimated Pickup Prep Time (mins)
            </label>
            <input
              type="number"
              min={1}
              max={120}
              value={draftPrepMins}
              onChange={(e) => setDraftPrepMins(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
              <Receipt className="size-3.5 text-[#64748B]" />
              Receipt Footer Message
            </label>
            <input
              type="text"
              value={draftFooter}
              onChange={(e) => setDraftFooter(e.target.value)}
              placeholder="Thank you for brewing your day with Roxpresso!"
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
            <p className="text-[11px] text-[#64748B]">
              Printed at the bottom of every customer digital receipt in POS and online orders.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-3 pt-1">
            <input
              type="checkbox"
              checked={draftOnlineOpen}
              onChange={(e) => setDraftOnlineOpen(e.target.checked)}
              className="size-5 rounded border-[#CBD5E1] accent-[#0057FF]"
            />
            <span className="text-sm font-semibold text-[#0B1B3B]">
              Accept online pickup orders on customer website
            </span>
          </label>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSaveSettings}
          className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95"
        >
          Save Settings
        </button>
      </div>

      {/* Staff Accounts & Permissions Card */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] p-6">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="size-5 text-[#0057FF]" />
              <h2 className="text-lg font-bold text-[#0B1B3B]">Staff Accounts &amp; Permissions</h2>
            </div>
            <p className="text-sm text-[#64748B]">
              Assign Barista (POS &amp; Orders), Manager (Menu, Stock, Costs, Reports), or Admin
              roles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingStaff((v) => !v)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0057FF] px-4 text-sm font-bold text-white whitespace-nowrap hover:opacity-95"
          >
            <Plus className="size-4" />
            Add Staff
          </button>
        </div>

        {addingStaff ? (
          <div className="grid gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:grid-cols-[1fr_1fr_130px_auto]">
            <input
              type="text"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              placeholder="Full name"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B]"
            />
            <input
              type="email"
              value={newStaffEmail}
              onChange={(e) => setNewStaffEmail(e.target.value)}
              placeholder="Email address"
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B]"
            />
            <select
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
              className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#0B1B3B]"
            >
              <option value="Barista">Barista</option>
              <option value="Manager">Manager</option>
              <option value="Admin">Admin</option>
            </select>
            <button
              type="button"
              onClick={handleAddStaff}
              className="h-10 rounded-lg bg-[#0057FF] px-4 text-sm font-bold text-white whitespace-nowrap"
            >
              Invite
            </button>
          </div>
        ) : null}

        <ul className="divide-y divide-[#E2E8F0]">
          {staffAccounts.map((member) => (
            <li
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0B1B3B]">
                  {member.name}{" "}
                  {member.isOwner ? (
                    <span className="font-semibold text-[#0057FF]">(Owner)</span>
                  ) : null}
                </p>
                <p className="font-mono text-xs text-[#64748B]">{member.email}</p>
              </div>
              <select
                value={member.role}
                disabled={member.isOwner}
                onChange={(e) => handleRoleChange(member.id, e.target.value as StaffRole)}
                aria-label={`Role for ${member.name}`}
                className="h-10 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 text-sm font-semibold text-[#0B1B3B] disabled:opacity-75"
              >
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="Barista">Barista</option>
              </select>
            </li>
          ))}
        </ul>
      </section>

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
          onClick={() => {
            onRestoreSampleData();
            toast.success("Sample store data restored!");
          }}
          className="mt-5 h-11 w-full rounded-xl border border-[#E2E8F0] bg-white text-sm font-bold text-[#0B1B3B] transition-colors hover:bg-[#F8FAFC]"
        >
          Restore Sample Data
        </button>
      </section>
    </div>
  );
}
