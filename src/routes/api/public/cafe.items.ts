import { createFileRoute } from "@tanstack/react-router";

import { apiHandlers, apiPut } from "@/lib/api-route";
import { MenuItem } from "@/lib/api-schemas/cafe";
import { isSystemMenuItemId } from "@/lib/shop";

export const Route = createFileRoute("/api/public/cafe/items")({
  server: {
    handlers: apiHandlers(
      apiPut({
        name: "saveMenuItem",
        summary: "Adds a menu item or replaces it, recipe included.",
        input: MenuItem,
        output: MenuItem,
        handler: async ({ input, supabase }) => {
          if (isSystemMenuItemId(input.id)) {
            throw new Error("Reserved menu item ID");
          }
          const { error } = await supabase.from("menu_items").upsert({
            id: input.id,
            name: input.name,
            category: input.category,
            price: input.price,
            image: input.image ?? null,
            online: input.online,
          });
          if (error) throw error;
          const cleared = await supabase.from("recipe_lines").delete().eq("menu_item_id", input.id);
          if (cleared.error) throw cleared.error;
          const lines = input.recipe.filter((r) => r.qty > 0);
          if (lines.length > 0) {
            const added = await supabase.from("recipe_lines").insert(
              lines.map((r) => ({
                menu_item_id: input.id,
                ingredient_id: r.ingredientId,
                qty: r.qty,
              })),
            );
            if (added.error) throw added.error;
          }
          return { ...input, recipe: lines };
        },
      }),
    ),
  },
});
