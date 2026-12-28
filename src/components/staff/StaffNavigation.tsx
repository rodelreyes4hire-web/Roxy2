import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  Coffee,
  ExternalLink,
  Gift,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  MoreHorizontal,
  Package,
  Paintbrush,
  PanelBottom,
  PanelLeft,
  PanelTop,
  Settings,
  ShoppingBag,
  Store,
  TicketPercent,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { PosStaffRole } from "@/lib/shop";

export type StaffTab =
  | "dashboard"
  | "till"
  | "orders"
  | "sales"
  | "analytics"
  | "menu"
  | "recipes"
  | "inventory"
  | "costs"
  | "promotions"
  | "rewards"
  | "customizer"
  | "settings";

export type NavLayoutMode = "drawer" | "bottom" | "top";

export const NAV_LAYOUT_STORAGE_KEY = "roxpresso_staff_nav_layout_v1";

export function isNavLayoutMode(value: unknown): value is NavLayoutMode {
  return value === "drawer" || value === "bottom" || value === "top";
}

export function loadNavLayoutMode(): NavLayoutMode {
  if (typeof window === "undefined") return "drawer";
  try {
    const raw = window.localStorage.getItem(NAV_LAYOUT_STORAGE_KEY);
    if (isNavLayoutMode(raw)) return raw;
  } catch {
    // Ignore storage restrictions
  }
  return "drawer";
}

export function saveNavLayoutMode(mode: NavLayoutMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, mode);
  } catch {
    // Ignore storage restrictions
  }
}

export interface StaffNavItem {
  id: StaffTab | "online-store";
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  externalRoute?: "/";
}

export interface StaffNavSection {
  id: string;
  label: string;
  items: StaffNavItem[];
}

