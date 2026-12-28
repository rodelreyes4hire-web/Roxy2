import { beforeEach, describe, expect, it } from "vitest";

import {
  mockAdjustLoyalty,
  mockModerateReviewRewardClaim,
  mockPlaceOrder,
  mockReadCafe,
  mockReadShop,
  mockSetLoyaltyPin,
  mockSubmitReviewRewardClaim,
  mockUpdateSettings,
} from "@/lib/cafe-mock.server";
import {
  DEFAULT_REVIEW_REWARDS_SETTINGS,
  calcReviewRewardPoints,
  checkReviewClaimEligibility,
  toPublicCustomerReviews,
} from "@/lib/shop";

describe("live review & social rewards", () => {
  beforeEach(() => {
    mockUpdateSettings({
      shopOpen: true,
      reviewRewards: {
        ...DEFAULT_REVIEW_REWARDS_SETTINGS,
        enabled: true,
        requirePhone: true,
        requireExistingCustomer: false,
        requireOrderOrPin: false,
        reviewCooldownDays: 0,
        reviewPoints: 15,
        instagramFollowPoints: 10,
        instagramLikePoints: 5,
        facebookFollowPoints: 10,
        facebookLikePoints: 5,
      },
      reviewRewardClaims: [],
      reviewRewardLedger: [],
    });
  });

  it("blocks unknown mobile numbers when requireExistingCustomer is enabled (default)", () => {
    mockUpdateSettings({
      reviewRewards: {
        ...DEFAULT_REVIEW_REWARDS_SETTINGS,
        enabled: true,
        requireExistingCustomer: true,
      },
    });

    const stranger = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Random Visitor",
      customerPhone: "09998887777",
      rating: 5,
      comment: "Trying to get free points without ordering.",
    });
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) {
      expect(stranger.reason.toLowerCase()).toContain("existing customers");
    }

    // Seed a real loyalty customer
    const member = mockAdjustLoyalty({
      phone: "09174445566",
      name: "Anna Reyes",
      pointsDelta: 5,
    });
    expect(member.ok).toBe(true);

    const allowed = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Anna",
      customerPhone: "09174445566",
      rating: 5,
      comment: "Always my go-to morning coffee spot!",
    });
    expect(allowed.ok).toBe(true);
    if (!allowed.ok) return;
    expect(allowed.claim.verifiedCustomer).toBe(true);
    expect(allowed.claim.matchedCustomerName).toBe("Anna Reyes");
    expect(allowed.claim.verificationMethod).toBe("record");
  });

  it("verifies order number and rewards PIN, and blocks submissions missing both when requireOrderOrPin is on", () => {
    const shop = mockReadShop();
    const firstItem = shop.items[0]!;
    const phone = "09176667788";

    const placed = mockPlaceOrder({
      name: "Marco Tan",
      phone,
      payment: "Cash",
      lines: [{ itemId: firstItem.id, qty: 1 }],
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;

    mockAdjustLoyalty({ phone, name: "Marco Tan", pointsDelta: 1 });
    const pinSet = mockSetLoyaltyPin({ phone, pin: "4829" });
    expect(pinSet.ok).toBe(true);

    mockUpdateSettings({
      reviewRewards: {
        ...DEFAULT_REVIEW_REWARDS_SETTINGS,
        enabled: true,
        requireExistingCustomer: true,
        requireOrderOrPin: true,
      },
    });

    // Missing both order # and PIN
    const missingProof = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Marco Tan",
      customerPhone: phone,
      rating: 5,
      comment: "Smooth latte!",
    });
    expect(missingProof.ok).toBe(false);

    // Wrong order number
    const wrongOrder = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Marco Tan",
      customerPhone: phone,
      orderNumber: 999999,
      rating: 5,
      comment: "Smooth latte!",
    });
    expect(wrongOrder.ok).toBe(false);

    // Wrong PIN
    const wrongPin = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Marco Tan",
      customerPhone: phone,
      pin: "1111",
      rating: 5,
      comment: "Smooth latte!",
    });
    expect(wrongPin.ok).toBe(false);

    // Correct PIN passes and never stores raw PIN on the claim
    const validPin = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Marco Tan",
      customerPhone: phone,
      pin: "4829",
      rating: 5,
      comment: "Smooth latte and fast counter pickup!",
    });
    expect(validPin.ok).toBe(true);
    if (!validPin.ok) return;
    expect(validPin.claim.verifiedCustomer).toBe(true);
    expect(validPin.claim.verificationMethod).toBe("pin");
    expect("pin" in validPin.claim).toBe(false);

    // Correct order # passes for Instagram bonus
    const validOrder = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Marco Tan",
      customerPhone: phone,
      orderNumber: placed.order.number,
      handle: "@marcotan",
      completedFollow: true,
      completedLike: true,
    });
    expect(validOrder.ok).toBe(true);
    if (!validOrder.ok) return;
    expect(validOrder.claim.verifiedCustomer).toBe(true);
    expect(validOrder.claim.verificationMethod).toBe("order_number");
    expect(validOrder.claim.verifiedOrderNumber).toBe(placed.order.number);
  });

  it("blocks submissions when turned off via the master switch", () => {
    mockUpdateSettings({
      reviewRewards: {
        ...DEFAULT_REVIEW_REWARDS_SETTINGS,
        enabled: false,
      },
    });

    const shop = mockReadShop();
    expect(shop.reviewRewards?.enabled).toBe(false);

    const res = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Mara Cruz",
      customerPhone: "09171234567",
      rating: 5,
      comment: "Great Spanish latte and quick counter pickup!",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason.toLowerCase()).toContain("turned off");
    }
  });

  it("requires a valid mobile number by default to prevent anonymous spam", () => {
    const noPhone = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Spammer",
      rating: 5,
      comment: "Free points please!!",
    });
    expect(noPhone.ok).toBe(false);
    if (!noPhone.ok) {
      expect(noPhone.reason.toLowerCase()).toContain("mobile number");
    }
  });

  it("computes points server-side, forces pending status, and strips private data from public shop read", () => {
    const submitted = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Paolo Santos",
      customerPhone: "09182223344",
      handle: "@paolosantos",
      completedFollow: true,
      completedLike: true,
      screenshotDataUrl: "data:image/jpeg;base64,abc123",
      screenshotName: "proof.jpg",
    });

    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;

    expect(submitted.claim.status).toBe("pending");
    expect(submitted.claim.pointsCredited).toBe(false);
    expect(submitted.claim.points).toBe(
      calcReviewRewardPoints("instagram", DEFAULT_REVIEW_REWARDS_SETTINGS, {
        completedFollow: true,
        completedLike: true,
      }),
    );

    const publicShop = mockReadShop();
    expect("reviewRewardClaims" in publicShop).toBe(false);
    expect("reviewRewardLedger" in publicShop).toBe(false);
    expect(publicShop.publicReviews).toHaveLength(0);

    const reviewSubmitted = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Bea Lim",
      customerPhone: "09195556677",
      rating: 5,
      itemName: "Spanish Latte",
      comment: "Rich espresso and not too sweet.",
      tags: ["Fast pickup"],
    });
    expect(reviewSubmitted.ok).toBe(true);
    if (!reviewSubmitted.ok) return;

    expect(mockReadShop().publicReviews).toHaveLength(0);

    const approved = mockModerateReviewRewardClaim({
      id: reviewSubmitted.claim.id,
      action: "approve",
    });
    expect(approved.ok).toBe(true);

    const afterShop = mockReadShop();
    expect(afterShop.publicReviews).toHaveLength(1);
    const pub = afterShop.publicReviews![0]!;
    expect(pub.customerName).toBe("Bea Lim");
    expect(pub.rating).toBe(5);
    expect(pub.comment).toBe("Rich espresso and not too sweet.");
    expect("customerPhone" in pub).toBe(false);
    expect("handle" in pub).toBe(false);
    expect("screenshotDataUrl" in pub).toBe(false);

    const filtered = toPublicCustomerReviews([
      reviewSubmitted.claim,
      { ...reviewSubmitted.claim, id: "rev-ok", status: "approved", pointsCredited: true },
      { ...submitted.claim, id: "ig-ok", status: "approved", pointsCredited: true },
    ]);
    expect(filtered.map((r) => r.id)).toEqual(["rev-ok"]);
  });

  it("blocks duplicate pending reviews, repeat approved reviews, and delete-and-resubmit loopholes", () => {
    const phone = "09171112233";
    const first = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Mika Cruz",
      customerPhone: phone,
      rating: 5,
      comment: "Loved the iced matcha latte!",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const secondPending = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Mika Cruz",
      customerPhone: phone,
      rating: 5,
      comment: "Trying to review again for extra points!",
    });
    expect(secondPending.ok).toBe(false);
    if (!secondPending.ok) {
      expect(secondPending.reason.toLowerCase()).toContain("pending");
    }

    const approved = mockModerateReviewRewardClaim({ id: first.claim.id, action: "approve" });
    expect(approved.ok).toBe(true);

    const secondAfterApprove = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Different Name",
      customerPhone: phone,
      rating: 5,
      comment: "Using a different name with the same mobile number.",
    });
    expect(secondAfterApprove.ok).toBe(false);
    if (!secondAfterApprove.ok) {
      expect(secondAfterApprove.reason.toLowerCase()).toContain("already claimed");
    }

    const deleted = mockModerateReviewRewardClaim({ id: first.claim.id, action: "delete" });
    expect(deleted.ok).toBe(true);

    const afterDelete = mockSubmitReviewRewardClaim({
      kind: "review",
      customerName: "Mika Cruz",
      customerPhone: phone,
      rating: 5,
      comment: "Resubmitting after staff cleared the queue.",
    });
    expect(afterDelete.ok).toBe(false);
  });

  it("blocks reusing the same social handle across different phone numbers", () => {
    const first = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Kim",
      customerPhone: "09170001111",
      handle: "@CoffeeLoverPH",
      completedFollow: true,
      completedLike: true,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const approved = mockModerateReviewRewardClaim({ id: first.claim.id, action: "approve" });
    expect(approved.ok).toBe(true);

    const reuseHandle = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Kim Alt",
      customerPhone: "09170009999",
      handle: "coffeeloverph",
      completedFollow: true,
      completedLike: true,
    });
    expect(reuseHandle.ok).toBe(false);
    if (!reuseHandle.ok) {
      expect(reuseHandle.reason.toLowerCase()).toContain("already claimed");
    }
  });

  it("allows a customer to retry after staff rejects a claim, and enforces cooldown windows", () => {
    const phone = "09173334455";
    const sub = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Leo Tan",
      customerPhone: phone,
      handle: "@leotan",
      completedFollow: true,
      completedLike: false,
    });
    expect(sub.ok).toBe(true);
    if (!sub.ok) return;

    const rejected = mockModerateReviewRewardClaim({
      id: sub.claim.id,
      action: "reject",
      staffNote: "Handle not visible in followers list",
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.creditedCustomer).toBeNull();
    expect(rejected.claims[0]?.status).toBe("rejected");

    const retry = mockSubmitReviewRewardClaim({
      kind: "instagram",
      customerName: "Leo Tan",
      customerPhone: phone,
      handle: "@leotan_real",
      completedFollow: true,
      completedLike: true,
    });
    expect(retry.ok).toBe(true);

    const rules = {
      ...DEFAULT_REVIEW_REWARDS_SETTINGS,
      reviewCooldownDays: 30,
    };
    const now = Date.parse("2026-12-26T00:00:00.000Z");
    const blocked = checkReviewClaimEligibility({
      kind: "review",
      customerName: "Leo Tan",
      customerPhone: phone,
      rules,
      ledger: [{ key: `p:${phone}`, kind: "review", at: "2026-12-16T00:00:00.000Z" }],
      nowMs: now,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toContain("20 days");

    const allowedAfterCooldown = checkReviewClaimEligibility({
      kind: "review",
      customerName: "Leo Tan",
      customerPhone: phone,
      rules,
      ledger: [{ key: `p:${phone}`, kind: "review", at: "2026-11-20T00:00:00.000Z" }],
      nowMs: now,
    });
    expect(allowedAfterCooldown.ok).toBe(true);

    const socialStillBlocked = checkReviewClaimEligibility({
      kind: "instagram",
      customerName: "Leo Tan",
      customerPhone: phone,
      handle: "@leotan",
      rules,
      ledger: [{ key: `p:${phone}`, kind: "instagram", at: "2025-01-01T00:00:00.000Z" }],
      nowMs: now,
    });
    expect(socialStillBlocked.ok).toBe(false);
  });

  it("credits real loyalty points once on approve and blocks double-crediting even across legacy duplicates", () => {
    const phone = "09178889900";
    mockUpdateSettings({
      reviewRewardClaims: [
        {
          id: "fb-dup-1",
          kind: "facebook",
          customerName: "Carla Reyes",
          customerPhone: phone,
          handle: "Carla Reyes",
          completedFollow: true,
          completedLike: true,
          createdAt: "2026-12-26T00:00:00.000Z",
          status: "pending",
          points: 15,
          pointsCredited: false,
        },
        {
          id: "fb-dup-2",
          kind: "facebook",
          customerName: "Carla Reyes",
          customerPhone: phone,
          handle: "Carla Reyes",
          completedFollow: true,
          completedLike: true,
          createdAt: "2026-12-26T00:01:00.000Z",
          status: "pending",
          points: 15,
          pointsCredited: false,
        },
      ],
    });

    const firstApprove = mockModerateReviewRewardClaim({ id: "fb-dup-1", action: "approve" });
    expect(firstApprove.ok).toBe(true);
    if (!firstApprove.ok) return;
    const balanceAfterFirst = firstApprove.creditedCustomer?.points ?? 0;
    expect(balanceAfterFirst).toBeGreaterThanOrEqual(15);

    const repeatSame = mockModerateReviewRewardClaim({ id: "fb-dup-1", action: "approve" });
    expect(repeatSame.ok).toBe(true);
    if (!repeatSame.ok) return;
    expect(repeatSame.creditedCustomer).toBeNull();

    const dupApprove = mockModerateReviewRewardClaim({ id: "fb-dup-2", action: "approve" });
    expect(dupApprove.ok).toBe(false);

    const cafe = mockReadCafe();
    const member = cafe.customers.find((c) => c.phone === phone);
    expect(member?.points).toBe(balanceAfterFirst);
  });
});
