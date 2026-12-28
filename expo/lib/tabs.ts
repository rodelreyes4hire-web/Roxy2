import type { AndroidSymbol, SFSymbol } from "expo-symbols";

import { palette } from "./theme";

// The app's places, once: the phone layout and the browser layout both read this list.
export const tabs: {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
}[] = [
  {
    name: "index",
    title: "Till",
    sf: { default: "creditcard", selected: "creditcard.fill" },
    md: "point_of_sale",
  },
  {
    name: "orders",
    title: "Orders",
    sf: { default: "bag", selected: "bag.fill" },
    md: "shopping_bag",
  },
  {
    name: "menu",
    title: "Menu",
    sf: { default: "cup.and.saucer", selected: "cup.and.saucer.fill" },
    md: "local_cafe",
  },
  {
    name: "stock",
    title: "Stock",
    sf: { default: "shippingbox", selected: "shippingbox.fill" },
    md: "inventory_2",
  },
  { name: "costs", title: "Costs", sf: { default: "tag", selected: "tag.fill" }, md: "sell" },
];

export const accent = palette.light.primary;
export const accentTint = "#e6dcf7";
