import { menuImages } from "@/lib/menu-images";

export type PreviewSection =
  | "dashboard"
  | "pos"
  | "orders"
  | "sales"
  | "menu"
  | "inventory"
  | "expenses"
  | "rewards"
  | "customizer"
  | "settings";

export type PreviewCategory = "Coffee" | "Not coffee" | "Pastry";
export type PreviewPayment = "Cash" | "GCash" | "Card";
export type PreviewOrderStage = "pending" | "preparing" | "ready" | "completed" | "cancelled";

export interface PreviewRecipeItem {
  ingredientId: string;
  name: string;
  qty: number;
  unit: "g" | "ml" | "pc";
  unitCost: number;
  isPackaging?: boolean;
}

export interface PreviewProduct {
  id: string;
  name: string;
  category: PreviewCategory;
  price: number;
  image: string;
  available: boolean;
  servingsLeft: number;
  isDrink: boolean;
  hotAvailable: boolean;
  icedAvailable: boolean;
  sweetnessEnabled: boolean;
  recipe: PreviewRecipeItem[];
}

export interface PreviewOrderLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  specs?: string;
}

export interface PreviewOrder {
  id: string;
  number: number;
  stage: PreviewOrderStage;
  source: "Online" | "POS";
  payment: PreviewPayment;
  paidLabel: string;
  customerFirstName: string;
  pickupTime: string;
  createdAtLabel: string;
  lines: PreviewOrderLine[];
  discountLabel?: string;
  discountAmount?: number;
  total: number;
}

export interface PreviewInventoryItem {
  id: string;
  name: string;
  unit: "g" | "ml" | "pc";
  stock: number;
  minThreshold: number;
  supplier: string;
  costPerUnit: number;
  packSize: number;
}

export interface PreviewStockMovement {
  id: string;
  ingredientName: string;
  deltaLabel: string;
  reason: string;
  staff: string;
  at: string;
}

export type ExpenseCategory =
  "Rent" | "Utilities" | "Ingredients" | "Payroll" | "Supplies" | "Marketing";

export interface PreviewExpense {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paidBy: string;
}

export interface PreviewLoyaltyMember {
  id: string;
  name: string;
  phone: string;
  stamps: number;
  stampsGoal: number;
  points: number;
  visits: number;
  redeemed: number;
  lastVisit: string;
}

export interface PreviewLoyaltyAudit {
  id: string;
  memberName: string;
  phone: string;
  action: string;
  staff: string;
  at: string;
}

