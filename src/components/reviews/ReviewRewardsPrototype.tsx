import { Link } from "@tanstack/react-router";
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  ImagePlus,
  RotateCcw,
  Star,
  ThumbsUp,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  QUICK_REVIEW_TAGS,
  calcClaimPoints,
  claimTaskTitle,
  clearPrototypeState,
  createDefaultPrototypeState,
  formatRelativeTime,
  getCustomerClaims,
  loadPrototypeState,
  maxDailySocialPoints,
  savePrototypeState,
  type ClaimStatus,
  type PrototypeState,
  type ReviewRewardClaim,
  type ReviewRewardTaskKind,
  type ReviewRewardsRules,
} from "@/lib/review-rewards-prototype";
import { sanitizeHttpUrl, type CafeSnapshot, type LoyaltySettings } from "@/lib/shop";

type PrototypeView = "customer" | "staff" | "rules";
type ModerationFilter = "pending" | "approved" | "rejected" | "all";

const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;
const MAX_REVIEW_CHARS = 280;

interface ReviewRewardsPrototypeProps {
  cafeName: string;
  items: CafeSnapshot["items"];
  loyalty: LoyaltySettings;
}

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.2" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M13.6 21v-8.1h2.7l.4-3.2h-3.1V7.7c0-.9.3-1.6 1.6-1.6h1.7V3.2c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.4v3.2h2.8V21h3.4z" />
    </svg>
  );
}

