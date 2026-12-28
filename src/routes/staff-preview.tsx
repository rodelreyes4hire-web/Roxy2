import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BarChart3,
  Calculator,
  Coffee,
  ExternalLink,
  Gift,
  LayoutDashboard,
  Package,
  Paintbrush,
  Settings,
  ShoppingBag,
  Store,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  PreviewExpensesView,
  PreviewInventoryView,
  PreviewMenuCostingView,
} from "@/components/staff-preview/CatalogAndFinanceViews";
import {
  PreviewDashboardView,
  PreviewOrdersKanbanView,
  PreviewPosView,
  PreviewSalesView,
} from "@/components/staff-preview/OperationsViews";
import {
  INITIAL_EXPENSES,
  INITIAL_INVENTORY,
  INITIAL_LOYALTY_AUDITS,
  INITIAL_MEMBERS,
  INITIAL_MOVEMENTS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  type PreviewExpense,
  type PreviewInventoryItem,
  type PreviewLoyaltyAudit,
  type PreviewLoyaltyMember,
  type PreviewOrder,
  type PreviewOrderStage,
  type PreviewProduct,
  type PreviewSection,
  type PreviewStockMovement,
} from "@/components/staff-preview/preview-data";
import {
  PreviewRewardsView,
  PreviewSettingsView,
  PreviewWebsiteCustomizerView,
} from "@/components/staff-preview/StoreAndAdminViews";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/staff-preview")({
  head: () => ({
    meta: [{ title: "Staff Console Preview — Roxpresso" }, { name: "robots", content: "noindex" }],
  }),
  component: StaffPreviewPage,
});

const NAV_TABS: Array<{
  id: PreviewSection;
  label: string;
  shortLabel: string;
  icon: typeof Store;
}> = [
  { id: "dashboard", label: "Dashboard", shortLabel: "Dashboard", icon: LayoutDashboard },
  { id: "pos", label: "POS / Till", shortLabel: "POS / Till", icon: Store },
  { id: "orders", label: "Orders", shortLabel: "Orders", icon: ShoppingBag },
  { id: "sales", label: "Sales & Reports", shortLabel: "Sales", icon: BarChart3 },
  { id: "menu", label: "Menu Management", shortLabel: "Menu", icon: Coffee },
  { id: "inventory", label: "Inventory / Stock", shortLabel: "Inventory", icon: Package },
  { id: "expenses", label: "Costs & Expenses", shortLabel: "Costs", icon: Calculator },
  { id: "rewards", label: "Rewards / Loyalty", shortLabel: "Rewards", icon: Gift },
  { id: "customizer", label: "Website Customizer", shortLabel: "Customizer", icon: Paintbrush },
  { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
];

const SECTION_META: Record<PreviewSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: "Executive Analytics Dashboard",
    subtitle: "Sales velocity, net profit margin, top sellers, and low-stock alerts",
  },
  orders: {
    title: "Live Order Queue & Fulfillment",
    subtitle: "4-stage barista kanban board across Online and Counter POS tickets",
  },
  pos: {
    title: "POS / Counter Till Register",
    subtitle: "Touch-first order entry with drink specs, quick discounts, and instant change",
  },
  menu: {
    title: "Menu Management & Recipe Costing",
    subtitle: "Selling prices, live recipe cost breakdown, and profit margin health",
  },
  inventory: {
    title: "Inventory & Stock Control",
    subtitle: "Ingredient levels, supplier reorder thresholds, and stock movement log",
  },
  expenses: {
    title: "Costs & Operating Expenses",
    subtitle: "Monthly profit-and-loss summary with categorized expense tracking",
  },
  sales: {
    title: "Sales & Transaction Reports",
    subtitle: "Searchable order ledger across payment channels with one-click CSV export",
  },
  rewards: {
    title: "Rewards & Loyalty Directory",
    subtitle: "Customer stamp cards, QR scan pass preview, and earn/redeem audit trail",
  },
  customizer: {
    title: "Visual Website Customizer",
    subtitle: "Live storefront builder for brand wordmark, hero banner, promos, and copy",
  },
  settings: {
    title: "Workspace Settings & Staff Roles",
    subtitle: "Store profile, GCash merchant info, tax settings, and role-based access control",
  },
};