export function peso(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return `₱${rounded.toLocaleString("en-PH", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calcRecipeCost(product: PreviewProduct): number {
  return product.recipe.reduce((sum, r) => sum + r.qty * r.unitCost, 0);
}

export const INITIAL_PRODUCTS: PreviewProduct[] = [
  {
    id: "spanish-latte",
    name: "Spanish Latte",
    category: "Coffee",
    price: 150,
    image: menuImages["spanish-latte"] ?? "",
    available: true,
    servingsLeft: 48,
    isDrink: true,
    hotAvailable: true,
    icedAvailable: true,
    sweetnessEnabled: true,
    recipe: [
      { ingredientId: "beans", name: "House Espresso Beans", qty: 18, unit: "g", unitCost: 0.85 },
      {
        ingredientId: "milk",
        name: "Full Cream Fresh Milk",
        qty: 180,
        unit: "ml",
        unitCost: 0.098,
      },
      {
        ingredientId: "condensed",
        name: "Sweetened Condensed Milk",
        qty: 30,
        unit: "ml",
        unitCost: 0.21,
      },
      {
        ingredientId: "coldcup",
        name: "12oz Cup + Lid + Straw",
        qty: 1,
        unit: "pc",
        unitCost: 4.2,
        isPackaging: true,
      },
    ],
  },
  {
    id: "americano",
    name: "Americano",
    category: "Coffee",
    price: 110,
    image: menuImages["americano"] ?? "",
    available: true,
    servingsLeft: 82,
    isDrink: true,
    hotAvailable: true,
    icedAvailable: true,
    sweetnessEnabled: false,
    recipe: [
      { ingredientId: "beans", name: "House Espresso Beans", qty: 18, unit: "g", unitCost: 0.85 },
      {
        ingredientId: "hotcup",
        name: "12oz Cup + Lid",
        qty: 1,
        unit: "pc",
        unitCost: 3.5,
        isPackaging: true,
      },
    ],
  },
  {
    id: "caramel-macchiato",
    name: "Iced Caramel Macchiato",
    category: "Coffee",
    price: 170,
    image: menuImages["caramel-macchiato"] ?? "",
    available: true,
    servingsLeft: 34,
    isDrink: true,
    hotAvailable: false,
    icedAvailable: true,
    sweetnessEnabled: true,
    recipe: [
      { ingredientId: "beans", name: "House Espresso Beans", qty: 18, unit: "g", unitCost: 0.85 },
      {
        ingredientId: "milk",
        name: "Full Cream Fresh Milk",
        qty: 200,
        unit: "ml",
        unitCost: 0.098,
      },
      {
        ingredientId: "caramel",
        name: "Salted Caramel Sauce",
        qty: 25,
        unit: "ml",
        unitCost: 0.41,
      },
      {
        ingredientId: "coldcup",
        name: "16oz Cold Cup + Lid",
        qty: 1,
        unit: "pc",
        unitCost: 4.6,
        isPackaging: true,
      },
    ],
  },
  {
    id: "ube-latte",
    name: "Iced Ube Latte",
    category: "Not coffee",
    price: 145,
    image: menuImages["ube-latte"] ?? "",
    available: true,
    servingsLeft: 11,
    isDrink: true,
    hotAvailable: false,
    icedAvailable: true,
    sweetnessEnabled: true,
    recipe: [
      {
        ingredientId: "milk",
        name: "Full Cream Fresh Milk",
        qty: 200,
        unit: "ml",
        unitCost: 0.098,
      },
      {
        ingredientId: "ube",
        name: "Artisan Ube Halaya Syrup",
        qty: 40,
        unit: "ml",
        unitCost: 0.43,
      },
      {
        ingredientId: "coldcup",
        name: "16oz Cold Cup + Lid",
        qty: 1,
        unit: "pc",
        unitCost: 4.6,
        isPackaging: true,
      },
    ],
  },
  {
    id: "matcha-latte",
    name: "Iced Matcha Latte",
    category: "Not coffee",
    price: 180,
    image: menuImages["matcha-latte"] ?? "",
    available: true,
    servingsLeft: 16,
    isDrink: true,
    hotAvailable: true,
    icedAvailable: true,
    sweetnessEnabled: true,
    recipe: [
      { ingredientId: "matcha", name: "Ceremonial Uji Matcha", qty: 4, unit: "g", unitCost: 4.8 },
      {
        ingredientId: "milk",
        name: "Full Cream Fresh Milk",
        qty: 190,
        unit: "ml",
        unitCost: 0.098,
      },
      {
        ingredientId: "coldcup",
        name: "16oz Cold Cup + Lid",
        qty: 1,
        unit: "pc",
        unitCost: 4.6,
        isPackaging: true,
      },
    ],
  },
  {
    id: "ensaymada",
    name: "Brioche Ensaymada",
    category: "Pastry",
    price: 95,
    image: menuImages["ensaymada"] ?? "",
    available: true,
    servingsLeft: 9,
    isDrink: false,
    hotAvailable: false,
    icedAvailable: false,
    sweetnessEnabled: false,
    recipe: [
      {
        ingredientId: "ensaymada",
        name: "Baked Brioche Ensaymada",
        qty: 1,
        unit: "pc",
        unitCost: 35,
      },
      {
        ingredientId: "pastrybag",
        name: "Kraft Pastry Sleeve",
        qty: 1,
        unit: "pc",
        unitCost: 2.5,
        isPackaging: true,
      },
    ],
  },
  {
    id: "banana-bread",
    name: "Spiced Banana Bread",
    category: "Pastry",
    price: 90,
    image: menuImages["banana-bread"] ?? "",
    available: true,
    servingsLeft: 6,
    isDrink: false,
    hotAvailable: false,
    icedAvailable: false,
    sweetnessEnabled: false,
    recipe: [
      { ingredientId: "bananabread", name: "Banana Loaf Slice", qty: 1, unit: "pc", unitCost: 34 },
      {
        ingredientId: "pastrybag",
        name: "Kraft Pastry Sleeve",
        qty: 1,
        unit: "pc",
        unitCost: 2.5,
        isPackaging: true,
      },
    ],
  },
  {
    id: "choc-cookie",
    name: "Dark Choc Chunk Cookie",
    category: "Pastry",
    price: 85,
    image: menuImages["choc-cookie"] ?? "",
    available: false,
    servingsLeft: 2,
    isDrink: false,
    hotAvailable: false,
    icedAvailable: false,
    sweetnessEnabled: false,
    recipe: [
      { ingredientId: "cookie", name: "Soft-Baked Cookie", qty: 1, unit: "pc", unitCost: 30 },
      {
        ingredientId: "pastrybag",
        name: "Kraft Pastry Sleeve",
        qty: 1,
        unit: "pc",
        unitCost: 2.5,
        isPackaging: true,
      },
    ],
  },
];

export const INITIAL_ORDERS: PreviewOrder[] = [
  {
    id: "ord-1048",
    number: 1048,
    stage: "pending",
    source: "Online",
    payment: "GCash",
    paidLabel: "GCash Paid",
    customerFirstName: "Mika",
    pickupTime: "10:25 AM",
    createdAtLabel: "Dec 24 · 10:14 AM",
    lines: [
      {
        productId: "spanish-latte",
        name: "Spanish Latte",
        qty: 2,
        unitPrice: 170,
        specs: "Iced · 16oz Large · 75%",
      },
      { productId: "ensaymada", name: "Brioche Ensaymada", qty: 1, unitPrice: 95 },
    ],
    total: 435,
  },
  {
    id: "ord-1047",
    number: 1047,
    stage: "pending",
    source: "Online",
    payment: "Cash",
    paidLabel: "Pay at Counter",
    customerFirstName: "Paolo",
    pickupTime: "10:28 AM",
    createdAtLabel: "Dec 24 · 10:11 AM",
    lines: [
      {
        productId: "americano",
        name: "Americano",
        qty: 1,
        unitPrice: 110,
        specs: "Hot · 12oz Regular",
      },
      { productId: "banana-bread", name: "Spiced Banana Bread", qty: 1, unitPrice: 90 },
    ],
    total: 200,
  },
  {
    id: "ord-1046",
    number: 1046,
    stage: "preparing",
    source: "POS",
    payment: "GCash",
    paidLabel: "GCash Paid",
    customerFirstName: "Bea",
    pickupTime: "Counter",
    createdAtLabel: "Dec 24 · 10:06 AM",
    lines: [
      {
        productId: "matcha-latte",
        name: "Iced Matcha Latte",
        qty: 1,
        unitPrice: 200,
        specs: "Iced · 16oz Large · 50%",
      },
      {
        productId: "ube-latte",
        name: "Iced Ube Latte",
        qty: 1,
        unitPrice: 145,
        specs: "Iced · 12oz Regular · 100%",
      },
    ],
    total: 345,
  },
  {
    id: "ord-1045",
    number: 1045,
    stage: "ready",
    source: "Online",
    payment: "GCash",
    paidLabel: "GCash Paid",
    customerFirstName: "Kenji",
    pickupTime: "10:15 AM",
    createdAtLabel: "Dec 24 · 9:58 AM",
    lines: [
      {
        productId: "caramel-macchiato",
        name: "Iced Caramel Macchiato",
        qty: 2,
        unitPrice: 170,
        specs: "Iced · 12oz Regular · 75%",
      },
    ],
    total: 340,
  },
  {
    id: "ord-1044",
    number: 1044,
    stage: "completed",
    source: "POS",
    payment: "Cash",
    paidLabel: "Cash Paid",
    customerFirstName: "Clarisse",
    pickupTime: "Counter",
    createdAtLabel: "Dec 24 · 9:42 AM",
    lines: [
      {
        productId: "spanish-latte",
        name: "Spanish Latte",
        qty: 1,
        unitPrice: 150,
        specs: "Hot · 12oz Regular · 100%",
      },
      { productId: "ensaymada", name: "Brioche Ensaymada", qty: 2, unitPrice: 95 },
    ],
    total: 340,
  },
  {
    id: "ord-1043",
    number: 1043,
    stage: "completed",
    source: "POS",
    payment: "Card",
    paidLabel: "Card Paid",
    customerFirstName: "Marco",
    pickupTime: "Counter",
    createdAtLabel: "Dec 24 · 9:18 AM",
    lines: [
      {
        productId: "americano",
        name: "Americano",
        qty: 2,
        unitPrice: 130,
        specs: "Iced · 16oz Large",
      },
    ],
    total: 260,
  },
  {
    id: "ord-1042",
    number: 1042,
    stage: "cancelled",
    source: "Online",
    payment: "GCash",
    paidLabel: "Refunded",
    customerFirstName: "Danica",
    pickupTime: "9:10 AM",
    createdAtLabel: "Dec 24 · 8:55 AM",
    lines: [{ productId: "choc-cookie", name: "Dark Choc Chunk Cookie", qty: 2, unitPrice: 85 }],
    total: 170,
  },
];

export const INITIAL_INVENTORY: PreviewInventoryItem[] = [
  {
    id: "beans",
    name: "House Espresso Beans",
    unit: "g",
    stock: 2400,
    minThreshold: 800,
    supplier: "Yardstick Roasters",
    costPerUnit: 0.85,
    packSize: 1000,
  },
  {
    id: "milk",
    name: "Full Cream Fresh Milk",
    unit: "ml",
    stock: 9000,
    minThreshold: 4000,
    supplier: "Arla Foodservice PH",
    costPerUnit: 0.098,
    packSize: 1000,
  },
  {
    id: "condensed",
    name: "Sweetened Condensed Milk",
    unit: "ml",
    stock: 1500,
    minThreshold: 600,
    supplier: "Alaska Commercial",
    costPerUnit: 0.21,
    packSize: 300,
  },
  {
    id: "ube",
    name: "Artisan Ube Halaya Syrup",
    unit: "ml",
    stock: 440,
    minThreshold: 500,
    supplier: "Good Shepherd Direct",
    costPerUnit: 0.43,
    packSize: 750,
  },
  {
    id: "caramel",
    name: "Salted Caramel Sauce",
    unit: "ml",
    stock: 1800,
    minThreshold: 500,
    supplier: "Torani Distributors",
    costPerUnit: 0.41,
    packSize: 1000,
  },
  {
    id: "matcha",
    name: "Ceremonial Uji Matcha",
    unit: "g",
    stock: 64,
    minThreshold: 40,
    supplier: "Kyoto Leaf Co.",
    costPerUnit: 4.8,
    packSize: 100,
  },
  {
    id: "coldcup",
    name: "16oz Cold Cups + Lids",
    unit: "pc",
    stock: 35,
    minThreshold: 60,
    supplier: "EcoPack Manila",
    costPerUnit: 4.6,
    packSize: 50,
  },
  {
    id: "cookie",
    name: "Dark Choc Chunk Cookies",
    unit: "pc",
    stock: 2,
    minThreshold: 6,
    supplier: "In-House Bakery",
    costPerUnit: 30,
    packSize: 12,
  },
];

export const INITIAL_MOVEMENTS: PreviewStockMovement[] = [
  {
    id: "m1",
    ingredientName: "House Espresso Beans",
    deltaLabel: "+2,000 g",
    reason: "Morning delivery restock",
    staff: "Rodel Reyes",
    at: "Dec 24 · 7:15 AM",
  },
  {
    id: "m2",
    ingredientName: "16oz Cold Cups + Lids",
    deltaLabel: "-18 pcs",
    reason: "Auto-deducted from morning orders",
    staff: "System",
    at: "Dec 24 · 9:45 AM",
  },
  {
    id: "m3",
    ingredientName: "Artisan Ube Halaya Syrup",
    deltaLabel: "-160 ml",
    reason: "Auto-deducted from morning orders",
    staff: "System",
    at: "Dec 24 · 10:05 AM",
  },
];

export const INITIAL_EXPENSES: PreviewExpense[] = [
  {
    id: "e1",
    date: "Dec 24",
    category: "Ingredients",
    description: "Yardstick Espresso Beans (4kg) + Arla Milk",
    amount: 6840,
    paidBy: "Bank Transfer",
  },
  {
    id: "e2",
    date: "Dec 22",
    category: "Supplies",
    description: "EcoPack 12oz & 16oz cups, kraft sleeves",
    amount: 2150,
    paidBy: "GCash",
  },
  {
    id: "e3",
    date: "Dec 20",
    category: "Payroll",
    description: "Barista weekly shift payout (3 staff)",
    amount: 14500,
    paidBy: "Bank Transfer",
  },
  {
    id: "e4",
    date: "Dec 15",
    category: "Rent",
    description: "Monthly kiosk lease — Main Branch",
    amount: 28000,
    paidBy: "Bank Transfer",
  },
  {
    id: "e5",
    date: "Dec 12",
    category: "Utilities",
    description: "Meralco electricity & filtered water line",
    amount: 7920,
    paidBy: "GCash",
  },
  {
    id: "e6",
    date: "Dec 08",
    category: "Marketing",
    description: "Instagram local pickup boost",
    amount: 1800,
    paidBy: "Card",
  },
];

export const INITIAL_MEMBERS: PreviewLoyaltyMember[] = [
  {
    id: "c1",
    name: "Mika Villanueva",
    phone: "09171234567",
    stamps: 8,
    stampsGoal: 8,
    points: 420,
    visits: 14,
    redeemed: 1,
    lastVisit: "Today · 10:14 AM",
  },
  {
    id: "c2",
    name: "Paolo Mendoza",
    phone: "09189876543",
    stamps: 6,
    stampsGoal: 8,
    points: 285,
    visits: 9,
    redeemed: 0,
    lastVisit: "Today · 10:11 AM",
  },
  {
    id: "c3",
    name: "Bea Santos",
    phone: "09275551234",
    stamps: 4,
    stampsGoal: 8,
    points: 190,
    visits: 6,
    redeemed: 1,
    lastVisit: "Yesterday · 3:40 PM",
  },
  {
    id: "c4",
    name: "Kenji Tan",
    phone: "09984443321",
    stamps: 8,
    stampsGoal: 8,
    points: 510,
    visits: 17,
    redeemed: 2,
    lastVisit: "Today · 9:58 AM",
  },
];

export const INITIAL_LOYALTY_AUDITS: PreviewLoyaltyAudit[] = [
  {
    id: "la1",
    memberName: "Mika Villanueva",
    phone: "0917 123 4567",
    action: "+2 stamps · Online Order #1048",
    staff: "System",
    at: "Dec 24 · 10:14 AM",
  },
  {
    id: "la2",
    memberName: "Bea Santos",
    phone: "0927 555 1234",
    action: "Redeemed Free Drink (PIN verified)",
    staff: "Rodel Reyes",
    at: "Dec 23 · 3:42 PM",
  },
  {
    id: "la3",
    memberName: "Kenji Tan",
    phone: "0998 444 3321",
    action: "+1 stamp · Manual counter credit",
    staff: "Rodel Reyes",
    at: "Dec 22 · 11:20 AM",
  },
];
