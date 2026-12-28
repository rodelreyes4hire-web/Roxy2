import {
  type CafeState,
  type Ingredient,
  type MenuItem,
  type Payment,
  type Sale,
  startOfDay,
} from "./cafe";

const ingredients: Ingredient[] = [
  {
    id: "beans",
    name: "Espresso beans",
    unit: "g",
    packSize: 1000,
    packCost: 850,
    stock: 2400,
    lowAt: 500,
  },
  {
    id: "milk",
    name: "Fresh milk",
    unit: "ml",
    packSize: 1000,
    packCost: 98,
    stock: 9000,
    lowAt: 3000,
  },
  {
    id: "condensed",
    name: "Condensed milk",
    unit: "ml",
    packSize: 300,
    packCost: 62,
    stock: 1500,
    lowAt: 600,
  },
  {
    id: "ube",
    name: "Ube syrup",
    unit: "ml",
    packSize: 750,
    packCost: 320,
    stock: 440,
    lowAt: 500,
  },
  {
    id: "caramel",
    name: "Caramel sauce",
    unit: "ml",
    packSize: 1000,
    packCost: 410,
    stock: 1800,
    lowAt: 400,
  },
  {
    id: "matcha",
    name: "Matcha powder",
    unit: "g",
    packSize: 100,
    packCost: 480,
    stock: 64,
    lowAt: 30,
  },
  {
    id: "hotcup",
    name: "Hot cups, 12 oz",
    unit: "pc",
    packSize: 50,
    packCost: 175,
    stock: 140,
    lowAt: 50,
  },
  {
    id: "coldcup",
    name: "Cold cups, 16 oz",
    unit: "pc",
    packSize: 50,
    packCost: 160,
    stock: 35,
    lowAt: 50,
  },
  {
    id: "ensaymada",
    name: "Ensaymada",
    unit: "pc",
    packSize: 12,
    packCost: 420,
    stock: 9,
    lowAt: 4,
  },
  {
    id: "bananabread",
    name: "Banana bread slices",
    unit: "pc",
    packSize: 10,
    packCost: 380,
    stock: 6,
    lowAt: 3,
  },
  {
    id: "cookie",
    name: "Chocolate cookies",
    unit: "pc",
    packSize: 12,
    packCost: 360,
    stock: 2,
    lowAt: 4,
  },
];

const items: MenuItem[] = [
  {
    id: "spanish-latte",
    name: "Spanish Latte",
    category: "Coffee",
    price: 150,
    image: "spanish-latte",
    online: true,
    recipe: [
      { ingredientId: "beans", qty: 18 },
      { ingredientId: "milk", qty: 180 },
      { ingredientId: "condensed", qty: 30 },
      { ingredientId: "hotcup", qty: 1 },
    ],
  },
  {
    id: "americano",
    name: "Americano",
    category: "Coffee",
    price: 110,
    image: "americano",
    online: true,
    recipe: [
      { ingredientId: "beans", qty: 18 },
      { ingredientId: "hotcup", qty: 1 },
    ],
  },
  {
    id: "caramel-macchiato",
    name: "Iced Caramel Macchiato",
    category: "Coffee",
    price: 170,
    image: "caramel-macchiato",
    online: true,
    recipe: [
      { ingredientId: "beans", qty: 18 },
      { ingredientId: "milk", qty: 200 },
      { ingredientId: "caramel", qty: 25 },
      { ingredientId: "coldcup", qty: 1 },
    ],
  },
  {
    id: "ube-latte",
    name: "Iced Ube Latte",
    category: "Not coffee",
    price: 125,
    image: "ube-latte",
    online: true,
    recipe: [
      { ingredientId: "milk", qty: 200 },
      { ingredientId: "ube", qty: 40 },
      { ingredientId: "coldcup", qty: 1 },
    ],
  },
  {
    id: "matcha-latte",
    name: "Iced Matcha Latte",
    category: "Not coffee",
    price: 180,
    image: "matcha-latte",
    online: true,
    recipe: [
      { ingredientId: "matcha", qty: 4 },
      { ingredientId: "milk", qty: 220 },
      { ingredientId: "coldcup", qty: 1 },
    ],
  },
  {
    id: "ensaymada",
    name: "Ensaymada",
    category: "Pastry",
    price: 85,
    image: "ensaymada",
    online: true,
    recipe: [{ ingredientId: "ensaymada", qty: 1 }],
  },
  {
    id: "banana-bread",
    name: "Banana Bread",
    category: "Pastry",
    price: 95,
    image: "banana-bread",
    online: false,
    recipe: [{ ingredientId: "bananabread", qty: 1 }],
  },
  {
    id: "choc-cookie",
    name: "Chocolate Cookie",
    category: "Pastry",
    price: 75,
    image: "choc-cookie",
    online: true,
    recipe: [{ ingredientId: "cookie", qty: 1 }],
  },
];

