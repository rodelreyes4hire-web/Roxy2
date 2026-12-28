import { z } from "zod";
import {
  DEFAULT_LOYALTY_SETTINGS,
  PAYMENTS,
  calcPointsEarned,
  calcStampsEarned,
  isExcludedStatus,
  makeUnlinkedMemberKey,
  type LoyaltyCustomer,
  type LoyaltySettings,
  type Payment,
  type Sale,
  type SaleLine,
} from "./shop";

export const importedSaleRecordSchema = z.object({
  id: z.string().uuid(),
  at: z.string().trim().min(10).max(40),
  orderRef: z.string().trim().max(40).optional(),
  channelLabel: z.string().trim().max(40).optional(),
  payment: z.enum(PAYMENTS),
  paid: z.boolean(),
  customer: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(24).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        name: z.string().trim().min(1).max(120),
        qty: z.number().int().min(1).max(99),
        price: z.number().min(0).max(100_000),
        unitCost: z.number().min(0).max(100_000).optional(),
        size: z.string().trim().max(60).optional(),
        addons: z.array(z.string().trim().max(80)).max(6).optional(),
      }),
    )
    .min(1)
    .max(50),
});

export type ImportedSaleRecord = z.infer<typeof importedSaleRecordSchema>;

export const importSalesBatchInput = z.object({
  records: z.array(importedSaleRecordSchema).min(1).max(200),
});

export type ImportSalesBatchInput = z.input<typeof importSalesBatchInput>;

/**
 * Dec 18–23, 2026 historical dine-in sales ledger (19 rows, 23 items, ₱2,300.00 gross sales:
 * 18 Paid = ₱2,205.00, 1 Pending = KRISTEL ₱95.00).
 * Deterministic v4-shaped UUIDs ensure idempotent importing into Supabase or mock store.
 */
