import {
  extractedVolumeMl,
  foodCostShare,
  formatRecipeVolumeBreakdown,
  isLow,
  itemCost,
  normalizePhoneDigits,
  recipeVolumeSummary,
  resolveItemCategories,
  unitCost,
  yieldRatio,
  type CafeSnapshot,
} from "@/lib/shop";

export type BackupSchedule = "off" | "daily" | "weekly" | "monthly";

export type BackupFormat =
  "json" | "csv-bundle" | "orders-csv" | "customers-csv" | "recipes-csv" | "inventory-csv";

export interface BackupPreferences {
  schedule: BackupSchedule;
  lastBackupAt: string | null;
  lastBackupFormat: BackupFormat | null;
  lastBackupSummary: string | null;
}

export const BACKUP_PREFS_STORAGE_KEY = "roxpresso_backup_prefs_v1";

export const DEFAULT_BACKUP_PREFS: BackupPreferences = {
  schedule: "weekly",
  lastBackupAt: null,
  lastBackupFormat: null,
  lastBackupSummary: null,
};

const SCHEDULE_INTERVAL_MS: Record<Exclude<BackupSchedule, "off">, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

export function loadBackupPrefs(): BackupPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_BACKUP_PREFS };
  try {
    const raw = window.localStorage.getItem(BACKUP_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BACKUP_PREFS };
    const parsed = JSON.parse(raw) as Partial<BackupPreferences>;
    const schedule: BackupSchedule =
      parsed.schedule === "off" ||
      parsed.schedule === "daily" ||
      parsed.schedule === "weekly" ||
      parsed.schedule === "monthly"
        ? parsed.schedule
        : DEFAULT_BACKUP_PREFS.schedule;
    return {
      schedule,
      lastBackupAt: typeof parsed.lastBackupAt === "string" ? parsed.lastBackupAt : null,
      lastBackupFormat:
        typeof parsed.lastBackupFormat === "string"
          ? (parsed.lastBackupFormat as BackupFormat)
          : null,
      lastBackupSummary:
        typeof parsed.lastBackupSummary === "string" ? parsed.lastBackupSummary : null,
    };
  } catch {
    return { ...DEFAULT_BACKUP_PREFS };
  }
}

export function saveBackupPrefs(prefs: BackupPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BACKUP_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function isBackupDue(prefs: BackupPreferences, nowMs = Date.now()): boolean {
  if (prefs.schedule === "off") return false;
  if (!prefs.lastBackupAt) return true;
  const lastMs = Date.parse(prefs.lastBackupAt);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= SCHEDULE_INTERVAL_MS[prefs.schedule];
}

export function backupDueLabel(prefs: BackupPreferences, nowMs = Date.now()): string {
  if (prefs.schedule === "off") return "Scheduled reminder off";
  if (!prefs.lastBackupAt) return "First backup due now";
  const lastMs = Date.parse(prefs.lastBackupAt);
  if (!Number.isFinite(lastMs)) return "Backup due now";
  const remainingMs = SCHEDULE_INTERVAL_MS[prefs.schedule] - (nowMs - lastMs);
  if (remainingMs <= 0) return "Backup overdue";
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (hours < 24) return `Next due in ${hours}h`;
  const days = Math.ceil(hours / 24);
  return `Next due in ${days} day${days === 1 ? "" : "s"}`;
}

export function backupDateStamp(isoDate = new Date().toISOString()): string {
  return isoDate.slice(0, 10);
}

export function buildBackupSummary(cafe: CafeSnapshot): string {
  const orders = cafe.sales.length;
  const customers = cafe.customers?.length ?? 0;
  const items = cafe.items.length;
  const inventory = cafe.ingredients.length;
  return `${orders} order${orders === 1 ? "" : "s"} · ${customers} customer${customers === 1 ? "" : "s"} · ${items} recipe${items === 1 ? "" : "s"} · ${inventory} stock`;
}

/**
 * Escapes a CSV cell and neutralizes spreadsheet formula injection for untrusted strings.
 */
export function csvSafeCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const headLine = headers.map((h) => csvSafeCell(h)).join(",");
  const bodyLines = rows.map((row) => row.map((cell) => csvSafeCell(cell)).join(","));
  return `\uFEFF${[headLine, ...bodyLines].join("\n")}`;
}

