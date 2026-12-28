import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/cafe/ingredients/$id")({
  server: {
    handlers: apiHandlers(
      apiDelete({
        name: "deleteIngredient",
        input: z.object({ id: z.string().min(1).max(80) }),
        output: z.object({ id: z.string() }),
        handler: async ({ input, supabase }) => {
          const { error } = await supabase.from("ingredients").delete().eq("id", input.id);
          if (error) throw error;
          return { id: input.id };
        },
      }),
    ),
  },
});
