import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiHandlers } from "@/lib/api-route";
import {
  SYSTEM_DELIVERY_ITEM_ID,
  SYSTEM_LOYALTY_ITEM_ID,
  SYSTEM_PAYMENT_NOTICES_ITEM_ID,
  SYSTEM_SETTINGS_ITEM_ID,
  SYSTEM_WEB_ANALYTICS_ITEM_ID,
} from "@/lib/shop";

export const Route = createFileRoute("/api/public/cafe/examples")({
  server: {
    handlers: apiHandlers(
      apiDelete({
        name: "clearExamples",
        summary: "Removes the example menu, stock and orders so the cafe can enter its own.",
        output: z.object({ cleared: z.boolean() }),
        handler: async ({ supabase }) => {
          const flag = await supabase.from("cafe_settings").select("examples").single();
          if (flag.error) throw flag.error;
          if (!flag.data.examples) return { cleared: false };
          const orders = await supabase.from("orders").delete().gte("number", 0);
          if (orders.error) throw orders.error;
          const items = await supabase
            .from("menu_items")
            .delete()
            .neq("id", "")
            .neq("id", SYSTEM_SETTINGS_ITEM_ID)
            .neq("id", SYSTEM_LOYALTY_ITEM_ID)
            .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
            .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
            .neq("id", SYSTEM_DELIVERY_ITEM_ID);
          if (items.error) throw items.error;
          const ingredients = await supabase.from("ingredients").delete().neq("id", "");
          if (ingredients.error) throw ingredients.error;
          const done = await supabase
            .from("cafe_settings")
            .update({ examples: false })
            .eq("id", true);
          if (done.error) throw done.error;
          return { cleared: true };
        },
      }),
    ),
  },
});
