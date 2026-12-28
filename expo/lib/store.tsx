import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";

import { useToast } from "@/components/ui/Toast";

import * as api from "./api.gen";
import {
  type CafeState,
  type Ingredient,
  type MenuItem,
  type OrderStatus,
  type Payment,
  type Sale,
  linesTotal,
  stockAfterSale,
  ticketLines,
} from "./cafe";
import { useLovableSession } from "./lovable-auth-phone";
import { seedState } from "./seed";

const KEY = "cafe-state-v1";
const TICKET_KEY = "cafe-ticket-v1";
const TRY_KEY = "cafe-trying-v1";

/** Where the cafe's data lives: shared with the website once signed in, or examples kept on this phone. */
export type Mode = "loading" | "signedOut" | "trying" | "shared";

interface Store {
  state: CafeState;
  mode: Mode;
  /** The shared cafe is being read for the first time. */
  loading: boolean;
  /** The shared cafe could not be read. */
  failed: boolean;
  reload: () => void;
  /** Opens the app on example data kept on this phone, without signing in. */
  tryExamples: () => void;
  leaveExamples: () => void;
  addToTicket: (itemId: string, by?: number) => void;
  clearTicket: () => void;
  /** Records the order on the ticket as paid, takes its ingredients off the stock and returns the sale. */
  charge: (payment: Payment) => Promise<Sale | undefined>;
  advanceOrder: (id: string) => void;
  saveItem: (item: MenuItem) => void;
  removeItem: (id: string) => void;
  saveIngredient: (ing: Ingredient) => void;
  removeIngredient: (id: string) => void;
  restock: (id: string, packs: number) => void;
  set: (
    patch: Partial<Pick<CafeState, "shopOpen" | "targetFoodCost" | "gcashNumber" | "gcashName">>,
  ) => void;
  /** Puts back an earlier state: what Undo does. */
  restore: (state: CafeState) => void;
  clearExamples: () => void;
}

const Ctx = createContext<Store | null>(null);

const next: Record<OrderStatus, OrderStatus> = {
  new: "preparing",
  preparing: "ready",
  ready: "done",
  done: "done",
};

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function fromApi(data: api.GetCafeOutput, ticket: Record<string, number>): CafeState {
  return {
    cafeName: data.settings.cafeName,
    currency: data.settings.currency,
    shopOpen: data.settings.shopOpen,
    gcashNumber: data.settings.gcashNumber,
    gcashName: data.settings.gcashName,
    targetFoodCost: data.settings.targetFoodCost,
    examples: data.settings.examples,
    // A value a newer backend added that this version doesn't know falls back to the plainest one it does.
    ingredients: data.ingredients.map((i) => ({
      ...i,
      unit: i.unit === "__unknown__" ? "pc" : i.unit,
    })),
    items: data.items.map((m) => ({
      ...m,
      category: m.category === "__unknown__" ? "Pastry" : m.category,
    })),
    sales: data.sales.map(toSale),
    ticket,
    nextNumber: 0,
  };
}

function toSale(s: api.GetCafeOutput["sales"][number]): Sale {
  return {
    ...s,
    at: Date.parse(s.at),
    payment: s.payment === "__unknown__" ? "Card" : s.payment,
    source: s.source === "__unknown__" ? "counter" : s.source,
    status: s.status === "__unknown__" ? "done" : s.status,
  };
}

const emptyCafe = (ticket: Record<string, number>): CafeState => ({
  cafeName: "",
  currency: "₱",
  ingredients: [],
  items: [],
  sales: [],
  ticket,
  shopOpen: true,
  targetFoodCost: 0.3,
  nextNumber: 0,
  examples: false,
});

