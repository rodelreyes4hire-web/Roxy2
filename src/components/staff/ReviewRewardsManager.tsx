import { CheckCircle2, Clock, ImagePlus, Star, Trash2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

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
import { Switch } from "@/components/ui/switch";
import { formatRelativeTime } from "@/lib/review-rewards-prototype";
import {
  resolveReviewRewardsSettings,
  reviewClaimIdentityKeys,
  type ReviewRewardClaim,
  type ReviewRewardsSettings,
} from "@/lib/shop";

interface ReviewRewardsManagerProps {
  reviewRewards?: ReviewRewardsSettings | undefined;
  claims?: ReviewRewardClaim[] | undefined;
  busy: boolean;
  onSaveRules: (next: ReviewRewardsSettings) => void;
  onModerateClaim: (input: {
    id: string;
    action: "approve" | "reject" | "delete";
    staffNote?: string | undefined;
  }) => Promise<boolean>;
}

type ManagerTab = "queue" | "rules";
type QueueFilter = "pending" | "approved" | "rejected" | "all";

function parseNonNeg(raw: string, max = 500): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

function claimTitle(claim: ReviewRewardClaim): string {
  if (claim.kind === "review") {
    return claim.rating ? `Cafe review · ${claim.rating}/5 stars` : "Cafe review";
  }
  const platform = claim.kind === "instagram" ? "Instagram" : "Facebook";
  if (claim.completedFollow && claim.completedLike) return `${platform} follow and like`;
  if (claim.completedFollow) return `${platform} follow`;
  if (claim.completedLike) return `${platform} like`;
  return `${platform} engagement`;
}

function StatusLabel({ status }: { status: ReviewRewardClaim["status"] }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-3.5 shrink-0" />
        Approved
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
        <XCircle className="size-3.5 shrink-0" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
      <Clock className="size-3.5 shrink-0" />
      Pending check
    </span>
  );
}

