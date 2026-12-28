import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { orderColumns, type OrderRow, Payment, Sale, toSale } from "@/lib/api-schemas/cafe";

export const Route = createFileRoute("/api/public/cafe/sales")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createSale",
        summary:
          "Records a counter sale at the menu's current prices and takes its ingredients off the stock.",
        input: z.object({
          lines: z
            .array(
              z.object({ itemId: z.string().min(1).max(80), qty: z.number().int().min(1).max(99) }),
            )
            .min(1)
            .max(50),
          payment: Payment,
        }),
        output: Sale,
        handler: async ({ input, supabase }) => {
          const ids = input.lines.map((l) => l.itemId);
          const menu = await supabase.from("menu_items").select("id, name, price").in("id", ids);
          if (menu.error) throw menu.error;
          const lines = input.lines.map((l) => {
            const item = menu.data.find((m) => m.id === l.itemId);
            if (!item) throw apiError(404, "A menu item on this order no longer exists");
            return { itemId: item.id, name: item.name, qty: l.qty, price: Number(item.price) };
          });
          const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
          const { data, error } = await supabase
            .from("orders")
            .insert({ lines, total, payment: input.payment, source: "counter", status: "done" })
            .select(orderColumns)
            .single();
          if (error) throw error;
          const used = await supabase.rpc("use_stock", { order_lines: lines });
          if (used.error) throw used.error;
          return toSale(data as OrderRow);
        },
      }),
    ),
  },
});
