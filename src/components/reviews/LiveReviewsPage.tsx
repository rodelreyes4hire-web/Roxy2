import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Heart,
  ImagePlus,
  Star,
  ThumbsUp,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { readSavedCustomerDetails } from "@/lib/order-storage";
import { QUICK_REVIEW_TAGS, formatRelativeTime } from "@/lib/review-rewards-prototype";
import {
  calcReviewRewardPoints,
  resolveReviewRewardsSettings,
  sanitizeHttpUrl,
  validatePhilippineMobile,
  type LoyaltySettings,
  type PublicCustomerReview,
  type ReviewRewardsSettings,
  type ShopItem,
} from "@/lib/shop";

const MAX_REVIEW_CHARS = 280;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_PROOF_DATA_URL_CHARS = 340_000;
const SUBMITTED_CLAIMS_STORAGE_KEY = "roxpresso:review-claims-submitted";

function readSubmittedStorage(phoneKey: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SUBMITTED_CLAIMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, boolean>>;
    return parsed[phoneKey] ?? {};
  } catch {
    return {};
  }
}

function writeSubmittedStorage(phoneKey: string, kind: "review" | "instagram" | "facebook") {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SUBMITTED_CLAIMS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {};
    parsed[phoneKey] = { ...(parsed[phoneKey] ?? {}), [kind]: true };
    window.localStorage.setItem(SUBMITTED_CLAIMS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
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

function StarDisplay({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`size-3.5 ${
            value <= rating
              ? "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
              : "text-border"
          }`}
        />
      ))}
    </span>
  );
}

async function compressProofScreenshot(file: File): Promise<{ dataUrl: string; name: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPG, PNG, or WebP).");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image must be 8 MB or smaller.");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read image."));
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.readAsDataURL(file);
  });

  if (
    rawDataUrl.length <= MAX_PROOF_DATA_URL_CHARS &&
    /^data:image\/(jpeg|webp|png);/i.test(rawDataUrl)
  ) {
    return { dataUrl: rawDataUrl, name: file.name };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not process image."));
    el.src = rawDataUrl;
  });

  const maxDim = 900;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image compression is unavailable in this browser.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.76, 0.62, 0.48]) {
    const compressed = canvas.toDataURL("image/jpeg", quality);
    if (compressed.length <= MAX_PROOF_DATA_URL_CHARS) {
      return { dataUrl: compressed, name: file.name };
    }
  }
  throw new Error("Screenshot is still too large. Please crop it and try again.");
}

export interface SubmitLiveClaimPayload {
  kind: "review" | "instagram" | "facebook";
  customerName: string;
  customerPhone?: string | undefined;
  rating?: number | undefined;
  itemName?: string | undefined;
  comment?: string | undefined;
  tags?: string[] | undefined;
  handle?: string | undefined;
  completedFollow?: boolean | undefined;
  completedLike?: boolean | undefined;
  screenshotDataUrl?: string | undefined;
  screenshotName?: string | undefined;
  orderNumber?: number | undefined;
  pin?: string | undefined;
}

interface LiveReviewsPageProps {
  cafeName: string;
  items: ShopItem[];
  loyalty: LoyaltySettings;
  reviewRewards?: ReviewRewardsSettings | undefined;
  publicReviews?: PublicCustomerReview[] | undefined;
  onSubmitClaim: (
    payload: SubmitLiveClaimPayload,
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
}

export function LiveReviewsPage({
  cafeName,
  items,
  loyalty,
  reviewRewards,
  publicReviews = [],
  onSubmitClaim,
}: LiveReviewsPageProps) {
  const rules = resolveReviewRewardsSettings(reviewRewards);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderNumberInput, setOrderNumberInput] = useState("");
  const [pinInput, setPinInput] = useState("");