export function ReviewRewardsManager({
  reviewRewards,
  claims = [],
  busy,
  onSaveRules,
  onModerateClaim,
}: ReviewRewardsManagerProps) {
  const resolvedRules = useMemo(() => resolveReviewRewardsSettings(reviewRewards), [reviewRewards]);
  const [draft, setDraft] = useState<ReviewRewardsSettings>(resolvedRules);
  const [panel, setPanel] = useState<ManagerTab>("queue");
  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [previewClaim, setPreviewClaim] = useState<ReviewRewardClaim | null>(null);

  useEffect(() => {
    setDraft(resolvedRules);
  }, [resolvedRules]);

  const counts = useMemo(() => {
    const pending = claims.filter((c) => c.status === "pending").length;
    const approved = claims.filter((c) => c.status === "approved").length;
    const rejected = claims.filter((c) => c.status === "rejected").length;
    return { pending, approved, rejected, total: claims.length };
  }, [claims]);

  const duplicateIds = useMemo(() => {
    const ids = new Set<string>();
    const activeClaims = claims.filter((c) => c.status === "pending" || c.status === "approved");
    for (const claim of activeClaims) {
      if (claim.status !== "pending") continue;
      const myKeys = new Set(
        reviewClaimIdentityKeys({
          kind: claim.kind,
          customerPhone: claim.customerPhone,
          handle: claim.handle,
          customerName: claim.customerName,
        }),
      );
      const hasMatch = activeClaims.some((other) => {
        if (other.id === claim.id || other.kind !== claim.kind) return false;
        const otherKeys = reviewClaimIdentityKeys({
          kind: other.kind,
          customerPhone: other.customerPhone,
          handle: other.handle,
          customerName: other.customerName,
        });
        return otherKeys.some((k) => myKeys.has(k));
      });
      if (hasMatch) ids.add(claim.id);
    }
    return ids;
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const sorted = [...claims].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    if (filter === "all") return sorted;
    return sorted.filter((c) => c.status === filter);
  }, [claims, filter]);

  function toggleEnabled(nextEnabled: boolean) {
    const next = { ...draft, enabled: nextEnabled };
    setDraft(next);
    onSaveRules(next);
    toast.success(
      nextEnabled
        ? "Reviews & Social Rewards turned ON for customers."
        : "Reviews & Social Rewards turned OFF and hidden from storefront.",
    );
  }

  function handleSaveRules() {
    onSaveRules({
      ...draft,
      reviewPoints: Math.max(0, Math.min(500, Math.round(draft.reviewPoints || 0))),
      instagramFollowPoints: Math.max(
        0,
        Math.min(500, Math.round(draft.instagramFollowPoints || 0)),
      ),
      instagramLikePoints: Math.max(0, Math.min(500, Math.round(draft.instagramLikePoints || 0))),
      facebookFollowPoints: Math.max(0, Math.min(500, Math.round(draft.facebookFollowPoints || 0))),
      facebookLikePoints: Math.max(0, Math.min(500, Math.round(draft.facebookLikePoints || 0))),
      instagramHandle: draft.instagramHandle.trim(),
      instagramUrl: draft.instagramUrl.trim(),
      instagramPostUrl: draft.instagramPostUrl.trim(),
      facebookPageName: draft.facebookPageName.trim(),
      facebookUrl: draft.facebookUrl.trim(),
      facebookPostUrl: draft.facebookPostUrl.trim(),
    });
    toast.success("Review & social reward rules saved.");
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
      {/* Header with master ON/OFF switch */}
      <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-foreground">
              Reviews &amp; Social Rewards
            </h3>
            <span
              className={`text-xs font-semibold ${
                resolvedRules.enabled
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-muted-foreground"
              }`}
            >
              · {resolvedRules.enabled ? "ON" : "OFF"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Turn this off anytime to hide Reviews &amp; Social Rewards from the storefront and pause
            new submissions.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-medium text-foreground">
            {resolvedRules.enabled ? "Enabled" : "Disabled"}
          </span>
          <Switch
            checked={resolvedRules.enabled}
            disabled={busy}
            onCheckedChange={toggleEnabled}
            aria-label="Enable Reviews and Social Rewards on website"
          />
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-secondary p-1">
          <button
            type="button"
            onClick={() => setPanel("queue")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              panel === "queue"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Approval Queue ({counts.pending})
          </button>
          <button
            type="button"
            onClick={() => setPanel("rules")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              panel === "rules"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Rules &amp; Social Links
          </button>
        </div>

        {panel === "queue" ? (
          <div className="inline-flex items-center gap-1 text-xs">
            {(
              [
                { id: "pending", label: `Pending (${counts.pending})` },
                { id: "approved", label: `Approved (${counts.approved})` },
                { id: "rejected", label: `Rejected (${counts.rejected})` },
                { id: "all", label: `All (${counts.total})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? "bg-secondary text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {panel === "queue" ? (
        filteredClaims.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            {counts.total === 0
              ? "No customer reviews or social claims yet. Submissions from /reviews will appear here."
              : "No claims match this filter."}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {filteredClaims.map((claim) => {
              const isRejecting = rejectDraftId === claim.id;
              return (
                <li key={claim.id} className="space-y-3 px-4 py-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-bold text-foreground">
                          {claim.customerName}
                        </span>
                        <span className="text-xs text-muted-foreground">{claimTitle(claim)}</span>
                        <span aria-hidden="true" className="text-xs text-muted-foreground">
                          ·
                        </span>
                        <StatusLabel status={claim.status} />
                        {duplicateIds.has(claim.id) ? (
                          <span className="text-xs font-semibold text-destructive">
                            · Duplicate detected
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-muted-foreground">
                        {[
                          claim.customerPhone,
                          claim.verifiedCustomer
                            ? claim.verificationMethod === "pin"
                              ? "PIN verified"
                              : claim.verificationMethod === "order_number" &&
                                  claim.verifiedOrderNumber
                                ? `Order #${claim.verifiedOrderNumber} verified`
                                : "DB customer verified"
                            : undefined,
                          claim.matchedCustomerName &&
                          claim.matchedCustomerName.trim().toLowerCase() !==
                            claim.customerName.trim().toLowerCase()
                            ? `DB name: ${claim.matchedCustomerName}`
                            : undefined,
                          claim.handle ? `Handle: ${claim.handle}` : undefined,
                          claim.itemName,
                          formatRelativeTime(claim.createdAt),
                          `+${claim.points} pts`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>

                      {claim.kind === "review" && claim.comment ? (
                        <div className="space-y-1 pt-1">
                          {claim.rating ? (
                            <span
                              className="inline-flex items-center gap-0.5"
                              aria-label={`${claim.rating} out of 5 stars`}
                            >
                              {[1, 2, 3, 4, 5].map((value) => (
                                <Star
                                  key={value}
                                  className={`size-3.5 ${
                                    value <= (claim.rating ?? 0)
                                      ? "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
                                      : "text-border"
                                  }`}
                                />
                              ))}
                            </span>
                          ) : null}
                          <p className="text-sm text-foreground">{claim.comment}</p>
                        </div>
                      ) : null}

                      {claim.staffNote ? (
                        <p className="text-xs text-destructive">Note: {claim.staffNote}</p>
                      ) : null}

                      {claim.screenshotDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewClaim(claim)}
                          className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <ImagePlus className="size-3.5" />
                          View screenshot ({claim.screenshotName || "image"})
                        </button>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {claim.status !== "approved" ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            const ok = await onModerateClaim({ id: claim.id, action: "approve" });
                            if (ok) {
                              toast.success(
                                `Approved ${claim.customerName} (+${claim.points} pts credited).`,
                              );
                            }
                          }}
                          className="h-8 rounded-lg px-3 text-xs font-semibold"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Approve (+{claim.points} pts)
                        </Button>
                      ) : null}
                      {claim.status === "pending" && !isRejecting ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setRejectDraftId(claim.id);
                            setRejectNote("");
                          }}
                          className="h-8 rounded-lg px-3 text-xs font-semibold"
                        >
                          Reject
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        aria-label={`Delete claim by ${claim.customerName}`}
                        onClick={async () => {
                          const ok = await onModerateClaim({ id: claim.id, action: "delete" });
                          if (ok) toast.success("Claim removed.");
                        }}
                        className="h-8 px-2 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {isRejecting ? (
                    <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center">
                      <Input
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Optional rejection reason"
                        className="h-8 flex-1 text-xs"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            const ok = await onModerateClaim({
                              id: claim.id,
                              action: "reject",
                              staffNote: rejectNote.trim() || undefined,
                            });
                            if (ok) {
                              setRejectDraftId(null);
                              setRejectNote("");
                              toast.success("Claim rejected.");
                            }
                          }}
                          className="h-8 rounded-lg px-3 text-xs font-semibold"
                        >
                          Confirm Reject
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRejectDraftId(null);
                            setRejectNote("");
                          }}
                          className="h-8 rounded-lg px-2.5 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="space-y-5 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="grid gap-1">
              <Label htmlFor="rr-review-pts" className="text-xs">
                Review pts
              </Label>
              <Input
                id="rr-review-pts"
                type="number"
                min={0}
                max={500}
                value={draft.reviewPoints}
                onChange={(e) => setDraft({ ...draft, reviewPoints: parseNonNeg(e.target.value) })}
                className="h-9 font-mono tabular-nums"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-ig-follow" className="text-xs">
                IG follow pts
              </Label>
              <Input
                id="rr-ig-follow"
                type="number"
                min={0}
                max={500}
                value={draft.instagramFollowPoints}
                onChange={(e) =>
                  setDraft({ ...draft, instagramFollowPoints: parseNonNeg(e.target.value) })
                }
                className="h-9 font-mono tabular-nums"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-ig-like" className="text-xs">
                IG like pts
              </Label>
              <Input
                id="rr-ig-like"
                type="number"
                min={0}
                max={500}
                value={draft.instagramLikePoints}
                onChange={(e) =>
                  setDraft({ ...draft, instagramLikePoints: parseNonNeg(e.target.value) })
                }
                className="h-9 font-mono tabular-nums"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-fb-follow" className="text-xs">
                FB follow pts
              </Label>
              <Input
                id="rr-fb-follow"
                type="number"
                min={0}
                max={500}
                value={draft.facebookFollowPoints}
                onChange={(e) =>
                  setDraft({ ...draft, facebookFollowPoints: parseNonNeg(e.target.value) })
                }
                className="h-9 font-mono tabular-nums"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-fb-like" className="text-xs">
                FB like pts
              </Label>
              <Input
                id="rr-fb-like"
                type="number"
                min={0}
                max={500}
                value={draft.facebookLikePoints}
                onChange={(e) =>
                  setDraft({ ...draft, facebookLikePoints: parseNonNeg(e.target.value) })
                }
                className="h-9 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="grid gap-1">
              <Label htmlFor="rr-ig-handle" className="text-xs">
                Instagram handle
              </Label>
              <Input
                id="rr-ig-handle"
                value={draft.instagramHandle}
                onChange={(e) => setDraft({ ...draft, instagramHandle: e.target.value })}
                placeholder="@yourcafe"
                className="h-9"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-ig-url" className="text-xs">
                Instagram profile URL
              </Label>
              <Input
                id="rr-ig-url"
                value={draft.instagramUrl}
                onChange={(e) => setDraft({ ...draft, instagramUrl: e.target.value })}
                placeholder="https://instagram.com/yourcafe"
                className="h-9"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-ig-post" className="text-xs">
                Instagram post URL (Like)
              </Label>
              <Input
                id="rr-ig-post"
                value={draft.instagramPostUrl}
                onChange={(e) => setDraft({ ...draft, instagramPostUrl: e.target.value })}
                placeholder="https://instagram.com/p/..."
                className="h-9"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-fb-name" className="text-xs">
                Facebook page name
              </Label>
              <Input
                id="rr-fb-name"
                value={draft.facebookPageName}
                onChange={(e) => setDraft({ ...draft, facebookPageName: e.target.value })}
                placeholder="Your Cafe"
                className="h-9"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-fb-url" className="text-xs">
                Facebook page URL
              </Label>
              <Input
                id="rr-fb-url"
                value={draft.facebookUrl}
                onChange={(e) => setDraft({ ...draft, facebookUrl: e.target.value })}
                placeholder="https://facebook.com/yourcafe"
                className="h-9"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="rr-fb-post" className="text-xs">
                Facebook pinned post URL (Like)
              </Label>
              <Input
                id="rr-fb-post"
                value={draft.facebookPostUrl}
                onChange={(e) => setDraft({ ...draft, facebookPostUrl: e.target.value })}
                placeholder="https://facebook.com/..."
                className="h-9"
              />
            </div>
          </div>

          <div className="space-y-4 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
              <div className="grid gap-1">
                <Label htmlFor="rr-review-limit" className="text-xs">
                  Review reward limit
                </Label>
                <select
                  id="rr-review-limit"
                  value={draft.reviewCooldownDays}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      reviewCooldownDays: parseNonNeg(e.target.value, 365),
                    })
                  }
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value={0}>Once per customer (recommended)</option>
                  <option value={7}>Once every 7 days</option>
                  <option value={30}>Once every 30 days</option>
                  <option value={90}>Once every 90 days</option>
                  <option value={365}>Once per year</option>
                </select>
              </div>
              <p className="text-xs text-muted-foreground">
                Instagram &amp; Facebook follow/like bonuses are always limited to once per customer
                mobile number and social handle.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={draft.requireExistingCustomer}
                    onCheckedChange={(checked) =>
                      setDraft({
                        ...draft,
                        requireExistingCustomer: checked,
                        ...(checked ? { requirePhone: true } : {}),
                      })
                    }
                  />
                  Existing customers only (DB check)
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={draft.requireOrderOrPin}
                    onCheckedChange={(checked) =>
                      setDraft({
                        ...draft,
                        requireOrderOrPin: checked,
                        ...(checked ? { requirePhone: true } : {}),
                      })
                    }
                  />
                  Require Order # or rewards PIN
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={draft.requirePhone}
                    disabled={draft.requireExistingCustomer || draft.requireOrderOrPin}
                    onCheckedChange={(checked) => setDraft({ ...draft, requirePhone: checked })}
                  />
                  Require mobile number
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={draft.autoCheckOnReturn}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, autoCheckOnReturn: checked })
                    }
                  />
                  Auto-check step on return
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={draft.requireScreenshot}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, requireScreenshot: checked })
                    }
                  />
                  Require screenshot proof
                </label>
              </div>
              <Button
                type="button"
                disabled={busy}
                onClick={handleSaveRules}
                className="h-9 rounded-lg px-4 text-xs font-semibold shrink-0"
              >
                Save Review Rules
              </Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={previewClaim !== null} onOpenChange={(open) => !open && setPreviewClaim(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Screenshot proof</DialogTitle>
            <DialogDescription>
              {previewClaim
                ? `${previewClaim.customerName} · ${claimTitle(previewClaim)}${
                    previewClaim.handle ? ` · ${previewClaim.handle}` : ""
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {previewClaim?.screenshotDataUrl ? (
            <div className="overflow-hidden rounded-lg border border-border bg-secondary">
              <img
                src={previewClaim.screenshotDataUrl}
                alt={`Screenshot submitted by ${previewClaim.customerName}`}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
