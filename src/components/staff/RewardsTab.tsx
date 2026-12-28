import {
  Award,
  CheckCircle2,
  Coffee,
  Gift,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import { QrScannerDialog } from "@/components/staff/QrScannerDialog";
import { ReviewRewardsManager } from "@/components/staff/ReviewRewardsManager";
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
import { Switch } from "@/components/ui/switch";
import { buildHistoricalRewardCustomers, needsHistoricalRewardSync } from "@/lib/historical-sales";
import {
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_MAX_REWARD_VALUE,
  isUnlinkedMemberKey,
  isValidPin,
  normalizeLoyaltyKey,
  normalizePhoneDigits,
  phoneGroups,
  rewardsAvailable,
  validatePhilippineMobile,
  type CafeSnapshot,
  type FeaturedBanner,
  type LoyaltyCustomer,
  type LoyaltySettings,
  type ReviewRewardsSettings,
} from "@/lib/shop";

export interface UpdateLoyaltyMemberInput {
  currentKey: string;
  name: string;
  newPhone?: string | null | undefined;
  stamps: number;
  points: number;
  lifetimeVisits: number;
  rewardsRedeemed: number;
}

interface RewardsTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSaveSettings: (patch: {
    loyalty?: LoyaltySettings;
    featuredBanner?: FeaturedBanner;
    reviewRewards?: ReviewRewardsSettings;
  }) => void;
  onModerateReviewClaim?: (input: {
    id: string;
    action: "approve" | "reject" | "delete";
    staffNote?: string | undefined;
  }) => Promise<boolean>;
  onAdjustCustomer: (input: {
    phone?: string | undefined;
    name?: string | undefined;
    stampsDelta?: number | undefined;
    pointsDelta?: number | undefined;
    redeemFree?: boolean | undefined;
    verificationCode?: string | undefined;
  }) => Promise<boolean>;
  onUpdateCustomer?: ((input: UpdateLoyaltyMemberInput) => Promise<boolean>) | undefined;
  onSyncHistoricalRewards?: (() => void) | undefined;
  onResetCustomerPin: (phone: string) => void;
  onDeleteCustomer: (phone: string) => void;
}

type MemberFilter = "all" | "ready";

