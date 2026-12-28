export type ReviewRewardTaskKind = "review" | "instagram" | "facebook";

export type ClaimStatus = "pending" | "approved" | "rejected";

export interface ReviewRewardsRules {
  enabled: boolean;
  reviewPoints: number;
  instagramFollowPoints: number;
  instagramLikePoints: number;
  facebookFollowPoints: number;
  facebookLikePoints: number;
  instagramHandle: string;
  instagramUrl: string;
  instagramPostUrl: string;
  facebookPageName: string;
  facebookUrl: string;
  facebookPostUrl: string;
  autoCheckOnReturn: boolean;
  autoApproveReviews: boolean;
  autoApproveSocial: boolean;
  requireScreenshot: boolean;
}

export interface ReviewRewardClaim {
  id: string;
  kind: ReviewRewardTaskKind;
  customerName: string;
  customerPhone?: string;
  createdAt: string;
  status: ClaimStatus;
  points: number;
  reviewedAt?: string;
  staffNote?: string;
  // Review-specific
  rating?: number;
  itemName?: string;
  comment?: string;
  tags?: string[];
  // Social-specific
  handle?: string;
  completedFollow?: boolean;
  completedLike?: boolean;
  screenshotDataUrl?: string;
  screenshotName?: string;
}

export interface PrototypeState {
  rules: ReviewRewardsRules;
  startingPoints: number;
  claims: ReviewRewardClaim[];
  activeCustomerName: string;
  activeCustomerPhone: string;
}

export const REVIEW_PROTOTYPE_STORAGE_KEY = "roxpresso:review-rewards-prototype:v1";

export const QUICK_REVIEW_TAGS = [
  "Smooth espresso",
  "Balanced sweetness",
  "Fast pickup",
  "Friendly staff",
  "Worth the price",
  "Fresh pastry",
] as const;

export function createDefaultRules(cafeName = "Roxpresso"): ReviewRewardsRules {
  const slug = cafeName.toLowerCase().replace(/[^a-z0-9]/g, "") || "roxpresso";
  return {
    enabled: true,
    reviewPoints: 20,
    instagramFollowPoints: 10,
    instagramLikePoints: 5,
    facebookFollowPoints: 10,
    facebookLikePoints: 5,
    instagramHandle: `@${slug}.cafe`,
    instagramUrl: `https://instagram.com/${slug}.cafe`,
    instagramPostUrl: `https://instagram.com/${slug}.cafe`,
    facebookPageName: `${cafeName} Coffee`,
    facebookUrl: `https://facebook.com/${slug}.coffee`,
    facebookPostUrl: `https://facebook.com/${slug}.coffee`,
    autoCheckOnReturn: true,
    autoApproveReviews: false,
    autoApproveSocial: false,
    requireScreenshot: false,
  };
}

export function createDefaultPrototypeState(cafeName = "Roxpresso"): PrototypeState {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  return {
    rules: createDefaultRules(cafeName),
    startingPoints: 50,
    activeCustomerName: "Bea Santos",
    activeCustomerPhone: "09171234567",
    claims: [
      {
        id: "demo-rev-1",
        kind: "review",
        customerName: "Marco Villanueva",
        customerPhone: "09184452210",
        createdAt: hoursAgo(6),
        reviewedAt: hoursAgo(5),
        status: "approved",
        points: 20,
        rating: 5,
        itemName: "Iced Spanish Latte",
        comment:
          "Creamy without being overly sweet. Picked it up right when my order screen turned ready.",
        tags: ["Smooth espresso", "Fast pickup"],
      },
      {
        id: "demo-rev-2",
        kind: "review",
        customerName: "Tricia Mendoza",
        customerPhone: "09209910432",
        createdAt: hoursAgo(18),
        reviewedAt: hoursAgo(17),
        status: "approved",
        points: 20,
        rating: 5,
        itemName: "Ube Latte",
        comment:
          "Real ube flavor paired nicely with the espresso shot. Staff were super warm at the counter.",
        tags: ["Friendly staff", "Worth the price"],
      },
      {
        id: "demo-ig-1",
        kind: "instagram",
        customerName: "Kyle Navarro",
        customerPhone: "09175580921",
        createdAt: hoursAgo(2),
        status: "pending",
        points: 15,
        handle: "@kyle.navarro",
        completedFollow: true,
        completedLike: true,
      },
      {
        id: "demo-fb-1",
        kind: "facebook",
        customerName: "Danica Cruz",
        customerPhone: "09271128834",
        createdAt: hoursAgo(1),
        status: "pending",
        points: 15,
        handle: "Danica Cruz",
        completedFollow: true,
        completedLike: true,
      },
      {
        id: "demo-rev-3",
        kind: "review",
        customerName: "Paolo Reyes",
        customerPhone: "09178823401",
        createdAt: hoursAgo(30),
        reviewedAt: hoursAgo(29),
        status: "approved",
        points: 20,
        rating: 4,
        itemName: "Caramel Macchiato",
        comment:
          "Good balance and generous ice. Would love an extra shot preset right on the main screen.",
        tags: ["Balanced sweetness"],
      },
    ],
  };
}

