import { createFileRoute } from "@tanstack/react-router";

import { apiHandlers, apiPut } from "@/lib/api-route";
import { Ingredient } from "@/lib/api-schemas/cafe";

export const Route = createFileRoute("/api/public/cafe/ingredients")({
  server: {
    handlers: apiHandlers(
      apiPut({
        name: "saveIngredient",
        summary: "Adds an ingredient or replaces it, stock on hand included.",
        input: Ingredient,
        output: Ingredient,
        handler: async ({ input, supabase }) => {
          const { error } = await supabase.from("ingredients").upsert({
            id: input.id,
            name: input.name,
            unit: input.unit,
            pack_size: input.packSize,
            pack_cost: input.packCost,
            stock: input.stock,
            low_at: input.lowAt,
          });
          if (error) throw error;
          return input;
        },
      }),
    ),
  },
});
