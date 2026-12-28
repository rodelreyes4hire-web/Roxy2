import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ReviewRewardsPrototype } from "@/components/reviews/ReviewRewardsPrototype";
import { DEFAULT_LOYALTY_SETTINGS } from "@/lib/shop";
import { getShop } from "@/lib/shop.functions";

const prototypeShopQuery = queryOptions({
  queryKey: ["shop"],
  queryFn: () => getShop(),
  staleTime: 30_000,
});

export const Route = createFileRoute("/reviews-prototype")({
  head: () => ({
    meta: [
      { title: "Review & Social Rewards Prototype — Roxpresso" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(prototypeShopQuery),
  component: ReviewsPrototypePage,
});

function ReviewsPrototypePage() {
  const { data: shop } = useSuspenseQuery(prototypeShopQuery);
  const loyalty = shop.loyalty ?? DEFAULT_LOYALTY_SETTINGS;

  return (
    <ReviewRewardsPrototype
      cafeName={shop.cafeName || "Roxpresso"}
      items={shop.items}
      loyalty={loyalty}
    />
  );
}
