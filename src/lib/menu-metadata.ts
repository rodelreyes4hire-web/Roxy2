import {
  formatBottleDisplayLabel,
  resolveItemBottleSizes,
  type BottleSizeOption,
  type CustomOptionGroup,
  type DrinkOptionsConfig,
  type ShopItem,
} from "./shop";

export type DrinkTemperature = "Hot" | "Iced" | "Bottle";
export type CupSizeOption = "12oz Regular" | "16oz Large";
export type DrinkSizeOption = CupSizeOption | (string & {});
export type SweetnessOption = "100%" | "75%" | "50%";

export const DRINK_TEMPERATURES: readonly ("Hot" | "Iced")[] = ["Hot", "Iced"];
export const SERVING_TYPES: readonly DrinkTemperature[] = ["Iced", "Hot", "Bottle"];
export const CUP_SIZE_OPTIONS: readonly {
  label: CupSizeOption;
  shortLabel: string;
  upcharge: number;
}[] = [
  { label: "12oz Regular", shortLabel: "12oz Regular", upcharge: 0 },
  { label: "16oz Large", shortLabel: "16oz Large", upcharge: 20 },
];
export const SWEETNESS_OPTIONS: readonly SweetnessOption[] = ["100%", "75%", "50%"];

export const CUSTOM_OPTION_GROUP_PRESETS: readonly {
  presetKey: string;
  name: string;
  multiSelect: boolean;
  options: readonly { label: string; price: number }[];
}[] = [
  {
    presetKey: "ice-level",
    name: "Ice Level",
    multiSelect: false,
    options: [
      { label: "Regular Ice", price: 0 },
      { label: "Less Ice", price: 0 },
      { label: "Extra Ice", price: 0 },
      { label: "No Ice", price: 0 },
    ],
  },
  {
    presetKey: "espresso-shot",
    name: "Espresso Shot",
    multiSelect: false,
    options: [
      { label: "Single Shot", price: 0 },
      { label: "Double Shot", price: 30 },
      { label: "Triple Shot", price: 55 },
    ],
  },
  {
    presetKey: "milk-swap",
    name: "Milk Swap",
    multiSelect: false,
    options: [
      { label: "Regular Milk", price: 0 },
      { label: "Oat Milk", price: 30 },
      { label: "Almond Milk", price: 30 },
      { label: "Soy Milk", price: 25 },
    ],
  },
  {
    presetKey: "add-ons",
    name: "Add-ons",
    multiSelect: true,
    options: [
      { label: "Extra Espresso Shot", price: 30 },
      { label: "Vanilla Syrup", price: 20 },
      { label: "Caramel Drizzle", price: 20 },
      { label: "Whipped Cream", price: 25 },
    ],
  },
];

export function instantiateCustomGroupPreset(
  preset: (typeof CUSTOM_OPTION_GROUP_PRESETS)[number],
): CustomOptionGroup {
  const stamp = Date.now().toString(36);
  return {
    id: `${preset.presetKey}-${stamp}`,
    name: preset.name,
    multiSelect: preset.multiSelect,
    options: preset.options.map((opt, idx) => ({
      id: `${preset.presetKey}-opt-${idx + 1}-${stamp}`,
      label: opt.label,
      price: opt.price,
    })),
  };
}

export function customSelectionsToAddons(
  groups: ReadonlyArray<CustomOptionGroup> | undefined,
  selectedByGroup: Record<string, ReadonlyArray<string>>,
): string[] {
  if (!groups || groups.length === 0) return [];
  const result: string[] = [];
  for (const group of groups) {
    const picked = selectedByGroup[group.id] ?? [];
    if (picked.length === 0) continue;
    for (const opt of group.options) {
      if (picked.includes(opt.id)) {
        const cleanGroup = group.name.trim();
        const cleanLabel = opt.label.trim();
        if (cleanGroup && cleanLabel) {
          result.push(`${cleanGroup}: ${cleanLabel}`);
        }
      }
    }
  }
  return result;
}

export function customSelectionsUpcharge(
  groups: ReadonlyArray<CustomOptionGroup> | undefined,
  selectedByGroup: Record<string, ReadonlyArray<string>>,
): number {
  if (!groups || groups.length === 0) return 0;
  let total = 0;
  for (const group of groups) {
    const picked = selectedByGroup[group.id] ?? [];
    for (const opt of group.options) {
      if (picked.includes(opt.id)) {
        total += Math.max(0, Number(opt.price) || 0);
        if (!group.multiSelect) break;
      }
    }
  }
  return total;
}

