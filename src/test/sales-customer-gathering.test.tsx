import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { SalesTab } from "@/components/staff/SalesTab";
import {
  mockClearOrders,
  mockImportSalesRecords,
  mockReadCafe,
  mockResetExamples,
} from "@/lib/cafe-mock.server";
import {
  HISTORICAL_DEC_2026_SALES_RECORDS,
  buildDefaultHistoricalSales,
  formatCustomerOrdersSummaryText,
  groupSalesByCustomer,
  isSalePendingPayment,
} from "@/lib/historical-sales";

afterEach(() => {
  cleanup();
});

describe("Historical Dec 18–23 sales dataset & customer gathering", () => {
  test("contains all 19 spreadsheet rows with exact totals, COGS, and paid/pending split", () => {
    const sales = buildDefaultHistoricalSales(1001);
    expect(sales).toHaveLength(19);

    const totalRevenue = sales.reduce((sum, s) => sum + s.total, 0);
    expect(totalRevenue).toBe(2300);

    const totalUnits = sales.reduce((sum, s) => sum + s.lines.reduce((ls, l) => ls + l.qty, 0), 0);
    expect(totalUnits).toBe(23);

    const pending = sales.filter((s) => isSalePendingPayment(s));
    expect(pending).toHaveLength(1);
    expect(pending[0]?.customer).toBe("KRISTEL");
    expect(pending[0]?.total).toBe(95);
    expect(pending[0]?.payment).toBe("Cash");

    const paidTotal = sales
      .filter((s) => !isSalePendingPayment(s))
      .reduce((sum, s) => sum + s.total, 0);
    expect(paidTotal).toBe(2205);

    const totalCogs = sales.reduce(
      (sum, s) => sum + s.lines.reduce((ls, l) => ls + (l.unitCost ?? 0) * l.qty, 0),
      0,
    );
    expect(Number(totalCogs.toFixed(2))).toBe(1385.05);
  });

  test("groupSalesByCustomer gathers orders per person accurately and case-insensitively", () => {
    const sales = buildDefaultHistoricalSales(1001);
    // Add a lowercase duplicate name order to verify case-insensitive grouping
    const extraBryx = {
      ...sales[0]!,
      id: "20261224-0099-4000-8000-000000000099",
      number: 1099,
      customer: "  bryx ",
      total: 95,
      lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 95 }],
      gcashPayment: { status: "verified" as const, verifiedAt: "2026-12-24T02:00:00.000Z" },
    };

    const groups = groupSalesByCustomer([...sales, extraBryx]);
    // 8 individual customers + 1 shared "IROH, JAKE" order group = 9 groups
    expect(groups).toHaveLength(9);

    const bryx = groups.find((g) => g.key === "bryx");
    expect(bryx).toBeDefined();
    expect(bryx?.activeOrderCount).toBe(6);
    expect(bryx?.totalItems).toBe(7);
    expect(bryx?.totalSpent).toBe(705);
    expect(bryx?.pendingTotal).toBe(0);

    const irohJake = groups.find((g) => g.key === "iroh, jake");
    expect(irohJake?.activeOrderCount).toBe(1);
    expect(irohJake?.totalItems).toBe(4);
    expect(irohJake?.totalSpent).toBe(380);

    const iroh = groups.find((g) => g.key === "iroh");
    expect(iroh?.activeOrderCount).toBe(3);
    expect(iroh?.totalSpent).toBe(295);

    const jayson = groups.find((g) => g.key === "jayson");
    expect(jayson?.activeOrderCount).toBe(2);
    expect(jayson?.totalSpent).toBe(195);

    const noel = groups.find((g) => g.key === "noel");
    expect(noel?.activeOrderCount).toBe(2);
    expect(noel?.totalSpent).toBe(220);

    const vinna = groups.find((g) => g.key === "vinna");
    expect(vinna?.activeOrderCount).toBe(2);
    expect(vinna?.totalSpent).toBe(215);

    const jake = groups.find((g) => g.key === "jake");
    expect(jake?.activeOrderCount).toBe(2);
    expect(jake?.totalSpent).toBe(195);

    const kristel = groups.find((g) => g.key === "kristel");
    expect(kristel?.activeOrderCount).toBe(1);
    expect(kristel?.pendingTotal).toBe(95);
    expect(kristel?.paidTotal).toBe(0);

    const summaryText = formatCustomerOrdersSummaryText(kristel!, "₱", "Roxpresso");
    expect(summaryText).toContain("Customer: KRISTEL");
    expect(summaryText).toContain("Pending: ₱95");
    expect(summaryText).toContain("Spanish Latte");
  });

  test("mockImportSalesRecords imports all 19 records idempotently without duplicating", () => {
    mockResetExamples();
    mockClearOrders();
    expect(mockReadCafe().sales).toHaveLength(0);

    const first = mockImportSalesRecords(HISTORICAL_DEC_2026_SALES_RECORDS);
    expect(first).toEqual({ imported: 19, skipped: 0, total: 19 });
    expect(mockReadCafe().sales).toHaveLength(19);

    const second = mockImportSalesRecords(HISTORICAL_DEC_2026_SALES_RECORDS);
    expect(second).toEqual({ imported: 0, skipped: 19, total: 19 });
    expect(mockReadCafe().sales).toHaveLength(19);
  });

  test("SalesTab renders By Customer gathering view, selects BRYX, and marks KRISTEL pending order paid", () => {
    mockResetExamples();
    mockImportSalesRecords(HISTORICAL_DEC_2026_SALES_RECORDS);
    const cafe = mockReadCafe();
    const onVerifyPayment = vi.fn();

    render(
      <SalesTab
        cafe={cafe}
        busy={false}
        onChangeStatus={vi.fn()}
        onVerifyPayment={onVerifyPayment}
        onDeleteOrder={vi.fn()}
      />,
    );

    // Switch to By Customer tab (9 groups: 8 individuals + shared "IROH, JAKE")
    const byCustomerTab = screen.getByRole("tab", { name: /By Customer \(9\)/i });
    fireEvent.click(byCustomerTab);

    // BRYX is top spender (₱610 across 5 orders / 6 items) and selected by default
    expect(screen.getByRole("heading", { name: "BRYX" })).toBeTruthy();
    expect(screen.getByText(/Gathered 5 orders/i)).toBeTruthy();
    expect(screen.getAllByText(/₱610/).length).toBeGreaterThan(0);

    // Click KRISTEL in the customer directory to gather her orders
    const kristelButton = screen.getByRole("button", { name: /KRISTEL/i });
    fireEvent.click(kristelButton);

    expect(screen.getByRole("heading", { name: "KRISTEL" })).toBeTruthy();
    expect(screen.getByText(/1 Pending \(₱95\)/i)).toBeTruthy();

    // Mark KRISTEL's pending Cash order as Paid
    const markPaidBtn = screen.getByRole("button", { name: /Mark Paid/i });
    fireEvent.click(markPaidBtn);
    expect(onVerifyPayment).toHaveBeenCalledTimes(1);
    expect(onVerifyPayment.mock.calls[0]?.[0]?.customer).toBe("KRISTEL");
    expect(onVerifyPayment.mock.calls[0]?.[1]).toBe(true);

    // Switch back to All Orders and click IROH directly in the ledger table to gather IROH's orders
    fireEvent.click(screen.getByRole("tab", { name: /All Orders/i }));
    const table = screen.getByRole("table", { name: "Order sales ledger" });
    const irohButtons = within(table).getAllByRole("button", { name: /^IROH$/i });
    fireEvent.click(irohButtons[0]!);

    expect(screen.getByRole("heading", { name: "IROH" })).toBeTruthy();
    expect(screen.getByText(/Gathered 3 orders/i)).toBeTruthy();
  });
});