function parseNonNegativeInt(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

export function RewardsTab({
  cafe,
  busy,
  onSaveSettings,
  onModerateReviewClaim,
  onAdjustCustomer,
  onUpdateCustomer,
  onSyncHistoricalRewards,
  onResetCustomerPin,
  onDeleteCustomer,
}: RewardsTabProps) {
  const initialLoyalty = cafe.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;

  const [loyalty, setLoyalty] = useState<LoyaltySettings>(initialLoyalty);
  const [search, setSearch] = useState("");
  const [memberFilter, setMemberFilter] = useState<MemberFilter>("all");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newInitialCredit, setNewInitialCredit] = useState("");
  const [editingMember, setEditingMember] = useState<LoyaltyCustomer | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editStamps, setEditStamps] = useState("0");
  const [editPoints, setEditPoints] = useState("0");
  const [editVisits, setEditVisits] = useState("0");
  const [editRedeemed, setEditRedeemed] = useState("0");
  const [verifyingMember, setVerifyingMember] = useState<LoyaltyCustomer | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [qrOpen, setQrOpen] = useState(false);

  const customers = cafe.customers ?? [];
  const readyMembersCount = customers.filter((c) => rewardsAvailable(c, loyalty) > 0).length;
  const totalRedeemed = customers.reduce((sum, c) => sum + c.rewardsRedeemed, 0);

  const historicalMembers = buildHistoricalRewardCustomers(loyalty);
  const missingHistoricalCount = historicalMembers.filter((m) => {
    const key = normalizeLoyaltyKey(m.phone);
    const lowerName = m.name.trim().toLowerCase();
    const existing = customers.find(
      (c) => normalizeLoyaltyKey(c.phone) === key || c.name.trim().toLowerCase() === lowerName,
    );
    if (!existing) return true;
    return needsHistoricalRewardSync(existing, m);
  }).length;

  const query = search.trim().toLowerCase();
  const filteredCustomers = customers.filter((c) => {
    if (memberFilter === "ready" && rewardsAvailable(c, loyalty) <= 0) return false;
    if (!query) return true;
    const digits = normalizePhoneDigits(query);
    const hasPhone = !isUnlinkedMemberKey(c.phone);
    return (
      c.name.toLowerCase().includes(query) ||
      (hasPhone && digits.length > 0 && c.phone.includes(digits)) ||
      (!hasPhone && "no mobile yet".includes(query))
    );
  });

  function saveLoyalty() {
    if (!loyalty.rewardLabel.trim()) {
      toast.error("Enter a reward label (for example: Free regular drink).");
      return;
    }
    onSaveSettings({
      loyalty: {
        ...loyalty,
        stampsNeeded: Math.max(1, Math.min(50, Math.round(loyalty.stampsNeeded || 8))),
        pointsPerPeso: Math.max(1, Math.min(1000, Number(loyalty.pointsPerPeso || 10))),
        pointsToRedeem: Math.max(1, Math.min(10_000, Math.round(loyalty.pointsToRedeem || 100))),
        rewardLabel: loyalty.rewardLabel.trim(),
        maxRewardValue: Math.max(
          1,
          Math.min(50_000, Math.round(loyalty.maxRewardValue ?? DEFAULT_MAX_REWARD_VALUE)),
        ),
        requireVerification: loyalty.requireVerification !== false,
      },
    });
    toast.success("Rewards rules saved.");
  }

  async function addCustomer() {
    const cleanName = newName.trim();
    if (!cleanName) {
      toast.error("Enter a customer name.");
      return;
    }

    let normalizedPhone: string | undefined;
    if (newPhone.trim()) {
      const phoneCheck = validatePhilippineMobile(newPhone);
      if (!phoneCheck.ok) {
        toast.error(phoneCheck.message);
        return;
      }
      normalizedPhone = phoneCheck.normalized;
    }

    const defaultCredit = loyalty.mode === "stamps" ? 1 : 10;
    const creditValue =
      newInitialCredit.trim() === "" ? defaultCredit : parseNonNegativeInt(newInitialCredit);

    const ok = await onAdjustCustomer({
      phone: normalizedPhone,
      name: cleanName,
      stampsDelta: loyalty.mode === "stamps" ? creditValue : 0,
      pointsDelta: loyalty.mode === "points" ? creditValue : 0,
    });
    if (ok) {
      setNewName("");
      setNewPhone("");
      setNewInitialCredit("");
      setShowAddForm(false);
      toast.success(
        normalizedPhone
          ? `${cleanName} added to rewards!`
          : `${cleanName} added (no mobile number yet).`,
      );
    }
  }

  function openEditMember(member: LoyaltyCustomer) {
    setEditingMember(member);
    setEditName(member.name);
    setEditPhone(isUnlinkedMemberKey(member.phone) ? "" : member.phone);
    setEditStamps(String(member.stamps));
    setEditPoints(String(member.points));
    setEditVisits(String(member.lifetimeVisits));
    setEditRedeemed(String(member.rewardsRedeemed));
  }

  async function handleSaveMemberEdit() {
    if (!editingMember || !onUpdateCustomer) return;
    const cleanName = editName.trim();
    if (!cleanName) {
      toast.error("Enter a customer name.");
      return;
    }

    let nextPhone: string | null = null;
    if (editPhone.trim()) {
      const phoneCheck = validatePhilippineMobile(editPhone);
      if (!phoneCheck.ok) {
        toast.error(phoneCheck.message);
        return;
      }
      nextPhone = phoneCheck.normalized;
    }

    const ok = await onUpdateCustomer({
      currentKey: editingMember.phone,
      name: cleanName,
      newPhone: nextPhone,
      stamps: parseNonNegativeInt(editStamps),
      points: parseNonNegativeInt(editPoints),
      lifetimeVisits: parseNonNegativeInt(editVisits),
      rewardsRedeemed: parseNonNegativeInt(editRedeemed),
    });
    if (ok) {
      toast.success(`Updated ${cleanName}'s reward details.`);
      setEditingMember(null);
    }
  }

  async function handleConfirmRedeem() {
    if (!verifyingMember) return;
    const clean = verifyCode.replace(/\D/g, "").slice(0, 4);
    if (!isValidPin(clean)) {
      toast.error("Enter the customer's 4-digit PIN or claim code.");
      return;
    }
    const ok = await onAdjustCustomer({
      phone: verifyingMember.phone,
      redeemFree: true,
      verificationCode: clean,
    });
    if (ok) {
      toast.success(`Verified & redeemed 1 free reward for ${verifyingMember.name}!`);
      setVerifyingMember(null);
      setVerifyCode("");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Rewards &amp; Loyalty
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage customer stamp cards, edit member details, and tune reward rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSyncHistoricalRewards && missingHistoricalCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onSyncHistoricalRewards()}
              className="h-9 rounded-xl px-3 text-xs font-semibold"
            >
              <Upload className="size-4 text-primary" />
              Import Dec 18–23 Sheet ({missingHistoricalCount})
            </Button>
          ) : null}
          <Button asChild variant="outline" className="h-9 rounded-xl px-3 text-xs font-semibold">
            <Link to="/reviews">
              <Star className="size-4 text-primary" />
              Customer Reviews Page
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setQrOpen(true)}
            className="h-9 rounded-xl px-3 text-xs font-semibold"
          >
            <QrCode className="size-4 text-primary" />
            Scan Member QR
          </Button>
          <Button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="h-9 rounded-xl px-3.5 text-xs font-semibold"
          >
            <UserPlus className="size-4" />
            Add Member
          </Button>
        </div>
      </div>

      {/* 3-Card KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total Members
            </p>
            <Users className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {customers.length}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Enrolled via mobile number or added by admin
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ready to Redeem
            </p>
            <Sparkles className="size-4 text-amber-500" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-primary">
            {readyMembersCount}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {readyMembersCount === 1 ? "Member has" : "Members have"} a free reward unlocked
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Rewards Claimed
            </p>
            <Gift className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {totalRedeemed}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Lifetime free rewards redeemed</p>
        </div>
      </div>

      {/* Split Workspace: Members Directory + Program Rules Inspector */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_370px]">
        {/* Left: Compact Members Directory */}
        <section className="space-y-4">
          {showAddForm ? (
            <div className="rounded-2xl border border-primary/30 bg-card p-4 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-foreground">Add loyalty member (Admin)</p>
                  <p className="text-xs text-muted-foreground">
                    Mobile number is optional — you can add someone by name now and link their
                    number later.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Close add member form"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-[1.1fr_1.1fr_110px_auto] sm:items-end">
                <div className="grid gap-1">
                  <Label htmlFor="new-member-name" className="text-xs">
                    Customer name
                  </Label>
                  <Input
                    id="new-member-name"
                    placeholder="Bea Santos"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="new-member-phone" className="text-xs">
                    Mobile number <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  <PhilippinePhoneInput
                    id="new-member-phone"
                    placeholder="Optional · 09171234567"
                    value={newPhone}
                    optional
                    onValueChange={setNewPhone}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="new-member-credit" className="text-xs">
                    {loyalty.mode === "stamps" ? "Start stamps" : "Start pts"}
                  </Label>
                  <Input
                    id="new-member-credit"
                    type="number"
                    min={0}
                    max={10000}
                    placeholder={loyalty.mode === "stamps" ? "1" : "10"}
                    value={newInitialCredit}
                    onChange={(e) => setNewInitialCredit(e.target.value)}
                    className="h-9 font-mono text-sm"
                  />
                </div>
                <Button
                  disabled={busy}
                  onClick={() => void addCustomer()}
                  className="h-9 rounded-xl"
                >
                  <UserPlus className="size-4" />
                  Save member
                </Button>
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMemberFilter("all")}
                  className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                    memberFilter === "all"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/70 text-foreground hover:bg-secondary"
                  }`}
                >
                  All ({customers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMemberFilter("ready")}
                  className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                    memberFilter === "ready"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary/70 text-foreground hover:bg-secondary"
                  }`}
                >
                  Ready to Redeem ({readyMembersCount})
                </button>
              </div>

              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or mobile…"
                  className="h-8 rounded-full pl-8 text-xs"
                />
              </div>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="px-5 py-14 text-center text-sm text-muted-foreground">
                {customers.length === 0
                  ? "No reward members yet. Customers enroll automatically when they order with a mobile number, or add them above."
                  : "No members match this filter."}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {filteredCustomers.map((customer) => {
                  const freeCount = rewardsAvailable(customer, loyalty);
                  const needsPinToRedeem =
                    loyalty.requireVerification !== false && Boolean(customer.hasPin);
                  const isUnlinked = isUnlinkedMemberKey(customer.phone);
                  const targetGoal =
                    loyalty.mode === "stamps"
                      ? Math.max(1, loyalty.stampsNeeded)
                      : Math.max(1, loyalty.pointsToRedeem);
                  const currentBalance =
                    loyalty.mode === "stamps" ? customer.stamps : customer.points;
                  const progressPct = Math.min(
                    100,
                    Math.round((currentBalance / targetGoal) * 100),
                  );

                  return (
                    <li
                      key={customer.phone}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-secondary/25"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-foreground">
                            {customer.name}
                          </span>
                          {isUnlinked ? (
                            <span className="inline-flex items-center rounded-md border border-border bg-secondary/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              No mobile yet
                            </span>
                          ) : (
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {phoneGroups(customer.phone)}
                            </span>
                          )}
                          {freeCount > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                              <CheckCircle2 className="size-3" />
                              {freeCount} free ready
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-secondary sm:w-36">
                            <div
                              className={`h-full rounded-full transition-all ${
                                freeCount > 0 ? "bg-amber-400" : "bg-primary"
                              }`}
                              style={{
                                width: `${Math.max(currentBalance > 0 ? 8 : 0, progressPct)}%`,
                              }}
                            />
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                            {loyalty.mode === "stamps"
                              ? `${customer.stamps}/${loyalty.stampsNeeded} stamps`
                              : `${customer.points}/${loyalty.pointsToRedeem} pts`}
                          </span>
                          <span className="hidden text-[11px] text-muted-foreground sm:inline">
                            · {customer.lifetimeVisits} visits · {customer.rewardsRedeemed} claimed
                            {customer.hasPin ? " · PIN set" : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void onAdjustCustomer({
                              phone: customer.phone,
                              stampsDelta: loyalty.mode === "stamps" ? 1 : 0,
                              pointsDelta: loyalty.mode === "points" ? 10 : 0,
                            }).then((ok) => {
                              if (ok) {
                                toast.success(
                                  loyalty.mode === "stamps"
                                    ? `+1 stamp for ${customer.name}`
                                    : `+10 pts for ${customer.name}`,
                                );
                              }
                            })
                          }
                          className="h-8 rounded-lg px-2.5 text-xs font-semibold"
                        >
                          <Plus className="size-3.5" />
                          {loyalty.mode === "stamps" ? "1 stamp" : "10 pts"}
                        </Button>

                        {freeCount > 0 ? (
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              if (needsPinToRedeem) {
                                setVerifyingMember(customer);
                                setVerifyCode("");
                              } else {
                                void onAdjustCustomer({
                                  phone: customer.phone,
                                  redeemFree: true,
                                }).then((ok) => {
                                  if (ok) {
                                    toast.success(`Redeemed 1 free reward for ${customer.name}!`);
                                  }
                                });
                              }
                            }}
                            className="h-8 rounded-lg px-2.5 text-xs font-semibold"
                          >
                            <Gift className="size-3.5" />
                            Redeem
                          </Button>
                        ) : null}

                        {onUpdateCustomer ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => openEditMember(customer)}
                            aria-label={`Edit ${customer.name}`}
                            title="Edit member details"
                            className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        ) : null}

                        {customer.hasPin ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => onResetCustomerPin(customer.phone)}
                            aria-label={`Reset PIN for ${customer.name}`}
                            title="Reset customer PIN"
                            className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                          >
                            <RotateCcw className="size-3.5" />
                          </Button>
                        ) : null}

                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => onDeleteCustomer(customer.phone)}
                          aria-label={`Remove ${customer.name}`}
                          className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right: Sticky Program Rules Panel */}
        <aside className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xs lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
            <div>
              <h3 className="font-display text-base font-bold text-foreground">Program Rules</h3>
              <p className="text-xs text-muted-foreground">
                {loyalty.enabled ? "Active on storefront & till" : "Currently paused"}
              </p>
            </div>
            <Switch
              id="loyalty-enabled"
              checked={loyalty.enabled}
              onCheckedChange={(enabled) => {
                const next = { ...loyalty, enabled };
                setLoyalty(next);
                onSaveSettings({ loyalty: next });
              }}
              aria-label="Enable loyalty rewards program"
            />
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reward style</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLoyalty((cur) => ({ ...cur, mode: "stamps" }))}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    loyalty.mode === "stamps"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-secondary"
                  }`}
                >
                  <Coffee className="size-3.5" />
                  Stamp card
                </button>
                <button
                  type="button"
                  onClick={() => setLoyalty((cur) => ({ ...cur, mode: "points" }))}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    loyalty.mode === "points"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-secondary"
                  }`}
                >
                  <Award className="size-3.5" />
                  Points
                </button>
              </div>
            </div>

            {loyalty.mode === "stamps" ? (
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="stamps-needed" className="text-xs font-semibold">
                    Stamps for a free reward
                  </Label>
                  <Input
                    id="stamps-needed"
                    type="number"
                    min={1}
                    max={50}
                    value={loyalty.stampsNeeded}
                    onChange={(e) =>
                      setLoyalty((cur) => ({
                        ...cur,
                        stampsNeeded: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="h-9 font-mono text-sm"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="stamp-rule" className="text-xs font-semibold">
                    Earn rule
                  </Label>
                  <select
                    id="stamp-rule"
                    value={loyalty.stampRule}
                    onChange={(e) =>
                      setLoyalty((cur) => ({
                        ...cur,
                        stampRule: e.target.value === "per_order" ? "per_order" : "per_item",
                      }))
                    }
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    <option value="per_item">1 stamp per item ordered</option>
                    <option value="per_order">1 stamp per order / visit</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="points-per-peso" className="text-xs font-semibold">
                    Spend per 1 point ({cafe.settings.currency})
                  </Label>
                  <Input
                    id="points-per-peso"
                    type="number"
                    min={1}
                    max={1000}
                    value={loyalty.pointsPerPeso}
                    onChange={(e) =>
                      setLoyalty((cur) => ({
                        ...cur,
                        pointsPerPeso: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="h-9 font-mono text-sm"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="points-redeem" className="text-xs font-semibold">
                    Points for a free reward
                  </Label>
                  <Input
                    id="points-redeem"
                    type="number"
                    min={1}
                    max={10000}
                    value={loyalty.pointsToRedeem}
                    onChange={(e) =>
                      setLoyalty((cur) => ({
                        ...cur,
                        pointsToRedeem: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="h-9 font-mono text-sm"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="reward-label" className="text-xs font-semibold">
                Free reward description
              </Label>
              <Input
                id="reward-label"
                placeholder="Free regular drink"
                maxLength={60}
                value={loyalty.rewardLabel}
                onChange={(e) => setLoyalty((cur) => ({ ...cur, rewardLabel: e.target.value }))}
                className="h-9 text-sm"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="reward-cap-value" className="text-xs font-semibold">
                Reward credit cap ({cafe.settings.currency})
              </Label>
              <Input
                id="reward-cap-value"
                type="number"
                min={1}
                max={50000}
                value={loyalty.maxRewardValue ?? DEFAULT_MAX_REWARD_VALUE}
                onChange={(e) =>
                  setLoyalty((cur) => ({
                    ...cur,
                    maxRewardValue: Math.max(1, Number(e.target.value) || DEFAULT_MAX_REWARD_VALUE),
                  }))
                }
                className="h-9 font-mono text-sm"
              />
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Caps the POS reward deduction (e.g. a {cafe.settings.currency}
                {loyalty.maxRewardValue ?? DEFAULT_MAX_REWARD_VALUE} credit on a{" "}
                {cafe.settings.currency}135 drink leaves {cafe.settings.currency}
                {Math.max(0, 135 - (loyalty.maxRewardValue ?? DEFAULT_MAX_REWARD_VALUE))} due).
              </p>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-secondary/35 p-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <ShieldCheck className="size-3.5 text-primary" />
                  Require PIN / claim code
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  Protects redemptions for members who set a 4-digit PIN.
                </p>
              </div>
              <Switch
                id="loyalty-verify"
                checked={loyalty.requireVerification !== false}
                onCheckedChange={(checked) => {
                  const next = { ...loyalty, requireVerification: checked };
                  setLoyalty(next);
                  onSaveSettings({ loyalty: next });
                }}
              />
            </div>

            <Button
              disabled={busy}
              onClick={saveLoyalty}
              className="w-full rounded-xl font-semibold"
            >
              Save rewards rules
            </Button>
          </div>
        </aside>
      </div>

      {/* Admin Edit Member Dialog */}
      <Dialog
        open={editingMember !== null}
        onOpenChange={(open) => {
          if (!open) setEditingMember(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Reward Member</DialogTitle>
            <DialogDescription>
              Update member details, attach or change their mobile number, or adjust their stamps
              and points.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-member-name" className="text-xs font-semibold">
                Customer name
              </Label>
              <Input
                id="edit-member-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Customer name"
                className="h-9"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="edit-member-phone" className="text-xs font-semibold">
                Mobile number <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <PhilippinePhoneInput
                id="edit-member-phone"
                value={editPhone}
                optional
                onValueChange={setEditPhone}
                placeholder="Leave blank if no mobile number yet"
                className="h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                Enter a Philippine mobile number (09XXXXXXXXX) to link their public stamp card, or
                leave blank to keep them admin-only.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-member-stamps" className="text-xs font-semibold">
                  Stamps
                </Label>
                <Input
                  id="edit-member-stamps"
                  type="number"
                  min={0}
                  max={10000}
                  value={editStamps}
                  onChange={(e) => setEditStamps(e.target.value)}
                  className="h-9 font-mono text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-member-points" className="text-xs font-semibold">
                  Points
                </Label>
                <Input
                  id="edit-member-points"
                  type="number"
                  min={0}
                  max={1000000}
                  value={editPoints}
                  onChange={(e) => setEditPoints(e.target.value)}
                  className="h-9 font-mono text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-member-visits" className="text-xs font-semibold">
                  Lifetime visits
                </Label>
                <Input
                  id="edit-member-visits"
                  type="number"
                  min={0}
                  max={100000}
                  value={editVisits}
                  onChange={(e) => setEditVisits(e.target.value)}
                  className="h-9 font-mono text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-member-redeemed" className="text-xs font-semibold">
                  Rewards claimed
                </Label>
                <Input
                  id="edit-member-redeemed"
                  type="number"
                  min={0}
                  max={10000}
                  value={editRedeemed}
                  onChange={(e) => setEditRedeemed(e.target.value)}
                  className="h-9 font-mono text-sm"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingMember(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void handleSaveMemberEdit()}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PIN / Claim Code Verification Dialog */}
      <Dialog
        open={verifyingMember !== null}
        onOpenChange={(open) => {
          if (!open) {
            setVerifyingMember(null);
            setVerifyCode("");
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Verify {verifyingMember?.name}</DialogTitle>
            <DialogDescription>
              Ask the customer for their 4-digit PIN or one-time claim code from their stamp card to
              redeem their free reward.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            <Label htmlFor="verify-claim-code">4-digit PIN or claim code</Label>
            <Input
              id="verify-claim-code"
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="0000"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
              className="h-12 text-center font-mono text-2xl font-bold tracking-[0.35em]"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyingMember(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy || verifyCode.length !== 4}
              onClick={() => void handleConfirmRedeem()}
            >
              <ShieldCheck className="size-4" />
              Verify &amp; redeem
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QrScannerDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        onDetected={(parsed) => {
          setSearch(parsed.phone);
          const found = customers.find((c) => c.phone === parsed.phone) ?? null;
          if (parsed.type === "claim" && found) {
            setVerifyingMember(found);
            setVerifyCode(parsed.code);
            toast.success(`Claim QR scanned for ${found.name}!`);
          } else if (found) {
            toast.success(`Found ${found.name} (${phoneGroups(found.phone)})`);
          } else {
            setNewPhone(parsed.phone);
            setShowAddForm(true);
            toast.info("New customer number scanned — enroll them above!");
          }
        }}
      />

      {onModerateReviewClaim ? (
        <ReviewRewardsManager
          reviewRewards={cafe.settings.reviewRewards}
          claims={cafe.settings.reviewRewardClaims}
          busy={busy}
          onSaveRules={(reviewRewards) => onSaveSettings({ reviewRewards })}
          onModerateClaim={onModerateReviewClaim}
        />
      ) : null}
    </div>
  );
}