  // Review state
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState(items[0]?.name ?? "");
  const [reviewComment, setReviewComment] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [submittingKind, setSubmittingKind] = useState<"review" | "instagram" | "facebook" | null>(
    null,
  );
  const [submittedKinds, setSubmittedKinds] = useState<Record<string, boolean>>({});

  // Instagram state
  const [igFollowed, setIgFollowed] = useState(false);
  const [igLiked, setIgLiked] = useState(false);
  const [igHandle, setIgHandle] = useState("");
  const [igScreenshot, setIgScreenshot] = useState<{ dataUrl: string; name: string } | null>(null);
  const [igWaiting, setIgWaiting] = useState<"follow" | "like" | null>(null);
  const igFileRef = useRef<HTMLInputElement | null>(null);

  // Facebook state
  const [fbFollowed, setFbFollowed] = useState(false);
  const [fbLiked, setFbLiked] = useState(false);
  const [fbHandle, setFbHandle] = useState("");
  const [fbScreenshot, setFbScreenshot] = useState<{ dataUrl: string; name: string } | null>(null);
  const [fbWaiting, setFbWaiting] = useState<"follow" | "like" | null>(null);
  const fbFileRef = useRef<HTMLInputElement | null>(null);

  const pendingReturnRef = useRef<{
    platform: "instagram" | "facebook";
    action: "follow" | "like";
  } | null>(null);

  // Pre-fill saved pickup details from local storage
  useEffect(() => {
    const saved = readSavedCustomerDetails();
    if (!saved) return;
    if (saved.name) setCustomerName((prev) => prev || saved.name);
    if (saved.phone) {
      setCustomerPhone((prev) => prev || saved.phone);
      const checked = validatePhilippineMobile(saved.phone);
      if (checked.ok) {
        const stored = readSubmittedStorage(checked.normalized);
        if (Object.keys(stored).length > 0) {
          setSubmittedKinds((prev) => ({ ...stored, ...prev }));
        }
      }
    }
  }, []);

  // Refresh saved submission indicators when the customer switches mobile number
  useEffect(() => {
    const checked = validatePhilippineMobile(customerPhone);
    if (!checked.ok) return;
    setSubmittedKinds(readSubmittedStorage(checked.normalized));
  }, [customerPhone]);