export interface MenuItemDisplayInfo {
  description: string;
  orderingCue: string;
  isDrink: boolean;
  options: DrinkOptionsConfig;
  allowedTemperatures: ("Hot" | "Iced")[];
  defaultTemperature: DrinkTemperature | undefined;
  bottleAvailable: boolean;
  bottleSizes: BottleSizeOption[];
  defaultBottleSize: BottleSizeOption | undefined;
  allowedSizes: CupSizeOption[];
  defaultSize: CupSizeOption | undefined;
  allowedSweetness: SweetnessOption[];
  defaultSweetness: SweetnessOption | undefined;
}

const KNOWN_ITEM_METADATA: Record<
  string,
  {
    description: string;
    allowedTemperatures?: DrinkTemperature[];
    sweetnessEnabled?: boolean;
    orderingCue?: string;
  }
> = {
  "spanish-latte": {
    description: "Bold espresso swirled with silky condensed milk",
    allowedTemperatures: ["Hot", "Iced"],
  },
  americano: {
    description: "Double-shot house espresso topped with crisp water",
    allowedTemperatures: ["Hot", "Iced"],
    sweetnessEnabled: false,
  },
  "caramel-macchiato": {
    description: "Layered espresso, chilled milk, and buttery caramel drizzle",
    allowedTemperatures: ["Iced"],
  },
  "ube-latte": {
    description: "Creamy purple yam milk blend with velvety ube notes",
    allowedTemperatures: ["Iced"],
  },
  "matcha-latte": {
    description: "Ceremonial-grade matcha whisked with fresh cold milk",
    allowedTemperatures: ["Iced"],
  },
  ensaymada: {
    description: "Soft brioche pastry finished with whipped butter and cheese",
    orderingCue: "Freshly baked",
  },
  "banana-bread": {
    description: "Moist, spiced banana loaf slice baked in small batches",
    orderingCue: "Freshly baked",
  },
  "choc-cookie": {
    description: "Warm soft-baked cookie loaded with dark chocolate chunks",
    orderingCue: "Freshly baked",
  },
};

export function isDrinkMenuItem(item: Pick<ShopItem, "category">): boolean {
  return item.category.trim().toLowerCase() !== "pastry";
}

export function defaultDrinkOptionsForItem(
  item: Pick<ShopItem, "id" | "name" | "category">,
): DrinkOptionsConfig {
  const byId = KNOWN_ITEM_METADATA[item.id.toLowerCase()];
  const lowerName = item.name.toLowerCase();

  let hotAvailable = true;
  let icedAvailable = true;

  if (byId?.allowedTemperatures) {
    hotAvailable = byId.allowedTemperatures.includes("Hot");
    icedAvailable = byId.allowedTemperatures.includes("Iced");
  } else if (
    lowerName.includes("iced") ||
    lowerName.includes("cold brew") ||
    lowerName.includes("frappe")
  ) {
    hotAvailable = false;
    icedAvailable = true;
  } else if (lowerName.includes("hot ")) {
    hotAvailable = true;
    icedAvailable = false;
  }

  const sweetnessEnabled =
    byId?.sweetnessEnabled !== undefined
      ? byId.sweetnessEnabled
      : !lowerName.includes("americano") && !lowerName.includes("espresso");

  return {
    temperatureEnabled: true,
    hotAvailable,
    icedAvailable,
    cupSizeEnabled: true,
    regularSizeAvailable: true,
    largeSizeAvailable: true,
    sweetnessEnabled,
    sweetnessLevels: ["100%", "75%", "50%"],
  };
}

export function resolveDrinkOptions(
  item: Pick<ShopItem, "id" | "name" | "category" | "drinkOptions">,
): DrinkOptionsConfig {
  const defaults = defaultDrinkOptionsForItem(item);
  if (!item.drinkOptions) return defaults;
  const resolved: DrinkOptionsConfig = {
    temperatureEnabled: item.drinkOptions.temperatureEnabled,
    hotAvailable: item.drinkOptions.hotAvailable,
    icedAvailable: item.drinkOptions.icedAvailable,
    cupSizeEnabled: item.drinkOptions.cupSizeEnabled,
    regularSizeAvailable: item.drinkOptions.regularSizeAvailable,
    largeSizeAvailable: item.drinkOptions.largeSizeAvailable,
    sweetnessEnabled: item.drinkOptions.sweetnessEnabled,
    sweetnessLevels:
      item.drinkOptions.sweetnessLevels.length > 0
        ? item.drinkOptions.sweetnessLevels
        : ["100%", "75%", "50%"],
  };
  if (item.drinkOptions.bottleAvailable !== undefined) {
    resolved.bottleAvailable = item.drinkOptions.bottleAvailable;
  }
  if (item.drinkOptions.bottleSizes !== undefined) {
    resolved.bottleSizes = item.drinkOptions.bottleSizes;
  }
  if (item.drinkOptions.customGroups !== undefined) {
    resolved.customGroups = item.drinkOptions.customGroups;
  }
  return resolved;
}

