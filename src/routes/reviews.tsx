import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { LiveReviewsPage, type SubmitLiveClaimPayload } from "@/components/reviews/LiveReviewsPage";
import { DEFAULT_LOYALTY_SETTINGS } from "@/lib/shop";
import { getShop, submitReviewRewardClaim } from "@/lib/shop.functions";

const liveShopQuery = queryOptions({
  queryKey: ["shop"],
  queryFn: () => getShop(),
  staleTime: 15_000,
});

export const Route = createFileRoute("/reviews")({
  head: () => ({
    meta: [
      { title: "Reviews & Social Rewards — Roxpresso" },
      {
        name: "description",
        content: "Share a cafe review and follow or like our social pages to earn reward points.",
      },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(liveShopQuery),
  component: ReviewsRoutePage,
});

function ReviewsRoutePage() {
  const queryClient = useQueryClient();
  const { data: shop } = useSuspenseQuery(liveShopQuery);
  const submitFn = useServerFn(submitReviewRewardClaim);

  async function handleSubmitClaim(payload: SubmitLiveClaimPayload) {
    const res = await submitFn({ data: payload });
    if (res.ok) {
      await queryClient.invalidateQueries({ queryKey: ["shop"] });
      return { ok: true as const };
    }
    return { ok: false as const, reason: res.reason };
  }

  return (
    <LiveReviewsPage
      cafeName={shop.cafeName || "Roxpresso"}
      items={shop.items}
      loyalty={shop.loyalty ?? DEFAULT_LOYALTY_SETTINGS}
      reviewRewards={shop.reviewRewards}
      publicReviews={shop.publicReviews}
      onSubmitClaim={handleSubmitClaim}
    />
  );
}
