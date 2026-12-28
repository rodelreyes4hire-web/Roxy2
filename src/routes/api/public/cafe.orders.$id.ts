import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPatch } from "@/lib/api-route";
import { orderColumns, type OrderRow, OrderStatus, Sale, toSale } from "@/lib/api-schemas/cafe";

export const Route = createFileRoute("/api/public/cafe/orders/$id")({
  server: {
    handlers: apiHandlers(
      apiPatch({
        name: "setOrderStatus",
        input: z.object({ id: z.uuid(), status: OrderStatus }),
        output: Sale,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("orders")
            .update({ status: input.status })
            .eq("id", input.id)
            .select(orderColumns)
            .single();
          if (error) throw error;
          return toSale(data as OrderRow);
        },
      }),
    ),
  },
});
