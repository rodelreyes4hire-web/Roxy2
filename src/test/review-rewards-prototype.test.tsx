import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReviewRewardsPrototype } from "@/components/reviews/ReviewRewardsPrototype";
import {
  REVIEW_PROTOTYPE_STORAGE_KEY,
  calcClaimPoints,
  createDefaultRules,
} from "@/lib/review-rewards-prototype";
import { DEFAULT_LOYALTY_SETTINGS } from "@/lib/shop";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe("Review & Social Rewards Prototype", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("calculates task points accurately based on rules", () => {
    const rules = createDefaultRules("Roxpresso");
    expect(calcClaimPoints("review", rules)).toBe(20);
    expect(
      calcClaimPoints("instagram", rules, { completedFollow: true, completedLike: false }),
    ).toBe(10);
    expect(
      calcClaimPoints("instagram", rules, { completedFollow: true, completedLike: true }),
    ).toBe(15);
    expect(calcClaimPoints("facebook", rules, { completedFollow: true, completedLike: true })).toBe(
      15,
    );
    expect(calcClaimPoints("review", { ...rules, enabled: false })).toBe(0);
  });

  it("lets a customer submit a review and awards points when staff approves it", () => {
    render(
      <ReviewRewardsPrototype
        cafeName="Roxpresso"
        items={[]}
        loyalty={{ ...DEFAULT_LOYALTY_SETTINGS, mode: "points", pointsToRedeem: 100 }}
      />,
    );

    expect(screen.getByText("50 pts")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Your review"), {
      target: { value: "Loved the smooth Spanish latte and quick counter pickup." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Review" }));

    // Pending until staff approves
    expect(screen.getByText("50 pts")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Staff Queue \(3\)/i })).toBeInTheDocument();

    // Switch to Staff Queue and approve Bea Santos's review
    fireEvent.click(screen.getByRole("tab", { name: /Staff Queue/i }));
    const approveButtons = screen.getAllByRole("button", { name: /Approve \(\+20 pts\)/i });
    fireEvent.click(approveButtons[0]!);

    // Return to Customer Flow and confirm points increased to 70 pts
    fireEvent.click(screen.getByRole("tab", { name: "Customer Flow" }));
    expect(screen.getByText("70 pts")).toBeInTheDocument();
    expect(
      screen.getByText("Loved the smooth Spanish latte and quick counter pickup."),
    ).toBeInTheDocument();

    expect(window.localStorage.getItem(REVIEW_PROTOTYPE_STORAGE_KEY)).toBeTruthy();
  });

  it("supports Instagram follow and like claim submission", () => {
    render(
      <ReviewRewardsPrototype
        cafeName="Roxpresso"
        items={[]}
        loyalty={{ ...DEFAULT_LOYALTY_SETTINGS, mode: "points", pointsToRedeem: 100 }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Followed \(\+10\)/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /Liked post \(\+5\)/i })[0]!);
    fireEvent.change(screen.getByLabelText("Your Instagram handle"), {
      target: { value: "bea.santos" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Claim \+15 pts/i }));

    expect(screen.getByRole("tab", { name: /Staff Queue \(3\)/i })).toBeInTheDocument();
    expect(screen.getByText(/@bea\.santos/)).toBeInTheDocument();
  });

  it("auto-checks Instagram follow when the customer returns to the tab", () => {
    render(
      <ReviewRewardsPrototype
        cafeName="Roxpresso"
        items={[]}
        loyalty={{ ...DEFAULT_LOYALTY_SETTINGS, mode: "points", pointsToRedeem: 100 }}
      />,
    );

    const followLink = screen.getByRole("link", { name: /Follow on Instagram/i });
    followLink.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(followLink);

    expect(
      screen.getByText(/Instagram opened — tap Follow, then return to this tab/i),
    ).toBeInTheDocument();

    fireEvent.focus(window);

    expect(screen.getByRole("button", { name: /Followed \(\+10\)/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Claim \+10 pts/i })).toBeInTheDocument();
  });
});