export function summarizeDrinkOptionsForStaff(
  item: Pick<ShopItem, "id" | "name" | "category" | "drinkOptions"> & { price?: number },
): string | null {
  if (!isDrinkMenuItem(item)) return null;
  const opts = resolveDrinkOptions(item);
  const notes: string[] = [];

  if (!opts.temperatureEnabled) {
    notes.push("No temp");
  } else if (!opts.hotAvailable && opts.icedAvailable) {
    notes.push("Hot N/A");
  } else if (opts.hotAvailable && !opts.icedAvailable) {
    notes.push("Iced N/A");
  }

  if (opts.bottleAvailable === false) {
    notes.push("Bottle N/A");
  } else if (opts.bottleSizes && opts.bottleSizes.length > 0) {
    notes.push(`Bottle: ${opts.bottleSizes.map((b) => formatBottleDisplayLabel(b)).join("/")}`);
  }

  if (!opts.cupSizeEnabled) {
    notes.push("No cup size");
  } else if (!opts.regularSizeAvailable && opts.largeSizeAvailable) {
    notes.push("12oz N/A");
  } else if (opts.regularSizeAvailable && !opts.largeSizeAvailable) {
    notes.push("16oz N/A");
  }

  if (!opts.sweetnessEnabled) {
    notes.push("No sweetness");
  } else if (opts.sweetnessLevels.length < 3) {
    notes.push(`Sweetness: ${opts.sweetnessLevels.join("/")}`);
  }

  const customCount = opts.customGroups?.filter((g) => g.options.length > 0).length ?? 0;
  if (customCount > 0) {
    notes.push(`${customCount} custom ${customCount === 1 ? "group" : "groups"}`);
  }

  return notes.length > 0 ? notes.join(" · ") : null;
}