export function buildFullBackupJson(
  cafe: CafeSnapshot,
  exportedAt = new Date().toISOString(),
): string {
  const yields = cafe.settings.ingredientYields ?? {};
  const ingredientsById = new Map(cafe.ingredients.map((i) => [i.id, i]));

  const payload = {
    schemaVersion: 1,
    app: cafe.settings.cafeName || "Roxpresso",
    exportedAt,
    counts: {
      orders: cafe.sales.length,
      customers: cafe.customers?.length ?? 0,
      menuItems: cafe.items.length,
      inventoryItems: cafe.ingredients.length,
    },
    settings: cafe.settings,
    inventory: cafe.ingredients.map((ing) => ({
      ...ing,
      unitCost: round4(unitCost(ing)),
      stockValue: round2(Math.max(0, ing.stock) * unitCost(ing)),
      extractionYield: yields[ing.id] ?? null,
    })),
    menuAndRecipes: cafe.items.map((item) => {
      const cost = itemCost(item, cafe.ingredients);
      const vol = recipeVolumeSummary(item, cafe.ingredients, yields);
      return {
        ...item,
        resolvedCategories: resolveItemCategories(item, cafe.settings.homeContent),
        recipeCost: round2(cost),
        foodCostPercent: item.price > 0 ? round2(foodCostShare(cost, item.price) * 100) : 0,
        grossProfit: round2(item.price - cost),
        volumeSummary: {
          ...vol,
          breakdown: formatRecipeVolumeBreakdown(vol),
        },
        recipeDetails: item.recipe.map((line) => {
          const ing = ingredientsById.get(line.ingredientId);
          const uCost = ing ? unitCost(ing) : 0;
          const y = ing ? yields[ing.id] : undefined;
          return {
            ingredientId: line.ingredientId,
            ingredientName: ing?.name ?? line.ingredientId,
            qty: line.qty,
            unit: ing?.unit ?? "",
            extractedMl: y ? extractedVolumeMl(line.qty, y) : 0,
            costPerUnit: round4(uCost),
            ingredientCost: round2(line.qty * uCost),
          };
        }),
      };
    }),
    orders: cafe.sales,
    customers: cafe.customers ?? [],
  };

  return JSON.stringify(payload, null, 2);
}

export function buildOrdersCsv(cafe: CafeSnapshot): string {
  const headers = [
    "Order #",
    "Date/Time",
    "Source",
    "Status",
    "Customer",
    "Phone",
    "Items",
    "Subtotal",
    "Promo Discount",
    "Reward Discount",
    "Manual Discount",
    "Total",
    "Payment Method",
    "Payment Verified",
    "Reward Awarded",
    "Reward Redeemed",
    "Notes",
  ];

  const rows = [...cafe.sales]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((sale) => {
      const itemsText = sale.lines
        .map((line) => {
          const extras = [line.size, ...(line.addons ?? [])].filter(Boolean).join("/");
          return `${line.qty}x ${line.name}${extras ? ` (${extras})` : ""}`;
        })
        .join("; ");
      const subtotal =
        typeof sale.subtotal === "number"
          ? sale.subtotal
          : sale.lines.reduce((sum, l) => sum + l.qty * l.price, 0);
      return [
        sale.number,
        sale.at,
        sale.source,
        sale.status,
        sale.customer ?? "",
        sale.phone ?? "",
        itemsText,
        round2(subtotal),
        round2(sale.promoDiscount ?? 0),
        round2(sale.rewardDiscount ?? 0),
        round2(sale.manualDiscount ?? 0),
        round2(sale.total),
        sale.paymentMethod || sale.payment,
        sale.gcashPayment?.verifiedAt ? "Yes" : sale.payment === "gcash" ? "Pending" : "",
        Boolean(sale.rewardAwarded),
        Boolean(sale.rewardRedeemed),
        sale.statusNote ?? sale.manualDiscountReason ?? "",
      ];
    });

  return toCsv(headers, rows);
}

