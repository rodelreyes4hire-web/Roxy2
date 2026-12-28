import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiHandlers } from "@/lib/api-route";
import { isSystemMenuItemId } from "@/lib/shop";

export const Route = createFileRoute("/api/public/cafe/items/$id")({
  server: {
    handlers: apiHandlers(
      apiDelete({
        name: "deleteMenuItem",
        input: z.object({ id: z.string().min(1).max(80) }),
        output: z.object({ id: z.string() }),
        handler: async ({ input, supabase }) => {
          if (isSystemMenuItemId(input.id)) {
            throw new Error("Reserved menu item ID");
          }
          const { error } = await supabase.from("menu_items").delete().eq("id", input.id);
          if (error) throw error;
          return { id: input.id };
        },
      }),
    ),
  },
});