// A small repeatable random, so the example weeks look the same on every launch until they are cleared.
function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const customers = [
  "Bea Santos",
  "Migs Dela Cruz",
  "Carla Reyes",
  "Paolo Lim",
  "Joy Navarro",
  "Enzo Bautista",
];
const payments: Payment[] = ["Cash", "GCash", "GCash", "Card", "Cash"];

/** The app as it first opens: a menu, a stockroom and two weeks of trade, today already under way. */
export function seedState(now = Date.now()): CafeState {
  const r = rand(7);
  const sales: Sale[] = [];
  let number = 1001;
  const today = startOfDay(now);
  for (let d = 14; d >= 0; d--) {
    const day = today - d * 86400000;
    const weekday = new Date(day).getDay();
    if (d === 9) continue; // closed for a day
    const busy = weekday === 0 || weekday === 6 ? 46 : 30;
    const count = Math.round(busy * (0.8 + r() * 0.4));
    const open = day + 7 * 3600000;
    const close = d === 0 ? Math.min(now - 4 * 60000, day + 19 * 3600000) : day + 19 * 3600000;
    if (close <= open) continue;
    const todayCount =
      d === 0 ? Math.max(3, Math.round(count * ((close - open) / (12 * 3600000)))) : count;
    const times = Array.from({ length: todayCount }, () => open + r() * (close - open)).sort(
      (a, b) => a - b,
    );
    for (const at of times) {
      const lineCount = r() < 0.6 ? 1 : 2;
      const picked = new Map<string, number>();
      for (let i = 0; i < lineCount; i++) {
        const item = items[Math.floor(r() * items.length)];
        picked.set(item.id, (picked.get(item.id) ?? 0) + (r() < 0.85 ? 1 : 2));
      }
      const lines = [...picked].map(([id, qty]) => {
        const item = items.find((i) => i.id === id)!;
        return { itemId: id, name: item.name, qty, price: item.price };
      });
      const online = r() < 0.18;
      sales.push({
        id: `s${number}`,
        number,
        at,
        lines,
        total: lines.reduce((s, l) => s + l.qty * l.price, 0),
        payment: online ? "GCash" : payments[Math.floor(r() * payments.length)],
        source: online ? "online" : "counter",
        status: "done",
        customer: online ? customers[Math.floor(r() * customers.length)] : undefined,
      });
      number += 1;
    }
  }
  // Three online orders still open, so the Orders tab has work in it.
  const open: [string, number, Sale["status"], [string, number][]][] = [
    [
      "Bea Santos",
      3,
      "new",
      [
        ["spanish-latte", 2],
        ["ensaymada", 1],
      ],
    ],
    ["Paolo Lim", 9, "preparing", [["matcha-latte", 1]]],
    [
      "Joy Navarro",
      16,
      "ready",
      [
        ["caramel-macchiato", 1],
        ["choc-cookie", 2],
      ],
    ],
  ];
  for (const [customer, minsAgo, status, picks] of open) {
    const lines = picks.map(([id, qty]) => {
      const item = items.find((i) => i.id === id)!;
      return { itemId: id, name: item.name, qty, price: item.price };
    });
    sales.push({
      id: `s${number}`,
      number,
      at: now - minsAgo * 60000,
      lines,
      total: lines.reduce((s, l) => s + l.qty * l.price, 0),
      payment: "GCash",
      source: "online",
      status,
      customer,
    });
    number += 1;
  }
  return {
    cafeName: "Roxpresso",
    currency: "₱",
    ingredients,
    items,
    sales,
    ticket: {},
    shopOpen: true,
    targetFoodCost: 0.3,
    nextNumber: number,
    examples: true,
  };
}