export function buildCustomersCsv(cafe: CafeSnapshot): string {
  const orderStats = new Map<string, { count: number; totalSpent: number; lastAt: string }>();
  for (const sale of cafe.sales) {
    if (sale.status === "cancelled") continue;
    const phoneKey = normalizePhoneDigits(sale.phone ?? "");
    if (!phoneKey) continue;
    const prev = orderStats.get(phoneKey) ?? { count: 0, totalSpent: 0, lastAt: "" };
    prev.count += 1;
    prev.totalSpent += sale.total;
    if (!prev.lastAt || sale.at > prev.lastAt) {
      prev.lastAt = sale.at;
    }
    orderStats.set(phoneKey, prev);
  }

  const headers = [
    "Name",
    "Phone",
    "Stamps",
    "Points",
    "Lifetime Visits",
    "Rewards Earned",
    "Rewards Redeemed",
    "Total Orders",
    "Total Spent",
    "Last Order Date",
    "Updated At",
  ];

  const rows = (cafe.customers ?? []).map((cust) => {
    const stats = orderStats.get(normalizePhoneDigits(cust.phone));
    return [
      cust.name,
      cust.phone,
      cust.stamps,
      cust.points,
      cust.lifetimeVisits,
      cust.rewardsEarned,
      cust.rewardsRedeemed,
      stats?.count ?? 0,
      round2(stats?.totalSpent ?? 0),
      stats?.lastAt ?? "",
      cust.updatedAt,
    ];
  });

  return toCsv(headers, rows);
}

export function buildRecipesCsv(cafe: CafeSnapshot): string {
  const yields = cafe.settings.ingredientYields ?? {};
  const ingredientsById = new Map(cafe.ingredients.map((i) => [i.id, i]));

  const headers = [
    "Item ID",
    "Menu Item",
    "Primary Category",
    "All Categories",
    "Selling Price",
    "Available Online",
    "Ingredient",
    "Qty",
    "Unit",
    "Extracted Volume (ml)",
    "Cost per unit",
    "Ingredient cost",
    "Recipe total",
    "Total Drink Volume (ml/g)",
    "Volume Breakdown",
    "Food Cost %",
    "Gross Profit",
  ];

  const rows: Array<Array<string | number | boolean | null | undefined>> = [];

  for (const item of cafe.items) {
    const cost = itemCost(item, cafe.ingredients);
    const sharePct = item.price > 0 ? round2(foodCostShare(cost, item.price) * 100) : 0;
    const profit = round2(item.price - cost);
    const cats = resolveItemCategories(item, cafe.settings.homeContent);
    const vol = recipeVolumeSummary(item, cafe.ingredients, yields);
    const breakdown = formatRecipeVolumeBreakdown(vol);

    if (item.recipe.length === 0) {
      rows.push([
        item.id,
        item.name,
        item.category,
        cats.join(" | "),
        round2(item.price),
        item.online,
        "",
        "",
        "",
        "",
        "",
        "",
        0,
        0,
        "",
        0,
        profit,
      ]);
      continue;
    }

    for (const line of item.recipe) {
      const ing = ingredientsById.get(line.ingredientId);
      const uCost = ing ? unitCost(ing) : 0;
      const y = ing ? yields[ing.id] : undefined;
      const yMl = y ? extractedVolumeMl(line.qty, y) : 0;
      rows.push([
        item.id,
        item.name,
        item.category,
        cats.join(" | "),
        round2(item.price),
        item.online,
        ing?.name ?? line.ingredientId,
        line.qty,
        ing?.unit ?? "",
        yMl || "",
        round4(uCost),
        round2(line.qty * uCost),
        round2(cost),
        vol.totalMl || "",
        breakdown,
        sharePct,
        profit,
      ]);
    }
  }

  return toCsv(headers, rows);
}

