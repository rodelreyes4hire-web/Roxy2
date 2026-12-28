// The cafe's rules: what things cost to make, what stock a sale uses up, and what a price should be.
// Pure functions only, so the tests in cafe.test.ts can run them without the app.

export type Unit = "g" | "ml" | "pc";
export type Category = "Coffee" | "Not coffee" | "Pastry";
export const categories: Category[] = ["Coffee", "Not coffee", "Pastry"];
export type Payment = "Cash" | "GCash" | "Card";
export type OrderStatus = "new" | "preparing" | "ready" | "done";

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  /** How much one bought pack holds, in `unit`. */
  packSize: number;
  /** What one pack costs. */
  packCost: number;
  /** On hand now, in `unit`. */
  stock: number;
  /** At or below this, the ingredient counts as running low. */
  lowAt: number;
}

export interface RecipeLine {
  ingredientId: string;
  qty: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: Category;
  price: number;
  /** Key into lib/images.ts; items the owner adds have none. */
  image?: string;
  recipe: RecipeLine[];
  /** Listed in the online store. */
  online: boolean;
}

export interface SaleLine {
  itemId: string;
  name: string;
  qty: number;
  price: number;
}

export interface Sale {
  id: string;
  number: number;
  at: number;
  lines: SaleLine[];
  total: number;
  payment: Payment;
  source: "counter" | "online";
  status: OrderStatus;
  customer?: string;
}

export interface CafeState {
  cafeName: string;
  currency: string;
  ingredients: Ingredient[];
  items: MenuItem[];
  sales: Sale[];
  /** The order being rung up: item id to quantity. */
  ticket: Record<string, number>;
  shopOpen: boolean;
  /** Share of the price the ingredients may take, e.g. 0.3. */
  targetFoodCost: number;
  nextNumber: number;
  /** The cafe's own GCash account, shown to a customer who pays by GCash. */
  gcashNumber?: string;
  gcashName?: string;
  /** True while the starting examples are still in the app. */
  examples: boolean;
}

/** Cost of one gram, millilitre or piece. */
export function unitCost(ing: Ingredient): number {
  return ing.packSize > 0 ? ing.packCost / ing.packSize : 0;
}

/** What the ingredients of one serving cost. Lines naming a removed ingredient cost nothing. */
export function itemCost(item: MenuItem, ingredients: Ingredient[]): number {
  return item.recipe.reduce((sum, line) => {
    const ing = ingredients.find((i) => i.id === line.ingredientId);
    return sum + (ing ? unitCost(ing) * line.qty : 0);
  }, 0);
}

/** Share of the price that goes to ingredients, 0 to 1 (and above 1 when it sells at a loss). */
export function foodCostShare(cost: number, price: number): number {
  return price > 0 ? cost / price : 0;
}

/** The lowest price, rounded up to the next 5, that keeps ingredients within the target share. */
export function suggestedPrice(cost: number, target: number): number {
  if (cost <= 0 || target <= 0) return 0;
  return Math.ceil(cost / target / 5) * 5;
}

/** How many more servings the stock allows; Infinity for an item with no recipe. */
export function servingsLeft(item: MenuItem, ingredients: Ingredient[]): number {
  let left = Infinity;
  for (const line of item.recipe) {
    const ing = ingredients.find((i) => i.id === line.ingredientId);
    if (!ing || line.qty <= 0) continue;
    left = Math.min(left, Math.floor(ing.stock / line.qty));
  }
  return left;
}

export function isLow(ing: Ingredient): boolean {
  return ing.stock <= ing.lowAt;
}

/** Stock after the lines are made: each recipe amount times the quantity comes off, never below zero. */
export function stockAfterSale(
  ingredients: Ingredient[],
  items: MenuItem[],
  lines: SaleLine[],
): Ingredient[] {
  const used = new Map<string, number>();
  for (const line of lines) {
    const item = items.find((i) => i.id === line.itemId);
    if (!item) continue;
    for (const r of item.recipe)
      used.set(r.ingredientId, (used.get(r.ingredientId) ?? 0) + r.qty * line.qty);
  }
  return ingredients.map((ing) =>
    used.has(ing.id) ? { ...ing, stock: Math.max(0, ing.stock - used.get(ing.id)!) } : ing,
  );
}

export function ticketLines(ticket: Record<string, number>, items: MenuItem[]): SaleLine[] {
  return items
    .filter((i) => (ticket[i.id] ?? 0) > 0)
    .map((i) => ({ itemId: i.id, name: i.name, qty: ticket[i.id], price: i.price }));
}

export function linesTotal(lines: SaleLine[]): number {
  return lines.reduce((s, l) => s + l.qty * l.price, 0);
}

export function linesCount(lines: SaleLine[]): number {
  return lines.reduce((s, l) => s + l.qty, 0);
}

function group(n: string): string {
  return n.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Money as people write it: whole amounts without cents, others with two. */
export function money(n: number, currency: string): string {
  const rounded = Math.round(n * 100) / 100;
  const whole = Number.isInteger(rounded);
  const [a, b] = rounded.toFixed(whole ? 0 : 2).split(".");
  return `${currency}${group(a)}${b ? `.${b}` : ""}`;
}

/** An amount with its unit, in the size people say: 2.4 kg, 850 ml, 9 pcs. */
export function amount(n: number, unit: Unit): string {
  const r = (x: number) => String(Math.round(x * 10) / 10);
  if (unit === "pc") return `${r(n)} ${n === 1 ? "pc" : "pcs"}`;
  if (n >= 1000) return `${r(n / 1000)} ${unit === "g" ? "kg" : "L"}`;
  return `${r(n)} ${unit}`;
}

/** Reads a number the way people type it: "1,250", "₱85.50", "18 g". */
export function parseNumber(text: string): number {
  const cleaned = text.replace(/,/g, "").match(/\d+(\.\d+)?|\.\d+/);
  return cleaned ? Number(cleaned[0]) : 0;
}

/** A mobile number in the groups people say it in: 0917 123 4567. */
export function phoneGroups(text: string): string {
  const d = text.replace(/\D/g, "");
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7)].filter(Boolean).join(" ");
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function daySales(sales: Sale[], day: number): Sale[] {
  const start = startOfDay(day);
  return sales.filter((s) => s.at >= start && s.at < start + 86400000);
}

export function salesTotal(sales: Sale[]): number {
  return sales.reduce((s, x) => s + x.total, 0);
}

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}