export function getMenuItemDisplayInfo(
  item: Pick<ShopItem, "id" | "name" | "category" | "drinkOptions" | "description"> & {
    price?: number;
  },
): MenuItemDisplayInfo {
  const isDrink = isDrinkMenuItem(item);
  const byId = KNOWN_ITEM_METADATA[item.id.toLowerCase()];
  const customDescription = item.description?.trim() || undefined;
  const options = resolveDrinkOptions(item);

  if (!isDrink) {
    const pastryGroups = item.drinkOptions?.customGroups?.filter((g) => g.options.length > 0);
    return {
      description:
        customDescription ??
        byId?.description ??
        "Warm house pastry baked fresh for counter pickup",
      orderingCue: byId?.orderingCue ?? "Freshly baked",
      isDrink: false,
      options: {
        temperatureEnabled: false,
        hotAvailable: false,
        icedAvailable: false,
        cupSizeEnabled: false,
        regularSizeAvailable: false,
        largeSizeAvailable: false,
        sweetnessEnabled: false,
        sweetnessLevels: [],
        ...(pastryGroups && pastryGroups.length > 0 ? { customGroups: pastryGroups } : {}),
      },
      allowedTemperatures: [],
      defaultTemperature: undefined,
      bottleAvailable: false,
      bottleSizes: [],
      defaultBottleSize: undefined,
      allowedSizes: [],
      defaultSize: undefined,
      allowedSweetness: [],
      defaultSweetness: undefined,
    };
  }

  const allowedTemperatures: ("Hot" | "Iced")[] = [];
  if (options.temperatureEnabled) {
    if (options.hotAvailable) allowedTemperatures.push("Hot");
    if (options.icedAvailable) allowedTemperatures.push("Iced");
  }

  const bottleSizes = resolveItemBottleSizes({
    price: item.price ?? 120,
    drinkOptions: options,
  });
  const bottleAvailable =
    options.temperatureEnabled && options.bottleAvailable !== false && bottleSizes.length > 0;

  const defaultTemperature: DrinkTemperature | undefined =
    allowedTemperatures.length === 2
      ? item.id.toLowerCase() === "americano"
        ? "Hot"
        : "Iced"
      : (allowedTemperatures[0] ?? (bottleAvailable ? "Bottle" : undefined));

  const allowedSizes: CupSizeOption[] = [];
  if (options.cupSizeEnabled) {
    if (options.regularSizeAvailable) allowedSizes.push("12oz Regular");
    if (options.largeSizeAvailable) allowedSizes.push("16oz Large");
  }
  const defaultSize: CupSizeOption | undefined = allowedSizes[0];

  const allowedSweetness: SweetnessOption[] = options.sweetnessEnabled
    ? SWEETNESS_OPTIONS.filter((lvl) => options.sweetnessLevels.includes(lvl))
    : [];
  const defaultSweetness: SweetnessOption | undefined = allowedSweetness[0];

  const cueParts: string[] = [];
  if (allowedTemperatures.length === 2) {
    cueParts.push("Hot / Iced");
  } else if (allowedTemperatures.length === 1) {
    cueParts.push(`${allowedTemperatures[0]} only`);
  }

  if (bottleAvailable) {
    cueParts.push("Bottle");
  }

  if (allowedSizes.length === 2) {
    cueParts.push("12oz / 16oz");
  } else if (allowedSizes.length === 1) {
    cueParts.push(allowedSizes[0] === "16oz Large" ? "16oz only" : "12oz only");
  }

  const fallbackDescription =
    item.category === "Not coffee"
      ? "Handcrafted non-coffee beverage mixed fresh to order"
      : "Freshly pulled espresso crafted to order";

  return {
    description: customDescription ?? byId?.description ?? fallbackDescription,
    orderingCue: cueParts.length > 0 ? cueParts.join(" · ") : "Crafted to order",
    isDrink: true,
    options,
    allowedTemperatures,
    defaultTemperature,
    bottleAvailable,
    bottleSizes,
    defaultBottleSize: bottleSizes[0],
    allowedSizes,
    defaultSize,
    allowedSweetness,
    defaultSweetness,
  };
}

export function cupSizeUpcharge(size?: string | null): number {
  if (!size) return 0;
  return size.toLowerCase().includes("16oz") ? 20 : 0;
}

export interface CartEntry {
  key: string;
  itemId: string;
  qty: number;
  temperature?: DrinkTemperature | undefined;
  size?: DrinkSizeOption | undefined;
  sweetness?: SweetnessOption | undefined;
  customSelections?: string[] | undefined;
  notes?: string | undefined;
}

export function buildCartEntryKey(input: {
  itemId: string;
  temperature?: string | undefined;
  size?: string | undefined;
  sweetness?: string | undefined;
  customSelections?: ReadonlyArray<string> | undefined;
  notes?: string | undefined;
}): string {
  const base = [
    input.itemId,
    input.temperature ?? "",
    input.size ?? "",
    input.sweetness ?? "",
  ].join("::");
  const customPart =
    input.customSelections && input.customSelections.length > 0
      ? [...input.customSelections].sort().join("|")
      : "";
  const withCustom = customPart ? `${base}::custom=${customPart}` : base;
  const note = input.notes?.trim();
  return note ? `${withCustom}::${note}` : withCustom;
}

export function formatCartEntrySubtitle(
  entry: Pick<CartEntry, "temperature" | "size" | "sweetness" | "customSelections" | "notes">,
): string {
  return [
    entry.temperature,
    entry.size,
    entry.sweetness ? `${entry.sweetness} sweetness` : undefined,
    ...(entry.customSelections ?? []),
    entry.notes?.trim() ? `"${entry.notes.trim()}"` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function cartEntryToAddons(
  entry: Pick<CartEntry, "temperature" | "sweetness" | "customSelections" | "notes">,
): string[] | undefined {
  const addons: string[] = [];
  if (entry.temperature) addons.push(entry.temperature);
  if (entry.sweetness) addons.push(`${entry.sweetness} sweetness`);
  for (const sel of entry.customSelections ?? []) {
    const clean = sel.trim();
    if (clean) addons.push(clean);
  }
  if (entry.notes?.trim()) addons.push(`Note: ${entry.notes.trim().slice(0, 70)}`);
  return addons.length > 0 ? addons : undefined;
}