export const STAFF_NAV_SECTIONS: StaffNavSection[] = [
  {
    id: "operations",
    label: "Operations",
    items: [
      { id: "dashboard", label: "Dashboard", shortLabel: "Dashboard", icon: LayoutDashboard },
      { id: "till", label: "POS / Till", shortLabel: "POS / Till", icon: Store },
      { id: "orders", label: "Orders", shortLabel: "Orders", icon: ShoppingBag },
    ],
  },
  {
    id: "catalog",
    label: "Catalog & Stock",
    items: [
      { id: "menu", label: "Menu Management", shortLabel: "Menu", icon: Coffee },
      { id: "recipes", label: "Recipes", shortLabel: "Recipes", icon: BookOpen },
      { id: "inventory", label: "Inventory / Stock", shortLabel: "Inventory", icon: Package },
      { id: "promotions", label: "Promotions", shortLabel: "Promos", icon: TicketPercent },
      { id: "rewards", label: "Rewards / Loyalty", shortLabel: "Rewards", icon: Gift },
    ],
  },
  {
    id: "analytics",
    label: "Analytics & Finance",
    items: [
      { id: "sales", label: "Sales & Reports", shortLabel: "Reports", icon: BarChart3 },
      { id: "analytics", label: "Web Analytics", shortLabel: "Analytics", icon: Globe },
      { id: "costs", label: "Costs & Expenses", shortLabel: "Costs", icon: Calculator },
    ],
  },
  {
    id: "store",
    label: "Store & System",
    items: [
      { id: "customizer", label: "Website Customizer", shortLabel: "Customizer", icon: Paintbrush },
      { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
      {
        id: "online-store",
        label: "Online Store",
        shortLabel: "Online Store",
        icon: ExternalLink,
        externalRoute: "/",
      },
    ],
  },
];

export interface NavLayoutOption {
  id: NavLayoutMode;
  label: string;
  description: string;
  icon: LucideIcon;
  isDefault?: boolean;
}

export const NAV_LAYOUT_OPTIONS: NavLayoutOption[] = [
  {
    id: "drawer",
    label: "Hamburger Drawer",
    description: "Clean single-row header with a slide-over grouped menu on the left.",
    icon: PanelLeft,
    isDefault: true,
  },
  {
    id: "bottom",
    label: "Bottom Tab Bar",
    description: "Fixed thumb-friendly bottom bar with 4 pinned views and a More sheet.",
    icon: PanelBottom,
  },
  {
    id: "top",
    label: "Grouped Top Bar",
    description: "Compact top bar below the header with Catalog, Analytics, and Manage dropdowns.",
    icon: PanelTop,
  },
];

export const CASHIER_ALLOWED_TABS: ReadonlySet<StaffTab> = new Set(["till", "orders"]);

export function isTabAllowedForRole(tab: StaffTab, role: PosStaffRole): boolean {
  if (role === "owner") return true;
  return CASHIER_ALLOWED_TABS.has(tab);
}

function isNavItemAllowedForRole(item: StaffNavItem, role: PosStaffRole): boolean {
  if (role === "owner") return true;
  if (item.externalRoute) return true;
  return CASHIER_ALLOWED_TABS.has(item.id as StaffTab);
}

function itemBadge(
  itemId: StaffNavItem["id"],
  waitingOnline: number,
  lowStockCount: number,
): { count: number; tone: "blue" | "amber"; label: string } | null {
  if (itemId === "orders" && waitingOnline > 0) {
    return { count: waitingOnline, tone: "blue", label: `${waitingOnline} waiting orders` };
  }
  if (itemId === "inventory" && lowStockCount > 0) {
    return { count: lowStockCount, tone: "amber", label: `${lowStockCount} low stock alerts` };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Quick Layout Switcher (Top-Right Header Popover)                          */
/* -------------------------------------------------------------------------- */

interface NavLayoutQuickSwitcherProps {
  mode: NavLayoutMode;
  onChange: (mode: NavLayoutMode) => void;
}

export function NavLayoutQuickSwitcher({ mode, onChange }: NavLayoutQuickSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Switch navigation layout"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch navigation layout"
        className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
          open
            ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
            : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
        }`}
      >
        <LayoutGrid className="size-4" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Navigation layout options"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-lg"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold text-[#64748B]">
            Navigation Layout
          </p>
          {NAV_LAYOUT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                  active
                    ? "bg-[#EFF6FF] font-semibold text-[#0057FF]"
                    : "font-medium text-[#0B1B3B] hover:bg-[#F8FAFC]"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                {active ? <Check className="size-3.5 shrink-0 text-[#0057FF]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Option 1: Hamburger Drawer (Default)                                      */
/* -------------------------------------------------------------------------- */

interface StaffHamburgerTriggerProps {
  open: boolean;
  lowStockCount: number;
  waitingOnline: number;
  onClick: () => void;
}

export function StaffHamburgerTrigger({
  open,
  lowStockCount,
  waitingOnline,
  onClick,
}: StaffHamburgerTriggerProps) {
  const hasStockAlert = lowStockCount > 0;
  const hasOrderAlert = waitingOnline > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={open ? "Close navigation menu" : "Open navigation menu"}
      aria-expanded={open}
      aria-controls="staff-hamburger-drawer"
      className={`relative inline-flex size-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
        open
          ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
          : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
      }`}
    >
      <Menu className="size-5" />
      {hasStockAlert ? (
        <span
          aria-label={`${lowStockCount} inventory alerts`}
          className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[#FFD400] ring-2 ring-white"
        />
      ) : hasOrderAlert ? (
        <span
          aria-label={`${waitingOnline} waiting orders`}
          className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[#0057FF] ring-2 ring-white"
        />
      ) : null}
    </button>
  );
}

interface StaffHamburgerDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: StaffTab;
  onSelectTab: (tab: StaffTab) => void;
  cafeName: string;
  logoDataUrl?: string | null;
  waitingOnline: number;
  lowStockCount: number;
  role?: PosStaffRole;
}

export function StaffHamburgerDrawer({
  open,
  onClose,
  activeTab,
  onSelectTab,
  cafeName,
  logoDataUrl,
  waitingOnline,
  lowStockCount,
  role = "owner",
}: StaffHamburgerDrawerProps) {
  const visibleSections = STAFF_NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => isNavItemAllowedForRole(item, role)),
  })).filter((section) => section.items.length > 0);
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
      }`}
      aria-hidden={!open}
    >
      {/* Dimmed backdrop */}
      <div
        onClick={onClose}
        data-testid="drawer-backdrop"
        className="absolute inset-0 bg-[#0B1B3B]/45 backdrop-blur-[1px]"
      />

      {/* Slide-over panel */}
      <aside
        id="staff-hamburger-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Coffee Operations navigation"
        className={`relative flex h-full w-[290px] max-w-[85vw] flex-col border-r border-[#E2E8F0] bg-white shadow-2xl transition-transform duration-200 ease-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E2E8F0] px-4">
          <div className="flex min-w-0 items-center gap-2">
            {logoDataUrl ? (
              <img
                src={logoDataUrl}
                alt={`${cafeName} logo`}
                className="h-7 w-auto max-w-[115px] shrink-0 object-contain"
              />
            ) : (
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#0057FF] text-xs font-extrabold text-[#FFD400]">
                {cafeName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              {!logoDataUrl ? (
                <p className="font-display truncate text-sm font-extrabold text-[#0B1B3B]">
                  {cafeName}
                </p>
              ) : null}
              <p className="truncate text-[11px] font-semibold text-[#64748B]">Coffee Operations</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation drawer"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1B3B]"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Staff navigation">
          <div className="space-y-5">
            {visibleSections.map((section) => (
              <div key={section.id} className="space-y-1">
                <p className="px-3 pb-1 text-xs font-semibold text-[#64748B]">{section.label}</p>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const badge = itemBadge(
                    item.id,
                    waitingOnline,
                    role === "owner" ? lowStockCount : 0,
                  );
                  if (item.externalRoute) {
                    return (
                      <Link
                        key={item.id}
                        to={item.externalRoute}
                        onClick={onClose}
                        className="flex h-10 items-center justify-between gap-2.5 rounded-lg px-3 text-sm font-medium text-[#334155] transition-colors hover:bg-[#F1F5F9] hover:text-[#0057FF]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="size-4 shrink-0 text-[#64748B]" />
                          <span className="truncate">{item.label}</span>
                        </span>
                      </Link>
                    );
                  }
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id as StaffTab);
                        onClose();
                      }}
                      aria-current={active ? "page" : undefined}
                      className={`flex h-10 w-full items-center justify-between gap-2.5 rounded-lg px-3 text-left text-sm transition-colors ${
                        active
                          ? "bg-[#0057FF] font-semibold text-white"
                          : "font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0B1B3B]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`size-4 shrink-0 ${active ? "text-white" : "text-[#64748B]"}`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {badge ? (
                        <span
                          aria-label={badge.label}
                          className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums ${
                            badge.tone === "amber"
                              ? "bg-[#FFD400] text-[#0B1B3B]"
                              : active
                                ? "bg-white text-[#0057FF]"
                                : "bg-[#0057FF] text-white"
                          }`}
                        >
                          {badge.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Option 2: Bottom Tab Bar + "More" Slide-Up Sheet                          */
/* -------------------------------------------------------------------------- */

const BOTTOM_PINNED_TABS: Array<{ id: StaffTab; label: string; icon: LucideIcon }> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "orders", label: "Orders", icon: ShoppingBag },
  { id: "sales", label: "Reports", icon: BarChart3 },
  { id: "menu", label: "Menu", icon: Coffee },
];

const BOTTOM_PINNED_SET = new Set<StaffTab>(BOTTOM_PINNED_TABS.map((t) => t.id));

const BOTTOM_MORE_GROUPS: StaffNavSection[] = [
  {
    id: "more-ops-stock",
    label: "Operations & Stock",
    items: [
      { id: "till", label: "POS / Till", shortLabel: "POS / Till", icon: Store },
      { id: "recipes", label: "Recipes", shortLabel: "Recipes", icon: BookOpen },
      { id: "inventory", label: "Inventory / Stock", shortLabel: "Inventory", icon: Package },
      { id: "promotions", label: "Promotions", shortLabel: "Promos", icon: TicketPercent },
      { id: "rewards", label: "Rewards / Loyalty", shortLabel: "Rewards", icon: Gift },
    ],
  },
  {
    id: "more-analytics",
    label: "Analytics & Finance",
    items: [
      { id: "costs", label: "Costs & Expenses", shortLabel: "Costs", icon: Calculator },
      { id: "analytics", label: "Web Analytics", shortLabel: "Analytics", icon: Globe },
    ],
  },
  {
    id: "more-store",
    label: "Store & System",
    items: [
      { id: "customizer", label: "Website Customizer", shortLabel: "Customizer", icon: Paintbrush },
      { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
      {
        id: "online-store",
        label: "Online Store",
        shortLabel: "Online Store",
        icon: ExternalLink,
        externalRoute: "/",
      },
    ],
  },
];

interface StaffBottomTabBarProps {
  activeTab: StaffTab;
  onSelectTab: (tab: StaffTab) => void;
  waitingOnline: number;
  lowStockCount: number;
  role?: PosStaffRole;
}

export function StaffBottomTabBar({
  activeTab,
  onSelectTab,
  waitingOnline,
  lowStockCount,
  role = "owner",
}: StaffBottomTabBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreIsActive = !BOTTOM_PINNED_SET.has(activeTab);

  useEffect(() => {
    if (!moreOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  if (role === "cashier") {
    return (
      <nav
        aria-label="Bottom cashier navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-xl grid-cols-3 items-stretch px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5">
          <button
            type="button"
            onClick={() => onSelectTab("till")}
            aria-current={activeTab === "till" ? "page" : undefined}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors ${
              activeTab === "till"
                ? "bg-[#EFF6FF] text-[#0057FF]"
                : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
            }`}
          >
            <Store className="size-5" />
            <span>POS / Till</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab("orders")}
            aria-current={activeTab === "orders" ? "page" : undefined}
            className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors ${
              activeTab === "orders"
                ? "bg-[#EFF6FF] text-[#0057FF]"
                : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
            }`}
          >
            <span className="relative">
              <ShoppingBag className="size-5" />
              {waitingOnline > 0 ? (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0057FF] px-1 font-mono text-[10px] font-bold tabular-nums text-white">
                  {waitingOnline}
                </span>
              ) : null}
            </span>
            <span>Orders</span>
          </button>
          <Link
            to="/"
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
          >
            <ExternalLink className="size-5" />
            <span>Storefront</span>
          </Link>
        </div>
      </nav>
    );
  }

  return (
    <>
      {/* Slide-up "More" Sheet */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-200 ${
          moreOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!moreOpen}
      >
        <div
          onClick={() => setMoreOpen(false)}
          data-testid="more-sheet-backdrop"
          className="absolute inset-0 bg-[#0B1B3B]/45 backdrop-blur-[1px]"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-label="More navigation items"
          className={`fixed inset-x-0 bottom-0 mx-auto max-h-[82dvh] max-w-2xl overflow-y-auto rounded-t-2xl border-t border-[#E2E8F0] bg-white px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl transition-transform duration-200 ease-out ${
            moreOpen ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD5E1]" />
          <div className="mb-4 flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#0B1B3B]">More Operations</h2>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              aria-label="Close more menu"
              className="inline-flex size-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0B1B3B]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="space-y-5">
            {BOTTOM_MORE_GROUPS.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="px-1 text-xs font-semibold text-[#64748B]">{group.label}</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const badge = itemBadge(item.id, waitingOnline, lowStockCount);
                    if (item.externalRoute) {
                      return (
                        <Link
                          key={item.id}
                          to={item.externalRoute}
                          onClick={() => setMoreOpen(false)}
                          className="flex h-11 items-center justify-between gap-2.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-medium text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF]"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon className="size-4 shrink-0 text-[#64748B]" />
                            <span className="truncate">{item.label}</span>
                          </span>
                        </Link>
                      );
                    }
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id as StaffTab);
                          setMoreOpen(false);
                        }}
                        aria-current={active ? "page" : undefined}
                        className={`flex h-11 items-center justify-between gap-2.5 rounded-xl border px-3.5 text-left text-sm transition-colors ${
                          active
                            ? "border-[#0057FF] bg-[#0057FF] font-semibold text-white"
                            : "border-[#E2E8F0] bg-white font-medium text-[#0B1B3B] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`size-4 shrink-0 ${active ? "text-white" : "text-[#64748B]"}`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badge ? (
                          <span
                            aria-label={badge.label}
                            className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD400] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[#0B1B3B]"
                          >
                            {badge.count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Bottom staff navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5 items-stretch px-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5">
          {BOTTOM_PINNED_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            const showOrdersBadge = t.id === "orders" && waitingOnline > 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSelectTab(t.id);
                }}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#EFF6FF] text-[#0057FF]"
                    : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
                }`}
              >
                <span className="relative">
                  <Icon className="size-5" />
                  {showOrdersBadge ? (
                    <span
                      aria-label={`${waitingOnline} waiting orders`}
                      className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0057FF] px-1 font-mono text-[10px] font-bold tabular-nums text-white"
                    >
                      {waitingOnline}
                    </span>
                  ) : null}
                </span>
                <span>{t.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              moreIsActive || moreOpen
                ? "bg-[#EFF6FF] text-[#0057FF]"
                : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
            }`}
          >
            <span className="relative">
              <MoreHorizontal className="size-5" />
              {lowStockCount > 0 ? (
                <span
                  aria-label={`${lowStockCount} inventory alerts`}
                  className="absolute -right-1.5 -top-0.5 size-2.5 rounded-full bg-[#FFD400] ring-2 ring-white"
                />
              ) : null}
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Option 3: Grouped Top Bar with Dropdowns                                  */
/* -------------------------------------------------------------------------- */

interface TopDropdownGroup {
  id: "catalog" | "analytics" | "manage";
  label: string;
  items: StaffNavItem[];
}

const TOP_DROPDOWN_GROUPS: TopDropdownGroup[] = [
  {
    id: "catalog",
    label: "Catalog",
    items: [
      { id: "menu", label: "Menu Management", shortLabel: "Menu", icon: Coffee },
      { id: "recipes", label: "Recipes", shortLabel: "Recipes", icon: BookOpen },
      { id: "inventory", label: "Inventory / Stock", shortLabel: "Inventory", icon: Package },
      { id: "promotions", label: "Promotions", shortLabel: "Promos", icon: TicketPercent },
      { id: "rewards", label: "Rewards / Loyalty", shortLabel: "Rewards", icon: Gift },
    ],
  },
  {
    id: "analytics",
    label: "Analytics",
    items: [
      { id: "sales", label: "Sales & Reports", shortLabel: "Reports", icon: BarChart3 },
      { id: "analytics", label: "Web Analytics", shortLabel: "Analytics", icon: Globe },
      { id: "costs", label: "Costs & Expenses", shortLabel: "Costs", icon: Calculator },
    ],
  },
  {
    id: "manage",
    label: "Manage",
    items: [
      { id: "customizer", label: "Website Customizer", shortLabel: "Customizer", icon: Paintbrush },
      { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
      {
        id: "online-store",
        label: "Online Store",
        shortLabel: "Online Store",
        icon: ExternalLink,
        externalRoute: "/",
      },
    ],
  },
];

interface StaffGroupedTopBarProps {
  activeTab: StaffTab;
  onSelectTab: (tab: StaffTab) => void;
  waitingOnline: number;
  lowStockCount: number;
  role?: PosStaffRole;
}

export function StaffGroupedTopBar({
  activeTab,
  onSelectTab,
  waitingOnline,
  lowStockCount,
  role = "owner",
}: StaffGroupedTopBarProps) {
  const [openGroup, setOpenGroup] = useState<TopDropdownGroup["id"] | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openGroup) return;
    function onPointerDown(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenGroup(null);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openGroup]);

  if (role === "cashier") {
    return (
      <div className="border-t border-[#E2E8F0] bg-white">
        <nav
          ref={navRef}
          aria-label="Cashier navigation"
          className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-3 py-1 sm:px-6 sm:py-0"
        >
          <button
            type="button"
            onClick={() => onSelectTab("till")}
            aria-current={activeTab === "till" ? "page" : undefined}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
              activeTab === "till"
                ? "border-[#0057FF] text-[#0057FF]"
                : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
            }`}
          >
            <Store className="size-4 shrink-0" />
            <span>POS / Till</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab("orders")}
            aria-current={activeTab === "orders" ? "page" : undefined}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
              activeTab === "orders"
                ? "border-[#0057FF] text-[#0057FF]"
                : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
            }`}
          >
            <ShoppingBag className="size-4 shrink-0" />
            <span>Orders</span>
            {waitingOnline > 0 ? (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0057FF] px-1.5 font-mono text-[11px] font-bold tabular-nums text-white">
                {waitingOnline}
              </span>
            ) : null}
          </button>
        </nav>
      </div>
    );
  }

  return (
    <div className="border-t border-[#E2E8F0] bg-white">
      <nav
        ref={navRef}
        aria-label="Grouped staff navigation"
        className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-3 py-1 sm:px-6 sm:py-0"
      >
        {/* 1. Dashboard */}
        <button
          type="button"
          onClick={() => {
            setOpenGroup(null);
            onSelectTab("dashboard");
          }}
          aria-current={activeTab === "dashboard" ? "page" : undefined}
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
            activeTab === "dashboard"
              ? "border-[#0057FF] text-[#0057FF]"
              : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
          }`}
        >
          <LayoutDashboard className="size-4 shrink-0" />
          <span>Dashboard</span>
        </button>

        {/* 2. Orders */}
        <button
          type="button"
          onClick={() => {
            setOpenGroup(null);
            onSelectTab("orders");
          }}
          aria-current={activeTab === "orders" ? "page" : undefined}
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
            activeTab === "orders"
              ? "border-[#0057FF] text-[#0057FF]"
              : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
          }`}
        >
          <ShoppingBag className="size-4 shrink-0" />
          <span>Orders</span>
          {waitingOnline > 0 ? (
            <span
              aria-label={`${waitingOnline} waiting orders`}
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0057FF] px-1.5 font-mono text-[11px] font-bold tabular-nums text-white"
            >
              {waitingOnline}
            </span>
          ) : null}
        </button>

        {/* 3–5. Catalog ▾, Analytics ▾, Manage ▾ */}
        {TOP_DROPDOWN_GROUPS.map((group) => {
          const isOpen = openGroup === group.id;
          const groupHasActiveChild = group.items.some(
            (i) => !i.externalRoute && i.id === activeTab,
          );
          const showCatalogStockBadge = group.id === "catalog" && lowStockCount > 0;

          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                onClick={() => setOpenGroup((cur) => (cur === group.id ? null : group.id))}
                aria-expanded={isOpen}
                aria-haspopup="menu"
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                  groupHasActiveChild
                    ? "border-[#0057FF] text-[#0057FF]"
                    : isOpen
                      ? "border-[#CBD5E1] text-[#0B1B3B]"
                      : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
                }`}
              >
                <span>{group.label}</span>
                {showCatalogStockBadge ? (
                  <span
                    aria-label={`${lowStockCount} low stock alerts`}
                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FFD400] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[#0B1B3B]"
                  >
                    {lowStockCount}
                  </span>
                ) : null}
                <ChevronDown
                  className={`size-3.5 shrink-0 transition-transform duration-150 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen ? (
                <div
                  role="menu"
                  aria-label={`${group.label} menu`}
                  className="absolute left-0 top-full z-50 mt-1 w-56 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-lg"
                >
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const badge = itemBadge(item.id, waitingOnline, lowStockCount);
                    if (item.externalRoute) {
                      return (
                        <Link
                          key={item.id}
                          to={item.externalRoute}
                          role="menuitem"
                          onClick={() => setOpenGroup(null)}
                          className="flex h-9 items-center justify-between gap-2 rounded-lg px-2.5 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0057FF] sm:text-sm"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon className="size-4 shrink-0 text-[#64748B]" />
                            <span className="truncate">{item.label}</span>
                          </span>
                        </Link>
                      );
                    }
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelectTab(item.id as StaffTab);
                          setOpenGroup(null);
                        }}
                        aria-current={active ? "page" : undefined}
                        className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-xs transition-colors sm:text-sm ${
                          active
                            ? "bg-[#EFF6FF] font-semibold text-[#0057FF]"
                            : "font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Icon
                            className={`size-4 shrink-0 ${
                              active ? "text-[#0057FF]" : "text-[#64748B]"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badge ? (
                          <span
                            aria-label={badge.label}
                            className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#FFD400] px-1.5 font-mono text-[11px] font-bold tabular-nums text-[#0B1B3B]"
                          >
                            {badge.count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Settings Selector Card (Inside Settings Page)                             */
/* -------------------------------------------------------------------------- */

interface NavLayoutSelectorCardProps {
  mode: NavLayoutMode;
  onChange: (mode: NavLayoutMode) => void;
}

export function NavLayoutSelectorCard({ mode, onChange }: NavLayoutSelectorCardProps) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
      <div className="flex items-center gap-2.5">
        <LayoutGrid className="size-5 text-[#0057FF]" />
        <div>
          <h2 className="text-lg font-bold text-[#0B1B3B]">Navigation Layout</h2>
          <p className="text-xs text-[#64748B]">
            Choose how you navigate Roxpresso Coffee Operations. Saved automatically on this device.
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Navigation Layout"
        className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {NAV_LAYOUT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                active
                  ? "border-[#0057FF] bg-[#EFF6FF]/60 ring-1 ring-[#0057FF]"
                  : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
              }`}
            >
              {/* Crisp mini layout preview schematic */}
              <div className="mb-3 flex h-12 w-full flex-col justify-between overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1.5">
                {opt.id === "drawer" ? (
                  <div className="flex h-full gap-1.5">
                    <div className="flex w-7 flex-col gap-1 rounded bg-[#0057FF]/15 p-1">
                      <span className="h-1 w-full rounded bg-[#0057FF]" />
                      <span className="h-1 w-3/4 rounded bg-[#94A3B8]/60" />
                      <span className="h-1 w-4/5 rounded bg-[#94A3B8]/60" />
                    </div>
                    <div className="flex flex-1 flex-col gap-1">
                      <span className="h-2 w-full rounded bg-white border border-[#E2E8F0]" />
                      <span className="flex-1 rounded bg-white border border-[#E2E8F0]" />
                    </div>
                  </div>
                ) : opt.id === "bottom" ? (
                  <div className="flex h-full flex-col gap-1">
                    <span className="flex-1 rounded bg-white border border-[#E2E8F0]" />
                    <div className="grid h-3 grid-cols-5 gap-1 rounded bg-white px-1 py-0.5 border border-[#E2E8F0]">
                      <span className="rounded bg-[#0057FF]" />
                      <span className="rounded bg-[#CBD5E1]" />
                      <span className="rounded bg-[#CBD5E1]" />
                      <span className="rounded bg-[#CBD5E1]" />
                      <span className="rounded bg-[#CBD5E1]" />
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full flex-col gap-1">
                    <span className="h-2 w-full rounded bg-white border border-[#E2E8F0]" />
                    <div className="flex h-2.5 items-center gap-1 rounded bg-white px-1 border border-[#E2E8F0]">
                      <span className="h-1 w-5 rounded bg-[#0057FF]" />
                      <span className="h-1 w-4 rounded bg-[#CBD5E1]" />
                      <span className="h-1 w-5 rounded bg-[#CBD5E1]" />
                      <span className="h-1 w-5 rounded bg-[#CBD5E1]" />
                    </div>
                    <span className="flex-1 rounded bg-white border border-[#E2E8F0]" />
                  </div>
                )}
              </div>

              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[#0B1B3B]">
                  <Icon
                    className={`size-4 shrink-0 ${active ? "text-[#0057FF]" : "text-[#64748B]"}`}
                  />
                  <span>{opt.label}</span>
                </span>
                {active ? <Check className="size-4 shrink-0 text-[#0057FF]" /> : null}
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">{opt.description}</p>
              {opt.isDefault ? (
                <span className="mt-2 text-[11px] font-semibold text-[#0057FF]">Default</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
