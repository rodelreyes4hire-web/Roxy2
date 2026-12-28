import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RewardsTab } from "@/components/staff/RewardsTab";
import {
  mockAdjustLoyalty,
  mockLookupLoyalty,
  mockReadCafe,
  mockResetExamples,
  mockSyncHistoricalLoyaltyMembers,
  mockUpdateLoyaltyMember,
} from "@/lib/cafe-mock.server";
import { buildHistoricalRewardCustomers } from "@/lib/historical-sales";
import { DEFAULT_LOYALTY_SETTINGS, isUnlinkedMemberKey, type CafeSnapshot } from "@/lib/shop";

afterEach(() => {
  cleanup();
});

describe("Historical Dec 18–23 reward members & admin loyalty management", () => {
  it("derives all 8 customers from the Dec 18–23 sheet with accurate stamps, points, and visits", () => {
    const members = buildHistoricalRewardCustomers(DEFAULT_LOYALTY_SETTINGS);
    expect(members).toHaveLength(8);

    const byName = new Map(members.map((m) => [m.name, m]));
    expect(byName.get("BRYX")).toMatchObject({
      phone: "member:bryx",
      stamps: 6,
      points: 60,
      lifetimeVisits: 5,
    });
    expect(byName.get("IROH")).toMatchObject({
      phone: "member:iroh",
      stamps: 5,
      points: 48,
      lifetimeVisits: 4,
    });
    expect(byName.get("JAKE")).toMatchObject({
      phone: "member:jake",
      stamps: 4,
      points: 38,
      lifetimeVisits: 3,
    });
    expect(byName.get("VINNA")).toMatchObject({
      phone: "member:vinna",
      stamps: 2,
      points: 21,
      lifetimeVisits: 2,
    });
    expect(byName.get("NOEL")).toMatchObject({
      phone: "member:noel",
      stamps: 2,
      points: 21,
      lifetimeVisits: 2,
    });
    expect(byName.get("JAYSON")).toMatchObject({
      phone: "member:jayson",
      stamps: 2,
      points: 19,
      lifetimeVisits: 2,
    });
    expect(byName.get("JUSTINE")).toMatchObject({
      phone: "member:justine",
      stamps: 1,
      points: 9,
      lifetimeVisits: 1,
    });
    expect(byName.get("KRISTEL")).toMatchObject({
      phone: "member:kristel",
      stamps: 1,
      points: 9,
      lifetimeVisits: 1,
    });
  });

  it("syncs historical reward members idempotently and upgrades outdated balances in place", () => {
    mockResetExamples();
    const firstSync = mockSyncHistoricalLoyaltyMembers();
    expect(firstSync.imported).toBe(8);
    expect(firstSync.skipped).toBe(0);

    // Link BRYX to a real mobile number with higher manual credit
    const updated = mockUpdateLoyaltyMember({
      currentKey: "member:bryx",
      name: "BRYX",
      newPhone: "09171112233",
      stamps: 7,
      points: 70,
      lifetimeVisits: 6,
      rewardsRedeemed: 0,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.customer.phone).toBe("09171112233");
      expect(updated.customer.stamps).toBe(7);
    }

    // Re-syncing must skip all 8 (including BRYX who now has a real mobile number)
    const secondSync = mockSyncHistoricalLoyaltyMembers();
    expect(secondSync.imported).toBe(0);
    expect(secondSync.skipped).toBe(8);

    // Simulate an older 16-row IROH balance and verify sync upgrades it without duplicating
    mockUpdateLoyaltyMember({
      currentKey: "member:iroh",
      name: "IROH",
      newPhone: null,
      stamps: 3,
      points: 29,
      lifetimeVisits: 3,
      rewardsRedeemed: 0,
    });
    const upgradeSync = mockSyncHistoricalLoyaltyMembers();
    expect(upgradeSync.imported).toBe(1);
    expect(upgradeSync.skipped).toBe(7);
    const upgradedIroh = mockReadCafe().customers?.find((c) => c.name === "IROH");
    expect(upgradedIroh).toMatchObject({ stamps: 5, points: 48, lifetimeVisits: 4 });
  });

  it("allows admin to add a person without a phone number while keeping public lookup mobile-only", () => {
    mockResetExamples();
    const res = mockAdjustLoyalty({
      name: "Lia Cruz",
      stampsDelta: 2,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(isUnlinkedMemberKey(res.customer.phone)).toBe(true);
    expect(res.customer.name).toBe("Lia Cruz");
    expect(res.customer.stamps).toBe(2);

    // Public storefront lookup must reject internal member: keys
    expect(mockLookupLoyalty(res.customer.phone)).toBeNull();

    // Admin can later edit name, balances, and attach a mobile number
    const linked = mockUpdateLoyaltyMember({
      currentKey: res.customer.phone,
      name: "Lia M. Cruz",
      newPhone: "09179998888",
      stamps: 4,
      points: 45,
      lifetimeVisits: 3,
      rewardsRedeemed: 1,
    });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.customer.phone).toBe("09179998888");
    expect(linked.customer.name).toBe("Lia M. Cruz");
    expect(linked.customer.stamps).toBe(4);
    expect(linked.customer.points).toBe(45);
    expect(linked.customer.lifetimeVisits).toBe(3);
    expect(linked.customer.rewardsRedeemed).toBe(1);

    // Now public lookup works via mobile number
    const found = mockLookupLoyalty("09179998888");
    expect(found?.name).toBe("Lia M. Cruz");
    expect(found?.stamps).toBe(4);

    // Reject linking to another member's mobile number
    const second = mockAdjustLoyalty({ name: "Paolo", stampsDelta: 1 });
    expect(second.ok).toBe(true);
    if (second.ok) {
      const collision = mockUpdateLoyaltyMember({
        currentKey: second.customer.phone,
        name: "Paolo",
        newPhone: "09179998888",
        stamps: 1,
        points: 0,
        lifetimeVisits: 1,
        rewardsRedeemed: 0,
      });
      expect(collision.ok).toBe(false);
    }
  });

  it("lets admin add a member without a phone number and edit member info in RewardsTab", async () => {
    mockResetExamples();
    mockSyncHistoricalLoyaltyMembers();
    const cafe: CafeSnapshot = mockReadCafe();

    const onAdjustCustomer = vi.fn().mockResolvedValue(true);
    const onUpdateCustomer = vi.fn().mockResolvedValue(true);

    render(
      <RewardsTab
        cafe={cafe}
        busy={false}
        onSaveSettings={vi.fn()}
        onAdjustCustomer={onAdjustCustomer}
        onUpdateCustomer={onUpdateCustomer}
        onSyncHistoricalRewards={vi.fn()}
        onResetCustomerPin={vi.fn()}
        onDeleteCustomer={vi.fn()}
      />,
    );

    // Historical customer BRYX is shown with "No mobile yet" instead of raw key
    expect(screen.getByText("BRYX")).toBeTruthy();
    expect(screen.queryByText("member:bryx")).toBeNull();
    expect(screen.getAllByText("No mobile yet").length).toBeGreaterThanOrEqual(8);

    // Open Add Member form and save a name-only member (no phone number)
    fireEvent.click(screen.getByRole("button", { name: /Add Member/i }));
    fireEvent.change(screen.getByLabelText(/Customer name/i), {
      target: { value: "Marco Reyes" },
    });
    fireEvent.change(screen.getByLabelText(/Start stamps/i), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save member/i }));

    await waitFor(() => {
      expect(onAdjustCustomer).toHaveBeenCalledWith({
        phone: undefined,
        name: "Marco Reyes",
        stampsDelta: 3,
        pointsDelta: 0,
      });
    });

    // Click Edit button on BRYX and update details including linking a mobile number
    fireEvent.click(screen.getByRole("button", { name: "Edit BRYX" }));
    expect(screen.getByText("Edit Reward Member")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Customer name/i), {
      target: { value: "BRYX D." },
    });
    fireEvent.change(screen.getByLabelText(/Mobile number/i), {
      target: { value: "09175554433" },
    });
    fireEvent.change(screen.getByLabelText(/^Stamps$/i), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByLabelText(/^Points$/i), {
      target: { value: "80" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      expect(onUpdateCustomer).toHaveBeenCalledWith({
        currentKey: "member:bryx",
        name: "BRYX D.",
        newPhone: "09175554433",
        stamps: 8,
        points: 80,
        lifetimeVisits: 5,
        rewardsRedeemed: 0,
      });
    });
  });
});
