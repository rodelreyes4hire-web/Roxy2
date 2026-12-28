// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch =
      shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key))
        record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface ClearExamplesOutput {
  cleared: boolean;
}
/** Removes the example menu, stock and orders so the cafe can enter its own. */
export function clearExamples(): Promise<ClearExamplesOutput> {
  return api.delete<ClearExamplesOutput>(`/api/public/cafe/examples`);
}

export interface CreateSaleInput {
  /**
   * @minItems 1
   * @maxItems 50
   */
  lines: {
    itemId: string;
    qty: number;
  }[];
  payment: "Cash" | "GCash" | "Card";
}
export interface CreateSaleOutput {
  id: string;
  number: number;
  at: string;
  lines: {
    itemId: string;
    name: string;
    qty: number;
    price: number;
  }[];
  total: number;
  payment: "Cash" | "GCash" | "Card" | "__unknown__";
  source: "counter" | "online" | "__unknown__";
  status:
    "new" | "preparing" | "ready" | "done" | "declined" | "voided" | "cancelled" | "__unknown__";
  customer?: string;
  phone?: string;
}
/** Records a counter sale at the menu's current prices and takes its ingredients off the stock. */
export function createSale(input: CreateSaleInput): Promise<CreateSaleOutput> {
  return api
    .post<CreateSaleOutput>(`/api/public/cafe/sales`, input)
    .then(
      (data) =>
        _knownEnums(data, {
          props: {
            payment: { enum: ["Cash", "GCash", "Card"] },
            source: { enum: ["counter", "online"] },
            status: {
              enum: ["new", "preparing", "ready", "done", "declined", "voided", "cancelled"],
            },
          },
        }) as CreateSaleOutput,
    );
}

export interface DeleteIngredientInput {
  id: string;
}
export interface DeleteIngredientOutput {
  id: string;
}
export function deleteIngredient(input: DeleteIngredientInput): Promise<DeleteIngredientOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteIngredientOutput>(
    `/api/public/cafe/ingredients/${encodeURIComponent(String(id))}` +
      "?input=" +
      encodeURIComponent(JSON.stringify(rest)),
  );
}

export interface DeleteMenuItemInput {
  id: string;
}
export interface DeleteMenuItemOutput {
  id: string;
}
export function deleteMenuItem(input: DeleteMenuItemInput): Promise<DeleteMenuItemOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteMenuItemOutput>(
    `/api/public/cafe/items/${encodeURIComponent(String(id))}` +
      "?input=" +
      encodeURIComponent(JSON.stringify(rest)),
  );
}

export interface GetCafeOutput {
  settings: {
    cafeName: string;
    currency: string;
    shopOpen: boolean;
    gcashNumber?: string;
    gcashName?: string;
    targetFoodCost: number;
    examples: boolean;
  };
  ingredients: {
    id: string;
    name: string;
    unit: "g" | "ml" | "pc" | "__unknown__";
    packSize: number;
    packCost: number;
    stock: number;
    lowAt: number;
  }[];
  items: {
    id: string;
    name: string;
    category: "Coffee" | "Not coffee" | "Pastry" | "__unknown__";
    price: number;
    image?: string;
    /**
     * @maxItems 40
     */
    recipe: {
      ingredientId: string;
      qty: number;
    }[];
    online: boolean;
  }[];
  sales: {
    id: string;
    number: number;
    at: string;
    lines: {
      itemId: string;
      name: string;
      qty: number;
      price: number;
    }[];
    total: number;
    payment: "Cash" | "GCash" | "Card" | "__unknown__";
    source: "counter" | "online" | "__unknown__";
    status:
      "new" | "preparing" | "ready" | "done" | "declined" | "voided" | "cancelled" | "__unknown__";
    customer?: string;
    phone?: string;
  }[];
}
/** Everything the staff app shows: settings, stock, menu with recipes, and the last 15 days of orders. */
export function getCafe(): Promise<GetCafeOutput> {
  return api
    .get<GetCafeOutput>(`/api/public/cafe`)
    .then(
      (data) =>
        _knownEnums(data, {
          props: {
            ingredients: { items: { props: { unit: { enum: ["g", "ml", "pc"] } } } },
            items: { items: { props: { category: { enum: ["Coffee", "Not coffee", "Pastry"] } } } },
            sales: {
              items: {
                props: {
                  payment: { enum: ["Cash", "GCash", "Card"] },
                  source: { enum: ["counter", "online"] },
                  status: {
                    enum: ["new", "preparing", "ready", "done", "declined", "voided", "cancelled"],
                  },
                },
              },
            },
          },
        }) as GetCafeOutput,
    );
}