  // Auto-check the Follow/Like step when the customer returns from IG/FB
  useEffect(() => {
    const completeOnReturn = () => {
      const pending = pendingReturnRef.current;
      if (!pending || !rules.autoCheckOnReturn) return;
      pendingReturnRef.current = null;
      if (pending.platform === "instagram") {
        setIgWaiting(null);
        if (pending.action === "follow") {
          setIgFollowed(true);
          toast.success("Welcome back! Marked Instagram follow ready to claim.");
        } else {
          setIgLiked(true);
          toast.success("Welcome back! Marked Instagram like ready to claim.");
        }
      } else {
        setFbWaiting(null);
        if (pending.action === "follow") {
          setFbFollowed(true);
          toast.success("Welcome back! Marked Facebook follow ready to claim.");
        } else {
          setFbLiked(true);
          toast.success("Welcome back! Marked Facebook like ready to claim.");
        }
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") completeOnReturn();
    };
    window.addEventListener("focus", completeOnReturn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", completeOnReturn);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rules.autoCheckOnReturn]);

  const menuItemNames = useMemo(() => items.map((item) => item.name).filter(Boolean), [items]);

  const ratingSummary = useMemo(() => {
    const count = publicReviews.length;
    if (count === 0) {
      return {
        avg: 0,
        count: 0,
        breakdown: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, pct: 0 })),
      };
    }
    const sum = publicReviews.reduce((acc, r) => acc + r.rating, 0);
    const breakdown = [5, 4, 3, 2, 1].map((stars) => {
      const c = publicReviews.filter((r) => Math.round(r.rating) === stars).length;
      return { stars, count: c, pct: Math.round((c / count) * 100) };
    });
    return { avg: sum / count, count, breakdown };
  }, [publicReviews]);

  const safeIgUrl = sanitizeHttpUrl(rules.instagramUrl);
  const safeIgPostUrl = sanitizeHttpUrl(rules.instagramPostUrl || rules.instagramUrl);
  const safeFbUrl = sanitizeHttpUrl(rules.facebookUrl);
  const safeFbPostUrl = sanitizeHttpUrl(rules.facebookPostUrl || rules.facebookUrl);

  const igAvailable =
    rules.instagramFollowPoints + rules.instagramLikePoints > 0 &&
    Boolean(safeIgUrl || safeIgPostUrl || rules.instagramHandle.trim());
  const fbAvailable =
    rules.facebookFollowPoints + rules.facebookLikePoints > 0 &&
    Boolean(safeFbUrl || safeFbPostUrl || rules.facebookPageName.trim());

  const maxBonusPoints =
    rules.reviewPoints +
    (igAvailable ? rules.instagramFollowPoints + rules.instagramLikePoints : 0) +
    (fbAvailable ? rules.facebookFollowPoints + rules.facebookLikePoints : 0);

  function startSocialStep(platform: "instagram" | "facebook", action: "follow" | "like") {
    if (!rules.autoCheckOnReturn) return;
    pendingReturnRef.current = { platform, action };
    if (platform === "instagram") setIgWaiting(action);
    else setFbWaiting(action);
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag].slice(0, 4),
    );
  }

  async function handlePickFile(
    file: File | undefined,
    setter: (val: { dataUrl: string; name: string } | null) => void,
  ) {
    if (!file) return;
    try {
      const compressed = await compressProofScreenshot(file);
      setter(compressed);
      toast.success("Screenshot attached.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not attach screenshot.");
    }
  }

  function validateCustomerIdentity(): {
    name: string;
    phone?: string;
    orderNumber?: number;
    pin?: string;
  } | null {
    const name = customerName.trim();
    if (!name) {
      toast.error("Enter your name so our staff can credit your points.");
      return null;
    }
    const needPhone =
      rules.requirePhone || rules.requireExistingCustomer || rules.requireOrderOrPin;
    const rawPhone = customerPhone.trim();
    if (needPhone && !rawPhone) {
      toast.error("Enter your 11-digit mobile number from your previous order or rewards card.");
      return null;
    }
    let phone: string | undefined;
    if (rawPhone) {
      const checked = validatePhilippineMobile(rawPhone);
      if (!checked.ok) {
        toast.error(checked.message);
        return null;
      }
      phone = checked.normalized;
    }

    const rawOrder = orderNumberInput.trim().replace(/^#/, "");
    let orderNumber: number | undefined;
    if (rawOrder) {
      const parsed = Number(rawOrder);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        toast.error("Enter a valid order number (digits only).");
        return null;
      }
      orderNumber = parsed;
    }

    const rawPin = pinInput.trim();
    let pin: string | undefined;
    if (rawPin) {
      if (!/^\d{4,6}$/.test(rawPin)) {
        toast.error("Enter your 4-digit rewards PIN.");
        return null;
      }
      pin = rawPin;
    }

    if (rules.requireOrderOrPin && !orderNumber && !pin) {
      toast.error("Enter a matching order number or your 4-digit rewards PIN.");
      return null;
    }

    return {
      name,
      ...(phone ? { phone } : {}),
      ...(orderNumber !== undefined ? { orderNumber } : {}),
      ...(pin ? { pin } : {}),
    };
  }

  async function handleReviewSubmit() {
    const identity = validateCustomerIdentity();
    if (!identity) return;
    const comment = reviewComment.trim();
    if (comment.length < 6) {
      toast.error("Write a short review (at least 6 characters).");
      return;
    }
    setSubmittingKind("review");
    try {
      const res = await onSubmitClaim({
        kind: "review",
        customerName: identity.name,
        customerPhone: identity.phone,
        orderNumber: identity.orderNumber,
        pin: identity.pin,
        rating,
        itemName: selectedItem || undefined,
        comment,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
      });
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      setReviewComment("");
      setPinInput("");
      setSubmittedKinds((prev) => ({ ...prev, review: true }));
      if (identity.phone) writeSubmittedStorage(identity.phone, "review");
      toast.success("Review submitted! Points will be added once verified by staff.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit your review.");
    } finally {
      setSubmittingKind(null);
    }
  }

  async function handleSocialSubmit(platform: "instagram" | "facebook") {
    const identity = validateCustomerIdentity();
    if (!identity) return;
    const isIg = platform === "instagram";
    const followed = isIg ? igFollowed : fbFollowed;
    const liked = isIg ? igLiked : fbLiked;
    const handle = (isIg ? igHandle : fbHandle).trim();
    const screenshot = isIg ? igScreenshot : fbScreenshot;

    if (!followed && !liked) {
      toast.error(`Confirm follow or like on ${isIg ? "Instagram" : "Facebook"} first.`);
      return;
    }
    if (!handle) {
      toast.error(isIg ? "Enter your Instagram handle." : "Enter your Facebook profile name.");
      return;
    }
    if (rules.requireScreenshot && !screenshot) {
      toast.error("Attach a screenshot proof before submitting.");
      return;
    }

    setSubmittingKind(platform);
    try {
      const res = await onSubmitClaim({
        kind: platform,
        customerName: identity.name,
        customerPhone: identity.phone,
        orderNumber: identity.orderNumber,
        pin: identity.pin,
        handle: isIg && !handle.startsWith("@") ? `@${handle}` : handle,
        completedFollow: followed,
        completedLike: liked,
        screenshotDataUrl: screenshot?.dataUrl,
        screenshotName: screenshot?.name,
      });
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      setPinInput("");
      setSubmittedKinds((prev) => ({ ...prev, [platform]: true }));
      if (identity.phone) writeSubmittedStorage(identity.phone, platform);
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
        `${isIg ? "Instagram" : "Facebook"} bonus sent! Staff will verify and credit your points.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit your claim.");
    } finally {
      setSubmittingKind(null);
    }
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
              to="/reviews"
              className="font-semibold text-foreground underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Reviews
            </Link>
          </nav>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Link to="/">
              <ArrowLeft className="size-3.5" />
              Back to Menu
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {!rules.enabled ? (
          <section className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-card px-6 py-12 text-center">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground">
              Reviews &amp; Social Rewards are paused
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {cafeName} has temporarily turned off review submissions and social bonus points.
              Check back soon or head to the menu to place an order.
            </p>
            <div className="pt-2">
              <Button asChild className="h-10 rounded-lg px-5 text-sm font-semibold">
                <Link to="/">Back to Menu</Link>
              </Button>
            </div>
          </section>
        ) : (
          <>
            <section className="flex flex-col gap-3 border-b border-border pb-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {cafeName} · Earn up to +{maxBonusPoints} bonus points
                </p>
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl [text-wrap:balance]">
                  Reviews &amp; Social Rewards
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Share a review and follow or like our pages to earn points toward{" "}
                  {loyalty.rewardLabel || "free drinks"}. Our team verifies claims before adding
                  points to your rewards card.
                </p>
                <p className="text-xs font-medium text-muted-foreground">
                  {[
                    rules.requireExistingCustomer ? "Existing customers only" : undefined,
                    rules.reviewCooldownDays === 0
                      ? "1 rewarded review per customer"
                      : `1 rewarded review every ${rules.reviewCooldownDays} ${rules.reviewCooldownDays === 1 ? "day" : "days"}`,
                    "1 bonus per social platform",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="text-left md:text-right">
                <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                  {ratingSummary.count > 0 ? `${ratingSummary.avg.toFixed(1)} / 5` : "New"}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {ratingSummary.count}{" "}
                  {ratingSummary.count === 1 ? "verified review" : "verified reviews"}
                </p>
              </div>
            </section>

            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
              {/* Left: Submit review & social bonuses */}
              <div className="rounded-xl border border-border bg-card">
                <div className="space-y-3 border-b border-border px-5 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="grid flex-1 gap-1.5">
                      <Label htmlFor="live-rev-name" className="text-xs font-medium">
                        Your name
                      </Label>
                      <Input
                        id="live-rev-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Bea Santos"
                        className="h-9"
                      />
                    </div>
                    <div className="grid flex-1 gap-1.5">
                      <Label htmlFor="live-rev-phone" className="text-xs font-medium">
                        {rules.requirePhone ||
                        rules.requireExistingCustomer ||
                        rules.requireOrderOrPin
                          ? "Mobile number (required)"
                          : "Mobile number (to link rewards)"}
                      </Label>
                      <PhilippinePhoneInput
                        id="live-rev-phone"
                        value={customerPhone}
                        optional={
                          !rules.requirePhone &&
                          !rules.requireExistingCustomer &&
                          !rules.requireOrderOrPin
                        }
                        onValueChange={setCustomerPhone}
                        placeholder="09171234567"
                        className="h-9"
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor="live-rev-order" className="text-xs font-medium">
                        {rules.requireOrderOrPin
                          ? "Order # (or enter PIN)"
                          : "Recent Order # (optional)"}
                      </Label>
                      <Input
                        id="live-rev-order"
                        inputMode="numeric"
                        value={orderNumberInput}
                        onChange={(e) =>
                          setOrderNumberInput(e.target.value.replace(/[^\d#]/g, "").slice(0, 8))
                        }
                        placeholder="#1042"
                        className="h-9 font-mono tabular-nums"
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="live-rev-pin" className="text-xs font-medium">
                        {rules.requireOrderOrPin
                          ? "Rewards PIN (or enter Order #)"
                          : "4-digit rewards PIN (optional)"}
                      </Label>
                      <Input
                        id="live-rev-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="••••"
                        className="h-9 font-mono tracking-widest"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 1: Review */}
                <section className="space-y-4 px-5 py-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="font-display text-lg font-bold text-foreground">
                        01. Leave a cafe review
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Tell other guests what you tried and loved.
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                      +{calcReviewRewardPoints("review", rules)} pts
                    </span>
                  </div>

                  {submittedKinds.review ? (
                    <div className="flex items-center gap-2 border-t border-border pt-4 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="size-4 shrink-0" />
                      Thank you! Your review was sent for staff check before posting.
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

                        {menuItemNames.length > 0 ? (
                          <div className="grid min-w-[180px] flex-1 gap-1.5 sm:max-w-xs">
                            <Label htmlFor="live-review-item" className="text-xs font-medium">
                              Item ordered
                            </Label>
                            <select
                              id="live-review-item"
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
                        ) : null}
                      </div>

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

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="live-review-comment" className="text-xs font-medium">
                            Your review
                          </Label>
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            {reviewComment.length}/{MAX_REVIEW_CHARS}
                          </span>
                        </div>
                        <Textarea
                          id="live-review-comment"
                          value={reviewComment}
                          maxLength={MAX_REVIEW_CHARS}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="How was your drink, pickup wait, or pastry?"
                          rows={3}
                          className="resize-none"
                        />
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          disabled={submittingKind !== null}
                          onClick={() => void handleReviewSubmit()}
                          className="h-10 rounded-lg px-5 text-sm font-semibold"
                        >
                          {submittingKind === "review" ? "Sending…" : "Submit Review"}
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Step 2: Instagram */}
                {igAvailable ? (
                  <section className="space-y-4 border-t border-border px-5 py-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <InstagramIcon className="mt-0.5 size-5 shrink-0 text-foreground" />
                        <div className="space-y-0.5">
                          <h2 className="font-display text-lg font-bold text-foreground">
                            02. Follow &amp; like on Instagram
                          </h2>
                          <p className="text-sm text-muted-foreground">
                            {rules.instagramHandle || cafeName} · Follow (+
                            {rules.instagramFollowPoints} pts) &amp; like (+
                            {rules.instagramLikePoints} pts)
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                        +{rules.instagramFollowPoints + rules.instagramLikePoints} pts
                      </span>
                    </div>

                    {submittedKinds.instagram ? (
                      <div className="flex items-center gap-2 border-t border-border pt-4 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="size-4 shrink-0" />
                        Instagram claim received! Our staff will check and credit your points.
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

                        {igWaiting ? (
                          <p className="text-xs font-medium text-primary">
                            Instagram opened — tap {igWaiting === "follow" ? "Follow" : "Like"},
                            then return here to auto-check this step.
                          </p>
                        ) : null}

                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                          <div className="grid gap-1.5">
                            <Label htmlFor="live-ig-handle" className="text-xs font-medium">
                              Your Instagram handle
                            </Label>
                            <Input
                              id="live-ig-handle"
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
                                void handlePickFile(e.target.files?.[0], setIgScreenshot)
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
                              disabled={submittingKind !== null}
                              onClick={() => void handleSocialSubmit("instagram")}
                              className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Claim +
                              {calcReviewRewardPoints("instagram", rules, {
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
                        ) : null}
                      </div>
                    )}
                  </section>
                ) : null}

                {/* Step 3: Facebook */}
                {fbAvailable ? (
                  <section className="space-y-4 border-t border-border px-5 py-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <FacebookIcon className="mt-0.5 size-5 shrink-0 text-foreground" />
                        <div className="space-y-0.5">
                          <h2 className="font-display text-lg font-bold text-foreground">
                            {igAvailable ? "03." : "02."} Follow &amp; like on Facebook
                          </h2>
                          <p className="text-sm text-muted-foreground">
                            {rules.facebookPageName || cafeName} · Follow (+
                            {rules.facebookFollowPoints} pts) &amp; like (+
                            {rules.facebookLikePoints} pts)
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                        +{rules.facebookFollowPoints + rules.facebookLikePoints} pts
                      </span>
                    </div>

                    {submittedKinds.facebook ? (
                      <div className="flex items-center gap-2 border-t border-border pt-4 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="size-4 shrink-0" />
                        Facebook claim received! Our staff will check and credit your points.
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

                        {fbWaiting ? (
                          <p className="text-xs font-medium text-primary">
                            Facebook opened — tap {fbWaiting === "follow" ? "Follow" : "Like"}, then
                            return here to auto-check this step.
                          </p>
                        ) : null}

                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                          <div className="grid gap-1.5">
                            <Label htmlFor="live-fb-handle" className="text-xs font-medium">
                              Your Facebook name
                            </Label>
                            <Input
                              id="live-fb-handle"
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
                                void handlePickFile(e.target.files?.[0], setFbScreenshot)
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
                              disabled={submittingKind !== null}
                              onClick={() => void handleSocialSubmit("facebook")}
                              className="h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Claim +
                              {calcReviewRewardPoints("facebook", rules, {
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
                        ) : null}
                      </div>
                    )}
                  </section>
                ) : null}
              </div>

              {/* Right: Verified Reviews Wall */}
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-foreground">
                      Customer Reviews
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Published after staff verification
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

                {publicReviews.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Be the first to share a review of {cafeName}.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {publicReviews.map((review) => (
                      <li key={review.id} className="space-y-2 py-4 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {review.customerName}
                          </span>
                          <StarDisplay rating={review.rating} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[review.itemName, formatRelativeTime(review.createdAt), "Verified"]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <p className="text-sm leading-relaxed text-foreground">{review.comment}</p>
                        {review.tags && review.tags.length > 0 ? (
                          <p className="text-xs text-muted-foreground">{review.tags.join(" · ")}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