export function buildInventoryCsv(cafe: CafeSnapshot): string {
  const yields = cafe.settings.ingredientYields ?? {};
  const headers = [
    "Ingredient ID",
    "Name",
    "Unit",
    "Pack Size",
    "Pack Cost",
    "Cost per unit",
    "Current Stock",
    "Low Stock Alert At",
    "Status",
    "Stock Value",
    "Yield Dose Qty",
    "Yield Extracted (ml)",
    "Yield Ratio",
  ];

  const rows = cafe.ingredients.map((ing) => {
    const uCost = unitCost(ing);
    const y = yields[ing.id];
    const ratio = yieldRatio(y);
    const status = ing.stock <= 0 ? "Out" : isLow(ing) ? "Low" : "OK";
    return [
      ing.id,
      ing.name,
      ing.unit,
      ing.packSize,
      round2(ing.packCost),
      round4(uCost),
      ing.stock,
      ing.lowAt,
      status,
      round2(Math.max(0, ing.stock) * uCost),
      y?.doseQty ?? "",
      y?.extractedMl ?? "",
      ratio > 0 ? round2(ratio) : "",
    ];
  });

  return toCsv(headers, rows);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFullBackupJson(cafe: CafeSnapshot): BackupPreferences {
  const now = new Date().toISOString();
  const stamp = backupDateStamp(now);
  triggerFileDownload(
    `roxpresso-backup-${stamp}.json`,
    buildFullBackupJson(cafe, now),
    "application/json;charset=utf-8;",
  );
  const prefs: BackupPreferences = {
    ...loadBackupPrefs(),
    lastBackupAt: now,
    lastBackupFormat: "json",
    lastBackupSummary: buildBackupSummary(cafe),
  };
  saveBackupPrefs(prefs);
  return prefs;
}

export interface BackupRestoreResult {
  inventoryRestored: number;
  menuRestored: number;
  settingsRestored: boolean;
  customersRestored: number;
  ordersImported: number;
  ordersSkipped: number;
}

export interface BackupRestorePayload {
  settings?: Record<string, unknown> | undefined;
  inventory?: Array<{
    id: string;
    name: string;
    unit: "g" | "ml" | "pc";
    packSize: number;
    packCost: number;
    stock: number;
    lowAt: number;
  }>;
  menuItems?: Array<{
    id: string;
    name: string;
    category: string;
    categories?: string[] | undefined;
    description?: string | undefined;
    price: number;
    image?: string | undefined;
    recipe: Array<{ ingredientId: string; qty: number }>;
    online: boolean;
    drinkOptions?: unknown;
  }>;
  customers?: Array<{
    phone: string;
    name: string;
    stamps: number;
    points: number;
    lifetimeVisits: number;
    rewardsEarned: number;
    rewardsRedeemed: number;
    updatedAt: string;
  }>;
  orders?: Array<{
    id: string;
    number: number;
    at: string;
    lines: Array<{
      itemId: string;
      name: string;
      qty: number;
      price: number;
      unitCost?: number | undefined;
      size?: string | undefined;
      addons?: string[] | undefined;
    }>;
    total: number;
    payment: "Cash" | "GCash" | "Card";
    source: "counter" | "online";
    status: "new" | "preparing" | "ready" | "done" | "declined" | "voided" | "cancelled";
    customer?: string | undefined;
    phone?: string | undefined;
  }>;
}

export interface ParsedBackupFile {
  app: string;
  exportedAt: string | null;
  schemaVersion: number;
  data: BackupRestorePayload;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFiniteNonNeg(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Parses and sanitizes an exported Roxpresso JSON backup file into clean restore payloads.
 * Strips computed helper fields (unitCost, recipeDetails, volumeSummary) and never reads secrets.
 */
export function parseBackupJson(
  rawText: string,
): { ok: true; backup: ParsedBackupFile } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "This file is not valid JSON. Choose a Roxpresso .json backup." };
  }

  if (!isObject(raw)) {
    return { ok: false, error: "Backup file format is invalid." };
  }

  const hasKnownSection =
    isObject(raw.settings) ||
    Array.isArray(raw.inventory) ||
    Array.isArray(raw.menuAndRecipes) ||
    Array.isArray(raw.items) ||
    Array.isArray(raw.orders) ||
    Array.isArray(raw.sales) ||
    Array.isArray(raw.customers);

  if (!hasKnownSection) {
    return {
      ok: false,
      error:
        "No recognizable backup sections (settings, inventory, menu, orders, or customers) found.",
    };
  }

  const data: BackupRestorePayload = {};

  if (isObject(raw.settings)) {
    const allowedKeys = [
      "cafeName",
      "currency",
      "targetFoodCost",
      "open",
      "shopOpen",
      "gcashNumber",
      "gcashName",
      "gcashQrDataUrl",
      "gcashPaymentUrl",
      "logoDataUrl",
      "faviconDataUrl",
      "logoSize",
      "menuSize",
      "loyalty",
      "featuredBanner",
      "homeContent",
      "paymentMethods",
      "reviewRewards",
      "ingredientYields",
      "promotions",
    ];
    const cleanSettings: Record<string, unknown> = {};
    for (const key of allowedKeys) {
      if (key in raw.settings && raw.settings[key] !== undefined) {
        cleanSettings[key] = raw.settings[key];
      }
    }
    if ("shopOpen" in cleanSettings && !("open" in cleanSettings)) {
      cleanSettings.open = Boolean(cleanSettings.shopOpen);
    }
    delete cleanSettings.shopOpen;
    if (Object.keys(cleanSettings).length > 0) {
      data.settings = cleanSettings;
    }
  }

  if (Array.isArray(raw.inventory)) {
    const inventory: NonNullable<BackupRestorePayload["inventory"]> = [];
    for (const row of raw.inventory) {
      if (!isObject(row)) continue;
      const id = typeof row.id === "string" ? row.id.trim().slice(0, 80) : "";
      const name = typeof row.name === "string" ? row.name.trim().slice(0, 80) : "";
      const unit = row.unit === "g" || row.unit === "ml" || row.unit === "pc" ? row.unit : null;
      if (!id || !name || !unit) continue;
      inventory.push({
        id,
        name,
        unit,
        packSize: toFiniteNonNeg(row.packSize),
        packCost: toFiniteNonNeg(row.packCost),
        stock: toFiniteNonNeg(row.stock),
        lowAt: toFiniteNonNeg(row.lowAt),
      });
    }
    if (inventory.length > 0) data.inventory = inventory;
  }

  const rawItems = Array.isArray(raw.menuAndRecipes)
    ? raw.menuAndRecipes
    : Array.isArray(raw.items)
      ? raw.items
      : null;
  if (rawItems) {
    const menuItems: NonNullable<BackupRestorePayload["menuItems"]> = [];
    for (const row of rawItems) {
      if (!isObject(row)) continue;
      const id = typeof row.id === "string" ? row.id.trim().slice(0, 80) : "";
      const name = typeof row.name === "string" ? row.name.trim().slice(0, 80) : "";
      const category =
        typeof row.category === "string" && row.category.trim()
          ? row.category.trim().slice(0, 32)
          : "Coffee";
      if (!id || !name) continue;
      const recipe = Array.isArray(row.recipe)
        ? row.recipe
            .filter((r): r is Record<string, unknown> => isObject(r))
            .map((r) => ({
              ingredientId:
                typeof r.ingredientId === "string" ? r.ingredientId.trim().slice(0, 80) : "",
              qty: toFiniteNonNeg(r.qty),
            }))
            .filter((r) => r.ingredientId.length > 0 && r.qty > 0)
            .slice(0, 40)
        : [];
      const categories = Array.isArray(row.categories)
        ? row.categories
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .map((c) => c.trim().slice(0, 32))
            .slice(0, 20)
        : undefined;
      menuItems.push({
        id,
        name,
        category,
        ...(categories && categories.length > 0 ? { categories } : {}),
        ...(typeof row.description === "string" && row.description.trim()
          ? { description: row.description.trim().slice(0, 240) }
          : {}),
        price: toFiniteNonNeg(row.price),
        ...(typeof row.image === "string" && row.image.length <= 1_500_000
          ? { image: row.image }
          : {}),
        recipe,
        online: typeof row.online === "boolean" ? row.online : true,
        ...(isObject(row.drinkOptions) ? { drinkOptions: row.drinkOptions } : {}),
      });
    }
    if (menuItems.length > 0) data.menuItems = menuItems;
  }

  if (Array.isArray(raw.customers)) {
    const customers: NonNullable<BackupRestorePayload["customers"]> = [];
    for (const row of raw.customers) {
      if (!isObject(row)) continue;
      const phone = typeof row.phone === "string" ? row.phone.trim().slice(0, 64) : "";
      const name = typeof row.name === "string" ? row.name.trim().slice(0, 80) : "";
      if (!phone || !name) continue;
      customers.push({
        phone,
        name,
        stamps: Math.floor(toFiniteNonNeg(row.stamps)),
        points: Math.floor(toFiniteNonNeg(row.points)),
        lifetimeVisits: Math.floor(toFiniteNonNeg(row.lifetimeVisits)),
        rewardsEarned: Math.floor(toFiniteNonNeg(row.rewardsEarned)),
        rewardsRedeemed: Math.floor(toFiniteNonNeg(row.rewardsRedeemed)),
        updatedAt:
          typeof row.updatedAt === "string" && row.updatedAt.trim()
            ? row.updatedAt.trim()
            : new Date().toISOString(),
      });
    }
    if (customers.length > 0) data.customers = customers;
  }

  const rawOrders = Array.isArray(raw.orders)
    ? raw.orders
    : Array.isArray(raw.sales)
      ? raw.sales
      : null;
  if (rawOrders) {
    const orders: NonNullable<BackupRestorePayload["orders"]> = [];
    const validPayments = new Set(["Cash", "GCash", "Card"]);
    const validStatuses = new Set([
      "new",
      "preparing",
      "ready",
      "done",
      "declined",
      "voided",
      "cancelled",
    ]);
    for (const row of rawOrders) {
      if (!isObject(row)) continue;
      const id = typeof row.id === "string" ? row.id.trim().slice(0, 80) : "";
      const at = typeof row.at === "string" ? row.at.trim() : "";
      if (!id || !at || !Number.isFinite(Date.parse(at))) continue;
      const lines = Array.isArray(row.lines)
        ? row.lines
            .filter((l): l is Record<string, unknown> => isObject(l))
            .map((l) => ({
              itemId: typeof l.itemId === "string" ? l.itemId.trim().slice(0, 80) : "item",
              name: typeof l.name === "string" ? l.name.trim().slice(0, 120) : "Item",
              qty: Math.max(1, Math.floor(toFiniteNonNeg(l.qty, 1))),
              price: toFiniteNonNeg(l.price),
              ...(typeof l.unitCost === "number" && Number.isFinite(l.unitCost) && l.unitCost >= 0
                ? { unitCost: l.unitCost }
                : {}),
              ...(typeof l.size === "string" && l.size.trim()
                ? { size: l.size.trim().slice(0, 60) }
                : {}),
              ...(Array.isArray(l.addons)
                ? {
                    addons: l.addons
                      .filter((a): a is string => typeof a === "string" && a.trim().length > 0)
                      .map((a) => a.trim().slice(0, 80))
                      .slice(0, 6),
                  }
                : {}),
            }))
            .filter((l) => l.name.length > 0)
        : [];
      if (lines.length === 0) continue;

      const paymentRaw =
        typeof row.payment === "string" && validPayments.has(row.payment)
          ? (row.payment as "Cash" | "GCash" | "Card")
          : row.payment === "gcash"
            ? "GCash"
            : row.payment === "card"
              ? "Card"
              : "Cash";
      const statusRaw =
        typeof row.status === "string" && validStatuses.has(row.status)
          ? (row.status as NonNullable<BackupRestorePayload["orders"]>[number]["status"])
          : row.status === "completed"
            ? "done"
            : "done";

      orders.push({
        id,
        number: Math.max(1, Math.floor(toFiniteNonNeg(row.number, 1001))),
        at: new Date(at).toISOString(),
        lines,
        total: toFiniteNonNeg(
          row.total,
          lines.reduce((sum, l) => sum + l.qty * l.price, 0),
        ),
        payment: paymentRaw,
        source: row.source === "online" ? "online" : "counter",
        status: statusRaw,
        ...(typeof row.customer === "string" && row.customer.trim()
          ? { customer: row.customer.trim().slice(0, 80) }
          : {}),
        ...(typeof row.phone === "string" && row.phone.trim()
          ? { phone: row.phone.trim().slice(0, 24) }
          : {}),
      });
    }
    if (orders.length > 0) data.orders = orders;
  }

  return {
    ok: true,
    backup: {
      app: typeof raw.app === "string" && raw.app.trim() ? raw.app.trim() : "Roxpresso",
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : null,
      schemaVersion: typeof raw.schemaVersion === "number" ? raw.schemaVersion : 1,
      data,
    },
  };
}

