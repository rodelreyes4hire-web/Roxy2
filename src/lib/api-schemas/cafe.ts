import { z } from "zod/v4";

// The shapes the staff app and the backend agree on. Changing one changes what installed apps receive.

export const Unit = z.enum(["g", "ml", "pc"]);
export const Category = z.string().trim().min(1).max(32);
export const Payment = z.enum(["Cash", "GCash", "Card"]);
export const OrderStatus = z.enum([
  "new",
  "preparing",
  "ready",
  "done",
  "declined",
  "voided",
  "cancelled",
]);

export const Ingredient = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  unit: Unit,
  packSize: z.number().min(0),
  packCost: z.number().min(0),
  stock: z.number().min(0),
  lowAt: z.number().min(0),
});

export const RecipeLine = z.object({
  ingredientId: z.string().min(1).max(80),
  qty: z.number().min(0),
});

export const MenuItem = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  category: Category,
  price: z.number().min(0),
  image: z.string().max(1_500_000).optional(),
  recipe: z.array(RecipeLine).max(40),
  online: z.boolean(),
});

export const SaleLine = z.object({
  itemId: z.string(),
  name: z.string(),
  qty: z.number(),
  price: z.number(),
});

export const Sale = z.object({
  id: z.string(),
  number: z.number(),
  at: z.iso.datetime({ offset: true }),
  lines: z.array(SaleLine),
  total: z.number(),
  payment: Payment,
  source: z.enum(["counter", "online"]),
  status: OrderStatus,
  customer: z.string().optional(),
  phone: z.string().optional(),
});

export const Settings = z.object({
  cafeName: z.string(),
  currency: z.string(),
  shopOpen: z.boolean(),
  gcashNumber: z.string().optional(),
  gcashName: z.string().optional(),
  targetFoodCost: z.number(),
  examples: z.boolean(),
});

export type OrderRow = {
  id: string;
  number: number;
  placed_at: string;
  lines: unknown;
  total: number;
  payment: string;
  source: string;
  status: string;
  customer_name: string | null;
  customer_phone: string | null;
};

export const orderColumns =
  "id, number, placed_at, lines, total, payment, source, status, customer_name, customer_phone";

export function toSale(row: OrderRow) {
  return {
    id: row.id,
    number: row.number,
    at: new Date(row.placed_at).toISOString(),
    lines: row.lines as z.input<typeof SaleLine>[],
    total: Number(row.total),
    payment: row.payment as z.input<typeof Payment>,
    source: row.source as "counter" | "online",
    status: row.status as z.input<typeof OrderStatus>,
    ...(row.customer_name ? { customer: row.customer_name } : {}),
    ...(row.customer_phone ? { phone: row.customer_phone } : {}),
  };
}
