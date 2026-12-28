import type { Ingredient, Unit } from "@/lib/shop";

export interface ParsedRecipeRow {
  id: string;
  rawLine: string;
  name: string;
  qty: number;
  unit: Unit;
  matchedIngredientId: string | null;
  matchScore: number;
  matchKind: "exact" | "fuzzy" | "none";
}

export interface ParsedRecipeText {
  name: string;
  price: number | null;
  reportedTotal: string | null;
  rows: ParsedRecipeRow[];
  skippedLines: string[];
}

const HEADER_WORDS = new Set([
  "ingredient",
  "ingredients",
  "item",
  "items",
  "material",
  "materials",
  "component",
  "components",
  "measurement",
  "measurements",
  "amount",
  "amounts",
  "qty",
  "quantity",
  "volume",
  "weight",
  "unit",
  "units",
  "size",
]);

const NOISE_TOKENS = new Set([
  "fresh",
  "full",
  "cream",
  "whole",
  "pure",
  "regular",
  "large",
  "small",
  "double",
  "single",
  "triple",
  "approx",
  "about",
  "hot",
  "iced",
  "cold",
  "the",
  "of",
  "for",
  "with",
]);

const SYNONYM_GROUPS: string[][] = [
  ["espresso", "coffee", "bean", "beans", "shot", "shots", "ristretto"],
  ["chocolate", "choco", "cocoa", "mocha"],
  ["milk", "dairy"],
  ["bottle", "bottles", "container"],
  ["cup", "cups"],
  ["sugar", "sweetener"],
  ["vanilla"],
  ["caramel"],
  ["matcha"],
  ["syrup", "pump"],
  ["sauce", "drizzle"],
  ["powder", "mix"],
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[()[\]{}]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(/\s+/)
    .filter((tok) => tok.length > 0);
}

function singularize(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith("es")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

function expandSynonyms(tokens: string[]): Set<string> {
  const expanded = new Set<string>();
  for (const raw of tokens) {
    const t = singularize(raw);
    expanded.add(raw);
    expanded.add(t);
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(raw) || group.includes(t)) {
        for (const member of group) expanded.add(member);
      }
    }
  }
  return expanded;
}

function isHeaderRow(line: string): boolean {
  const tokens = tokenize(line);
  if (tokens.length === 0 || tokens.length > 4) return false;
  return tokens.every((tok) => HEADER_WORDS.has(tok));
}

function isTotalRow(line: string): boolean {
  const trimmed = line.trim().toLowerCase();
  return /^(total|approx\.?|yield|net(\s+volume|\s+weight)?|final\s+(volume|yield|total)|serving\s+size)\b/.test(
    trimmed,
  );
}