function StaffPreviewPage() {
  const [section, setSection] = useState<PreviewSection>("dashboard");
  const [onlineOpen, setOnlineOpen] = useState(true);
  const [heroTagline, setHeroTagline] = useState(
    "Order ahead and pick up at the counter when it's ready.",
  );
  const [pickupPrepMins, setPickupPrepMins] = useState(10);
  const [receiptFooterMessage, setReceiptFooterMessage] = useState(
    "Thank you for brewing your day with Roxpresso!",
  );
  const [products, setProducts] = useState<PreviewProduct[]>(INITIAL_PRODUCTS);
  const [orders, setOrders] = useState<PreviewOrder[]>(INITIAL_ORDERS);
  const [inventory, setInventory] = useState<PreviewInventoryItem[]>(INITIAL_INVENTORY);
  const [movements, setMovements] = useState<PreviewStockMovement[]>(INITIAL_MOVEMENTS);
  const [expenses, setExpenses] = useState<PreviewExpense[]>(INITIAL_EXPENSES);
  const [members, setMembers] = useState<PreviewLoyaltyMember[]>(INITIAL_MEMBERS);
  const [audits, setAudits] = useState<PreviewLoyaltyAudit[]>(INITIAL_LOYALTY_AUDITS);

  const pendingCount = orders.filter((o) => o.stage === "pending").length;
  const lowStockCount = inventory.filter((i) => i.stock <= i.minThreshold).length;
  const currentMeta = SECTION_META[section];

  function handleMoveOrderStage(orderId: string, next: PreviewOrderStage) {
    setOrders((cur) => cur.map((o) => (o.id === orderId ? { ...o, stage: next } : o)));
  }

  function handleCompletePosOrder(order: PreviewOrder) {
    setOrders((cur) => [order, ...cur]);
  }

  function handleToggleProductAvailable(id: string, available: boolean) {
    setProducts((cur) => cur.map((p) => (p.id === id ? { ...p, available } : p)));
    toast.success(available ? "Marked available online & POS" : "Marked unavailable");
  }

  function handleAddProduct(product: PreviewProduct) {
    setProducts((cur) => [product, ...cur]);
  }

  function handleAdjustStock(itemId: string, delta: number, reason: string) {
    const target = inventory.find((i) => i.id === itemId);
    if (!target) return;
    setInventory((cur) =>
      cur.map((i) => (i.id === itemId ? { ...i, stock: Math.max(0, i.stock + delta) } : i)),
    );
    const nowTime = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setMovements((cur) => [
      {
        id: `mv-${Date.now()}`,
        ingredientName: target.name,
        deltaLabel: `${delta > 0 ? "+" : ""}${delta.toLocaleString("en-PH")} ${target.unit}`,
        reason,
        staff: "Rodel Reyes",
        at: `Dec 24 · ${nowTime}`,
      },
      ...cur,
    ]);
  }

  function handleAddExpense(exp: PreviewExpense) {
    setExpenses((cur) => [exp, ...cur]);
  }

  function handleUpdateProductPricing(
    productId: string,
    sellingPrice: number,
    packagingCost: number,
  ) {
    setProducts((cur) =>
      cur.map((p) => {
        if (p.id !== productId) return p;
        const hasPkg = p.recipe.some((r) => r.isPackaging);
        const nextRecipe = hasPkg
          ? p.recipe.map((r) => (r.isPackaging ? { ...r, qty: 1, unitCost: packagingCost } : r))
          : [
              ...p.recipe,
              {
                ingredientId: `pkg-${productId}`,
                name: "Cup / Bottle + Packaging",
                qty: 1,
                unit: "pcs",
                unitCost: packagingCost,
                isPackaging: true,
              },
            ];
        return { ...p, price: sellingPrice, recipe: nextRecipe };
      }),
    );
  }

  function handleRestoreSampleData() {
    setProducts(INITIAL_PRODUCTS);
    setOrders(INITIAL_ORDERS);
    setInventory(INITIAL_INVENTORY);
    setMovements(INITIAL_MOVEMENTS);
    setExpenses(INITIAL_EXPENSES);
    setMembers(INITIAL_MEMBERS);
    setAudits(INITIAL_LOYALTY_AUDITS);
    setOnlineOpen(true);
    setHeroTagline("Order ahead and pick up at the counter when it's ready.");
    setPickupPrepMins(10);
    setReceiptFooterMessage("Thank you for brewing your day with Roxpresso!");
  }

  function handleAddStamp(memberId: string) {
    const target = members.find((m) => m.id === memberId);
    if (!target) return;
    setMembers((cur) =>
      cur.map((m) =>
        m.id === memberId ? { ...m, stamps: m.stamps + 1, visits: m.visits + 1 } : m,
      ),
    );
    const nowTime = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setAudits((cur) => [
      {
        id: `la-${Date.now()}`,
        memberName: target.name,
        phone: target.phone,
        action: "+1 stamp · Manual staff credit",
        staff: "Rodel Reyes",
        at: `Dec 24 · ${nowTime}`,
      },
      ...cur,
    ]);
    toast.success(`Added +1 stamp for ${target.name}`);
  }

  function handleRedeemReward(memberId: string) {
    const target = members.find((m) => m.id === memberId);
    if (!target || target.stamps < target.stampsGoal) return;
    setMembers((cur) =>
      cur.map((m) =>
        m.id === memberId
          ? { ...m, stamps: Math.max(0, m.stamps - m.stampsGoal), redeemed: m.redeemed + 1 }
          : m,
      ),
    );
    const nowTime = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setAudits((cur) => [
      {
        id: `la-${Date.now()}`,
        memberName: target.name,
        phone: target.phone,
        action: "Redeemed Free Drink (Counter verified)",
        staff: "Rodel Reyes",
        at: `Dec 24 · ${nowTime}`,
      },
      ...cur,
    ]);
    toast.success(`Redeemed 1 free drink for ${target.name}`);
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24 text-[#0B1B3B] md:pb-12">
      {/* Clean Top Horizontal Navigation Bar Style with All Tabs */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#0057FF] text-xs font-extrabold text-[#FFD400]">
              R
            </span>
            <span className="text-lg font-extrabold tracking-tight text-[#0B1B3B]">ROXPRESSO</span>
            <span className="hidden text-xs font-semibold text-[#64748B] sm:inline">
              · Coffee Operations
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <label className="hidden items-center gap-2 text-xs font-semibold text-[#0B1B3B] md:flex">
              <span className="whitespace-nowrap">Online orders</span>
              <Switch checked={onlineOpen} onCheckedChange={setOnlineOpen} />
            </label>

            <button
              type="button"
              onClick={() => setSection("pos")}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0057FF] px-3.5 text-xs font-bold text-white whitespace-nowrap hover:opacity-95"
            >
              <Store className="size-3.5" />
              <span>Open POS Till</span>
            </button>

            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap hover:bg-[#F8FAFC]"
            >
              <span className="hidden sm:inline">Website / Online Store</span>
              <span className="sm:hidden">Website</span>
              <ExternalLink className="size-3.5" />
            </Link>
          </div>
        </div>

        {/* Full Horizontal Tab Strip (All Sidebar Tabs Included) */}
        <div className="border-t border-[#E2E8F0] bg-white">
          <nav
            className="mx-auto flex max-w-7xl items-stretch gap-1 overflow-x-auto px-3 sm:px-6"
            aria-label="Staff navigation"
          >
            {NAV_TABS.map((t) => {
              const Icon = t.icon;
              const active = section === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSection(t.id)}
                  className={`relative inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                    active
                      ? "border-[#0057FF] text-[#0057FF]"
                      : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{t.label}</span>
                  {t.id === "orders" && pendingCount > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0057FF] px-1.5 font-mono text-[11px] font-bold tabular-nums text-white">
                      {pendingCount}
                    </span>
                  ) : null}
                  {t.id === "inventory" && lowStockCount > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FFD400] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[#0B1B3B]">
                      {lowStockCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
            <Link
              to="/"
              className="inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 text-xs font-semibold text-[#64748B] whitespace-nowrap transition-colors hover:text-[#0057FF] sm:text-sm"
            >
              <ExternalLink className="size-4 shrink-0" />
              <span>Online Store</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Subtle Preview Notice Strip */}
      <div className="border-b border-[#E2E8F0] bg-[#0057FF]/[0.04]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6">
          <p className="font-medium text-[#0B1B3B]">
            <strong className="font-bold text-[#0057FF]">Design Preview</strong> · Keeping your top
            navigation bar style · Interactive sample data (live data untouched)
          </p>
          <Link to="/staff" className="font-bold text-[#0057FF] hover:underline">
            Back to Live Staff Console →
          </Link>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0B1B3B]">
            {currentMeta.title}
          </h1>
          <p className="mt-0.5 text-sm text-[#64748B]">{currentMeta.subtitle}</p>
        </div>

        {section === "dashboard" ? (
          <PreviewDashboardView
            orders={orders}
            products={products}
            inventory={inventory}
            expenses={expenses}
            onNavigate={(target) => setSection(target)}
          />
        ) : section === "orders" ? (
          <PreviewOrdersKanbanView
            orders={orders}
            receiptFooterMessage={receiptFooterMessage}
            pickupPrepMins={pickupPrepMins}
            onMoveStage={handleMoveOrderStage}
          />
        ) : section === "pos" ? (
          <PreviewPosView
            products={products}
            members={members}
            receiptFooterMessage={receiptFooterMessage}
            pickupPrepMins={pickupPrepMins}
            onCompleteOrder={handleCompletePosOrder}
          />
        ) : section === "menu" ? (
          <PreviewMenuCostingView
            products={products}
            onToggleAvailable={handleToggleProductAvailable}
            onAddProduct={handleAddProduct}
          />
        ) : section === "inventory" ? (
          <PreviewInventoryView
            inventory={inventory}
            movements={movements}
            onAdjustStock={handleAdjustStock}
          />
        ) : section === "expenses" ? (
          <PreviewExpensesView
            products={products}
            expenses={expenses}
            onAddExpense={handleAddExpense}
            onUpdateProductPricing={handleUpdateProductPricing}
          />
        ) : section === "sales" ? (
          <PreviewSalesView
            orders={orders}
            receiptFooterMessage={receiptFooterMessage}
            pickupPrepMins={pickupPrepMins}
          />
        ) : section === "rewards" ? (
          <PreviewRewardsView
            members={members}
            audits={audits}
            onAddStamp={handleAddStamp}
            onRedeem={handleRedeemReward}
          />
        ) : section === "customizer" ? (
          <PreviewWebsiteCustomizerView products={products} />
        ) : (
          <PreviewSettingsView
            onlineOpen={onlineOpen}
            onToggleOnline={setOnlineOpen}
            heroTagline={heroTagline}
            onChangeHeroTagline={setHeroTagline}
            pickupPrepMins={pickupPrepMins}
            onChangePickupPrepMins={setPickupPrepMins}
            receiptFooterMessage={receiptFooterMessage}
            onChangeReceiptFooterMessage={setReceiptFooterMessage}
            onRestoreSampleData={handleRestoreSampleData}
          />
        )}
      </main>

      {/* Scrollable Mobile Workspace Bar (Includes All Sidebar Tabs) */}
      <nav
        aria-label="Mobile staff navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-1 overflow-x-auto border-t border-[#E2E8F0] bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur md:hidden"
      >
        {NAV_TABS.map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`relative flex min-w-[68px] shrink-0 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                active ? "bg-[#0057FF] text-white" : "text-[#64748B]"
              }`}
            >
              <Icon className="size-4" />
              <span>{t.shortLabel}</span>
              {t.id === "orders" && pendingCount > 0 ? (
                <span className="absolute right-1.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FFD400] px-1 font-mono text-[9px] font-bold text-[#0B1B3B]">
                  {pendingCount}
                </span>
              ) : null}
              {t.id === "inventory" && lowStockCount > 0 ? (
                <span className="absolute right-1.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FFD400] px-1 font-mono text-[9px] font-bold text-[#0B1B3B]">
                  {lowStockCount}
                </span>
              ) : null}
            </button>
          );
        })}
        <Link
          to="/"
          className="flex min-w-[68px] shrink-0 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-[#64748B] whitespace-nowrap"
        >
          <ExternalLink className="size-4" />
          <span>Website</span>
        </Link>
      </nav>
    </div>
  );
}