function StarDisplay({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) {
  const iconClass = size === "md" ? "size-4" : "size-3.5";
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${iconClass} ${
            value <= rating
              ? "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
              : "text-border"
          }`}
        />
      ))}
    </span>
  );
}

function StatusLabel({ status }: { status: ClaimStatus }) {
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

function parseNonNegative(raw: string, max = 500): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(max, Math.round(num)));
}

export function ReviewRewardsPrototype({ cafeName, items, loyalty }: ReviewRewardsPrototypeProps) {
  const [state, setState] = useState<PrototypeState>(() => createDefaultPrototypeState(cafeName));
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<PrototypeView>("customer");
  const [moderationFilter, setModerationFilter] = useState<ModerationFilter>("pending");

  // Review form state
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState<string>(() => items[0]?.name ?? "");
  const [reviewComment, setReviewComment] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>(["Smooth espresso"]);

  // Instagram claim state
  const [igFollowed, setIgFollowed] = useState(false);
  const [igLiked, setIgLiked] = useState(false);
  const [igHandle, setIgHandle] = useState("");
  const [igScreenshot, setIgScreenshot] = useState<{ dataUrl: string; name: string } | null>(null);
  const [igWaitingAction, setIgWaitingAction] = useState<"follow" | "like" | null>(null);
  const igFileRef = useRef<HTMLInputElement | null>(null);

  // Facebook claim state
  const [fbFollowed, setFbFollowed] = useState(false);
  const [fbLiked, setFbLiked] = useState(false);
  const [fbHandle, setFbHandle] = useState("");
  const [fbScreenshot, setFbScreenshot] = useState<{ dataUrl: string; name: string } | null>(null);
  const [fbWaitingAction, setFbWaitingAction] = useState<"follow" | "like" | null>(null);
  const fbFileRef = useRef<HTMLInputElement | null>(null);

  // Track outbound social taps so we can auto-check the step when the customer returns
  const pendingReturnRef = useRef<{
    platform: "instagram" | "facebook";
    action: "follow" | "like";
    openedAt: number;
  } | null>(null);

  // Staff moderation preview & rejection note
  const [previewClaim, setPreviewClaim] = useState<ReviewRewardClaim | null>(null);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  // Load persisted prototype state on mount
  useEffect(() => {
    setState(loadPrototypeState(cafeName));
    setHydrated(true);
  }, [cafeName]);

  // Persist changes after hydration
  useEffect(() => {
    if (!hydrated) return;
    savePrototypeState(state);
  }, [hydrated, state]);

  // Detect when a customer returns from Instagram or Facebook and auto-check the step
  useEffect(() => {
    const completeOnReturn = () => {
      const pending = pendingReturnRef.current;
      if (!pending || !state.rules.autoCheckOnReturn) return;
      pendingReturnRef.current = null;

      if (pending.platform === "instagram") {
        setIgWaitingAction(null);
        if (pending.action === "follow") {
          setIgFollowed(true);
          toast.success("Welcome back! Marked Instagram follow ready to claim.");
        } else {
          setIgLiked(true);
          toast.success("Welcome back! Marked Instagram post like ready to claim.");
        }
      } else {
        setFbWaitingAction(null);
        if (pending.action === "follow") {
          setFbFollowed(true);
          toast.success("Welcome back! Marked Facebook follow ready to claim.");
        } else {
          setFbLiked(true);
          toast.success("Welcome back! Marked Facebook post like ready to claim.");
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        completeOnReturn();
      }
    };

    window.addEventListener("focus", completeOnReturn);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", completeOnReturn);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [state.rules.autoCheckOnReturn]);

  const menuItemNames = useMemo(() => {
    const names = items.map((item) => item.name).filter(Boolean);
    if (names.length > 0) return names;
    return ["Iced Spanish Latte", "Ube Latte", "Caramel Macchiato", "Americano", "Matcha Latte"];
  }, [items]);

  const pointsGoal = Math.max(1, loyalty.pointsToRedeem || 100);
  const rewardLabel = loyalty.rewardLabel || "Free regular drink";
  const { rules } = state;

  const customerClaims = useMemo(
    () => getCustomerClaims(state.claims, state.activeCustomerName),
    [state.claims, state.activeCustomerName],
  );

  const earnedFromClaims = useMemo(
    () => customerClaims.filter((c) => c.status === "approved").reduce((s, c) => s + c.points, 0),
    [customerClaims],
  );
  const pendingFromClaims = useMemo(
    () => customerClaims.filter((c) => c.status === "pending").reduce((s, c) => s + c.points, 0),
    [customerClaims],
  );

  const currentPoints = state.startingPoints + earnedFromClaims;
  const progressPct = Math.min(100, Math.round((currentPoints / pointsGoal) * 100));
  const rewardsUnlocked = Math.floor(currentPoints / pointsGoal);
  const pointsRemaining = Math.max(0, pointsGoal - (currentPoints % pointsGoal));

  const hasClaimOfKind = (kind: ReviewRewardTaskKind) =>
    customerClaims.find((c) => c.kind === kind && c.status !== "rejected");

  const activeReviewClaim = hasClaimOfKind("review");
  const activeIgClaim = hasClaimOfKind("instagram");
  const activeFbClaim = hasClaimOfKind("facebook");

  const potentialRemaining =
    (activeReviewClaim ? 0 : calcClaimPoints("review", rules)) +
    (activeIgClaim
      ? 0
      : calcClaimPoints("instagram", rules, { completedFollow: true, completedLike: true })) +
    (activeFbClaim
      ? 0
      : calcClaimPoints("facebook", rules, { completedFollow: true, completedLike: true }));

  const approvedReviews = useMemo(
    () =>
      state.claims
        .filter((c) => c.kind === "review" && c.status === "approved")
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [state.claims],
  );

  const ratingSummary = useMemo(() => {
    const count = approvedReviews.length;
    if (count === 0) {
      return {
        avg: 0,
        count: 0,
        breakdown: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, pct: 0 })),
      };
    }
    const sum = approvedReviews.reduce((acc, r) => acc + (r.rating ?? 0), 0);
    const breakdown = [5, 4, 3, 2, 1].map((stars) => {
      const c = approvedReviews.filter((r) => Math.round(r.rating ?? 0) === stars).length;
      return { stars, count: c, pct: Math.round((c / count) * 100) };
    });
    return { avg: sum / count, count, breakdown };
  }, [approvedReviews]);

  const moderationStats = useMemo(() => {
    const pending = state.claims.filter((c) => c.status === "pending").length;
    const approved = state.claims.filter((c) => c.status === "approved").length;
    const rejected = state.claims.filter((c) => c.status === "rejected").length;
    const totalAwarded = state.claims
      .filter((c) => c.status === "approved")
      .reduce((sum, c) => sum + c.points, 0);
    return { pending, approved, rejected, total: state.claims.length, totalAwarded };
  }, [state.claims]);

  const filteredModerationClaims = useMemo(() => {
    const sorted = [...state.claims].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    if (moderationFilter === "all") return sorted;
    return sorted.filter((c) => c.status === moderationFilter);
  }, [state.claims, moderationFilter]);

  const maxTaskTotal = maxDailySocialPoints(rules);
  const safeIgUrl = sanitizeHttpUrl(rules.instagramUrl);
  const safeIgPostUrl = sanitizeHttpUrl(rules.instagramPostUrl || rules.instagramUrl);
  const safeFbUrl = sanitizeHttpUrl(rules.facebookUrl);
  const safeFbPostUrl = sanitizeHttpUrl(rules.facebookPostUrl || rules.facebookUrl);

  function startSocialStep(platform: "instagram" | "facebook", action: "follow" | "like") {
    if (!rules.autoCheckOnReturn) return;
    pendingReturnRef.current = { platform, action, openedAt: Date.now() };
    if (platform === "instagram") {
      setIgWaitingAction(action);
    } else {
      setFbWaitingAction(action);
    }
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag].slice(0, 4),
    );
  }

  function handleScreenshotPick(
    file: File | undefined,
    setter: (value: { dataUrl: string; name: string } | null) => void,
  ) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file (JPG, PNG, or WebP).");
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      toast.error("Screenshot must be 3 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setter({ dataUrl: reader.result, name: file.name });
        toast.success("Screenshot attached for this demo.");
      }
    };
    reader.onerror = () => {
      toast.error("Could not read that image. Try another file.");
    };
    reader.readAsDataURL(file);
  }

  function handleSubmitReview() {
    if (!rules.enabled) {
      toast.error("Review & social rewards are currently turned off in Rules.");
      return;
    }
    const cleanName = state.activeCustomerName.trim();
    if (!cleanName) {
      toast.error("Enter your name before submitting a review.");
      return;
    }
    const cleanComment = reviewComment.trim();
    if (cleanComment.length < 6) {
      toast.error("Write a short note (at least 6 characters) about your visit.");
      return;
    }
    const pts = calcClaimPoints("review", rules);
    const status: ClaimStatus = rules.autoApproveReviews ? "approved" : "pending";
    const claim: ReviewRewardClaim = {
      id: `rev-${Date.now()}`,
      kind: "review",
      customerName: cleanName,
      ...(state.activeCustomerPhone.trim()
        ? { customerPhone: state.activeCustomerPhone.trim() }
        : {}),
      createdAt: new Date().toISOString(),
      ...(status === "approved" ? { reviewedAt: new Date().toISOString() } : {}),
      status,
      points: pts,
      rating,
      ...(selectedItem ? { itemName: selectedItem } : {}),
      comment: cleanComment,
      ...(selectedTags.length > 0 ? { tags: selectedTags } : {}),
    };
    setState((prev) => ({ ...prev, claims: [claim, ...prev.claims] }));
    setReviewComment("");
    toast.success(
      status === "approved"
        ? `Review posted! +${pts} pts added to your balance.`
        : `Review sent for quick staff check (+${pts} pts pending).`,
    );
  }

  function handleSubmitSocial(platform: "instagram" | "facebook") {
    if (!rules.enabled) {
      toast.error("Review & social rewards are currently turned off in Rules.");
      return;
    }
    const cleanName = state.activeCustomerName.trim();
    if (!cleanName) {
      toast.error("Enter your name before claiming social points.");
      return;
    }
    const isIg = platform === "instagram";
    const followed = isIg ? igFollowed : fbFollowed;
    const liked = isIg ? igLiked : fbLiked;
    const handle = (isIg ? igHandle : fbHandle).trim();
    const screenshot = isIg ? igScreenshot : fbScreenshot;

    if (!followed && !liked) {
      toast.error(`Confirm you followed or liked on ${isIg ? "Instagram" : "Facebook"} first.`);
      return;
    }
    if (!handle) {
      toast.error(
        isIg
          ? "Enter your Instagram handle so staff can verify it."
          : "Enter your Facebook profile name so staff can verify it.",
      );
      return;
    }
    if (rules.requireScreenshot && !screenshot) {
      toast.error("Attach a quick screenshot proof to submit this claim.");
      return;
    }

    const pts = calcClaimPoints(platform, rules, {
      completedFollow: followed,
      completedLike: liked,
    });
    const status: ClaimStatus = rules.autoApproveSocial ? "approved" : "pending";
    const claim: ReviewRewardClaim = {
      id: `${isIg ? "ig" : "fb"}-${Date.now()}`,
      kind: platform,
      customerName: cleanName,
      ...(state.activeCustomerPhone.trim()
        ? { customerPhone: state.activeCustomerPhone.trim() }
        : {}),
      createdAt: new Date().toISOString(),
      ...(status === "approved" ? { reviewedAt: new Date().toISOString() } : {}),
      status,
      points: pts,
      handle: isIg && !handle.startsWith("@") ? `@${handle}` : handle,
      completedFollow: followed,
      completedLike: liked,
      ...(screenshot
        ? { screenshotDataUrl: screenshot.dataUrl, screenshotName: screenshot.name }
        : {}),
    };

    setState((prev) => ({ ...prev, claims: [claim, ...prev.claims] }));
    if (isIg) {
      setIgFollowed(false);
      setIgLiked(false);
      setIgHandle("");
      setIgScreenshot(null);
      if (igFileRef.current) igFileRef.current.value = "";
    } else {
      setFbFollowed(false);
      setFbLiked(false);
      setFbHandle("");
      setFbScreenshot(null);
      if (fbFileRef.current) fbFileRef.current.value = "";
    }

    toast.success(
      status === "approved"
        ? `${isIg ? "Instagram" : "Facebook"} bonus credited! +${pts} pts added.`
        : `${isIg ? "Instagram" : "Facebook"} claim queued for staff check (+${pts} pts pending).`,
    );
  }

  function handleApproveClaim(id: string) {
    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) => {
        if (c.id !== id) return c;
        const { staffNote: _removed, ...rest } = c;
        return {
          ...rest,
          status: "approved",
          reviewedAt: new Date().toISOString(),
        };
      }),
    }));
    const target = state.claims.find((c) => c.id === id);
    toast.success(
      target
        ? `Approved ${target.customerName} (+${target.points} pts awarded).`
        : "Claim approved.",
    );
  }

  function handleRejectClaim(id: string) {
    const note = rejectNote.trim();
    setState((prev) => ({
      ...prev,
      claims: prev.claims.map((c) => {
        if (c.id !== id) return c;
        return {
          ...c,
          status: "rejected",
          reviewedAt: new Date().toISOString(),
          ...(note ? { staffNote: note } : {}),
        };
      }),
    }));
    setRejectDraftId(null);
    setRejectNote("");
    toast.success("Claim marked as rejected.");
  }

  function handleDeleteClaim(id: string) {
    setState((prev) => ({
      ...prev,
      claims: prev.claims.filter((c) => c.id !== id),
    }));
    toast.success("Entry removed from prototype.");
  }

  function patchRules(patch: Partial<ReviewRewardsRules>) {
    setState((prev) => ({
      ...prev,
      rules: { ...prev.rules, ...patch },
    }));
  }

  function handleResetDemo() {
    clearPrototypeState();
    setState(createDefaultPrototypeState(cafeName));
    setReviewComment("");
    setIgFollowed(false);
    setIgLiked(false);
    setIgHandle("");
    setIgScreenshot(null);
    setFbFollowed(false);
    setFbLiked(false);
    setFbHandle("");
    setFbScreenshot(null);
    setRejectDraftId(null);
    setRejectNote("");
    toast.success("Prototype reset to sample cafe data.");
  }

  const displayStarValue = hoverRating ?? rating;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <Link
            to="/"
            className="font-display text-lg font-extrabold tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            {cafeName}
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground sm:flex">
            <Link
              to="/"
              className="transition-colors hover:text-foreground hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Menu
            </Link>
            <Link
              to="/staff"
              className="transition-colors hover:text-foreground hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Staff
            </Link>
            <Link
              to="/menu-preview"
              className="transition-colors hover:text-foreground hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0"
            >
              Preview
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetDemo}
              className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <RotateCcw className="size-3.5" />
              Reset Demo
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Title & interactive view switcher */}
        <section className="flex flex-col gap-5 border-b border-border pb-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Interactive prototype · Saved locally in your browser
            </p>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl [text-wrap:balance]">
              Review &amp; Social Rewards
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Let customers earn loyalty points by leaving a review and following or liking your
              Instagram and Facebook pages—with a staff verification queue before points are added.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Prototype views"
            className="inline-flex w-full items-center gap-1 rounded-lg bg-secondary p-1 sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === "customer"}
              onClick={() => setView("customer")}
              className={`flex-1 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:flex-none ${
                view === "customer"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Customer Flow
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "staff"}
              onClick={() => setView("staff")}
              className={`flex-1 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:flex-none ${
                view === "staff"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Staff Queue ({moderationStats.pending})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "rules"}
              onClick={() => setView("rules")}
              className={`flex-1 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:flex-none ${
                view === "rules"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Point Rules
            </button>
          </div>
        </section>

        {!rules.enabled && view === "customer" ? (
          <div className="rounded-xl border border-border bg-card px-5 py-4 text-sm text-muted-foreground">
            Review and social rewards are currently turned off. Open{" "}
            <button
              type="button"
              onClick={() => setView("rules")}
              className="font-semibold text-primary underline underline-offset-4"
            >
              Point Rules
            </button>{" "}
            to turn them back on.
          </div>
        ) : null}

        {/* VIEW 1: CUSTOMER FLOW */}
        {view === "customer" ? (
          <div className="space-y-8">
            {/* Full-width 4-column summary strip */}
            <section className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-4 lg:gap-6">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Points balance</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                  {currentPoints} pts
                </p>
                <p className="text-xs text-muted-foreground">
                  {pendingFromClaims > 0
                    ? `${pendingFromClaims} pts pending check`
                    : `${state.activeCustomerName}`}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Available bonus</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-primary">
                  +{potentialRemaining} pts
                </p>
                <p className="text-xs text-muted-foreground">
                  From remaining review &amp; social steps
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Reward target</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                  {pointsGoal} pts
                </p>
                <p className="truncate text-xs text-muted-foreground">{rewardLabel}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-muted-foreground">Progress</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {progressPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {rewardsUnlocked > 0
                    ? `${rewardsUnlocked} reward${rewardsUnlocked === 1 ? "" : "s"} unlocked`
                    : `${pointsRemaining} pts away from free reward`}
                </p>
              </div>
            </section>

            {/* 2-column main workspace */}
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
              {/* Left: Earn points actions */}
              <div className="rounded-xl border border-border bg-card">
                {/* Active customer switcher strip */}
                <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-end">
                  <div className="grid flex-1 gap-1.5">
                    <Label htmlFor="proto-customer-name" className="text-xs font-medium">
                      Trying as customer
                    </Label>
                    <Input
                      id="proto-customer-name"
                      value={state.activeCustomerName}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, activeCustomerName: e.target.value }))
                      }
                      placeholder="Bea Santos"
                      className="h-9"
                    />
                  </div>
                  <div className="grid flex-1 gap-1.5">
                    <Label htmlFor="proto-customer-phone" className="text-xs font-medium">
                      Mobile number (optional)
                    </Label>
                    <Input
                      id="proto-customer-phone"
                      value={state.activeCustomerPhone}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, activeCustomerPhone: e.target.value }))
                      }
                      placeholder="09171234567"
                      className="h-9 font-mono tabular-nums"
                    />
                  </div>
                </div>

                {/* Step 1: Write a Review */}
                <section className="space-y-4 px-5 py-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="font-display text-lg font-bold text-foreground">
                        01. Leave a cafe review
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Share a quick rating and note about your order.
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      +{calcClaimPoints("review", rules)} pts
                    </span>
                  </div>

                  {activeReviewClaim ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
                      <div className="space-y-0.5">
                        <StatusLabel status={activeReviewClaim.status} />
                        <p className="text-xs text-muted-foreground">
                          {activeReviewClaim.rating}/5 stars
                          {activeReviewClaim.itemName
                            ? ` · ${activeReviewClaim.itemName}`
                            : ""} · {formatRelativeTime(activeReviewClaim.createdAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setView("staff")}
                        className="h-8 text-xs font-semibold text-primary"
                      >
                        View in Staff Queue
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <span className="block text-xs font-medium text-muted-foreground">
                            Your rating
                          </span>
                          <div
                            className="flex items-center gap-1"
                            role="group"
                            aria-label="Star rating"
                          >
                            {[1, 2, 3, 4, 5].map((value) => (
                              <button
                                key={value}
                                type="button"
                                aria-label={`Rate ${value} out of 5 stars`}
                                aria-pressed={rating === value}
                                onMouseEnter={() => setHoverRating(value)}
                                onMouseLeave={() => setHoverRating(null)}
                                onClick={() => setRating(value)}
                                className="rounded-md p-1 transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Star
                                  className={`size-6 ${
                                    value <= displayStarValue
                                      ? "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
                                      : "text-border"
                                  }`}
                                />
                              </button>
                            ))}
                            <span className="ml-2 font-mono text-xs font-medium tabular-nums text-muted-foreground">
                              {rating}/5
                            </span>
                          </div>
                        </div>

                        <div className="grid min-w-[180px] flex-1 gap-1.5 sm:max-w-xs">
                          <Label htmlFor="review-item-select" className="text-xs font-medium">
                            Item ordered
                          </Label>
                          <select
                            id="review-item-select"
                            value={selectedItem}
                            onChange={(e) => setSelectedItem(e.target.value)}
                            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {menuItemNames.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-muted-foreground">
                          Quick highlights (optional)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_REVIEW_TAGS.map((tag) => {
                            const active = selectedTags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleTag(tag)}
                                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-background text-foreground hover:bg-secondary"
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="review-comment" className="text-xs font-medium">
                            Your review
                          </Label>
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            {reviewComment.length}/{MAX_REVIEW_CHARS}
                          </span>
                        </div>
                        <Textarea
                          id="review-comment"
                          value={reviewComment}
                          maxLength={MAX_REVIEW_CHARS}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="How was your drink, pickup wait, or pastry?"
                          rows={3}
                          className="resize-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-muted-foreground">
                          {rules.autoApproveReviews
                            ? "Auto-approve is on — points credit immediately."
                            : "Reviewed by staff before points are credited."}
                        </p>
                        <Button
                          type="button"
                          onClick={handleSubmitReview}
                          disabled={!rules.enabled}
                          className="h-10 rounded-lg px-5 text-sm font-semibold whitespace-nowrap shrink-0"
                        >
                          Submit Review
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Step 2: Instagram Follow & Like */}
                <section className="space-y-4 border-t border-border px-5 py-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <InstagramIcon className="mt-0.5 size-5 shrink-0 text-foreground" />
                      <div className="space-y-0.5">
                        <h2 className="font-display text-lg font-bold text-foreground">
                          02. Follow &amp; like on Instagram
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          {rules.instagramHandle} · Follow (+{rules.instagramFollowPoints} pts) and
                          like our latest post (+{rules.instagramLikePoints} pts).
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      +
                      {calcClaimPoints("instagram", rules, {
                        completedFollow: true,
                        completedLike: true,
                      })}{" "}
                      pts
                    </span>
                  </div>

                  {activeIgClaim ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
                      <div className="space-y-0.5">
                        <StatusLabel status={activeIgClaim.status} />
                        <p className="text-xs text-muted-foreground">
                          {activeIgClaim.handle} · {claimTaskTitle(activeIgClaim)} ·{" "}
                          {formatRelativeTime(activeIgClaim.createdAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setView("staff")}
                        className="h-8 text-xs font-semibold text-primary"
                      >
                        View in Staff Queue
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2">
                        {safeIgUrl ? (
                          <a
                            href={safeIgUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => startSocialStep("instagram", "follow")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary whitespace-nowrap shrink-0"
                          >
                            Follow on Instagram
                            <ExternalLink className="size-3.5" />
                          </a>
                        ) : null}
                        {safeIgPostUrl ? (
                          <a
                            href={safeIgPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => startSocialStep("instagram", "like")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary whitespace-nowrap shrink-0"
                          >
                            Like latest post
                            <ExternalLink className="size-3.5" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          aria-pressed={igFollowed}
                          onClick={() => setIgFollowed((v) => !v)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            igFollowed
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-foreground hover:bg-secondary"
                          }`}
                        >
                          {igFollowed ? (
                            <Check className="size-3.5" />
                          ) : (
                            <UserPlus className="size-3.5" />
                          )}
                          Followed (+{rules.instagramFollowPoints})
                        </button>
                        <button
                          type="button"
                          aria-pressed={igLiked}
                          onClick={() => setIgLiked((v) => !v)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            igLiked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-foreground hover:bg-secondary"
                          }`}
                        >
                          {igLiked ? (
                            <Check className="size-3.5" />
                          ) : (
                            <Heart className="size-3.5" />
                          )}
                          Liked post (+{rules.instagramLikePoints})
                        </button>
                      </div>
                      {igWaitingAction ? (
                        <p className="text-xs font-medium text-primary">
                          Instagram opened — tap {igWaitingAction === "follow" ? "Follow" : "Like"},
                          then return to this tab to auto-check your step.
                        </p>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <div className="grid gap-1.5">
                          <Label htmlFor="ig-handle-input" className="text-xs font-medium">
                            Your Instagram handle
                          </Label>
                          <Input
                            id="ig-handle-input"
                            value={igHandle}
                            onChange={(e) => setIgHandle(e.target.value)}
                            placeholder="@yourhandle"
                            className="h-9"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            ref={igFileRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleScreenshotPick(e.target.files?.[0], setIgScreenshot)
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => igFileRef.current?.click()}
                            className="h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <ImagePlus className="size-3.5" />
                            {igScreenshot ? "Change screenshot" : "Add screenshot"}
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleSubmitSocial("instagram")}
                            disabled={!rules.enabled}
                            className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Claim +
                            {calcClaimPoints("instagram", rules, {
                              completedFollow: igFollowed,
                              completedLike: igLiked,
                            })}{" "}
                            pts
                          </Button>
                        </div>
                      </div>

                      {igScreenshot ? (
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="truncate">Attached: {igScreenshot.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIgScreenshot(null);
                              if (igFileRef.current) igFileRef.current.value = "";
                            }}
                            className="inline-flex items-center gap-1 font-medium text-foreground hover:text-destructive"
                          >
                            <X className="size-3" />
                            Remove
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Instagram does not allow automatic follow checks, so staff quickly verify
                          your handle{rules.requireScreenshot ? " and screenshot" : ""}.
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* Step 3: Facebook Follow & Like */}
                <section className="space-y-4 border-t border-border px-5 py-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <FacebookIcon className="mt-0.5 size-5 shrink-0 text-foreground" />
                      <div className="space-y-0.5">
                        <h2 className="font-display text-lg font-bold text-foreground">
                          03. Follow &amp; like on Facebook
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          {rules.facebookPageName} · Follow (+{rules.facebookFollowPoints} pts) and
                          like our pinned post (+{rules.facebookLikePoints} pts).
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      +
                      {calcClaimPoints("facebook", rules, {
                        completedFollow: true,
                        completedLike: true,
                      })}{" "}
                      pts
                    </span>
                  </div>

                  {activeFbClaim ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
                      <div className="space-y-0.5">
                        <StatusLabel status={activeFbClaim.status} />
                        <p className="text-xs text-muted-foreground">
                          {activeFbClaim.handle} · {claimTaskTitle(activeFbClaim)} ·{" "}
                          {formatRelativeTime(activeFbClaim.createdAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setView("staff")}
                        className="h-8 text-xs font-semibold text-primary"
                      >
                        View in Staff Queue
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2">
                        {safeFbUrl ? (
                          <a
                            href={safeFbUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => startSocialStep("facebook", "follow")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary whitespace-nowrap shrink-0"
                          >
                            Follow on Facebook
                            <ExternalLink className="size-3.5" />
                          </a>
                        ) : null}
                        {safeFbPostUrl ? (
                          <a
                            href={safeFbPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => startSocialStep("facebook", "like")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary whitespace-nowrap shrink-0"
                          >
                            Like pinned post
                            <ExternalLink className="size-3.5" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          aria-pressed={fbFollowed}
                          onClick={() => setFbFollowed((v) => !v)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            fbFollowed
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-foreground hover:bg-secondary"
                          }`}
                        >
                          {fbFollowed ? (
                            <Check className="size-3.5" />
                          ) : (
                            <UserPlus className="size-3.5" />
                          )}
                          Followed page (+{rules.facebookFollowPoints})
                        </button>
                        <button
                          type="button"
                          aria-pressed={fbLiked}
                          onClick={() => setFbLiked((v) => !v)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            fbLiked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-foreground hover:bg-secondary"
                          }`}
                        >
                          {fbLiked ? (
                            <Check className="size-3.5" />
                          ) : (
                            <ThumbsUp className="size-3.5" />
                          )}
                          Liked post (+{rules.facebookLikePoints})
                        </button>
                      </div>
                      {fbWaitingAction ? (
                        <p className="text-xs font-medium text-primary">
                          Facebook opened — tap {fbWaitingAction === "follow" ? "Follow" : "Like"},
                          then return to this tab to auto-check your step.
                        </p>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <div className="grid gap-1.5">
                          <Label htmlFor="fb-handle-input" className="text-xs font-medium">
                            Your Facebook name
                          </Label>
                          <Input
                            id="fb-handle-input"
                            value={fbHandle}
                            onChange={(e) => setFbHandle(e.target.value)}
                            placeholder="Bea Santos"
                            className="h-9"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            ref={fbFileRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleScreenshotPick(e.target.files?.[0], setFbScreenshot)
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => fbFileRef.current?.click()}
                            className="h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <ImagePlus className="size-3.5" />
                            {fbScreenshot ? "Change screenshot" : "Add screenshot"}
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleSubmitSocial("facebook")}
                            disabled={!rules.enabled}
                            className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Claim +
                            {calcClaimPoints("facebook", rules, {
                              completedFollow: fbFollowed,
                              completedLike: fbLiked,
                            })}{" "}
                            pts
                          </Button>
                        </div>
                      </div>

                      {fbScreenshot ? (
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="truncate">Attached: {fbScreenshot.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setFbScreenshot(null);
                              if (fbFileRef.current) fbFileRef.current.value = "";
                            }}
                            className="inline-flex items-center gap-1 font-medium text-foreground hover:text-destructive"
                          >
                            <X className="size-3" />
                            Remove
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Staff can confirm your page follow or post like in one click from the
                          Staff Queue tab.
                        </p>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* Right: Live Verified Reviews Wall & Points Activity */}
              <div className="space-y-6">
                <section className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-foreground">
                        Customer Reviews
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Approved reviews appear live on this wall
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                        {ratingSummary.count > 0 ? ratingSummary.avg.toFixed(1) : "—"}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {ratingSummary.count} {ratingSummary.count === 1 ? "review" : "reviews"}
                      </p>
                    </div>
                  </div>

                  {/* Rating distribution */}
                  <div className="space-y-1.5 border-b border-border py-4">
                    {ratingSummary.breakdown.map((row) => (
                      <div key={row.stars} className="flex items-center gap-2.5 text-xs">
                        <span className="w-8 font-mono tabular-nums text-muted-foreground">
                          {row.stars}★
                        </span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                        <span className="w-6 text-right font-mono tabular-nums text-muted-foreground">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Reviews feed */}
                  {approvedReviews.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      No approved reviews yet. Submit one and approve it in the Staff Queue.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {approvedReviews.map((review) => (
                        <li key={review.id} className="space-y-2 py-4 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {review.customerName}
                            </span>
                            <StarDisplay rating={review.rating ?? 5} />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {[
                              review.itemName,
                              formatRelativeTime(review.createdAt),
                              `Verified review · +${review.points} pts`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <p className="text-sm leading-relaxed text-foreground">
                            {review.comment}
                          </p>
                          {review.tags && review.tags.length > 0 ? (
                            <p className="text-xs text-muted-foreground">
                              {review.tags.join(" · ")}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Active customer points activity */}
                <section className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-baseline justify-between gap-2 border-b border-border pb-3">
                    <h2 className="font-display text-base font-bold text-foreground">
                      Points Activity
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      {state.activeCustomerName || "Customer"}
                    </span>
                  </div>

                  {customerClaims.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Complete a review or social step on the left to see points move here.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {customerClaims.map((claim) => (
                        <li key={claim.id} className="flex items-center justify-between gap-3 py-3">
                          <div className="min-w-0 space-y-0.5">
                            <p className="truncate text-sm font-medium text-foreground">
                              {claimTaskTitle(claim)}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <StatusLabel status={claim.status} />
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(claim.createdAt)}</span>
                            </div>
                          </div>
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                              claim.status === "approved"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : claim.status === "rejected"
                                  ? "text-muted-foreground line-through"
                                  : "text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            +{claim.points} pts
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </div>
        ) : null}

        {/* VIEW 2: STAFF MODERATION QUEUE */}
        {view === "staff" ? (
          <div className="space-y-6">
            <section className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-4 lg:gap-6">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Pending checks</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-amber-700 dark:text-amber-400">
                  {moderationStats.pending}
                </p>
                <p className="text-xs text-muted-foreground">Waiting for staff confirmation</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Approved claims</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                  {moderationStats.approved}
                </p>
                <p className="text-xs text-muted-foreground">Reviews &amp; social bonuses</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Points awarded</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-primary">
                  {moderationStats.totalAwarded} pts
                </p>
                <p className="text-xs text-muted-foreground">Total approved in this demo</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Average rating</p>
                <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                  {ratingSummary.count > 0 ? `${ratingSummary.avg.toFixed(1)} / 5` : "—"}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {ratingSummary.count} published {ratingSummary.count === 1 ? "review" : "reviews"}
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <div className="inline-flex items-center gap-1 rounded-lg bg-secondary p-1">
                  {(
                    [
                      { id: "pending", label: `Pending (${moderationStats.pending})` },
                      { id: "approved", label: `Approved (${moderationStats.approved})` },
                      { id: "rejected", label: `Rejected (${moderationStats.rejected})` },
                      { id: "all", label: `All (${moderationStats.total})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setModerationFilter(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        moderationFilter === tab.id
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Approving immediately adds points to the customer balance.
                </p>
              </div>

              {filteredModerationClaims.length === 0 ? (
                <div className="px-5 py-14 text-center text-sm text-muted-foreground">
                  No claims in this filter right now. Submit a review or social bonus in Customer
                  Flow to test approval.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {filteredModerationClaims.map((claim) => {
                    const isRejecting = rejectDraftId === claim.id;
                    return (
                      <li key={claim.id} className="space-y-3 px-5 py-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span className="text-sm font-bold text-foreground">
                                {claim.customerName}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {claimTaskTitle(claim)}
                              </span>
                              <span aria-hidden="true" className="text-xs text-muted-foreground">
                                ·
                              </span>
                              <StatusLabel status={claim.status} />
                            </div>

                            <p className="text-xs text-muted-foreground">
                              {[
                                claim.customerPhone,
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
                                {claim.rating ? <StarDisplay rating={claim.rating} /> : null}
                                <p className="text-sm leading-relaxed text-foreground">
                                  {claim.comment}
                                </p>
                              </div>
                            ) : null}

                            {claim.staffNote ? (
                              <p className="text-xs text-destructive">
                                Rejection note: {claim.staffNote}
                              </p>
                            ) : null}

                            {claim.screenshotDataUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewClaim(claim)}
                                className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-primary hover:underline"
                              >
                                <ImagePlus className="size-3.5" />
                                View screenshot proof ({claim.screenshotName || "image"})
                              </button>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {claim.status !== "approved" ? (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleApproveClaim(claim.id)}
                                className="h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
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
                                onClick={() => {
                                  setRejectDraftId(claim.id);
                                  setRejectNote("");
                                }}
                                className="h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0"
                              >
                                Reject
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete claim by ${claim.customerName}`}
                              onClick={() => handleDeleteClaim(claim.id)}
                              className="h-9 px-2.5 text-muted-foreground hover:text-destructive"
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
                              placeholder="Optional reason (e.g., handle not found in followers)"
                              className="h-9 flex-1 text-xs"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                onClick={() => handleRejectClaim(claim.id)}
                                className="h-9 rounded-lg px-3.5 text-xs font-semibold"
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
                                className="h-9 rounded-lg px-3 text-xs"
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
              )}
            </section>
          </div>
        ) : null}

        {/* VIEW 3: POINT RULES & SOCIAL LINKS */}
        {view === "rules" ? (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
            <section className="space-y-6 rounded-xl border border-border bg-card p-6">
              <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Reward Points &amp; Verification
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Adjust values live and switch back to Customer Flow to see them update.
                  </p>
                </div>
                <Switch
                  checked={rules.enabled}
                  onCheckedChange={(checked) => patchRules({ enabled: checked })}
                  aria-label="Enable review and social rewards"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="rule-review-pts" className="text-xs font-medium">
                    Cafe review points
                  </Label>
                  <Input
                    id="rule-review-pts"
                    type="number"
                    min={0}
                    max={500}
                    value={rules.reviewPoints}
                    onChange={(e) => patchRules({ reviewPoints: parseNonNegative(e.target.value) })}
                    className="h-9 font-mono tabular-nums"
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="rule-ig-follow" className="text-xs font-medium">
                    Instagram follow points
                  </Label>
                  <Input
                    id="rule-ig-follow"
                    type="number"
                    min={0}
                    max={500}
                    value={rules.instagramFollowPoints}
                    onChange={(e) =>
                      patchRules({ instagramFollowPoints: parseNonNegative(e.target.value) })
                    }
                    className="h-9 font-mono tabular-nums"
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="rule-ig-like" className="text-xs font-medium">
                    Instagram like post points
                  </Label>
                  <Input
                    id="rule-ig-like"
                    type="number"
                    min={0}
                    max={500}
                    value={rules.instagramLikePoints}
                    onChange={(e) =>
                      patchRules({ instagramLikePoints: parseNonNegative(e.target.value) })
                    }
                    className="h-9 font-mono tabular-nums"
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="rule-fb-follow" className="text-xs font-medium">
                    Facebook follow page points
                  </Label>
                  <Input
                    id="rule-fb-follow"
                    type="number"
                    min={0}
                    max={500}
                    value={rules.facebookFollowPoints}
                    onChange={(e) =>
                      patchRules({ facebookFollowPoints: parseNonNegative(e.target.value) })
                    }
                    className="h-9 font-mono tabular-nums"
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="rule-fb-like" className="text-xs font-medium">
                    Facebook like post points
                  </Label>
                  <Input
                    id="rule-fb-like"
                    type="number"
                    min={0}
                    max={500}
                    value={rules.facebookLikePoints}
                    onChange={(e) =>
                      patchRules({ facebookLikePoints: parseNonNegative(e.target.value) })
                    }
                    className="h-9 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="rule-ig-handle" className="text-xs font-medium">
                    Instagram handle
                  </Label>
                  <Input
                    id="rule-ig-handle"
                    value={rules.instagramHandle}
                    onChange={(e) => patchRules({ instagramHandle: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rule-ig-url" className="text-xs font-medium">
                    Instagram profile URL
                  </Label>
                  <Input
                    id="rule-ig-url"
                    value={rules.instagramUrl}
                    onChange={(e) => patchRules({ instagramUrl: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="rule-ig-post-url" className="text-xs font-medium">
                    Instagram post URL (for Like button)
                  </Label>
                  <Input
                    id="rule-ig-post-url"
                    value={rules.instagramPostUrl}
                    onChange={(e) => patchRules({ instagramPostUrl: e.target.value })}
                    placeholder="https://instagram.com/p/..."
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rule-fb-name" className="text-xs font-medium">
                    Facebook page name
                  </Label>
                  <Input
                    id="rule-fb-name"
                    value={rules.facebookPageName}
                    onChange={(e) => patchRules({ facebookPageName: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rule-fb-url" className="text-xs font-medium">
                    Facebook page URL
                  </Label>
                  <Input
                    id="rule-fb-url"
                    value={rules.facebookUrl}
                    onChange={(e) => patchRules({ facebookUrl: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="rule-fb-post-url" className="text-xs font-medium">
                    Facebook pinned post URL (for Like button)
                  </Label>
                  <Input
                    id="rule-fb-post-url"
                    value={rules.facebookPostUrl}
                    onChange={(e) => patchRules({ facebookPostUrl: e.target.value })}
                    placeholder="https://facebook.com/..."
                    className="h-9"
                  />
                </div>
              </div>

              <div className="space-y-4 border-t border-border pt-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Auto-check step when customer returns
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Automatically checks Follow or Like once the customer taps back from Instagram
                      or Facebook.
                    </p>
                  </div>
                  <Switch
                    checked={rules.autoCheckOnReturn}
                    onCheckedChange={(checked) => patchRules({ autoCheckOnReturn: checked })}
                    aria-label="Auto-check step when customer returns"
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Auto-approve reviews</p>
                    <p className="text-xs text-muted-foreground">
                      Publish reviews and award points immediately without staff moderation.
                    </p>
                  </div>
                  <Switch
                    checked={rules.autoApproveReviews}
                    onCheckedChange={(checked) => patchRules({ autoApproveReviews: checked })}
                    aria-label="Auto-approve reviews"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Auto-approve IG &amp; Facebook claims
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Credit points immediately for quick demo testing. Keep off in production to
                      prevent fake claims.
                    </p>
                  </div>
                  <Switch
                    checked={rules.autoApproveSocial}
                    onCheckedChange={(checked) => patchRules({ autoApproveSocial: checked })}
                    aria-label="Auto-approve Instagram and Facebook claims"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Require screenshot proof for social bonuses
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Asks customers to attach a quick screenshot of their follow/like.
                    </p>
                  </div>
                  <Switch
                    checked={rules.requireScreenshot}
                    onCheckedChange={(checked) => patchRules({ requireScreenshot: checked })}
                    aria-label="Require screenshot proof"
                  />
                </div>
              </div>
            </section>

            {/* Economics preview */}
            <aside className="space-y-5 rounded-xl border border-border bg-card p-6">
              <div className="space-y-1 border-b border-border pb-4">
                <h2 className="font-display text-lg font-bold text-foreground">Reward Economics</h2>
                <p className="text-xs text-muted-foreground">
                  Compared against your active {rewardLabel} goal ({pointsGoal} pts)
                </p>
              </div>

              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Cafe review</dt>
                  <dd className="font-mono font-semibold tabular-nums text-foreground">
                    +{rules.reviewPoints} pts
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Instagram follow + like</dt>
                  <dd className="font-mono font-semibold tabular-nums text-foreground">
                    +{rules.instagramFollowPoints + rules.instagramLikePoints} pts
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Facebook follow + like</dt>
                  <dd className="font-mono font-semibold tabular-nums text-foreground">
                    +{rules.facebookFollowPoints + rules.facebookLikePoints} pts
                  </dd>
                </div>
                <div className="flex items-center justify-between border-t border-border pt-3">
                  <dt className="font-semibold text-foreground">Max per customer</dt>
                  <dd className="font-mono text-base font-extrabold tabular-nums text-primary">
                    {maxTaskTotal} pts
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Share of 1 free reward</dt>
                  <dd className="font-mono font-semibold tabular-nums text-foreground">
                    {Math.round((maxTaskTotal / pointsGoal) * 100)}%
                  </dd>
                </div>
              </dl>

              <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
                Note: Meta (Instagram and Facebook) blocks websites from silently triggering follows
                or likes—or reading private activity automatically. Guided deep links with return
                detection plus handle/screenshot confirmation is the smoothest allowed workflow.
              </p>

              <Button
                type="button"
                variant="outline"
                onClick={() => setView("customer")}
                className="h-9 w-full rounded-lg text-xs font-semibold"
              >
                Test in Customer Flow
              </Button>
            </aside>
          </div>
        ) : null}
      </main>

      {/* Screenshot proof preview modal */}
      <Dialog open={previewClaim !== null} onOpenChange={(open) => !open && setPreviewClaim(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Screenshot proof</DialogTitle>
            <DialogDescription>
              {previewClaim
                ? `${previewClaim.customerName} · ${claimTaskTitle(previewClaim)}${
                    previewClaim.handle ? ` · ${previewClaim.handle}` : ""
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {previewClaim?.screenshotDataUrl ? (
            <div className="overflow-hidden rounded-lg border border-border bg-secondary">
              <img
                src={previewClaim.screenshotDataUrl}
                alt={`Screenshot proof submitted by ${previewClaim.customerName}`}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
