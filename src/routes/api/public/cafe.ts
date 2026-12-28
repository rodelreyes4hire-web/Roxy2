import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { Ingredient, MenuItem, orderColumns, Sale, Settings, toSale } from "@/lib/api-schemas/cafe";
import {
  SYSTEM_DELIVERY_ITEM_ID,
  SYSTEM_LOYALTY_ITEM_ID,
  SYSTEM_PAYMENT_NOTICES_ITEM_ID,
  SYSTEM_SETTINGS_ITEM_ID,
  SYSTEM_WEB_ANALYTICS_ITEM_ID,
  isSystemMenuItemId,
} from "@/lib/shop";

const settingsColumns =
  "cafe_name, currency, shop_open, gcash_number, gcash_name, target_food_cost, examples";

type SettingsRow = {
  cafe_name: string;
  currency: string;
  shop_open: boolean;
  gcash_number: string | null;
  gcash_name: string | null;
  target_food_cost: number;
  examples: boolean;
};

function toSettings(row: SettingsRow | null) {
  if (!row) {
    return {
      cafeName: "Roxpresso",
      currency: "₱",
      shopOpen: true,
      targetFoodCost: 0.3,
      examples: true,
    };
  }
  return {
    cafeName: row.cafe_name,
    currency: row.currency,
    shopOpen: row.shop_open,
    ...(row.gcash_number ? { gcashNumber: row.gcash_number } : {}),
    ...(row.gcash_name ? { gcashName: row.gcash_name } : {}),
    targetFoodCost: Number(row.target_food_cost),
    examples: row.examples,
  };
}

export const Route = createFileRoute("/api/public/cafe")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getCafe",
        summary:
          "Everything the staff app shows: settings, stock, menu with recipes, and the last 15 days of orders.",
        output: z.object({
          settings: Settings,
          ingredients: z.array(Ingredient),
          items: z.array(MenuItem),
          sales: z.array(Sale),
        }),
        handler: async ({ supabase }) => {
          const since = new Date(Date.now() - 15 * 86400000).toISOString();
          const [settings, ingredients, items, recipes, orders] = await Promise.all([
            supabase.from("cafe_settings").select(settingsColumns).eq("id", true).maybeSingle(),
            supabase
              .from("ingredients")
              .select("id, name, unit, pack_size, pack_cost, stock, low_at")
              .order("name"),
            supabase
              .from("menu_items")
              .select("id, name, category, price, image, online")
              .neq("id", SYSTEM_SETTINGS_ITEM_ID)
              .neq("id", SYSTEM_LOYALTY_ITEM_ID)
              .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
              .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
              .neq("id", SYSTEM_DELIVERY_ITEM_ID)
              .order("sort")
              .order("created_at"),
            supabase.from("recipe_lines").select("menu_item_id, ingredient_id, qty"),
            supabase
              .from("orders")
              .select(orderColumns)
              .gte("placed_at", since)
              .order("placed_at", { ascending: false })
              .limit(1000),
          ]);
          for (const r of [settings, ingredients, items, recipes, orders])
            if (r.error) throw r.error;
          return {
            settings: toSettings((settings.data as SettingsRow | null) ?? null),
            ingredients: (ingredients.data ?? []).map((i) => ({
              id: i.id,
              name: i.name,
              unit: i.unit as "g" | "ml" | "pc",
              packSize: Number(i.pack_size),
              packCost: Number(i.pack_cost),
              stock: Number(i.stock),
              lowAt: Number(i.low_at),
            })),
            items: (items.data ?? [])
              .filter((m) => !isSystemMenuItemId(m.id))
              .map((m) => ({
                id: m.id,
                name: m.name,
                category: m.category as "Coffee" | "Not coffee" | "Pastry",
                price: Number(m.price),
                ...(m.image ? { image: m.image } : {}),
                online: m.online,
                recipe: (recipes.data ?? [])
                  .filter((r) => r.menu_item_id === m.id)
                  .map((r) => ({ ingredientId: r.ingredient_id, qty: Number(r.qty) })),
              })),
            sales: (orders.data ?? []).map(toSale).reverse(),
          };
        },
      }),
      apiPatch({
        name: "updateCafeSettings",
        input: z.object({
          shopOpen: z.boolean().optional(),
          targetFoodCost: z.number().min(0.05).max(0.95).optional(),
          gcashNumber: z
            .string()
            .regex(/^\d{10,13}$/)
            .nullable()
            .optional(),
          gcashName: z.string().trim().max(80).nullable().optional(),
        }),
        output: Settings,
        handler: async ({ input, supabase }) => {
          const patch: {
            id: true;
            shop_open?: boolean;
            target_food_cost?: number;
            gcash_number?: string | null;
            gcash_name?: string | null;
            updated_at: string;
          } = {
            id: true,
            updated_at: new Date().toISOString(),
          };
          if (input.shopOpen !== undefined) patch.shop_open = input.shopOpen;
          if (input.targetFoodCost !== undefined) patch.target_food_cost = input.targetFoodCost;
          if (input.gcashNumber !== undefined) patch.gcash_number = input.gcashNumber;
          if (input.gcashName !== undefined) patch.gcash_name = input.gcashName || null;
          const { data, error } = await supabase
            .from("cafe_settings")
            .upsert(patch, { onConflict: "id" })
            .select(settingsColumns)
            .single();
          if (error) throw error;
          return toSettings(data as SettingsRow);
        },
      }),
    ),
  },
});