function extractPriceLine(line: string): number | null {
  const match = line
    .trim()
    .match(/^(?:price|srp|selling\s*price|cost)\s*[:=\-\t]\s*(?:₱|php|p)?\s*([\d,]+(?:\.\d+)?)/i);
  if (!match?.[1]) return null;
  const num = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function normalizeUnit(rawUnit: string, rawQty: number): { qty: number; unit: Unit } | null {
  const u = rawUnit.trim().toLowerCase().replace(/\.$/, "");
  if (!u) return null;

  if (
    u === "ml" ||
    u === "milliliter" ||
    u === "milliliters" ||
    u === "millilitre" ||
    u === "millilitres"
  ) {
    return { qty: roundQty(rawQty), unit: "ml" };
  }
  if (u === "l" || u === "liter" || u === "liters" || u === "litre" || u === "litres") {
    return { qty: roundQty(rawQty * 1000), unit: "ml" };
  }
  if (u === "g" || u === "gr" || u === "gram" || u === "grams" || u === "gm" || u === "gms") {
    return { qty: roundQty(rawQty), unit: "g" };
  }
  if (u === "kg" || u === "kilogram" || u === "kilograms" || u === "kgs") {
    return { qty: roundQty(rawQty * 1000), unit: "g" };
  }
  if (u === "oz" || u === "fl oz" || u === "floz") {
    return { qty: roundQty(rawQty * 29.5735), unit: "ml" };
  }
  if (u === "tbsp" || u === "tablespoon" || u === "tablespoons") {
    return { qty: roundQty(rawQty * 15), unit: "ml" };
  }
  if (u === "tsp" || u === "teaspoon" || u === "teaspoons") {
    return { qty: roundQty(rawQty * 5), unit: "ml" };
  }
  if (
    u === "pc" ||
    u === "pcs" ||
    u === "piece" ||
    u === "pieces" ||
    u === "bottle" ||
    u === "bottles" ||
    u === "cup" ||
    u === "cups" ||
    u === "shot" ||
    u === "shots" ||
    u === "pump" ||
    u === "pumps" ||
    u === "scoop" ||
    u === "scoops" ||
    u === "pack" ||
    u === "packs" ||
    u === "can" ||
    u === "cans"
  ) {
    return { qty: roundQty(rawQty), unit: "pc" };
  }
  return null;
}

function roundQty(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded > 0 ? rounded : 0;
}

function parseMeasurement(raw: string): { qty: number; unit: Unit } | null {
  const cleaned = raw
    .trim()
    .replace(/^(approx\.?|approximately|about|around|~|≈)\s*/i, "")
    .replace(/,/g, "");

  // Match e.g. "10 ml", "180ml", "36-40 g", "1.5 L", "2 pcs"
  const m = cleaned.match(
    /^(\d+(?:\.\d+)?)(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?\s*(fl\s*oz|[a-zA-Z]+)?$/i,
  );
  if (!m?.[1]) return null;
  const qty = Number(m[1]);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const rawUnit = m[2] ?? "pc";
  return normalizeUnit(rawUnit, qty);
}

function parseIngredientLine(line: string): { name: string; qty: number; unit: Unit } | null {
  const stripped = line
    .trim()
    .replace(/^[-*•·]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
  if (!stripped) return null;

  // 1. Tab / pipe / semicolon / comma separated (common from spreadsheets/tables)
  for (const sep of ["\t", "|", ";", ","]) {
    if (stripped.includes(sep)) {
      const parts = stripped
        .split(sep)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2) {
        const last = parts[parts.length - 1] ?? "";
        const first = parts[0] ?? "";
        const mLast = parseMeasurement(last);
        if (mLast && first) {
          const name = parts.slice(0, -1).join(" ").trim();
          if (name && !isHeaderRow(name)) {
            return { name, qty: mLast.qty, unit: mLast.unit };
          }
        }
        const mFirst = parseMeasurement(first);
        if (mFirst && last) {
          const name = parts.slice(1).join(" ").trim();
          if (name && !isHeaderRow(name)) {
            return { name, qty: mFirst.qty, unit: mFirst.unit };
          }
        }
      }
    }
  }

  // 2. Colon or dash separated: "Caramel syrup: 10 ml" or "Caramel syrup - 10ml"
  const kvMatch = stripped.match(/^(.+?)\s*[:–—]\s*(.+)$|^(.+?)\s+-\s+(.+)$/);
  if (kvMatch) {
    const left = (kvMatch[1] ?? kvMatch[3] ?? "").trim();
    const right = (kvMatch[2] ?? kvMatch[4] ?? "").trim();
    const mRight = parseMeasurement(right);
    if (mRight && left) {
      return { name: left, qty: mRight.qty, unit: mRight.unit };
    }
  }

  // 3. Space-separated trailing measurement: "Caramel syrup 10 ml" or "Full-cream milk 180ml"
  const trailMatch = stripped.match(
    /^(.+?)\s+(?:approx\.?|about|~|≈)?\s*(\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*(fl\s*oz|milliliters?|millilitres?|kilograms?|tablespoons?|teaspoons?|grams?|liters?|litres?|pieces?|bottles?|scoops?|pumps?|shots?|cups?|packs?|cans?|ml|l|gr|gm|gms|g|kg|oz|tbsp|tsp|pcs|pc)$/i,
  );
  if (trailMatch?.[1] && trailMatch[2] && trailMatch[3]) {
    const parsed = normalizeUnit(trailMatch[3], Number(trailMatch[2]));
    const name = trailMatch[1].replace(/[-–—:]\s*$/, "").trim();
    if (parsed && name && !isHeaderRow(name)) {
      return { name, qty: parsed.qty, unit: parsed.unit };
    }
  }

  // 4. Space-separated leading measurement: "10 ml Caramel syrup"
  const leadMatch = stripped.match(
    /^(\d+(?:\.\d+)?)\s*(fl\s*oz|milliliters?|millilitres?|kilograms?|tablespoons?|teaspoons?|grams?|liters?|litres?|pieces?|bottles?|scoops?|pumps?|shots?|cups?|packs?|cans?|ml|l|gr|gm|gms|g|kg|oz|tbsp|tsp|pcs|pc)\s+(.+)$/i,
  );
  if (leadMatch?.[1] && leadMatch[2] && leadMatch[3]) {
    const parsed = normalizeUnit(leadMatch[2], Number(leadMatch[1]));
    const name = leadMatch[3].replace(/^of\s+/i, "").trim();
    if (parsed && name && !isHeaderRow(name)) {
      return { name, qty: parsed.qty, unit: parsed.unit };
    }
  }

  return null;
}

export function matchIngredientToStock(
  parsedName: string,
  parsedUnit: Unit,
  ingredients: Ingredient[],
): {
  matchedIngredientId: string | null;
  matchScore: number;
  matchKind: "exact" | "fuzzy" | "none";
} {
  const targetNorm = normalizeText(parsedName);
  if (!targetNorm || ingredients.length === 0) {
    return { matchedIngredientId: null, matchScore: 0, matchKind: "none" };
  }

  const targetTokens = tokenize(parsedName);
  const coreTargetTokens = targetTokens.filter((t) => !NOISE_TOKENS.has(t));
  const effectiveTarget = coreTargetTokens.length > 0 ? coreTargetTokens : targetTokens;
  const targetExpanded = expandSynonyms(targetTokens);

  let best: Ingredient | null = null;
  let bestScore = 0;
  let bestKind: "exact" | "fuzzy" | "none" = "none";

  for (const ing of ingredients) {
    const ingNorm = normalizeText(ing.name);
    if (!ingNorm) continue;

    if (ingNorm === targetNorm) {
      return { matchedIngredientId: ing.id, matchScore: 1, matchKind: "exact" };
    }

    const ingTokens = tokenize(ing.name);
    const ingCoreTokens = ingTokens.filter((t) => !NOISE_TOKENS.has(t));
    const effectiveIng = ingCoreTokens.length > 0 ? ingCoreTokens : ingTokens;
    const ingExpanded = expandSynonyms(ingTokens);

    let score = 0;
    if (ingNorm.includes(targetNorm) || targetNorm.includes(ingNorm)) {
      score = Math.max(score, 0.86);
    }

    // Direct token overlap
    const ingTokenSet = new Set(ingTokens.map(singularize));
    const targetTokenSet = new Set(targetTokens.map(singularize));
    let directHits = 0;
    let coreHits = 0;
    let synonymHits = 0;

    for (const t of effectiveTarget) {
      const s = singularize(t);
      if (ingTokenSet.has(s)) {
        coreHits += 1;
      } else if (ingExpanded.has(s) || ingExpanded.has(t)) {
        synonymHits += 1;
      }
    }

    for (const t of targetTokenSet) {
      if (ingTokenSet.has(t)) directHits += 1;
    }

    const synRatio =
      effectiveTarget.length > 0 ? (coreHits + synonymHits * 0.72) / effectiveTarget.length : 0;
    const reverseCoverage = effectiveIng.length > 0 ? directHits / effectiveIng.length : 0;

    // Require at least one meaningful overlap (or strong synonym overlap for coffee/milk/chocolate)
    if (coreHits > 0 || synonymHits > 0) {
      score = Math.max(score, synRatio * 0.7 + reverseCoverage * 0.18);
    }

    // Extra boost when a single broad synonym hits both (e.g. "Double espresso" -> "Coffee Beans")
    if (
      score > 0 &&
      targetExpanded.has("espresso") &&
      (ingExpanded.has("bean") || ingExpanded.has("coffee") || ingExpanded.has("espresso"))
    ) {
      score = Math.max(score, 0.74);
    }

    // Strong boost for matching unit (avoid matching ml syrup to pc bottle)
    if (score > 0) {
      if (ing.unit === parsedUnit) {
        score = Math.min(0.98, score + 0.14);
      } else {
        score = Math.max(0, score - 0.16);
      }
    }

    // Avoid matching different flavors of syrup/sauce (e.g. "Caramel syrup" vs "Vanilla syrup")
    const flavorWords = [
      "vanilla",
      "caramel",
      "hazelnut",
      "strawberry",
      "matcha",
      "chocolate",
      "mocha",
      "white",
      "ube",
      "uber",
      "mint",
      "cinnamon",
      "salted",
      "butterscotch",
      "irish",
      "mango",
    ];
    const targetFlavors = flavorWords.filter((f) => targetNorm.includes(f));
    const ingFlavors = flavorWords.filter((f) => ingNorm.includes(f));
    if (targetFlavors.length > 0 && ingFlavors.length > 0) {
      const sharesFlavor = targetFlavors.some((f) => ingFlavors.includes(f));
      if (!sharesFlavor) {
        score = Math.max(0, score - 0.45);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = ing;
      bestKind = score >= 0.96 ? "exact" : "fuzzy";
    }
  }

  if (best && bestScore >= 0.58) {
    return {
      matchedIngredientId: best.id,
      matchScore: Math.round(bestScore * 100) / 100,
      matchKind: bestKind,
    };
  }
  return { matchedIngredientId: null, matchScore: 0, matchKind: "none" };
}

export function parseRecipeText(rawText: string, ingredients: Ingredient[]): ParsedRecipeText {
  const lines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let name = "";
  let price: number | null = null;
  let reportedTotal: string | null = null;
  const rows: ParsedRecipeRow[] = [];
  const skippedLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";

    const priceHit = extractPriceLine(line);
    if (priceHit !== null) {
      price = priceHit;
      continue;
    }

    if (isTotalRow(line)) {
      const cleaned = line
        .replace(/^total\s*[:\t|–—-]?\s*/i, "")
        .replace(/^yield\s*[:\t|–—-]?\s*/i, "")
        .trim();
      reportedTotal = cleaned || line;
      continue;
    }

    if (isHeaderRow(line)) {
      continue;
    }

    const parsedRow = parseIngredientLine(line);
    if (parsedRow) {
      const match = matchIngredientToStock(parsedRow.name, parsedRow.unit, ingredients);
      rows.push({
        id: `row-${i}-${parsedRow.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.slice(0, 48),
        rawLine: line,
        name: parsedRow.name,
        qty: parsedRow.qty,
        unit: parsedRow.unit,
        matchedIngredientId: match.matchedIngredientId,
        matchScore: match.matchScore,
        matchKind: match.matchKind,
      });
      continue;
    }

    if (!name && rows.length === 0) {
      name = line.replace(/^(recipe|menu|drink|item|name)\s*[:–—-]\s*/i, "").trim();
    } else {
      skippedLines.push(line);
    }
  }

  return { name, price, reportedTotal, rows, skippedLines };
}

export function buildIngredientId(name: string, existingIds: Set<string>): string {
  const base = `ing-${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 52) || "item"
  }`;
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}-${n}`) && n < 999) n += 1;
  return `${base}-${n}`.slice(0, 80);
}