export function CafeProvider({ children }: { children: ReactNode }) {
  const session = useLovableSession();
  const toast = useToast();
  const [trying, setTrying] = useState<boolean | null>(null);
  const [local, setLocal] = useState<CafeState>(() => seedState());
  const [shared, setShared] = useState<CafeState | null>(null);
  const [failed, setFailed] = useState(false);
  const localLoaded = useRef(false);

  const mode: Mode =
    session.status === "signedIn"
      ? "shared"
      : session.status === "loading" || trying === null
        ? "loading"
        : trying
          ? "trying"
          : "signedOut";
  const remote = mode === "shared";
  const state = remote ? (shared ?? emptyCafe(local.ticket)) : local;
  const latest = useRef(state);
  latest.current = state;

  // What this phone saved: the examples, and whether the person chose to try them.
  useEffect(() => {
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(TRY_KEY)])
      .then(([raw, tried]) => {
        if (raw) setLocal(JSON.parse(raw) as CafeState);
        setTrying(tried === "1");
      })
      .catch(() => setTrying(false))
      .finally(() => {
        localLoaded.current = true;
      });
  }, []);

  // Saved at once: an order being rung up must survive the app closing a moment later.
  useEffect(() => {
    if (localLoaded.current) AsyncStorage.setItem(KEY, JSON.stringify(local)).catch(() => {});
  }, [local]);
  useEffect(() => {
    if (shared) AsyncStorage.setItem(TICKET_KEY, JSON.stringify(shared.ticket)).catch(() => {});
  }, [shared?.ticket]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => {
    api
      .getCafe()
      .then(async (data) => {
        const saved = await AsyncStorage.getItem(TICKET_KEY).catch(() => null);
        setFailed(false);
        setShared((cur) =>
          fromApi(
            data,
            cur?.ticket ?? (saved ? (JSON.parse(saved) as Record<string, number>) : {}),
          ),
        );
      })
      .catch(() => setFailed(true));
  }, []);

  // Read the shared cafe on sign-in, whenever the app comes back to the front, and every half minute for new website orders.
  useEffect(() => {
    if (!remote) {
      setShared(null);
      return;
    }
    reload();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") reload();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") reload();
    }, 30000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [remote, reload]);

  const update = useCallback(
    (fn: (s: CafeState) => CafeState) => {
      localLoaded.current = true;
      if (remote) setShared((s) => (s ? fn(s) : s));
      else setLocal(fn);
    },
    [remote],
  );

  // Sends a change to the shared cafe; if it does not arrive, says so and shows what is really saved.
  const push = useCallback(
    (call: () => Promise<unknown>) => {
      if (!remote) return;
      call().catch(() => {
        toast.show({
          message: "Couldn't save that. Check your connection.",
          symbol: "exclamationmark.triangle",
        });
        reload();
      });
    },
    [remote, reload, toast],
  );

  const store = useMemo<Store>(
    () => ({
      state,
      mode,
      loading: remote && !shared && !failed,
      failed: remote && !shared && failed,
      reload,
      tryExamples: () => {
        setTrying(true);
        AsyncStorage.setItem(TRY_KEY, "1").catch(() => {});
      },
      leaveExamples: () => {
        setTrying(false);
        AsyncStorage.setItem(TRY_KEY, "0").catch(() => {});
      },
      addToTicket: (itemId, by = 1) =>
        update((s) => {
          const qty = Math.max(0, (s.ticket[itemId] ?? 0) + by);
          const ticket = { ...s.ticket };
          if (qty === 0) delete ticket[itemId];
          else ticket[itemId] = qty;
          return { ...s, ticket };
        }),
      clearTicket: () => update((s) => ({ ...s, ticket: {} })),
      charge: async (payment) => {
        const s = latest.current;
        const lines = ticketLines(s.ticket, s.items);
        if (lines.length === 0) return undefined;
        // A payment is never assumed: the shared cafe confirms the sale before the receipt shows.
        const sale: Sale = remote
          ? toSale(
              await api.createSale({
                lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
                payment,
              }),
            )
          : {
              id: `s${s.nextNumber}`,
              number: s.nextNumber,
              at: Date.now(),
              lines,
              total: linesTotal(lines),
              payment,
              source: "counter",
              status: "done",
            };
        update((cur) => ({
          ...cur,
          sales: [...cur.sales, sale],
          ticket: {},
          nextNumber: cur.nextNumber + 1,
          ingredients: stockAfterSale(cur.ingredients, cur.items, sale.lines),
        }));
        return sale;
      },
      advanceOrder: (id) => {
        const sale = latest.current.sales.find((x) => x.id === id);
        if (!sale) return;
        const status = next[sale.status];
        update((s) => ({ ...s, sales: s.sales.map((x) => (x.id === id ? { ...x, status } : x)) }));
        push(() => api.setOrderStatus({ id, status }));
      },
      saveItem: (item) => {
        update((s) => ({ ...s, items: upsert(s.items, item) }));
        push(() => api.saveMenuItem(item));
      },
      removeItem: (id) => {
        update((s) => {
          const ticket = { ...s.ticket };
          delete ticket[id];
          return { ...s, items: s.items.filter((i) => i.id !== id), ticket };
        });
        push(() => api.deleteMenuItem({ id }));
      },
      saveIngredient: (ing) => {
        update((s) => ({ ...s, ingredients: upsert(s.ingredients, ing) }));
        push(() => api.saveIngredient(ing));
      },
      removeIngredient: (id) => {
        update((s) => ({
          ...s,
          ingredients: s.ingredients.filter((i) => i.id !== id),
          items: s.items.map((i) => ({
            ...i,
            recipe: i.recipe.filter((r) => r.ingredientId !== id),
          })),
        }));
        push(() => api.deleteIngredient({ id }));
      },
      restock: (id, packs) => {
        const ing = latest.current.ingredients.find((i) => i.id === id);
        if (!ing) return;
        const updated = { ...ing, stock: Math.max(0, ing.stock + packs * ing.packSize) };
        update((s) => ({ ...s, ingredients: upsert(s.ingredients, updated) }));
        push(() => api.saveIngredient(updated));
      },
      set: (patch) => {
        update((s) => ({ ...s, ...patch }));
        push(() =>
          api.updateCafeSettings({
            ...(patch.shopOpen !== undefined ? { shopOpen: patch.shopOpen } : null),
            ...(patch.targetFoodCost !== undefined
              ? { targetFoodCost: patch.targetFoodCost }
              : null),
            ...("gcashNumber" in patch ? { gcashNumber: patch.gcashNumber ?? null } : null),
            ...("gcashName" in patch ? { gcashName: patch.gcashName ?? null } : null),
          }),
        );
      },
      restore: (prev) => {
        const cur = latest.current;
        update(() => prev);
        // Undo in the shared cafe: put back each thing that differs, ingredients before the recipes that use them.
        push(async () => {
          for (const ing of prev.ingredients)
            if (
              !same(
                ing,
                cur.ingredients.find((i) => i.id === ing.id),
              )
            )
              await api.saveIngredient(ing);
          for (const item of prev.items)
            if (
              !same(
                item,
                cur.items.find((i) => i.id === item.id),
              )
            )
              await api.saveMenuItem(item);
          for (const item of cur.items)
            if (!prev.items.some((i) => i.id === item.id))
              await api.deleteMenuItem({ id: item.id });
          for (const ing of cur.ingredients)
            if (!prev.ingredients.some((i) => i.id === ing.id))
              await api.deleteIngredient({ id: ing.id });
          for (const sale of prev.sales) {
            const now = cur.sales.find((s) => s.id === sale.id);
            if (now && now.status !== sale.status)
              await api.setOrderStatus({ id: sale.id, status: sale.status });
          }
          if (prev.shopOpen !== cur.shopOpen || prev.targetFoodCost !== cur.targetFoodCost) {
            await api.updateCafeSettings({
              shopOpen: prev.shopOpen,
              targetFoodCost: prev.targetFoodCost,
            });
          }
        });
      },
      clearExamples: () => {
        update((s) => ({
          ...s,
          ingredients: [],
          items: [],
          sales: [],
          ticket: {},
          examples: false,
          nextNumber: 1,
        }));
        push(() => api.clearExamples());
      },
    }),
    [state, mode, remote, shared, failed, reload, update, push],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useCafe(): Store {
  const store = useContext(Ctx);
  if (!store) throw new Error("useCafe needs CafeProvider");
  return store;
}