export function exportSingleCsv(
  cafe: CafeSnapshot,
  kind: "orders" | "customers" | "recipes" | "inventory",
): BackupPreferences {
  const now = new Date().toISOString();
  const stamp = backupDateStamp(now);
  const content =
    kind === "orders"
      ? buildOrdersCsv(cafe)
      : kind === "customers"
        ? buildCustomersCsv(cafe)
        : kind === "recipes"
          ? buildRecipesCsv(cafe)
          : buildInventoryCsv(cafe);
  triggerFileDownload(`roxpresso-${kind}-${stamp}.csv`, content, "text/csv;charset=utf-8;");
  const prefs: BackupPreferences = {
    ...loadBackupPrefs(),
    lastBackupAt: now,
    lastBackupFormat: `${kind}-csv`,
    lastBackupSummary: buildBackupSummary(cafe),
  };
  saveBackupPrefs(prefs);
  return prefs;
}

export function exportAllCsvBundle(cafe: CafeSnapshot): BackupPreferences {
  const now = new Date().toISOString();
  const stamp = backupDateStamp(now);
  const files: Array<{ name: string; content: string }> = [
    { name: `roxpresso-orders-${stamp}.csv`, content: buildOrdersCsv(cafe) },
    { name: `roxpresso-customers-${stamp}.csv`, content: buildCustomersCsv(cafe) },
    { name: `roxpresso-recipes-${stamp}.csv`, content: buildRecipesCsv(cafe) },
    { name: `roxpresso-inventory-${stamp}.csv`, content: buildInventoryCsv(cafe) },
  ];
  files.forEach((file, idx) => {
    window.setTimeout(() => {
      triggerFileDownload(file.name, file.content, "text/csv;charset=utf-8;");
    }, idx * 180);
  });
  const prefs: BackupPreferences = {
    ...loadBackupPrefs(),
    lastBackupAt: now,
    lastBackupFormat: "csv-bundle",
    lastBackupSummary: buildBackupSummary(cafe),
  };
  saveBackupPrefs(prefs);
  return prefs;
}