export interface SaveIngredientInput {
  id: string;
  name: string;
  unit: "g" | "ml" | "pc";
  packSize: number;
  packCost: number;
  stock: number;
  lowAt: number;
}
export interface SaveIngredientOutput {
  id: string;
  name: string;
  unit: "g" | "ml" | "pc" | "__unknown__";
  packSize: number;
  packCost: number;
  stock: number;
  lowAt: number;
}
/** Adds an ingredient or replaces it, stock on hand included. */
export function saveIngredient(input: SaveIngredientInput): Promise<SaveIngredientOutput> {
  return api
    .put<SaveIngredientOutput>(`/api/public/cafe/ingredients`, input)
    .then(
      (data) =>
        _knownEnums(data, { props: { unit: { enum: ["g", "ml", "pc"] } } }) as SaveIngredientOutput,
    );
}

export interface SaveMenuItemInput {
  id: string;
  name: string;
  category: "Coffee" | "Not coffee" | "Pastry";
  price: number;
  image?: string;
  /**
   * @maxItems 40
   */
  recipe: {
    ingredientId: string;
    qty: number;
  }[];
  online: boolean;
}
export interface SaveMenuItemOutput {
  id: string;
  name: string;
  category: "Coffee" | "Not coffee" | "Pastry" | "__unknown__";
  price: number;
  image?: string;
  /**
   * @maxItems 40
   */
  recipe: {
    ingredientId: string;
    qty: number;
  }[];
  online: boolean;
}
/** Adds a menu item or replaces it, recipe included. */
export function saveMenuItem(input: SaveMenuItemInput): Promise<SaveMenuItemOutput> {
  return api
    .put<SaveMenuItemOutput>(`/api/public/cafe/items`, input)
    .then(
      (data) =>
        _knownEnums(data, {
          props: { category: { enum: ["Coffee", "Not coffee", "Pastry"] } },
        }) as SaveMenuItemOutput,
    );
}

export interface SetOrderStatusInput {
  id: string;
  status: "new" | "preparing" | "ready" | "done" | "declined" | "voided" | "cancelled";
}
export interface SetOrderStatusOutput {
  id: string;
  number: number;
  at: string;
  lines: {
    itemId: string;
    name: string;
    qty: number;
    price: number;
  }[];
  total: number;
  payment: "Cash" | "GCash" | "Card" | "__unknown__";
  source: "counter" | "online" | "__unknown__";
  status:
    "new" | "preparing" | "ready" | "done" | "declined" | "voided" | "cancelled" | "__unknown__";
  customer?: string;
  phone?: string;
}
export function setOrderStatus(input: SetOrderStatusInput): Promise<SetOrderStatusOutput> {
  const { id, ...rest } = input;
  return api
    .patch<SetOrderStatusOutput>(`/api/public/cafe/orders/${encodeURIComponent(String(id))}`, rest)
    .then(
      (data) =>
        _knownEnums(data, {
          props: {
            payment: { enum: ["Cash", "GCash", "Card"] },
            source: { enum: ["counter", "online"] },
            status: {
              enum: ["new", "preparing", "ready", "done", "declined", "voided", "cancelled"],
            },
          },
        }) as SetOrderStatusOutput,
    );
}

export interface UpdateCafeSettingsInput {
  shopOpen?: boolean;
  targetFoodCost?: number;
  gcashNumber?: string | null;
  gcashName?: string | null;
}
export interface UpdateCafeSettingsOutput {
  cafeName: string;
  currency: string;
  shopOpen: boolean;
  gcashNumber?: string;
  gcashName?: string;
  targetFoodCost: number;
  examples: boolean;
}
export function updateCafeSettings(
  input: UpdateCafeSettingsInput = {},
): Promise<UpdateCafeSettingsOutput> {
  return api.patch<UpdateCafeSettingsOutput>(`/api/public/cafe`, input);
}