export function loadPrototypeState(cafeName = "Roxpresso"): PrototypeState {
  if (typeof window === "undefined") {
    return createDefaultPrototypeState(cafeName);
  }
  try {
    const raw = window.localStorage.getItem(REVIEW_PROTOTYPE_STORAGE_KEY);
    if (!raw) return createDefaultPrototypeState(cafeName);
    const parsed = JSON.parse(raw) as Partial<PrototypeState>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.claims)) {
      return createDefaultPrototypeState(cafeName);
    }
    const defaults = createDefaultPrototypeState(cafeName);
    return {
      rules: { ...defaults.rules, ...(parsed.rules ?? {}) },
      startingPoints:
        typeof parsed.startingPoints === "number" && Number.isFinite(parsed.startingPoints)
          ? Math.max(0, Math.round(parsed.startingPoints))
          : defaults.startingPoints,
      claims: parsed.claims,
      activeCustomerName:
        typeof parsed.activeCustomerName === "string" && parsed.activeCustomerName.trim()
          ? parsed.activeCustomerName
          : defaults.activeCustomerName,
      activeCustomerPhone:
        typeof parsed.activeCustomerPhone === "string"
          ? parsed.activeCustomerPhone
          : defaults.activeCustomerPhone,
    };
  } catch {
    return createDefaultPrototypeState(cafeName);
  }
}

export function savePrototypeState(state: PrototypeState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REVIEW_PROTOTYPE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in prototype mode
  }
}

export function clearPrototypeState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(REVIEW_PROTOTYPE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function maxDailySocialPoints(rules: ReviewRewardsRules): number {
  if (!rules.enabled) return 0;
  return (
    Math.max(0, rules.reviewPoints) +
    Math.max(0, rules.instagramFollowPoints) +
    Math.max(0, rules.instagramLikePoints) +
    Math.max(0, rules.facebookFollowPoints) +
    Math.max(0, rules.facebookLikePoints)
  );
}

export function calcClaimPoints(
  kind: ReviewRewardTaskKind,
  rules: ReviewRewardsRules,
  opts?: { completedFollow?: boolean; completedLike?: boolean },
): number {
  if (!rules.enabled) return 0;
  if (kind === "review") return Math.max(0, Math.round(rules.reviewPoints));
  if (kind === "instagram") {
    return (
      (opts?.completedFollow ? Math.max(0, Math.round(rules.instagramFollowPoints)) : 0) +
      (opts?.completedLike ? Math.max(0, Math.round(rules.instagramLikePoints)) : 0)
    );
  }
  return (
    (opts?.completedFollow ? Math.max(0, Math.round(rules.facebookFollowPoints)) : 0) +
    (opts?.completedLike ? Math.max(0, Math.round(rules.facebookLikePoints)) : 0)
  );
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Just now";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function getCustomerClaims(
  claims: ReviewRewardClaim[],
  customerName: string,
): ReviewRewardClaim[] {
  const target = customerName.trim().toLowerCase();
  if (!target) return [];
  return claims.filter((c) => c.customerName.trim().toLowerCase() === target);
}

export function claimTaskTitle(claim: ReviewRewardClaim): string {
  if (claim.kind === "review") {
    return claim.rating ? `Cafe review · ${claim.rating}/5 stars` : "Cafe review";
  }
  const platform = claim.kind === "instagram" ? "Instagram" : "Facebook";
  if (claim.completedFollow && claim.completedLike) return `${platform} follow and like`;
  if (claim.completedFollow) return `${platform} follow`;
  if (claim.completedLike) return `${platform} like`;
  return `${platform} engagement`;
}