export const HISTORICAL_DEC_2026_SALES_RECORDS: readonly ImportedSaleRecord[] = [
  {
    id: "20261218-0001-4000-8000-000000000001",
    at: "2026-12-18T09:00:00+08:00",
    orderRef: "ORD-001",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "IROH, JAKE",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 4,
        price: 95,
        unitCost: 52.43,
      },
    ],
  },
  {
    id: "20261218-0001-4000-8000-000000000002",
    at: "2026-12-18T09:15:00+08:00",
    orderRef: "ORD-001",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "JAYSON",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.43,
      },
    ],
  },
  {
    id: "20261218-0002-4000-8000-000000000003",
    at: "2026-12-18T09:30:00+08:00",
    orderRef: "ORD-002",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "NOEL",
    lines: [
      {
        itemId: "spanish-oatside-latte",
        name: "Spanish Oatside Latte",
        qty: 1,
        price: 125,
        unitCost: 83.21,
      },
    ],
  },
  {
    id: "20261218-0003-4000-8000-000000000001",
    at: "2026-12-18T10:00:00+08:00",
    orderRef: "ORD-003",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: true,
    customer: "BRYX",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.43,
      },
    ],
  },
  {
    id: "20261221-0004-4000-8000-000000000002",
    at: "2026-12-21T10:15:00+08:00",
    orderRef: "ORD-004",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: true,
    customer: "BRYX",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 2,
        price: 100,
        unitCost: 60.23,
      },
    ],
  },
  {
    id: "20261221-0006-4000-8000-000000000003",
    at: "2026-12-21T11:00:00+08:00",
    orderRef: "ORD-006",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: true,
    customer: "BRYX",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261221-0007-4000-8000-000000000004",
    at: "2026-12-21T11:30:00+08:00",
    orderRef: "ORD-007",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "IROH",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261222-0008-4000-8000-000000000005",
    at: "2026-12-22T09:30:00+08:00",
    orderRef: "ORD-008",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: true,
    customer: "BRYX",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 1,
        price: 100,
        unitCost: 68.87,
      },
    ],
  },
  {
    id: "20261222-0009-4000-8000-000000000006",
    at: "2026-12-22T10:00:00+08:00",
    orderRef: "ORD-009",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "IROH",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 1,
        price: 100,
        unitCost: 68.87,
      },
    ],
  },
  {
    id: "20261222-0010-4000-8000-000000000007",
    at: "2026-12-22T10:30:00+08:00",
    orderRef: "ORD-010",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "JAYSON",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 1,
        price: 100,
        unitCost: 68.87,
      },
    ],
  },
  {
    id: "20261222-0011-4000-8000-000000000008",
    at: "2026-12-22T11:00:00+08:00",
    orderRef: "ORD-011",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "NOEL",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261222-0012-4000-8000-000000000009",
    at: "2026-12-22T11:30:00+08:00",
    orderRef: "ORD-012",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "JAKE",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261222-0013-4000-8000-000000000010",
    at: "2026-12-22T12:00:00+08:00",
    orderRef: "ORD-013",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "VINNA",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000011",
    at: "2026-12-23T09:30:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "JAKE",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 1,
        price: 100,
        unitCost: 68.87,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000012",
    at: "2026-12-23T09:45:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "IROH",
    lines: [
      {
        itemId: "ube-latte-espresso",
        name: "Ube Latte Espresso",
        qty: 1,
        price: 100,
        unitCost: 68.87,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000013",
    at: "2026-12-23T10:00:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "VINNA",
    lines: [
      {
        itemId: "caramel",
        name: "Caramel",
        qty: 1,
        price: 120,
        unitCost: 84.2,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000014",
    at: "2026-12-23T10:15:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "GCash",
    paid: true,
    customer: "BRYX",
    lines: [
      {
        itemId: "butterscotch",
        name: "Butterscotch",
        qty: 1,
        price: 120,
        unitCost: 73.13,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000015",
    at: "2026-12-23T10:30:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: false,
    customer: "KRISTEL",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
  {
    id: "20261223-0014-4000-8000-000000000016",
    at: "2026-12-23T10:45:00+08:00",
    orderRef: "ORD-014",
    channelLabel: "Dine-in",
    payment: "Cash",
    paid: true,
    customer: "JUSTINE",
    lines: [
      {
        itemId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        price: 95,
        unitCost: 52.16,
      },
    ],
  },
];

export function buildImportedSale(record: ImportedSaleRecord, number: number): Sale {
  const isoAt = new Date(record.at).toISOString();
  const lines: SaleLine[] = record.lines.map((l) => ({
    itemId: l.itemId,
    name: l.name,
    qty: l.qty,
    price: l.price,
    ...(l.unitCost !== undefined ? { unitCost: l.unitCost } : {}),
    ...(l.size ? { size: l.size } : {}),
    ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
  }));
  const total = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  return {
    id: record.id,
    number,
    at: isoAt,
    lines,
    total,
    payment: record.payment as Payment,
    source: "counter",
    status: "done",
    customer: record.customer.trim(),
    ...(record.phone?.trim() ? { phone: record.phone.trim() } : {}),
    gcashPayment: record.paid
      ? {
          status: "verified",
          verifiedAt: isoAt,
          ...(record.orderRef ? { referenceNumber: record.orderRef } : {}),
        }
      : {
          status: "unpaid",
          ...(record.orderRef ? { referenceNumber: record.orderRef } : {}),
        },
  };
}

export function buildDefaultHistoricalSales(startNumber = 1001): Sale[] {
  return HISTORICAL_DEC_2026_SALES_RECORDS.map((record, index) =>
    buildImportedSale(record, startNumber + index),
  ).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function isSalePendingPayment(sale: Sale): boolean {
  if (isExcludedStatus(sale.status)) return false;
  return sale.gcashPayment?.status === "unpaid" || sale.gcashPayment?.status === "sent";
}

export interface CustomerItemBreakdown {
  name: string;
  qty: number;
  total: number;
}

export interface CustomerSalesGroup {
  key: string;
  displayName: string;
  phone?: string | undefined;
  isWalkIn: boolean;
  orders: Sale[];
  activeOrderCount: number;
  excludedOrderCount: number;
  totalItems: number;
  totalSpent: number;
  paidTotal: number;
  pendingTotal: number;
  pendingCount: number;
  firstOrderAt: string;
  lastOrderAt: string;
  itemsBreakdown: CustomerItemBreakdown[];
  paymentMix: Record<string, { count: number; total: number }>;
}

const WALK_IN_KEY = "__walk_in__";

export function normalizeCustomerGroupKey(customer?: string | null): string {
  const trimmed = (customer ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return WALK_IN_KEY;
  return trimmed.toLowerCase();
}

export function groupSalesByCustomer(sales: Sale[]): CustomerSalesGroup[] {
  const map = new Map<
    string,
    {
      displayName: string;
      phone?: string | undefined;
      isWalkIn: boolean;
      orders: Sale[];
    }
  >();

  for (const sale of sales) {
    const rawName = (sale.customer ?? "").trim().replace(/\s+/g, " ");
    const key = normalizeCustomerGroupKey(rawName);
    const isWalkIn = key === WALK_IN_KEY;
    const existing = map.get(key);
    if (existing) {
      existing.orders.push(sale);
      if (!existing.phone && sale.phone?.trim()) {
        existing.phone = sale.phone.trim();
      }
    } else {
      map.set(key, {
        displayName: isWalkIn ? "Walk-in / Unnamed" : rawName,
        phone: sale.phone?.trim() || undefined,
        isWalkIn,
        orders: [sale],
      });
    }
  }

  const groups: CustomerSalesGroup[] = [];

  for (const [key, entry] of map.entries()) {
    const sortedOrders = [...entry.orders].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    let activeOrderCount = 0;
    let excludedOrderCount = 0;
    let totalItems = 0;
    let totalSpent = 0;
    let paidTotal = 0;
    let pendingTotal = 0;
    let pendingCount = 0;
    const itemMap = new Map<string, CustomerItemBreakdown>();
    const paymentMix: Record<string, { count: number; total: number }> = {};

    for (const order of sortedOrders) {
      if (isExcludedStatus(order.status)) {
        excludedOrderCount += 1;
        continue;
      }
      activeOrderCount += 1;
      totalSpent += order.total;
      if (isSalePendingPayment(order)) {
        pendingTotal += order.total;
        pendingCount += 1;
      } else {
        paidTotal += order.total;
      }

      const methodLabel = order.paymentMethod?.trim() || order.payment;
      const pm = paymentMix[methodLabel] ?? { count: 0, total: 0 };
      pm.count += 1;
      pm.total += order.total;
      paymentMix[methodLabel] = pm;

      for (const line of order.lines) {
        totalItems += line.qty;
        const itemKey = line.name.trim().toLowerCase();
        const prev = itemMap.get(itemKey);
        if (prev) {
          prev.qty += line.qty;
          prev.total += line.qty * line.price;
        } else {
          itemMap.set(itemKey, {
            name: line.name.trim(),
            qty: line.qty,
            total: line.qty * line.price,
          });
        }
      }
    }

    const itemsBreakdown = [...itemMap.values()].sort((a, b) => b.qty - a.qty || b.total - a.total);
    const lastOrderAt = sortedOrders[0]?.at ?? new Date(0).toISOString();
    const firstOrderAt = sortedOrders[sortedOrders.length - 1]?.at ?? lastOrderAt;

    groups.push({
      key,
      displayName: entry.displayName,
      phone: entry.phone,
      isWalkIn: entry.isWalkIn,
      orders: sortedOrders,
      activeOrderCount,
      excludedOrderCount,
      totalItems,
      totalSpent,
      paidTotal,
      pendingTotal,
      pendingCount,
      firstOrderAt,
      lastOrderAt,
      itemsBreakdown,
      paymentMix,
    });
  }

  return groups.sort((a, b) => {
    if (a.isWalkIn !== b.isWalkIn) return a.isWalkIn ? 1 : -1;
    return (
      b.totalSpent - a.totalSpent ||
      b.activeOrderCount - a.activeOrderCount ||
      a.displayName.localeCompare(b.displayName)
    );
  });
}

export function formatCustomerOrdersSummaryText(
  group: CustomerSalesGroup,
  currency: string,
  cafeName: string,
): string {
  const fmt = (n: number) => `${currency}${Math.round(n).toLocaleString("en-PH")}`;
  const lines: string[] = [
    `${cafeName} — Customer Order Summary`,
    `Customer: ${group.displayName}${group.phone ? ` (${group.phone})` : ""}`,
    `Orders: ${group.activeOrderCount} · Items: ${group.totalItems}`,
    `Total: ${fmt(group.totalSpent)} (Paid: ${fmt(group.paidTotal)}${group.pendingTotal > 0 ? ` · Pending: ${fmt(group.pendingTotal)}` : ""})`,
    "",
    "Items Breakdown:",
    ...group.itemsBreakdown.map((item) => `• ${item.qty}× ${item.name} — ${fmt(item.total)}`),
    "",
    "Order History:",
    ...group.orders
      .filter((o) => !isExcludedStatus(o.status))
      .map((o) => {
        const d = new Date(o.at);
        const dateStr = d.toLocaleDateString("en-PH", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const itemsStr = o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ");
        const payState = isSalePendingPayment(o) ? "PENDING" : "Paid";
        const refTag = o.gcashPayment?.referenceNumber
          ? ` (${o.gcashPayment.referenceNumber})`
          : "";
        return `• ${dateStr} · #${o.number}${refTag} · ${itemsStr} · ${o.paymentMethod || o.payment} [${payState}] — ${fmt(o.total)}`;
      }),
  ];
  return lines.join("\n");
}

/**
 * Derives the 8 Dec 18–23, 2026 spreadsheet customers as name-only reward members
 * (with stamps, points, and lifetime visits calculated from all 19 recorded orders;
 * shared rows like "IROH, JAKE" split their cups & spend evenly between the named customers).
 */
export function buildHistoricalRewardCustomers(
  loyalty: LoyaltySettings = DEFAULT_LOYALTY_SETTINGS,
): LoyaltyCustomer[] {
  const sales = buildDefaultHistoricalSales(1001);
  const byKey = new Map<
    string,
    {
      name: string;
      stamps: number;
      points: number;
      lifetimeVisits: number;
      updatedAt: string;
    }
  >();

  for (const order of sales) {
    if (isExcludedStatus(order.status)) continue;
    const rawNames = (order.customer ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawNames.length === 0) continue;

    const shareCount = rawNames.length;
    const totalOrderStamps = calcStampsEarned(order.lines, loyalty.stampRule);
    const shareStamps =
      loyalty.stampRule === "per_order"
        ? 1
        : Math.max(1, Math.round(totalOrderStamps / shareCount));
    const sharePoints = calcPointsEarned(order.total / shareCount, loyalty.pointsPerPeso);

    for (const name of rawNames) {
      const key = makeUnlinkedMemberKey(name);
      const existing = byKey.get(key);
      if (existing) {
        existing.stamps += shareStamps;
        existing.points += sharePoints;
        existing.lifetimeVisits += 1;
        if (Date.parse(order.at) > Date.parse(existing.updatedAt)) {
          existing.updatedAt = order.at;
        }
      } else {
        byKey.set(key, {
          name,
          stamps: shareStamps,
          points: sharePoints,
          lifetimeVisits: 1,
          updatedAt: order.at,
        });
      }
    }
  }

  return [...byKey.entries()]
    .map(([phone, entry]) => ({
      phone,
      name: entry.name,
      stamps: entry.stamps,
      points: entry.points,
      lifetimeVisits: entry.lifetimeVisits,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: entry.updatedAt,
    }))
    .sort(
      (a, b) =>
        b.stamps - a.stamps ||
        b.points - a.points ||
        b.lifetimeVisits - a.lifetimeVisits ||
        a.name.localeCompare(b.name),
    );
}

/**
 * Returns true if an existing reward member still reflects an incomplete import
 * (fewer stamps & visits than the full Dec 18–23 sheet and no rewards redeemed yet).
 */
export function needsHistoricalRewardSync(
  existing: LoyaltyCustomer,
  target: LoyaltyCustomer,
): boolean {
  return (
    existing.rewardsRedeemed === 0 &&
    existing.stamps < target.stamps &&
    existing.lifetimeVisits < target.lifetimeVisits
  );
}
