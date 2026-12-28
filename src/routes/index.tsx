import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowRight,
  Banknote,
  Bell,
  Bike,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  CreditCard,
  Landmark,
  LocateFixed,
  MapPin,
  Megaphone,
  Minus,
  Paintbrush,
  PanelRightOpen,
  Pencil,
  Plus,
  Save,
  Search,
  ShoppingBag,
  Smartphone,
  Star,
  Store as StoreIcon,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { CustomerUtilityBar, OrderAgainRow } from "@/components/home/CustomerUtilityBar";
import { CustomizeUnlockDialog } from "@/components/home/CustomizeUnlockDialog";
import {
  DrinkCustomizerSheet,
  type DrinkCustomizationSelection,
} from "@/components/home/DrinkCustomizerSheet";
import { EditableHomeText } from "@/components/home/EditableHomeText";
import {
  HomeCustomizerSheet,
  type CustomizerPanelTab,
  type HomeCustomizerDraft,
} from "@/components/home/HomeCustomizerSheet";
import { MenuGridResizerPanel } from "@/components/home/MenuGridResizerPanel";
import { StorefrontFooter } from "@/components/home/StorefrontFooter";
import {
  MenuQuantityStepper,
  MenuViewModeSwitcher,
  readMenuViewMode,
  saveMenuViewMode,
  type MenuViewMode,
} from "@/components/MenuViewControls";
import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { getAdminToken, setAdminToken, subscribeAdminToken } from "@/lib/admin-token";
import { menuImages } from "@/lib/menu-images";
import {
  buildCartEntryKey,
  cartEntryToAddons,
  formatCartEntrySubtitle,
  getMenuItemDisplayInfo,
  isDrinkMenuItem,
  type CartEntry,
  type DrinkSizeOption,
  type DrinkTemperature,
  type SweetnessOption,
} from "@/lib/menu-metadata";
import {
  addGuestOrderProof,
  addRecentOrderId,
  clearAllGuestOrderHistory,
  clearSavedCustomerDetails,
  readAllLocalOrderSnapshots,
  readGuestOrderProofs,
  readOrderSnapshot,
  readRecentOrderIds,
  readSavedCustomerDetails,
  removeRecentOrderId,
  saveCustomerDetails,
  saveOrderSnapshot,
  type GuestOrderProof,
  type SavedCustomerDetails,
} from "@/lib/order-storage";
import {
  DEFAULT_FEATURED_BANNER,
  DEFAULT_HOME_CONTENT,
  HEADER_HEIGHT_MAX,
  HEADER_HEIGHT_MIN,
  LOGO_HEIGHT_MAX,
  LOGO_HEIGHT_MIN,
  BRAND_TEXT_MAX,
  BRAND_TEXT_MIN,
  buildPreviousOrderSummary,
  isExcludedStatus,
  itemMatchesCategory,
  money,
  normalizePhilippineMobile,
  orderInput,
  phoneGroups,
  resolveHeaderMetrics,
  resolveHomeTemplate,
  resolveItemCategories,
  resolveMenuCategories,
  sortMenuItemsByOrder,
  sortMenuItemsForCategory,
  resolveMenuGridLayout,
  resolveMenuImage,
  resolveMenuItemBadge,
  resolveOrderLineUnitPrice,
  resolvePaymentMethods,
  resolveSeoMetadata,
  sanitizeBannerUrl,
  validatePhilippineMobile,
  type BannerSlide,
  type HomeContentSettings,
  type OrderInput,
  type PaymentMethodConfig,
  type PlacedOrder,
  type PreviousOrder,
  type Shop,
  type ShopItem,
} from "@/lib/shop";
import { VEHICLE_LABELS, resolveDeliverySettings, resolveOrderDeliveryFee } from "@/lib/delivery";
import { extractCoordsFromText, requestCurrentGeoPosition } from "@/lib/geolocation";
import {
  clearGuestOrderSession,
  createLoyaltyClaimCode,
  geocodeDeliveryLocation,
  getAdminSessionStatus,
  getDeliveryQuote,
  getGuestPreviousOrders,
  getOrder,
  getShop,
  lookupCustomerLoyalty,
  recordSiteVisit,
  setCustomerLoyaltyPin,
  submitOrder,
  updateCafeSettings,
} from "@/lib/shop.functions";
import { collectClientAnalyticsMeta, shouldSendVisitPing } from "@/lib/web-analytics-client";

const shopQuery = queryOptions({ queryKey: ["shop"], queryFn: () => getShop(), staleTime: 30_000 });

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { customize?: boolean | undefined } => {
    const raw = search["customize"];
    if (raw === true || raw === "true" || raw === "1" || raw === 1) {
      return { customize: true };
    }
    return {};
  },
  head: ({ loaderData }) => {
    const seo = resolveSeoMetadata(loaderData?.cafeName, loaderData?.homeContent);
    return {
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.title },
        { property: "og:description", content: seo.description },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: seo.siteName },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: seo.title },
        { name: "twitter:description", content: seo.description },
      ],
    };
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(shopQuery),
  component: Store,
  errorComponent: function StoreError({ reset }) {
    const router = useRouter();
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-6 text-center">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="font-display text-xl font-bold text-foreground">Menu unavailable</p>
            <p className="text-sm text-muted-foreground">
              The menu didn&apos;t load yet. Please try again.
            </p>
          </div>
          <Button
            type="button"
            className="rounded-full"
            onClick={() => {
              void router.invalidate();
              reset();
            }}
          >
            Try again
          </Button>
        </div>
      </main>
    );
  },
  notFoundComponent: () => <main className="p-6 text-center">Page not found.</main>,
});

function categoryAnchor(cat: string): string {
  return `cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function buildDraftFromShop(shop: Shop): HomeCustomizerDraft {
  return {
    cafeName: shop.cafeName,
    logoDataUrl: shop.logoDataUrl ?? null,
    logoSize: shop.logoSize ?? "medium",
    menuSize: shop.menuSize ?? "regular",
    featuredBanner: { ...DEFAULT_FEATURED_BANNER, ...shop.featuredBanner },
    homeContent: { ...DEFAULT_HOME_CONTENT, ...shop.homeContent },
  };
}

function isAdminAuthFailure(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { statusCode?: unknown; status?: unknown; message?: unknown };
  if (record.statusCode === 401 || record.status === 401) return true;
  if (typeof record.message === "string" && record.message.includes("ADMIN_AUTH_REQUIRED")) {
    return true;
  }
  return false;
}

function parseSavedModifiers(
  size?: string | undefined,
  addons?: string[] | undefined,
): {
  temperature?: DrinkTemperature | undefined;
  size?: DrinkSizeOption | undefined;
  sweetness?: SweetnessOption | undefined;
  customSelections?: string[] | undefined;
  notes?: string | undefined;
} {
  const cleanSize = size?.trim();
  const parsedSize: DrinkSizeOption | undefined = cleanSize ? cleanSize : undefined;

  let temperature: DrinkTemperature | undefined;
  let sweetness: SweetnessOption | undefined;
  let notes: string | undefined;
  const customSelections: string[] = [];
  for (const addon of addons ?? []) {
    const trimmed = addon.trim();
    const clean = trimmed.toLowerCase();
    if (clean === "hot") temperature = "Hot";
    else if (clean === "iced") temperature = "Iced";
    else if (clean === "bottle") temperature = "Bottle";
    else if (clean.startsWith("100%")) sweetness = "100%";
    else if (clean.startsWith("75%")) sweetness = "75%";
    else if (clean.startsWith("50%")) sweetness = "50%";
    else if (clean.startsWith("note:")) {
      const noteBody = trimmed.slice(5).trim();
      if (noteBody) notes = noteBody;
    } else if (trimmed.includes(":")) {
      customSelections.push(trimmed);
    }
  }

  return {
    temperature,
    size: parsedSize,
    sweetness,
    ...(customSelections.length > 0 ? { customSelections } : {}),
    notes,
  };
}

function MenuThumbnail({
  item,
  eager,
  badgeLabel = null,
}: {
  item: ShopItem;
  eager: boolean;
  badgeLabel?: string | null;
}) {
  const src = resolveMenuImage(item.image, menuImages);
  return (
    <div className="relative aspect-square w-full overflow-hidden bg-secondary/75">
      {src ? (
        <img
          src={src}
          alt={item.name}
          width={400}
          height={400}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          referrerPolicy="no-referrer"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <Coffee className="size-9 text-muted-foreground/55" aria-hidden />
        </div>
      )}
      {badgeLabel && !item.soldOut ? (
        <span className="absolute top-2.5 left-2.5 inline-flex max-w-[calc(100%-1.25rem)] items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-bold text-[#0B1B3B] shadow-xs backdrop-blur">
          <Star className="size-2.5 shrink-0 fill-[#FFD400] text-[#FFD400]" aria-hidden />
          <span className="truncate">{badgeLabel}</span>
        </span>
      ) : null}
      {item.soldOut ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45">
          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold tracking-wider uppercase text-[#0B1B3B]">
            Sold Out
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Store() {
  const { data: shop } = useSuspenseQuery(shopQuery);
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const place = useServerFn(submitOrder);
  const callLookupLoyalty = useServerFn(lookupCustomerLoyalty);
  const callSetPin = useServerFn(setCustomerLoyaltyPin);
  const callCreateClaimCode = useServerFn(createLoyaltyClaimCode);
  const callUpdateSettings = useServerFn(updateCafeSettings);
  const callGetPreviousOrders = useServerFn(getGuestPreviousOrders);
  const callClearGuestOrderSession = useServerFn(clearGuestOrderSession);
  const callRecordSiteVisit = useServerFn(recordSiteVisit);
  const callGetDeliveryQuote = useServerFn(getDeliveryQuote);
  const callGeocodeLocation = useServerFn(geocodeDeliveryLocation);

  const adminToken = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const adminStatusQuery = useQuery({
    queryKey: ["admin-status"],
    queryFn: () => getAdminSessionStatus(),
    staleTime: 15_000,
  });
  const isAdminAuthenticated = Boolean(adminToken) || Boolean(adminStatusQuery.data?.authenticated);

  // Cart & customization state
  const [cartEntries, setCartEntries] = useState<CartEntry[]>([]);
  const [customizingDrink, setCustomizingDrink] = useState<ShopItem | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [editingCheckoutDetails, setEditingCheckoutDetails] = useState(false);

  // Delivery / Lalamove checkout state
  const deliverySettings = useMemo(() => resolveDeliverySettings(shop.delivery), [shop.delivery]);
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryLandmark, setDeliveryLandmark] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [deliveryCoords, setDeliveryCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [liveQuotedFee, setLiveQuotedFee] = useState<number | null>(null);
  const [quotingDelivery, setQuotingDelivery] = useState(false);

  // Customer checkout & loyalty state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rememberDetails, setRememberDetails] = useState(true);
  const [savedDetails, setSavedDetails] = useState<SavedCustomerDetails | null>(null);
  const [guestProofs, setGuestProofs] = useState<GuestOrderProof[]>([]);
  const [localSnapshotOrders, setLocalSnapshotOrders] = useState<PlacedOrder[]>([]);
  const [hydratedClient, setHydratedClient] = useState(false);
  const onlinePaymentMethods = useMemo<PaymentMethodConfig[]>(() => {
    const enabled = resolvePaymentMethods(shop).filter((m) => m.enabledOnline);
    const list = enabled.length > 0 ? enabled : resolvePaymentMethods(shop).slice(0, 2);
    if (fulfillment === "delivery" && !deliverySettings.allowCashOnDelivery) {
      const digitalOnly = list.filter((m) => m.kind !== "cash");
      if (digitalOnly.length > 0) return digitalOnly;
    }
    return list;
  }, [shop, fulfillment, deliverySettings.allowCashOnDelivery]);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(
    () => onlinePaymentMethods[0]?.id ?? "gcash",
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [recentOrderIds, setRecentOrderIds] = useState<string[]>([]);
  const [stampModalOpen, setStampModalOpen] = useState(false);
  const [editDetailsModalOpen, setEditDetailsModalOpen] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!deliverySettings.enabled && fulfillment === "delivery") {
      setFulfillment("pickup");
    }
  }, [deliverySettings.enabled, fulfillment]);

  useEffect(() => {
    if (!onlinePaymentMethods.some((m) => m.id === selectedPaymentId)) {
      setSelectedPaymentId(onlinePaymentMethods[0]?.id ?? "gcash");
    }
  }, [onlinePaymentMethods, selectedPaymentId]);

  const selectedPaymentMethod =
    onlinePaymentMethods.find((m) => m.id === selectedPaymentId) ?? onlinePaymentMethods[0];
  const baseOrderPayment: "GCash" | "Cash" =
    selectedPaymentMethod?.kind === "cash" ? "Cash" : "GCash";

  // Category filter, menu view mode, menu search, and top promo banner slide state
  const categories = useMemo(() => {
    const present = new Set<string>();
    for (const item of shop.items) {
      for (const cat of resolveItemCategories(item, shop.homeContent)) {
        present.add(cat.toLowerCase());
      }
    }
    return resolveMenuCategories(shop.homeContent, shop.items).filter((c) =>
      present.has(c.toLowerCase()),
    );
  }, [shop.homeContent, shop.items]);
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [menuViewMode, setMenuViewMode] = useState<MenuViewMode>("grid");
  const [menuSearch, setMenuSearch] = useState("");
  const [bannerSlide, setBannerSlide] = useState(0);

  function handleMenuViewModeChange(next: MenuViewMode) {
    setMenuViewMode(next);
    saveMenuViewMode("roxpresso_customer_menu_view", next);
  }

  // Admin inline home customizer state (entered via /?customize=1)
  const [customizing, setCustomizing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<CustomizerPanelTab>("text");
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [savingHome, setSavingHome] = useState(false);
  const [draft, setDraft] = useState<HomeCustomizerDraft>(() => buildDraftFromShop(shop));
  const consumedCustomizeParamRef = useRef(false);

  useEffect(() => {
    setRecentOrderIds(readRecentOrderIds());
    setGuestProofs(readGuestOrderProofs());
    setLocalSnapshotOrders(readAllLocalOrderSnapshots());
    setMenuViewMode(readMenuViewMode("roxpresso_customer_menu_view", "grid"));
    const stored = readSavedCustomerDetails();
    if (stored) {
      setSavedDetails(stored);
      setName(stored.name);
      setPhone(stored.phone);
      if (stored.deliveryAddress) setDeliveryAddress(stored.deliveryAddress);
      if (stored.deliveryLandmark) setDeliveryLandmark(stored.deliveryLandmark);
      setRememberDetails(true);
    }
    setHydratedClient(true);
  }, []);

  useEffect(() => {
    if (search.customize) return;
    const path = typeof window !== "undefined" ? window.location.pathname || "/" : "/";
    if (!shouldSendVisitPing(path)) return;
    const meta = collectClientAnalyticsMeta(path);
    void callRecordSiteVisit({ data: meta }).catch(() => {
      // Ignore transient analytics failures.
    });
  }, [callRecordSiteVisit, search.customize]);

  useEffect(() => {
    if (!customizing) {
      setDraft(buildDraftFromShop(shop));
    }
  }, [customizing, shop]);

  useEffect(() => {
    if (activeCategory !== "All" && !categories.includes(activeCategory)) {
      setActiveCategory("All");
    }
  }, [activeCategory, categories]);

  const enterCustomizeMode = useCallback(
    (tab: CustomizerPanelTab = "text") => {
      setDraft(buildDraftFromShop(shop));
      setCustomizing(true);
      setSheetOpen(true);
      setActiveTab(tab);
      setFocusedField(null);
    },
    [shop],
  );

  useEffect(() => {
    if (!search.customize || consumedCustomizeParamRef.current) return;
    if (isAdminAuthenticated) {
      consumedCustomizeParamRef.current = true;
      enterCustomizeMode("text");
      void navigate({ to: "/", search: {}, replace: true });
    } else if (adminStatusQuery.isSuccess) {
      consumedCustomizeParamRef.current = true;
      setUnlockOpen(true);
      void navigate({ to: "/", search: {}, replace: true });
    }
  }, [
    adminStatusQuery.isSuccess,
    enterCustomizeMode,
    isAdminAuthenticated,
    navigate,
    search.customize,
  ]);

  function focusCustomizerField(field: string, tab: CustomizerPanelTab = "text") {
    setFocusedField(field);
    setActiveTab(tab);
  }

  function patchDraftHome(patch: Partial<HomeContentSettings>) {
    setDraft((prev) => ({
      ...prev,
      homeContent: { ...prev.homeContent, ...patch },
    }));
  }

  async function handleSaveDraft() {
    setSavingHome(true);
    try {
      const updated = await callUpdateSettings({
        data: {
          cafeName: draft.cafeName.trim() || "Roxpresso",
          logoDataUrl: draft.logoDataUrl,
          logoSize: draft.logoSize,
          menuSize: draft.menuSize,
          featuredBanner: draft.featuredBanner,
          homeContent: draft.homeContent,
        },
      });
      queryClient.setQueryData<Shop>(["shop"], (prev) =>
        prev
          ? {
              ...prev,
              cafeName: updated.cafeName,
              logoDataUrl: updated.logoDataUrl ?? null,
              logoSize: updated.logoSize,
              menuSize: updated.menuSize,
              featuredBanner: updated.featuredBanner,
              homeContent: updated.homeContent,
            }
          : prev,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["shop"] }),
        queryClient.invalidateQueries({ queryKey: ["cafe"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-status"] }),
      ]);
      toast.success("Home page customization saved!");
    } catch (err) {
      if (isAdminAuthFailure(err)) {
        setAdminToken(null);
        void adminStatusQuery.refetch();
        setUnlockOpen(true);
        toast.error("Admin session expired. Sign in again to save your changes.");
      } else {
        toast.error(err instanceof Error && err.message ? err.message : "Could not save changes.");
      }
    } finally {
      setSavingHome(false);
    }
  }

  function handleDiscardDraft() {
    setDraft(buildDraftFromShop(shop));
    setCustomizing(false);
    setSheetOpen(false);
    setFocusedField(null);
  }

  // Auto-load loyalty balance when customer has saved a Philippine mobile number
  const savedLoyaltyPhone = savedDetails?.phone
    ? normalizePhilippineMobile(savedDetails.phone)
    : null;
  const savedLoyaltyQuery = useQuery({
    queryKey: ["customer-loyalty", savedLoyaltyPhone],
    queryFn: () => callLookupLoyalty({ data: { phone: savedLoyaltyPhone! } }),
    enabled: Boolean(hydratedClient && shop.loyalty?.enabled && savedLoyaltyPhone),
    staleTime: 30_000,
  });

  // Live active order status banners
  const recentOrderQueries = useQueries({
    queries: recentOrderIds.map((id) => ({
      queryKey: ["latest-order", id],
      queryFn: async () => {
        const live = await getOrder({ data: { id } });
        if (live) {
          saveOrderSnapshot(live);
          return live;
        }
        return readOrderSnapshot(id);
      },
      refetchInterval: (query: { state: { data?: PlacedOrder | null | undefined } }) => {
        const status = query.state.data?.status;
        if (!status || status === "done" || isExcludedStatus(status)) return false;
        return 10_000;
      },
    })),
  });

  const activeRecentOrders = recentOrderQueries
    .map((q) => q.data)
    .filter((o): o is PlacedOrder => Boolean(o && o.status !== "done"));

  function dismissOrderBanner(id: string) {
    setRecentOrderIds(removeRecentOrderId(id));
  }

  // Cart derived values
  const itemById = useMemo(
    () => new Map(shop.items.map((item) => [item.id, item] as const)),
    [shop.items],
  );

  const hydratedCartLines = useMemo(
    () =>
      cartEntries
        .map((entry) => {
          const item = itemById.get(entry.itemId);
          if (!item || entry.qty <= 0) return null;
          const unitPrice = resolveOrderLineUnitPrice(item, entry.size, cartEntryToAddons(entry));
          return {
            entry,
            item,
            unitPrice,
            lineTotal: unitPrice * entry.qty,
            subtitle: formatCartEntrySubtitle(entry),
          };
        })
        .filter((line): line is NonNullable<typeof line> => line !== null),
    [cartEntries, itemById],
  );

  const cartCount = useMemo(
    () => hydratedCartLines.reduce((sum, line) => sum + line.entry.qty, 0),
    [hydratedCartLines],
  );

  const cartTotal = useMemo(
    () => hydratedCartLines.reduce((sum, line) => sum + line.lineTotal, 0),
    [hydratedCartLines],
  );

  const qtyByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of hydratedCartLines) {
      map[line.item.id] = (map[line.item.id] ?? 0) + line.entry.qty;
    }
    return map;
  }, [hydratedCartLines]);

  const activeCafeName = customizing ? draft.cafeName || "Roxpresso" : shop.cafeName;
  const activeLogoDataUrl = customizing ? draft.logoDataUrl : shop.logoDataUrl;
  const logoSize = customizing ? draft.logoSize : (shop.logoSize ?? "medium");
  const fb = customizing ? draft.featuredBanner : shop.featuredBanner;
  const hc: HomeContentSettings = {
    ...DEFAULT_HOME_CONTENT,
    ...(customizing ? draft.homeContent : shop.homeContent),
  };

  // Highlight featured house favorite item directly in the menu & banner slides (defaults to Spanish Latte)
  const featuredItemId = fb?.itemId || "spanish-latte";
  const featuredItem =
    itemById.get(featuredItemId) ??
    shop.items.find((i) => !i.soldOut && isDrinkMenuItem(i)) ??
    shop.items[0];
  const pastryItem = shop.items.find((i) => !i.soldOut && !isDrinkMenuItem(i));
  const lowestDrinkPrice = useMemo(() => {
    const drinks = shop.items.filter((i) => isDrinkMenuItem(i));
    if (drinks.length === 0) return 110;
    return Math.min(...drinks.map((d) => d.price));
  }, [shop.items]);

  const customSlides: BannerSlide[] = useMemo(() => {
    if (fb?.slides && fb.slides.length > 0) {
      return fb.slides;
    }
    return [];
  }, [fb?.slides]);

  const legacyCustomBannerSrc =
    fb?.enabled && fb.displayMode === "custom" ? fb.customImageDataUrl?.trim() || null : null;
  const primaryBannerSrc = legacyCustomBannerSrc || "/assets/roxpresso-promo-banner.jpg";
  const featuredSlideImg =
    (featuredItem ? resolveMenuImage(featuredItem.image, menuImages) : undefined) ||
    primaryBannerSrc;
  const thirdSlideImg =
    (pastryItem ? resolveMenuImage(pastryItem.image, menuImages) : undefined) || primaryBannerSrc;

  const hasCustomSlides = customSlides.length > 0;
  const totalPromoSlides = hasCustomSlides ? customSlides.length : 3;
  const activeBannerSlide = bannerSlide % totalPromoSlides;
  const bannerTouchStartXRef = useRef<number | null>(null);
  const bannerAutoPlaySec = typeof fb?.autoPlaySeconds === "number" ? fb.autoPlaySeconds : 6;
  const showBannerArrows = fb?.showSlideArrows !== false;
  const showBannerDots = fb?.showSlideDots !== false;

  useEffect(() => {
    if (bannerSlide >= totalPromoSlides) {
      setBannerSlide(0);
    }
  }, [bannerSlide, totalPromoSlides]);

  useEffect(() => {
    if (customizing || totalPromoSlides <= 1 || bannerAutoPlaySec <= 0) {
      return;
    }
    if (typeof window !== "undefined") {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduced) return;
    }
    const timer = window.setInterval(() => {
      setBannerSlide((prev) => (prev + 1) % totalPromoSlides);
    }, bannerAutoPlaySec * 1000);
    return () => window.clearInterval(timer);
  }, [customizing, totalPromoSlides, bannerAutoPlaySec]);

  function resolveSlideMenuCategory(slideIdx: number): string | null {
    if (hasCustomSlides) {
      const slide = customSlides[slideIdx];
      if (!slide) return null;
      const explicit = slide.syncMenuCategory?.trim();
      if (explicit) return explicit;
      if (slide.actionType === "menu") return "All";
      if (slide.actionType === "category" && slide.actionTarget?.trim()) {
        return slide.actionTarget.trim();
      }
      if (slide.actionType === "item" && slide.actionTarget?.trim()) {
        return itemById.get(slide.actionTarget.trim())?.category ?? null;
      }
      return null;
    }
    if (slideIdx === 0) return "All";
    if (slideIdx === 1) return featuredItem?.category ?? null;
    return pastryItem?.category ?? "All";
  }

  function selectBannerSlide(nextIdx: number, isUserInteraction = false) {
    const normalizedIdx = ((nextIdx % totalPromoSlides) + totalPromoSlides) % totalPromoSlides;
    setBannerSlide(normalizedIdx);
    if (isUserInteraction && fb?.syncMenuOnSlideChange) {
      const targetCat = resolveSlideMenuCategory(normalizedIdx);
      if (targetCat && (targetCat === "All" || categories.includes(targetCat))) {
        setActiveCategory(targetCat);
      }
    }
  }

  function goPrevBannerSlide() {
    selectBannerSlide(activeBannerSlide - 1, true);
  }

  function goNextBannerSlide() {
    selectBannerSlide(activeBannerSlide + 1, true);
  }

  function handleCustomSlideAction(slide: BannerSlide) {
    const actionType = slide.actionType ?? "none";
    const target = slide.actionTarget?.trim() ?? "";
    if (actionType === "menu") {
      scrollToCategory("All");
      return;
    }
    if (actionType === "category" && target) {
      scrollToCategory(target);
      return;
    }
    if (actionType === "rewards") {
      setStampModalOpen(true);
      return;
    }
    if (actionType === "item" && target) {
      const targetItem = itemById.get(target);
      if (slide.syncMenuCategory?.trim()) {
        const synced = slide.syncMenuCategory.trim();
        if (synced === "All" || categories.includes(synced)) {
          setActiveCategory(synced);
        }
      }
      if (targetItem && shop.open && !targetItem.soldOut) {
        handleMenuItemAddClick(targetItem);
      }
      return;
    }
    if (actionType === "url" && target) {
      const safeUrl = sanitizeBannerUrl(target);
      if (!safeUrl) return;
      if (safeUrl.startsWith("#")) {
        document.getElementById(safeUrl.slice(1))?.scrollIntoView({ behavior: "smooth" });
      } else {
        window.location.assign(safeUrl);
      }
    }
  }

  const filteredMenuItems = useMemo(() => {
    const ordered = sortMenuItemsByOrder(shop.items, shop.homeContent);
    const q = menuSearch.trim().toLowerCase();
    if (!q) return ordered;
    return ordered.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        resolveItemCategories(item, shop.homeContent).some((c) => c.toLowerCase().includes(q)),
    );
  }, [menuSearch, shop.homeContent, shop.items]);

  const headerMetrics = resolveHeaderMetrics(hc, logoSize);
  const [resizingHeader, setResizingHeader] = useState(false);
  const headerDragStartRef = useRef<{
    startY: number;
    startHeaderHeight: number;
    startLogoHeight: number;
    startBrandText: number;
  } | null>(null);

  useEffect(() => {
    if (!resizingHeader) return;
    function onPointerMove(e: PointerEvent) {
      const origin = headerDragStartRef.current;
      if (!origin) return;
      const deltaY = e.clientY - origin.startY;
      const nextHeader = Math.round(
        Math.min(HEADER_HEIGHT_MAX, Math.max(HEADER_HEIGHT_MIN, origin.startHeaderHeight + deltaY)),
      );
      const nextLogo = Math.round(
        Math.min(
          LOGO_HEIGHT_MAX,
          Math.min(
            nextHeader - 14,
            Math.max(LOGO_HEIGHT_MIN, origin.startLogoHeight + deltaY * 0.85),
          ),
        ),
      );
      const nextBrandText = Math.round(
        Math.min(BRAND_TEXT_MAX, Math.max(BRAND_TEXT_MIN, origin.startBrandText + deltaY * 0.25)),
      );
      setDraft((prev) => ({
        ...prev,
        homeContent: {
          ...prev.homeContent,
          headerHeightPx: nextHeader,
          logoHeightPx: nextLogo,
          brandTextSizePx: nextBrandText,
        },
      }));
    }
    function onPointerUp() {
      headerDragStartRef.current = null;
      setResizingHeader(false);
    }
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [resizingHeader]);

  function startHeaderResize(e: React.PointerEvent<HTMLDivElement>) {
    if (!customizing) return;
    e.preventDefault();
    e.stopPropagation();
    headerDragStartRef.current = {
      startY: e.clientY,
      startHeaderHeight: headerMetrics.headerHeightPx,
      startLogoHeight: headerMetrics.logoHeightPx,
      startBrandText: headerMetrics.brandTextSizePx,
    };
    setResizingHeader(true);
  }

  // Cart manipulation helpers
  function addCustomizedDrink(selection: DrinkCustomizationSelection) {
    const key = buildCartEntryKey({
      itemId: selection.item.id,
      temperature: selection.temperature,
      size: selection.size,
      sweetness: selection.sweetness,
      customSelections: selection.customSelections,
      notes: selection.notes,
    });
    setCartEntries((prev) => {
      const idx = prev.findIndex((entry) => entry.key === key);
      if (idx >= 0) {
        return prev.map((entry, i) =>
          i === idx ? { ...entry, qty: Math.min(20, entry.qty + selection.qty) } : entry,
        );
      }
      return [
        ...prev,
        {
          key,
          itemId: selection.item.id,
          qty: Math.min(20, selection.qty),
          temperature: selection.temperature,
          size: selection.size,
          sweetness: selection.sweetness,
          ...(selection.customSelections && selection.customSelections.length > 0
            ? { customSelections: selection.customSelections }
            : {}),
          ...(selection.notes ? { notes: selection.notes } : {}),
        },
      ];
    });
    const subtitle = formatCartEntrySubtitle(selection);
    toast.success(`Added ${selection.qty}× ${selection.item.name}`, {
      ...(subtitle ? { description: subtitle } : {}),
    });
  }

  function addSimpleItem(itemId: string, by: number, showToast = false) {
    const item = itemById.get(itemId);
    const key = buildCartEntryKey({ itemId });
    setCartEntries((prev) => {
      const idx = prev.findIndex((entry) => entry.key === key);
      if (idx >= 0) {
        const nextQty = Math.min(20, Math.max(0, prev[idx]!.qty + by));
        if (nextQty === 0) return prev.filter((_, i) => i !== idx);
        return prev.map((entry, i) => (i === idx ? { ...entry, qty: nextQty } : entry));
      }
      if (by <= 0) return prev;
      return [...prev, { key, itemId, qty: Math.min(20, by) }];
    });
    if (showToast && item && by > 0) {
      toast.success(`Added ${item.name} to cart`);
    }
  }

  function updateEntryQty(entryKey: string, delta: number) {
    setCartEntries((prev) =>
      prev
        .map((entry) =>
          entry.key === entryKey
            ? { ...entry, qty: Math.min(20, Math.max(0, entry.qty + delta)) }
            : entry,
        )
        .filter((entry) => entry.qty > 0),
    );
  }

  function handleMenuItemAddClick(item: ShopItem) {
    if (isDrinkMenuItem(item)) {
      setCustomizingDrink(item);
      return;
    }
    addSimpleItem(item.id, 1, true);
  }

  function adjustItemQty(item: ShopItem, delta: 1 | -1) {
    const matching = cartEntries.filter((e) => e.itemId === item.id);
    const latest = matching[matching.length - 1];
    if (delta === -1) {
      if (latest) {
        updateEntryQty(latest.key, -1);
      }
      return;
    }
    if (latest) {
      updateEntryQty(latest.key, 1);
      return;
    }
    handleMenuItemAddClick(item);
  }

  // Previous orders for Quick Reorder
  const guestProofsKey = guestProofs.map((p) => p.id).join(",");
  const previousOrdersQuery = useQuery({
    queryKey: ["guest-previous-orders", guestProofsKey],
    queryFn: () => callGetPreviousOrders({ data: { proofs: guestProofs } }),
    enabled: hydratedClient,
    staleTime: 30_000,
  });

  const previousOrders: PreviousOrder[] = (() => {
    const byId = new Map<string, PreviousOrder>();
    for (const srvOrder of previousOrdersQuery.data ?? []) {
      byId.set(srvOrder.id, srvOrder);
    }
    for (const snap of localSnapshotOrders) {
      if (byId.has(snap.id) || !snap.lines.length) continue;
      byId.set(
        snap.id,
        buildPreviousOrderSummary(
          {
            id: snap.id,
            number: snap.number,
            at: snap.at ?? snap.statusUpdatedAt ?? new Date().toISOString(),
            status: snap.status,
            payment: snap.payment,
            total: snap.total,
            lines: snap.lines,
          },
          shop.items,
        ),
      );
    }
    return [...byId.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 10);
  })();

  function handleSaveSavedDetails(next: { name: string; phone: string }) {
    const stored = saveCustomerDetails(next);
    setSavedDetails(stored);
    if (stored) {
      setName(stored.name);
      setPhone(stored.phone);
      setRememberDetails(true);
      setEditingCheckoutDetails(false);
      toast.success("Your details have been saved for next time.");
    }
  }

  function handleClearSavedDetails() {
    clearSavedCustomerDetails();
    setSavedDetails(null);
    setName("");
    setPhone("");
    setRememberDetails(false);
    setEditingCheckoutDetails(true);
    toast.success("Saved details cleared from this browser.");
  }

  async function handleClearOrderHistory() {
    clearAllGuestOrderHistory();
    setGuestProofs([]);
    setLocalSnapshotOrders([]);
    setRecentOrderIds([]);
    queryClient.setQueryData(["guest-previous-orders", ""], []);
    try {
      await callClearGuestOrderSession();
    } catch {
      // Local history is already cleared.
    }
    await queryClient.invalidateQueries({ queryKey: ["guest-previous-orders"] });
    toast.success("Previous order history cleared from this device.");
  }

  function handleOrderAgain(prevOrder: PreviousOrder) {
    if (!shop.open) {
      toast.error("Online ordering is currently paused.");
      return;
    }

    const nextEntries = [...cartEntries];
    let addedUnits = 0;
    const unavailableNames: string[] = [];
    const priceChangedNames: string[] = [];
    const cappedNames: string[] = [];

    for (const prevLine of prevOrder.lines ?? []) {
      const liveItem =
        (prevLine.itemId ? itemById.get(prevLine.itemId) : undefined) ??
        shop.items.find((i) => i.name.trim().toLowerCase() === prevLine.name.trim().toLowerCase());
      if (!liveItem || liveItem.soldOut) {
        unavailableNames.push(prevLine.name);
        continue;
      }

      const mods = parseSavedModifiers(prevLine.size, prevLine.addons);
      const liveUnitPrice = resolveOrderLineUnitPrice(liveItem, mods.size, prevLine.addons);
      if (liveUnitPrice !== prevLine.price) {
        priceChangedNames.push(liveItem.name);
      }

      const key = buildCartEntryKey({
        itemId: liveItem.id,
        temperature: mods.temperature,
        size: mods.size,
        sweetness: mods.sweetness,
        customSelections: mods.customSelections,
        notes: mods.notes,
      });

      const idx = nextEntries.findIndex((entry) => entry.key === key);
      const currentQty = idx >= 0 ? nextEntries[idx]!.qty : 0;
      const desiredQty = currentQty + Math.max(1, prevLine.qty);
      const cappedQty = Math.min(20, desiredQty);
      const delta = cappedQty - currentQty;

      if (desiredQty > 20) cappedNames.push(liveItem.name);
      if (delta <= 0) continue;

      if (idx >= 0) {
        nextEntries[idx] = { ...nextEntries[idx]!, qty: cappedQty };
      } else {
        nextEntries.push({
          key,
          itemId: liveItem.id,
          qty: cappedQty,
          temperature: mods.temperature,
          size: mods.size,
          sweetness: mods.sweetness,
          ...(mods.customSelections && mods.customSelections.length > 0
            ? { customSelections: mods.customSelections }
            : {}),
          ...(mods.notes ? { notes: mods.notes } : {}),
        });
      }
      addedUnits += delta;
    }

    if (addedUnits === 0) {
      if (unavailableNames.length > 0) {
        toast.error("The items from that order are currently unavailable.");
      } else {
        toast.info("Those items are already at the maximum quantity in your cart.");
      }
      return;
    }

    setCartEntries(nextEntries);
    setCheckoutOpen(true);

    const notes: string[] = [];
    if (unavailableNames.length > 0) {
      notes.push(`Skipped unavailable: ${unavailableNames.join(", ")}.`);
    }
    if (priceChangedNames.length > 0) {
      notes.push("Updated to current menu prices.");
    }
    if (cappedNames.length > 0) {
      notes.push(`Max 20 per item applied to ${cappedNames.join(", ")}.`);
    }

    toast.success(
      `Added ${addedUnits} ${addedUnits === 1 ? "item" : "items"} from Order #${prevOrder.number} to your cart.`,
      {
        description:
          notes.length > 0
            ? `${notes.join(" ")} Review your cart before checking out.`
            : "Review your cart before placing your pickup order.",
      },
    );
  }

  const order = useMutation({
    mutationFn: (data: OrderInput) =>
      place({
        data: {
          ...data,
          analyticsMeta: collectClientAnalyticsMeta("/"),
        },
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["shop"] });
      if (!result.ok) {
        setProblem(result.reason);
        return;
      }
      if (rememberDetails) {
        const normalizedPhone = normalizePhilippineMobile(phone) ?? phone;
        setPhone(normalizedPhone);
        setSavedDetails(
          saveCustomerDetails({
            name,
            phone: normalizedPhone,
            deliveryAddress: deliveryAddress.trim() || savedDetails?.deliveryAddress,
            deliveryLandmark: deliveryLandmark.trim() || savedDetails?.deliveryLandmark,
          }),
        );
      } else {
        clearSavedCustomerDetails();
        setSavedDetails(null);
      }
      saveOrderSnapshot(result.order);
      setLocalSnapshotOrders(readAllLocalOrderSnapshots());
      setRecentOrderIds(addRecentOrderId(result.order.id));
      if ("orderToken" in result && typeof result.orderToken === "string" && result.orderToken) {
        setGuestProofs(addGuestOrderProof({ id: result.order.id, token: result.orderToken }));
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["guest-previous-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["customer-loyalty"] }),
      ]);
      queryClient.setQueryData(["order", result.order.id], { order: result.order, shop });
      queryClient.setQueryData(["latest-order", result.order.id], result.order);
      setCartEntries([]);
      setCheckoutOpen(false);
      await navigate({ to: "/order/$id", params: { id: result.order.id } });
    },
    onError: () => setProblem("Your order didn't go through. Please try again."),
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  const deliveryFeePreview = useMemo(() => {
    if (fulfillment !== "delivery") {
      return { fee: 0, freeApplied: false, paidToRider: false };
    }
    return resolveOrderDeliveryFee({
      settings: deliverySettings,
      itemsSubtotal: cartTotal,
      quotedFee: liveQuotedFee,
    });
  }, [fulfillment, deliverySettings, cartTotal, liveQuotedFee]);

  const checkoutGrandTotal = cartTotal + deliveryFeePreview.fee;

  async function refreshDeliveryQuote(coords?: { lat: number; lng: number } | null) {
    const activeCoords = coords ?? deliveryCoords;
    if (!deliveryAddress.trim() && !activeCoords) return;
    setQuotingDelivery(true);
    try {
      const res = await callGetDeliveryQuote({
        data: {
          address: deliveryAddress.trim() || "Pinned location",
          lat: activeCoords?.lat,
          lng: activeCoords?.lng,
          itemsSubtotal: cartTotal,
          vehicleType: deliverySettings.vehicleType,
        },
      });
      if (res.ok && res.source === "lalamove_api") {
        setLiveQuotedFee(res.fee);
      }
    } catch {
      // Fall back to store delivery fee rules
    } finally {
      setQuotingDelivery(false);
    }
  }

  async function handlePinCurrentLocation() {
    setLocatingGps(true);
    try {
      const trimmedAddress = deliveryAddress.trim();
      const parsedFromInput = extractCoordsFromText(trimmedAddress);
      if (parsedFromInput) {
        setDeliveryCoords(parsedFromInput);
        if (trimmedAddress.startsWith("http") || /^-?\d/.test(trimmedAddress)) {
          const rev = await callGeocodeLocation({
            data: { mode: "reverse", lat: parsedFromInput.lat, lng: parsedFromInput.lng },
          }).catch(() => null);
          if (rev?.ok) {
            setDeliveryAddress(rev.address);
          }
        }
        toast.success("Pinned exact coordinates from your map link!");
        if (deliverySettings.feeMode === "lalamove_api") {
          void refreshDeliveryQuote(parsedFromInput);
        }
        return;
      }

      const geo = await requestCurrentGeoPosition();
      if (geo.ok) {
        setDeliveryCoords(geo.coords);
        if (!trimmedAddress) {
          const rev = await callGeocodeLocation({
            data: { mode: "reverse", lat: geo.coords.lat, lng: geo.coords.lng },
          }).catch(() => null);
          if (rev?.ok) {
            setDeliveryAddress(rev.address);
            toast.success("GPS pinned & street address filled in!");
          } else {
            toast.success("GPS location pinned for Lalamove rider.");
          }
        } else {
          toast.success("GPS location pinned for Lalamove rider.");
        }
        if (deliverySettings.feeMode === "lalamove_api") {
          void refreshDeliveryQuote(geo.coords);
        }
        return;
      }

      // Browser GPS failed (e.g. restricted inside embedded preview or denied) —
      // fall back to geocoding the typed address when provided.
      if (trimmedAddress.length >= 3) {
        const fwd = await callGeocodeLocation({
          data: { mode: "forward", address: trimmedAddress },
        }).catch(() => null);
        if (fwd?.ok) {
          const coords = { lat: fwd.lat, lng: fwd.lng };
          setDeliveryCoords(coords);
          toast.success("Pinned map coordinates from your typed address!");
          if (deliverySettings.feeMode === "lalamove_api") {
            void refreshDeliveryQuote(coords);
          }
          return;
        }
      }

      toast.error(geo.message);
    } finally {
      setLocatingGps(false);
    }
  }

  function send() {
    if (order.isPending || submittingRef.current) return;
    if (
      fulfillment === "delivery" &&
      deliverySettings.minimumOrderAmount > 0 &&
      cartTotal < deliverySettings.minimumOrderAmount
    ) {
      setProblem(
        `Minimum order for Lalamove delivery is ${money(deliverySettings.minimumOrderAmount, shop.currency)}.`,
      );
      return;
    }
    const parsed = orderInput.safeParse({
      name,
      phone,
      payment: baseOrderPayment,
      paymentMethodId: selectedPaymentMethod?.id,
      paymentMethod: selectedPaymentMethod?.name,
      fulfillment,
      ...(fulfillment === "delivery"
        ? {
            delivery: {
              address: deliveryAddress.trim(),
              landmark: deliveryLandmark.trim() || undefined,
              notes: deliveryNotes.trim() || undefined,
              lat: deliveryCoords?.lat,
              lng: deliveryCoords?.lng,
              vehicleType: deliverySettings.vehicleType,
            },
          }
        : {}),
      lines: hydratedCartLines.map(({ entry }) => ({
        itemId: entry.itemId,
        qty: entry.qty,
        size: entry.size,
        addons: cartEntryToAddons(entry),
      })),
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "Please check your details.");
      if (
        parsed.error.issues[0]?.path[0] === "name" ||
        parsed.error.issues[0]?.path[0] === "phone"
      ) {
        setEditingCheckoutDetails(true);
      }
      return;
    }
    submittingRef.current = true;
    setProblem(null);
    setPhone(parsed.data.phone);
    order.mutate({
      name: parsed.data.name,
      phone: parsed.data.phone,
      payment: parsed.data.payment,
      paymentMethodId: parsed.data.paymentMethodId,
      paymentMethod: parsed.data.paymentMethod,
      fulfillment: parsed.data.fulfillment,
      delivery: parsed.data.delivery,
      lines: parsed.data.lines,
    });
  }

  function scrollToCategory(cat: string) {
    setActiveCategory(cat);
    const el =
      document.getElementById("our-menu-section") ?? document.getElementById(categoryAnchor(cat));
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const hasValidPrefilledCustomer = name.trim().length >= 2 && validatePhilippineMobile(phone).ok;
  const showCompactCustomerCard = hasValidPrefilledCustomer && !editingCheckoutDetails;

  const directionsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${activeCafeName} ${hc.footerLocation || "Counter pickup"}`,
  )}`;

  return (
    <div
      className={`min-h-screen bg-background pb-28 ${customizing && sheetOpen ? "lg:pr-[28rem]" : ""}`}
    >
      {/* 1. Responsive Top Navbar (Royal Blue Dominant · Mascot Logo Left · Pill Search Center on lg+ · Staff + Cart Pills Right) */}
      <header
        data-testid="storefront-header"
        className="sticky top-0 z-30 border-b border-white/15 bg-[#0052FF] text-white shadow-sm shadow-[#0052FF]/20"
      >
        <div
          className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 transition-[min-height] duration-75 sm:px-6 min-h-[var(--hdr-h-m)] sm:min-h-[var(--hdr-h)]"
          style={
            {
              "--hdr-h": `${headerMetrics.headerHeightPx}px`,
              "--hdr-h-m": `${headerMetrics.mobileHeaderHeightPx}px`,
            } as React.CSSProperties
          }
        >
          {/* Left: Roxpresso Mascot Logo */}
          <div className="group/logo relative flex min-w-0 shrink-0 items-center gap-2.5">
            {customizing && !activeLogoDataUrl ? (
              <div className="flex items-center gap-2.5">
                <span
                  className="flex shrink-0 items-center justify-center rounded-xl bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                  style={{
                    width: `${Math.max(32, Math.round(headerMetrics.brandTextSizePx * 1.8))}px`,
                    height: `${Math.max(32, Math.round(headerMetrics.brandTextSizePx * 1.8))}px`,
                  }}
                >
                  <Coffee
                    style={{
                      width: `${Math.max(18, Math.round(headerMetrics.brandTextSizePx * 1.0))}px`,
                      height: `${Math.max(18, Math.round(headerMetrics.brandTextSizePx * 1.0))}px`,
                    }}
                    aria-hidden
                  />
                </span>
                <EditableHomeText
                  editingMode
                  fieldLabel="cafe name"
                  value={draft.cafeName}
                  onChange={(cafeName) => setDraft((prev) => ({ ...prev, cafeName }))}
                  onFocusField={() => focusCustomizerField("cafeName", "text")}
                  className="font-display truncate font-extrabold tracking-tight text-white"
                />
              </div>
            ) : (
              <a href="#top" className="flex min-w-0 items-center gap-2.5">
                {activeLogoDataUrl ? (
                  <>
                    <span className="sr-only">{activeCafeName}</span>
                    <img
                      src={activeLogoDataUrl}
                      alt={`${activeCafeName} logo`}
                      className="h-[var(--logo-h-m)] w-auto shrink-0 object-contain sm:h-[var(--logo-h)]"
                      style={
                        {
                          "--logo-h": `${headerMetrics.logoHeightPx}px`,
                          "--logo-h-m": `${headerMetrics.mobileLogoHeightPx}px`,
                          maxWidth: `${headerMetrics.logoMaxWidthPx}px`,
                        } as React.CSSProperties
                      }
                    />
                  </>
                ) : (
                  <>
                    <span
                      className="flex shrink-0 items-center justify-center rounded-xl bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                      style={{
                        width: `${Math.max(32, Math.round(headerMetrics.brandTextSizePx * 1.8))}px`,
                        height: `${Math.max(32, Math.round(headerMetrics.brandTextSizePx * 1.8))}px`,
                      }}
                    >
                      <Coffee
                        style={{
                          width: `${Math.max(18, Math.round(headerMetrics.brandTextSizePx * 1.0))}px`,
                          height: `${Math.max(18, Math.round(headerMetrics.brandTextSizePx * 1.0))}px`,
                        }}
                        aria-hidden
                      />
                    </span>
                    <span
                      className="font-display truncate font-extrabold tracking-tight text-white"
                      style={{ fontSize: `${headerMetrics.brandTextSizePx}px`, lineHeight: 1.1 }}
                    >
                      {activeCafeName}
                    </span>
                  </>
                )}
              </a>
            )}
            {customizing ? (
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(true);
                  focusCustomizerField("headerLogoSize", "theme");
                }}
                aria-label="Resize header and logo"
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/40 bg-white/15 px-2.5 text-[11px] font-bold text-white whitespace-nowrap shadow-xs backdrop-blur-xs transition-colors hover:bg-white/25"
              >
                <Pencil className="size-3 text-[#FFD400]" aria-hidden />
                <span className="hidden sm:inline">Resize</span>
              </button>
            ) : null}
          </div>

          {/* Center (Desktop lg+): Pill-Shaped Search Bar */}
          <div className="mx-4 hidden max-w-md flex-1 lg:block">
            <div className="group relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-[#FFD400] transition-colors group-focus-within:text-[#0052FF]"
                aria-hidden
              />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search drinks or pastries..."
                aria-label="Search drinks or pastries"
                className="h-10 w-full rounded-full border border-white/25 bg-white/15 pr-10 pl-10 text-sm text-white placeholder:text-white/75 transition-colors focus:border-[#FFD400] focus:bg-white focus:text-foreground focus:placeholder:text-muted-foreground focus:outline-none"
              />
              {menuSearch ? (
                <button
                  type="button"
                  onClick={() => setMenuSearch("")}
                  aria-label="Clear menu search"
                  className="absolute top-1/2 right-2.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30 group-focus-within:bg-secondary group-focus-within:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Right: Editing (admin mode) + Cart Pill */}
          <div className="flex shrink-0 items-center gap-2">
            {customizing ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSheetOpen((v) => !v)}
                className="h-10 gap-1.5 rounded-full border-white/30 bg-white/15 px-3.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-white/25 hover:text-white"
              >
                <Paintbrush className="size-3.5 text-[#FFD400]" aria-hidden />
                <span>Editing</span>
              </Button>
            ) : null}

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              aria-label={cartCount > 0 ? `Open cart with ${cartCount} items` : "Open cart"}
              className="relative inline-flex h-10 min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#FFD400] px-4 text-sm font-extrabold text-[#0B1B3B] whitespace-nowrap shadow-sm transition-transform hover:brightness-95 active:scale-[0.98]"
            >
              <ShoppingBag className="size-4" aria-hidden />
              <span>Cart</span>
              {cartCount > 0 ? (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#0052FF] px-1.5 py-0.5 font-display text-xs font-extrabold leading-none tabular-nums text-white">
                  {cartCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Draggable Bottom Resize Handle (Edit Mode only) */}
        {customizing ? (
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Drag to resize header height and logo"
            data-testid="header-resize-handle"
            onPointerDown={startHeaderResize}
            className={`group/drag absolute inset-x-0 -bottom-2 z-20 flex h-4 cursor-ns-resize touch-none items-center justify-center ${
              resizingHeader ? "bg-[#FFD400]/25" : "hover:bg-[#FFD400]/20"
            }`}
          >
            <div
              className={`flex items-center gap-1.5 rounded-full border border-[#0B1B3B]/15 bg-[#FFD400] px-2.5 py-0.5 text-[10px] font-extrabold text-[#0B1B3B] shadow-sm transition-opacity ${
                resizingHeader ? "opacity-100" : "opacity-80 group-hover/drag:opacity-100"
              }`}
            >
              <span className="h-0.5 w-4 rounded-full bg-[#0B1B3B]/60" aria-hidden />
              <span className="font-mono tabular-nums">
                {headerMetrics.headerHeightPx}px · Logo {headerMetrics.logoHeightPx}px
              </span>
              <span className="h-0.5 w-4 rounded-full bg-[#0B1B3B]/60" aria-hidden />
            </div>
          </div>
        ) : null}
      </header>

      {/* Optional Announcement Strip */}
      {hc.announcementEnabled && (hc.announcementText.trim() || customizing) ? (
        <div className="border-b border-[#0052FF]/15 bg-[#FFD400] text-[#0B1B3B]">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-2 text-center text-xs font-medium sm:px-6">
            <Megaphone className="size-3.5 shrink-0" aria-hidden />
            {hc.announcementBadge.trim() || customizing ? (
              <span className="rounded-full bg-[#0052FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                <EditableHomeText
                  editingMode={customizing}
                  fieldLabel="announcement badge"
                  value={hc.announcementBadge}
                  placeholder="New"
                  onChange={(announcementBadge) => patchDraftHome({ announcementBadge })}
                  onFocusField={() => focusCustomizerField("announcementBadge", "text")}
                />
              </span>
            ) : null}
            <EditableHomeText
              editingMode={customizing}
              fieldLabel="announcement text"
              value={hc.announcementText}
              placeholder="Write your promo or announcement…"
              onChange={(announcementText) => patchDraftHome({ announcementText })}
              onFocusField={() => focusCustomizerField("announcementText", "text")}
              className="font-semibold"
            />
          </div>
        </div>
      ) : null}

      {/* 2. Hero + Loyalty Bento Grid (Mobile: Framed 16:9 Banner | Desktop lg+: 12-Column Grid 8/4) */}
      <section
        id="top"
        aria-label="Featured promotions and loyalty"
        className="mx-auto w-full max-w-7xl px-4 pt-3 sm:px-6 lg:pt-6"
      >
        <div className="lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-6">
          {/* Left 8 Columns on Desktop (Full Width on Mobile): Single-Size 16:9 Promo Carousel */}
          <div
            onTouchStart={(e) => {
              bannerTouchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (bannerTouchStartXRef.current === null || totalPromoSlides <= 1) return;
              const endX = e.changedTouches[0]?.clientX ?? bannerTouchStartXRef.current;
              const delta = endX - bannerTouchStartXRef.current;
              bannerTouchStartXRef.current = null;
              if (Math.abs(delta) > 40) {
                if (delta < 0) goNextBannerSlide();
                else goPrevBannerSlide();
              }
            }}
            className="relative overflow-hidden rounded-2xl bg-[#0052FF] text-white shadow-md shadow-[#0052FF]/15 sm:rounded-3xl lg:col-span-8 lg:shadow-lg"
          >
            {/* One Universal Size (16:9) Across Mobile & Desktop */}
            <div className="relative aspect-[16/9] w-full overflow-hidden">
              {customizing ? (
                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(true);
                    setActiveTab("banner");
                  }}
                  className="absolute right-3 top-3 z-30 inline-flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3.5 text-[11px] font-bold text-white backdrop-blur-xs transition-colors hover:bg-black/75"
                >
                  <Paintbrush className="size-3.5 text-[#FFD400]" aria-hidden />
                  <span>Edit Banner Slides</span>
                </button>
              ) : null}

              {(() => {
                const activeCustomSlide = hasCustomSlides
                  ? (customSlides[activeBannerSlide] ?? customSlides[0]!)
                  : null;
                const customHasOverlay = Boolean(
                  activeCustomSlide &&
                  (activeCustomSlide.badge?.trim() ||
                    activeCustomSlide.title?.trim() ||
                    activeCustomSlide.subtitle?.trim() ||
                    activeCustomSlide.buttonText?.trim()),
                );

                // Bottom-left CTA element (anchored at bottom-left of banner per design guide)
                let bottomLeftButton: React.ReactNode = null;
                if (activeCustomSlide) {
                  if (activeCustomSlide.buttonText?.trim()) {
                    const btnBg = activeCustomSlide.buttonBgColor || "#FFD400";
                    const btnText = activeCustomSlide.buttonTextColor || "#0B1B3B";
                    const isMenuScrollAction = activeCustomSlide.actionType === "menu";
                    bottomLeftButton = (
                      <button
                        type="button"
                        onClick={() => handleCustomSlideAction(activeCustomSlide)}
                        style={{ backgroundColor: btnBg, color: btnText }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 font-display text-[11px] font-extrabold uppercase tracking-wide whitespace-nowrap shadow-md shadow-black/15 transition-transform active:scale-[0.98] sm:h-10 sm:px-5 sm:text-xs"
                      >
                        <span>{activeCustomSlide.buttonText.trim()}</span>
                        {isMenuScrollAction ? (
                          <ArrowDown className="size-3.5" aria-hidden />
                        ) : (
                          <ArrowRight className="size-3.5" aria-hidden />
                        )}
                      </button>
                    );
                  }
                } else if (activeBannerSlide === 0) {
                  if (categories[0] || customizing) {
                    bottomLeftButton = customizing ? (
                      <div className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FFD400] px-3.5 text-[11px] font-extrabold uppercase tracking-wide text-[#0B1B3B] sm:h-10 sm:px-5 sm:text-xs">
                        <EditableHomeText
                          editingMode
                          fieldLabel="primary button"
                          value={hc.heroPrimaryCta}
                          onChange={(heroPrimaryCta) => patchDraftHome({ heroPrimaryCta })}
                          onFocusField={() => focusCustomizerField("heroPrimaryCta", "text")}
                        />
                        <ArrowDown className="size-3.5" aria-hidden />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => scrollToCategory("All")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FFD400] px-3.5 font-display text-[11px] font-extrabold uppercase tracking-wide text-[#0B1B3B] whitespace-nowrap shadow-md shadow-black/15 transition-transform active:scale-[0.98] sm:h-10 sm:px-5 sm:text-xs"
                      >
                        <span>{hc.heroPrimaryCta || "Browse menu"}</span>
                        <ArrowDown className="size-3.5" aria-hidden />
                      </button>
                    );
                  }
                } else if (activeBannerSlide === 1 && featuredItem) {
                  if (shop.open && !featuredItem.soldOut) {
                    bottomLeftButton = (
                      <button
                        type="button"
                        onClick={() => handleMenuItemAddClick(featuredItem)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FFD400] px-3.5 font-display text-[11px] font-extrabold uppercase tracking-wide text-[#0B1B3B] whitespace-nowrap shadow-md shadow-black/15 transition-transform active:scale-[0.98] sm:h-10 sm:px-5 sm:text-xs"
                      >
                        <span>{fb?.bannerButtonText?.trim() || `Order ${featuredItem.name}`}</span>
                        <ArrowRight className="size-3.5" aria-hidden />
                      </button>
                    );
                  }
                } else {
                  bottomLeftButton = (
                    <button
                      type="button"
                      onClick={() => {
                        if (shop.loyalty?.enabled) {
                          setStampModalOpen(true);
                        } else if (categories.length > 0) {
                          scrollToCategory(categories[categories.length - 1]!);
                        }
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FFD400] px-3.5 font-display text-[11px] font-extrabold uppercase tracking-wide text-[#0B1B3B] whitespace-nowrap shadow-md shadow-black/15 transition-transform active:scale-[0.98] sm:h-10 sm:px-5 sm:text-xs"
                    >
                      <span>
                        {shop.loyalty?.enabled
                          ? shop.loyalty.mode === "points"
                            ? "Open Points Card"
                            : "Open Stamp Card"
                          : "Explore Pastries"}
                      </span>
                      <ArrowRight className="size-3.5" aria-hidden />
                    </button>
                  );
                }

                return (
                  <>
                    {/* Slide Backdrop Artwork */}
                    {activeCustomSlide ? (
                      <>
                        <img
                          src={
                            resolveMenuImage(activeCustomSlide.imageUrl, menuImages) ||
                            activeCustomSlide.imageUrl
                          }
                          alt={
                            activeCustomSlide.title?.trim() ||
                            `Promo banner ${activeBannerSlide + 1}`
                          }
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 size-full object-cover object-center"
                        />
                        {(activeCustomSlide.overlayDim ?? 0) > 0 ? (
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={{
                              backgroundColor: `rgba(0, 0, 0, ${(activeCustomSlide.overlayDim ?? 0) / 100})`,
                            }}
                            aria-hidden
                          />
                        ) : null}
                      </>
                    ) : activeBannerSlide === 0 ? (
                      <img
                        src={primaryBannerSrc}
                        alt={resolveHomeTemplate(hc.heroTitle, activeCafeName)}
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 size-full object-cover object-center"
                      />
                    ) : (
                      <>
                        <img
                          src={activeBannerSlide === 1 ? featuredSlideImg : thirdSlideImg}
                          alt={
                            activeBannerSlide === 1
                              ? (featuredItem?.name ?? "Signature coffee promo")
                              : "Loyalty & pairing promo"
                          }
                          referrerPolicy="no-referrer"
                          className="pointer-events-none absolute inset-0 size-full object-cover object-center sm:hidden"
                        />
                        <div
                          className="pointer-events-none absolute -right-16 -top-16 hidden size-72 rounded-full bg-[#FFD400]/20 blur-3xl sm:block"
                          aria-hidden
                        />
                      </>
                    )}

                    {/* Unified Flex Column: Top/Middle Promo Copy + Pinned Bottom Action/Controls Bar */}
                    <div className="relative z-10 flex size-full flex-col justify-between p-4 sm:p-6 lg:p-7">
                      {/* Top Content Area */}
                      <div className="min-h-0 flex-1">
                        {!activeCustomSlide && !shop.open ? (
                          <p
                            role="status"
                            className="mb-1.5 inline-block rounded-lg bg-brand-orange px-2.5 py-0.5 text-[10px] font-semibold text-white sm:mb-2 sm:px-3 sm:py-1 sm:text-xs"
                          >
                            <EditableHomeText
                              editingMode={customizing}
                              fieldLabel="paused ordering notice"
                              value={hc.closedNotice}
                              onChange={(closedNotice) => patchDraftHome({ closedNotice })}
                              onFocusField={() => focusCustomizerField("closedNotice", "text")}
                            />
                          </p>
                        ) : null}

                        {activeCustomSlide ? (
                          customHasOverlay ? (
                            <div
                              className={`max-w-lg space-y-1 sm:space-y-2 ${
                                activeCustomSlide.textAlign === "center"
                                  ? "mx-auto text-center"
                                  : "text-left"
                              }`}
                              style={{ color: activeCustomSlide.textColor || "#FFFFFF" }}
                            >
                              {activeCustomSlide.badge?.trim() ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B1B3B] sm:text-[10px]"
                                  style={{
                                    backgroundColor: activeCustomSlide.badgeBgColor || "#FFD400",
                                  }}
                                >
                                  <Star className="size-2.5 fill-current" aria-hidden />
                                  {activeCustomSlide.badge.trim()}
                                </span>
                              ) : null}
                              {activeCustomSlide.title?.trim() ? (
                                <h1
                                  className="font-display font-extrabold tracking-tight [text-wrap:balance]"
                                  style={{
                                    fontSize: "clamp(1.15rem, 3.2vw, 2.5rem)",
                                    lineHeight: 1.08,
                                  }}
                                >
                                  {activeCustomSlide.title.trim()}
                                </h1>
                              ) : null}
                              {activeCustomSlide.subtitle?.trim() ? (
                                <p
                                  className={`line-clamp-2 max-w-md text-[11px] leading-snug opacity-90 sm:text-sm ${
                                    activeCustomSlide.textAlign === "center" ? "mx-auto" : ""
                                  }`}
                                >
                                  {activeCustomSlide.subtitle.trim()}
                                </p>
                              ) : null}
                            </div>
                          ) : null
                        ) : activeBannerSlide === 0 ? (
                          <div className="max-w-lg space-y-1 sm:space-y-2.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFD400] px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B1B3B] sm:text-[10px]">
                              <Star className="size-2.5 fill-current" aria-hidden />
                              <EditableHomeText
                                editingMode={customizing}
                                fieldLabel="hero eyebrow"
                                value={hc.heroEyebrow}
                                onChange={(heroEyebrow) => patchDraftHome({ heroEyebrow })}
                                onFocusField={() => focusCustomizerField("heroEyebrow", "text")}
                              />
                            </span>

                            <h1
                              className="font-display font-extrabold tracking-tight text-white [text-wrap:balance]"
                              style={{
                                fontSize: "clamp(1.15rem, 3.3vw, 2.65rem)",
                                lineHeight: 1.07,
                              }}
                            >
                              <EditableHomeText
                                editingMode={customizing}
                                fieldLabel="hero headline"
                                value={hc.heroTitle}
                                displayValue={resolveHomeTemplate(hc.heroTitle, activeCafeName)}
                                onChange={(heroTitle) => patchDraftHome({ heroTitle })}
                                onFocusField={() => focusCustomizerField("heroTitle", "text")}
                              />
                            </h1>

                            <p className="hidden max-w-md text-xs leading-snug text-white/90 sm:line-clamp-2 sm:block sm:text-sm">
                              <EditableHomeText
                                editingMode={customizing}
                                multiline
                                fieldLabel="hero subtitle"
                                value={hc.heroSubtitle}
                                onChange={(heroSubtitle) => patchDraftHome({ heroSubtitle })}
                                onFocusField={() => focusCustomizerField("heroSubtitle", "text")}
                              />
                            </p>

                            <p className="pt-0.5 text-[11px] font-bold text-white/95 sm:text-sm">
                              <span className="uppercase tracking-wider text-[#FFD400]">
                                Starting at:{" "}
                              </span>
                              <span className="font-display text-sm font-black tabular-nums text-white sm:text-lg">
                                {money(lowestDrinkPrice, shop.currency)}
                              </span>
                            </p>
                          </div>
                        ) : activeBannerSlide === 1 && featuredItem ? (
                          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_160px] lg:grid-cols-[minmax(0,1fr)_200px]">
                            <div className="space-y-1 sm:space-y-2.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFD400] px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B1B3B] sm:text-[10px]">
                                <Star className="size-2.5 fill-current" aria-hidden />
                                {fb?.badge?.trim() || "House Favorite Promo"}
                              </span>
                              <h2
                                className="font-display font-extrabold tracking-tight text-white [text-wrap:balance]"
                                style={{
                                  fontSize: "clamp(1.15rem, 3.3vw, 2.55rem)",
                                  lineHeight: 1.07,
                                }}
                              >
                                {fb?.bannerTitle?.trim() || featuredItem.name}
                              </h2>
                              <p className="hidden max-w-md text-xs leading-snug text-white/90 sm:line-clamp-2 sm:block sm:text-sm">
                                {fb?.bannerDescription?.trim() ||
                                  fb?.tagline?.trim() ||
                                  getMenuItemDisplayInfo(featuredItem).description}
                              </p>
                              <p className="pt-0.5 text-[11px] font-bold text-white/95 sm:text-sm">
                                <span className="uppercase tracking-wider text-[#FFD400]">
                                  Featured cup:{" "}
                                </span>
                                <span className="font-display text-sm font-black tabular-nums text-white sm:text-lg">
                                  {money(featuredItem.price, shop.currency)}
                                </span>
                              </p>
                            </div>

                            <div className="hidden aspect-square w-[160px] overflow-hidden rounded-2xl border-2 border-white/30 bg-white/10 shadow-xl sm:block lg:w-[200px]">
                              <img
                                src={featuredSlideImg}
                                alt={featuredItem.name}
                                referrerPolicy="no-referrer"
                                className="size-full object-cover"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_160px] lg:grid-cols-[minmax(0,1fr)_200px]">
                            <div className="space-y-1 sm:space-y-2.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFD400] px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B1B3B] sm:text-[10px]">
                                <Star className="size-2.5 fill-current" aria-hidden />
                                {shop.loyalty?.enabled
                                  ? "Loyalty Rewards Promo"
                                  : "Coffee & Pastry Pairing"}
                              </span>
                              <h2
                                className="font-display font-extrabold tracking-tight text-white [text-wrap:balance]"
                                style={{
                                  fontSize: "clamp(1.15rem, 3.1vw, 2.45rem)",
                                  lineHeight: 1.07,
                                }}
                              >
                                {shop.loyalty?.enabled
                                  ? shop.loyalty.mode === "points"
                                    ? `Earn ${shop.loyalty.pointsToRedeem} points, enjoy a reward`
                                    : `Collect ${shop.loyalty.stampsNeeded} stamps, enjoy a free drink`
                                  : "Pair your favorite espresso with freshly baked treats"}
                              </h2>
                              <p className="hidden max-w-md text-xs leading-snug text-white/90 sm:line-clamp-2 sm:block sm:text-sm">
                                {shop.loyalty?.enabled
                                  ? shop.loyalty.mode === "points"
                                    ? `Order ahead with your mobile number to earn 1 pt per ${shop.currency}${shop.loyalty.pointsPerPeso} and redeem ${shop.loyalty.rewardLabel} at the counter.`
                                    : "Order ahead with your mobile number to earn stamps automatically and redeem rewards at the counter."
                                  : "Warm cookies, banana bread, and ensaymada baked fresh daily for your pickup order."}
                              </p>
                              <p className="pt-0.5 text-[11px] font-bold text-white/95 sm:text-sm">
                                <span className="uppercase tracking-wider text-[#FFD400]">
                                  {shop.loyalty?.enabled ? "Member perk: " : "Baked daily: "}
                                </span>
                                <span className="font-display text-sm font-black text-white sm:text-lg">
                                  {shop.loyalty?.enabled
                                    ? "Free Cup"
                                    : pastryItem
                                      ? money(pastryItem.price, shop.currency)
                                      : "Fresh"}
                                </span>
                              </p>
                            </div>

                            <div className="hidden aspect-square w-[160px] overflow-hidden rounded-2xl border-2 border-white/30 bg-white/10 shadow-xl sm:block lg:w-[200px]">
                              <img
                                src={thirdSlideImg}
                                alt={pastryItem?.name ?? "Fresh pastry"}
                                referrerPolicy="no-referrer"
                                className="size-full object-cover"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Pinned Bottom Row: Bottom-Left CTA Pill · Centered Dots · Bottom-Right Circular Arrows */}
                      <div className="z-20 mt-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center">{bottomLeftButton}</div>

                        {totalPromoSlides > 1 ? (
                          <>
                            {showBannerDots ? (
                              <div
                                className="flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-xs"
                                role="tablist"
                                aria-label="Promo slides"
                              >
                                {Array.from({ length: totalPromoSlides }, (_, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    role="tab"
                                    aria-selected={activeBannerSlide === idx}
                                    aria-label={`Show promo slide ${idx + 1}`}
                                    onClick={() => selectBannerSlide(idx, true)}
                                    className={`h-1.5 rounded-full transition-all sm:h-2 ${
                                      activeBannerSlide === idx
                                        ? "w-5 bg-[#FFD400] sm:w-6"
                                        : "w-1.5 bg-white/55 hover:bg-white sm:w-2"
                                    }`}
                                  />
                                ))}
                              </div>
                            ) : null}

                            {showBannerArrows ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={goPrevBannerSlide}
                                  aria-label="Previous promo slide"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-[#0052FF] shadow-sm transition-transform hover:bg-white active:scale-95 sm:size-8"
                                >
                                  <ChevronLeft className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={goNextBannerSlide}
                                  aria-label="Next promo slide"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-[#0052FF] shadow-sm transition-transform hover:bg-white active:scale-95 sm:size-8"
                                >
                                  <ChevronRight className="size-4" />
                                </button>
                              </div>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Right 4 Columns on Desktop (lg+): Stacked Stamp Card (2x4 Circular Slots) + Live Order Tracker */}
          <div className="hidden lg:col-span-4 lg:flex lg:flex-col lg:gap-4">
            <CustomerUtilityBar
              variant="bento-stamp"
              renderDialogs
              editModalOpen={editDetailsModalOpen}
              onEditModalOpenChange={setEditDetailsModalOpen}
              savedDetails={savedDetails}
              loyaltySettings={shop.loyalty}
              showReviewsLink={shop.reviewRewards?.enabled !== false}
              loyaltyCustomer={savedLoyaltyQuery.data}
              loyaltyLoading={Boolean(savedLoyaltyPhone && savedLoyaltyQuery.isPending)}
              stampModalOpen={stampModalOpen}
              onStampModalOpenChange={setStampModalOpen}
              onLookupLoyalty={async (normalizedPhone) => {
                const res = await callLookupLoyalty({ data: { phone: normalizedPhone } });
                queryClient.setQueryData(["customer-loyalty", normalizedPhone], res);
                return res;
              }}
              onSetPin={async (customerPhone, pin) => {
                const res = await callSetPin({ data: { phone: customerPhone, pin } });
                if (res.ok) {
                  queryClient.setQueryData(["customer-loyalty", customerPhone], res.customer);
                }
                return res;
              }}
              onGenerateClaimCode={async (customerPhone, pin) => {
                const res = await callCreateClaimCode({ data: { phone: customerPhone, pin } });
                if (res.ok) {
                  queryClient.setQueryData(["customer-loyalty", customerPhone], res.customer);
                }
                return res;
              }}
              onSaveDetails={handleSaveSavedDetails}
              onClearDetails={handleClearSavedDetails}
              previousOrders={hydratedClient && !customizing ? previousOrders : []}
              loadingOrders={Boolean(
                hydratedClient &&
                !customizing &&
                previousOrdersQuery.isPending &&
                guestProofs.length > 0,
              )}
              currency={shop.currency}
              shopOpen={shop.open}
              onOrderAgain={handleOrderAgain}
              onClearHistory={() => void handleClearOrderHistory()}
            />

            {/* Live Order Tracker Banner (Stacked directly below Stamp Card to match Hero Height) */}
            {activeRecentOrders.length > 0 ? (
              <div className="space-y-2.5">
                {activeRecentOrders.slice(0, 2).map((latestOrder) => (
                  <div
                    key={latestOrder.id}
                    role="status"
                    aria-live="polite"
                    className={
                      isExcludedStatus(latestOrder.status)
                        ? "flex items-center justify-between gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-foreground"
                        : latestOrder.status === "ready"
                          ? "flex items-center justify-between gap-2.5 rounded-2xl border border-[#0052FF]/20 bg-[#FFD400] px-4 py-3.5 text-[#0B1B3B] shadow-xs"
                          : "flex items-center justify-between gap-2.5 rounded-2xl border border-[#0052FF]/20 bg-[#0052FF]/[0.06] px-4 py-3.5 text-foreground"
                    }
                  >
                    <Link
                      to="/order/$id"
                      params={{ id: latestOrder.id }}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0052FF] text-[#FFD400]">
                        <Bell className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-display truncate text-xs font-extrabold">
                          Order #{latestOrder.number} ·{" "}
                          {latestOrder.status === "declined"
                            ? "Declined"
                            : latestOrder.status === "cancelled"
                              ? "Cancelled"
                              : latestOrder.status === "voided"
                                ? "Voided"
                                : latestOrder.status === "ready"
                                  ? "Ready for pickup"
                                  : latestOrder.status === "preparing"
                                    ? "Being made now"
                                    : "Received"}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {latestOrder.statusNote || "Tap to view live pickup tracker"}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFD400] px-3 py-1 text-[11px] font-extrabold text-[#0B1B3B] shadow-2xs">
                        Track
                        <ArrowRight className="size-3" aria-hidden />
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => dismissOrderBanner(latestOrder.id)}
                      aria-label={`Dismiss order #${latestOrder.number} status banner`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/90 bg-card px-4 py-3.5 shadow-2xs">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0052FF]/10 text-[#0052FF]">
                    <Clock className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display truncate text-xs font-extrabold text-foreground">
                      {shop.open ? "Live Order Tracker · Open" : "Online Ordering Paused"}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {shop.open
                        ? "Self pick-up ready in 10–15 mins"
                        : hc.closedNotice || "Check back soon for counter pickup"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-[#FFD400] px-2.5 py-1 text-[10px] font-extrabold text-[#0B1B3B]">
                  {shop.open ? "ASAP" : "Paused"}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Mobile-only Overlapping Utility Card + Active Order Trackers (< lg) */}
        <div className="lg:hidden">
          <CustomerUtilityBar
            renderDialogs={false}
            editModalOpen={editDetailsModalOpen}
            onEditModalOpenChange={setEditDetailsModalOpen}
            savedDetails={savedDetails}
            loyaltySettings={shop.loyalty}
            showReviewsLink={shop.reviewRewards?.enabled !== false}
            loyaltyCustomer={savedLoyaltyQuery.data}
            loyaltyLoading={Boolean(savedLoyaltyPhone && savedLoyaltyQuery.isPending)}
            stampModalOpen={stampModalOpen}
            onStampModalOpenChange={setStampModalOpen}
            onLookupLoyalty={async (normalizedPhone) => {
              const res = await callLookupLoyalty({ data: { phone: normalizedPhone } });
              queryClient.setQueryData(["customer-loyalty", normalizedPhone], res);
              return res;
            }}
            onSetPin={async (customerPhone, pin) => {
              const res = await callSetPin({ data: { phone: customerPhone, pin } });
              if (res.ok) {
                queryClient.setQueryData(["customer-loyalty", customerPhone], res.customer);
              }
              return res;
            }}
            onGenerateClaimCode={async (customerPhone, pin) => {
              const res = await callCreateClaimCode({ data: { phone: customerPhone, pin } });
              if (res.ok) {
                queryClient.setQueryData(["customer-loyalty", customerPhone], res.customer);
              }
              return res;
            }}
            onSaveDetails={handleSaveSavedDetails}
            onClearDetails={handleClearSavedDetails}
            previousOrders={hydratedClient && !customizing ? previousOrders : []}
            loadingOrders={Boolean(
              hydratedClient &&
              !customizing &&
              previousOrdersQuery.isPending &&
              guestProofs.length > 0,
            )}
            currency={shop.currency}
            shopOpen={shop.open}
            items={shop.items}
            onOrderAgain={handleOrderAgain}
            onClearHistory={() => void handleClearOrderHistory()}
          />

          {activeRecentOrders.length > 0 ? (
            <section aria-label="Active orders" className="mt-3.5 space-y-2">
              {activeRecentOrders.map((latestOrder) => (
                <div
                  key={latestOrder.id}
                  role="status"
                  aria-live="polite"
                  className={
                    isExcludedStatus(latestOrder.status)
                      ? "flex items-center justify-between gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-foreground"
                      : latestOrder.status === "ready"
                        ? "flex items-center justify-between gap-2.5 rounded-2xl border border-[#0052FF]/25 bg-[#FFD400] px-3.5 py-2.5 text-[#0B1B3B]"
                        : "flex items-center justify-between gap-2.5 rounded-2xl border border-border/90 bg-card px-3.5 py-2.5 text-card-foreground shadow-2xs"
                  }
                >
                  <Link
                    to="/order/$id"
                    params={{ id: latestOrder.id }}
                    className="flex min-w-0 flex-1 items-center gap-2.5"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#0052FF]/10 text-[#0052FF]">
                      <Bell className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display flex items-center gap-1.5 truncate text-xs font-extrabold sm:text-sm">
                        <span className="truncate">
                          Order #{latestOrder.number} ·{" "}
                          {latestOrder.status === "declined"
                            ? "Declined"
                            : latestOrder.status === "cancelled"
                              ? "Cancelled"
                              : latestOrder.status === "voided"
                                ? "Voided"
                                : latestOrder.status === "ready"
                                  ? "Ready for pickup"
                                  : latestOrder.status === "preparing"
                                    ? "Being made now"
                                    : "Received"}
                        </span>
                        {!isExcludedStatus(latestOrder.status) ? (
                          <span
                            className="inline-block size-2 shrink-0 rounded-full bg-emerald-500"
                            aria-hidden
                          />
                        ) : null}
                      </p>
                      {latestOrder.statusNote ? (
                        <p className="truncate text-[11px] opacity-85">{latestOrder.statusNote}</p>
                      ) : null}
                    </div>
                    <span className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#FFD400] px-3.5 text-xs font-extrabold text-[#0B1B3B] shadow-2xs">
                      Track
                      <ArrowRight className="size-3.5" aria-hidden />
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => dismissOrderBanner(latestOrder.id)}
                    aria-label={`Dismiss order #${latestOrder.number} status banner`}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full opacity-65 transition-opacity hover:opacity-100"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </section>
          ) : null}
        </div>

        {/* 3. Desktop Order Again Row (Horizontal 3- or 4-Column Row with "Clear" Aligned Right) */}
        <div className="hidden lg:block">
          <OrderAgainRow
            className="mt-7"
            previousOrders={hydratedClient && !customizing ? previousOrders : []}
            loadingOrders={Boolean(
              hydratedClient &&
              !customizing &&
              previousOrdersQuery.isPending &&
              guestProofs.length > 0,
            )}
            currency={shop.currency}
            shopOpen={shop.open}
            items={shop.items}
            onOrderAgain={handleOrderAgain}
            onClearHistory={() => void handleClearOrderHistory()}
          />
        </div>

        {/* 4. Menu Section: "Our Menu" + Pill Category Filter Chips on Same Row + 4-Column Card Grid */}
        <section id="our-menu-section" className="mt-7 scroll-mt-20 lg:mt-9">
          {shop.items.length > 0 ? (
            <div className="space-y-3.5 pb-5">
              {/* Mobile Pill Search Bar (Desktop search lives in top navbar) */}
              <div className="lg:hidden">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-[#0052FF]"
                    aria-hidden
                  />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search drinks or pastries..."
                    aria-label="Search menu"
                    className="h-11 w-full rounded-full border border-border bg-card pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-[#0052FF] focus:outline-none"
                  />
                  {menuSearch ? (
                    <button
                      type="button"
                      onClick={() => setMenuSearch("")}
                      aria-label="Clear menu search"
                      className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-secondary text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Menu Title + View Mode Switcher + Category Filter Chips */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                      Our Menu
                    </h2>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {
                        filteredMenuItems.filter((i) =>
                          itemMatchesCategory(i, activeCategory, shop.homeContent),
                        ).length
                      }{" "}
                      items
                    </span>
                  </div>

                  <MenuViewModeSwitcher value={menuViewMode} onChange={handleMenuViewModeChange} />
                </div>

                {categories.length > 1 ? (
                  <nav
                    aria-label="Menu categories"
                    className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {["All", ...categories].map((cat) => {
                      const active = activeCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveCategory(cat)}
                          aria-pressed={active}
                          className={`min-h-[40px] shrink-0 rounded-full px-4 text-sm font-bold whitespace-nowrap transition-all ${
                            active
                              ? "bg-[#0052FF] text-white shadow-sm shadow-[#0052FF]/25"
                              : "border border-border bg-card text-foreground hover:border-[#0052FF]/40 hover:text-[#0052FF]"
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </nav>
                ) : null}
              </div>

              {/* Admin-Only Live Liquid-Gooey Menu Grid Resizer (Visible only in Admin Live Editor) */}
              {customizing && menuViewMode === "grid" ? (
                <div
                  data-testid="admin-menu-grid-resizer"
                  className="rounded-2xl border border-[#0052FF]/25 bg-card/95 p-4 shadow-sm"
                >
                  <MenuGridResizerPanel
                    homeContent={hc}
                    onPatchHome={patchDraftHome}
                    layout="inline"
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Empty Menu State */}
          {shop.items.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-card py-14 text-center">
              <p className="font-display text-lg font-bold text-foreground">
                <EditableHomeText
                  editingMode={customizing}
                  fieldLabel="empty menu heading"
                  value={hc.menuEmptyTitle}
                  onChange={(menuEmptyTitle) => patchDraftHome({ menuEmptyTitle })}
                  onFocusField={() => focusCustomizerField("menuEmptyTitle", "text")}
                />
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                <EditableHomeText
                  editingMode={customizing}
                  fieldLabel="empty menu description"
                  value={hc.menuEmptySubtitle}
                  onChange={(menuEmptySubtitle) => patchDraftHome({ menuEmptySubtitle })}
                  onFocusField={() => focusCustomizerField("menuEmptySubtitle", "text")}
                />
              </p>
            </div>
          ) : filteredMenuItems.filter((i) =>
              itemMatchesCategory(i, activeCategory, shop.homeContent),
            ).length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-card py-12 text-center">
              <p className="font-display text-base font-bold text-foreground">No matching items</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Try a different drink or pastry name.
              </p>
            </div>
          ) : null}

          {/* Menu Items — Grid / List / Compact View Modes */}
          <div className="space-y-8">
            {categories
              .filter(
                (cat) =>
                  activeCategory === "All" || activeCategory.toLowerCase() === cat.toLowerCase(),
              )
              .map((category, c) => {
                const categoryItems = sortMenuItemsForCategory(
                  filteredMenuItems.filter((i) =>
                    itemMatchesCategory(i, category, shop.homeContent),
                  ),
                  category,
                  shop.homeContent,
                );
                if (categoryItems.length === 0) return null;
                return (
                  <div key={category} id={categoryAnchor(category)} className="scroll-mt-24">
                    {activeCategory === "All" ? (
                      <div className="mb-3.5 flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-lg font-extrabold tracking-tight text-foreground">
                          {category}
                        </h3>
                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                          {categoryItems.length} {categoryItems.length === 1 ? "item" : "items"}
                        </span>
                      </div>
                    ) : null}

                    {menuViewMode === "grid" ? (
                      (() => {
                        const gridLayout = resolveMenuGridLayout(hc);
                        const descClampClass =
                          gridLayout.descLines === 1
                            ? "line-clamp-1"
                            : gridLayout.descLines === 3
                              ? "line-clamp-3"
                              : "line-clamp-2";
                        return (
                          <ul
                            data-testid="storefront-menu-grid"
                            data-grid-tier={gridLayout.sizeTier}
                            className={`grid transition-all duration-200 ${gridLayout.gridColsClass}`}
                            style={{ gap: `${gridLayout.gapPx}px` }}
                          >
                            {categoryItems.map((item) => {
                              const info = getMenuItemDisplayInfo(item);
                              const qtyInCart = qtyByItemId[item.id] ?? 0;
                              const badgeLabel = resolveMenuItemBadge(hc, item.id, featuredItemId);

                              return (
                                <li
                                  key={item.id}
                                  className={`group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-2xs transition-all duration-200 hover:border-[#0052FF]/40 hover:shadow-md ${
                                    qtyInCart > 0
                                      ? "border-[#0052FF]/50 ring-1 ring-[#0052FF]/20"
                                      : "border-border/90"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={item.soldOut || !shop.open}
                                    onClick={() => handleMenuItemAddClick(item)}
                                    aria-label={
                                      info.isDrink
                                        ? `Customize and add ${item.name}`
                                        : `Add ${item.name}`
                                    }
                                    className={`block w-full text-left ${
                                      item.soldOut || !shop.open
                                        ? "cursor-default"
                                        : "cursor-pointer"
                                    }`}
                                  >
                                    <MenuThumbnail
                                      item={item}
                                      eager={c === 0}
                                      badgeLabel={badgeLabel}
                                    />
                                  </button>

                                  <div
                                    className="flex flex-1 flex-col justify-between"
                                    style={{
                                      padding: `${gridLayout.cardPaddingPx}px`,
                                      gap: `${gridLayout.contentGapPx}px`,
                                    }}
                                  >
                                    <button
                                      type="button"
                                      disabled={item.soldOut || !shop.open}
                                      onClick={() => handleMenuItemAddClick(item)}
                                      className="min-w-0 text-left"
                                    >
                                      <h4
                                        className="font-display line-clamp-2 font-bold leading-snug text-foreground"
                                        style={{ fontSize: `${gridLayout.titleSizePx}px` }}
                                      >
                                        {item.name}
                                      </h4>
                                      {gridLayout.descLines > 0 ? (
                                        <p
                                          className={`mt-0.5 text-xs text-muted-foreground ${descClampClass}`}
                                        >
                                          {info.description || info.orderingCue}
                                        </p>
                                      ) : null}
                                    </button>

                                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                                      <span
                                        className="font-display font-extrabold tabular-nums text-[#0052FF]"
                                        style={{ fontSize: `${gridLayout.priceSizePx}px` }}
                                      >
                                        {money(item.price, shop.currency)}
                                      </span>

                                      <MenuQuantityStepper
                                        qty={qtyInCart}
                                        itemName={item.name}
                                        soldOut={item.soldOut}
                                        disabled={!shop.open}
                                        size={gridLayout.stepperSize}
                                        addAriaLabel={
                                          info.isDrink
                                            ? `Customize and add ${item.name}`
                                            : `Add ${item.name}`
                                        }
                                        onAdd={() => handleMenuItemAddClick(item)}
                                        onIncrement={() => adjustItemQty(item, 1)}
                                        onDecrement={() => adjustItemQty(item, -1)}
                                      />
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        );
                      })()
                    ) : menuViewMode === "list" ? (
                      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {categoryItems.map((item) => {
                          const info = getMenuItemDisplayInfo(item);
                          const qtyInCart = qtyByItemId[item.id] ?? 0;
                          const badgeLabel = resolveMenuItemBadge(hc, item.id, featuredItemId);
                          const src = resolveMenuImage(item.image, menuImages);

                          return (
                            <li
                              key={item.id}
                              className={`group flex items-stretch gap-3.5 overflow-hidden rounded-2xl border bg-card p-3 shadow-2xs transition-all duration-200 hover:border-[#0052FF]/40 hover:shadow-sm ${
                                qtyInCart > 0
                                  ? "border-[#0052FF]/50 ring-1 ring-[#0052FF]/20"
                                  : "border-border/90"
                              }`}
                            >
                              <button
                                type="button"
                                disabled={item.soldOut || !shop.open}
                                onClick={() => handleMenuItemAddClick(item)}
                                aria-label={
                                  info.isDrink
                                    ? `Customize and add ${item.name}`
                                    : `Add ${item.name}`
                                }
                                className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-secondary/75 sm:size-28"
                              >
                                {src ? (
                                  <img
                                    src={src}
                                    alt={item.name}
                                    loading={c === 0 ? "eager" : "lazy"}
                                    referrerPolicy="no-referrer"
                                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                  />
                                ) : (
                                  <div className="flex size-full items-center justify-center">
                                    <Coffee
                                      className="size-7 text-muted-foreground/55"
                                      aria-hidden
                                    />
                                  </div>
                                )}
                                {badgeLabel && !item.soldOut ? (
                                  <span className="absolute left-1.5 top-1.5 inline-flex max-w-[calc(100%-0.75rem)] items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-bold text-[#0B1B3B] shadow-xs">
                                    <Star className="size-2.5 shrink-0 fill-[#FFD400] text-[#FFD400]" />
                                    <span className="truncate">{badgeLabel}</span>
                                  </span>
                                ) : null}
                              </button>

                              <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                                <button
                                  type="button"
                                  disabled={item.soldOut || !shop.open}
                                  onClick={() => handleMenuItemAddClick(item)}
                                  className="min-w-0 text-left"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <h4 className="font-display truncate text-sm font-bold text-foreground sm:text-base">
                                      {item.name}
                                    </h4>
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                    {info.description || info.orderingCue}
                                  </p>
                                  <p className="mt-1 text-[11px] font-medium text-[#0052FF]/80">
                                    {info.orderingCue}
                                  </p>
                                </button>

                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-display text-base font-extrabold tabular-nums text-[#0052FF] sm:text-lg">
                                    {money(item.price, shop.currency)}
                                  </span>

                                  <MenuQuantityStepper
                                    qty={qtyInCart}
                                    itemName={item.name}
                                    soldOut={item.soldOut}
                                    disabled={!shop.open}
                                    addAriaLabel={
                                      info.isDrink
                                        ? `Customize and add ${item.name}`
                                        : `Add ${item.name}`
                                    }
                                    onAdd={() => handleMenuItemAddClick(item)}
                                    onIncrement={() => adjustItemQty(item, 1)}
                                    onDecrement={() => adjustItemQty(item, -1)}
                                  />
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {categoryItems.map((item) => {
                          const info = getMenuItemDisplayInfo(item);
                          const qtyInCart = qtyByItemId[item.id] ?? 0;
                          const badgeLabel = resolveMenuItemBadge(hc, item.id, featuredItemId);
                          const src = resolveMenuImage(item.image, menuImages);

                          return (
                            <li
                              key={item.id}
                              className={`flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2.5 shadow-2xs transition-colors hover:border-[#0052FF]/40 ${
                                qtyInCart > 0
                                  ? "border-[#0052FF]/50 bg-[#0052FF]/[0.03]"
                                  : "border-border/80"
                              }`}
                            >
                              <button
                                type="button"
                                disabled={item.soldOut || !shop.open}
                                onClick={() => handleMenuItemAddClick(item)}
                                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                              >
                                <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary/75">
                                  {src ? (
                                    <img
                                      src={src}
                                      alt={item.name}
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <Coffee
                                      className="size-4 text-muted-foreground/60"
                                      aria-hidden
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <h4 className="font-display truncate text-sm font-bold text-foreground">
                                      {item.name}
                                    </h4>
                                    {badgeLabel && !item.soldOut ? (
                                      <span className="inline-flex max-w-[7rem] shrink-0 items-center gap-0.5 rounded-full bg-amber-100/90 px-1.5 py-0.5 text-[9px] font-bold text-[#0B1B3B]">
                                        <Star className="size-2 shrink-0 fill-[#FFD400] text-[#FFD400]" />
                                        <span className="truncate">{badgeLabel}</span>
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="truncate text-[11px] text-muted-foreground">
                                    {info.orderingCue}
                                  </p>
                                </div>
                              </button>

                              <div className="flex shrink-0 items-center gap-2.5">
                                <span className="font-display text-sm font-extrabold tabular-nums text-[#0052FF]">
                                  {money(item.price, shop.currency)}
                                </span>

                                <MenuQuantityStepper
                                  qty={qtyInCart}
                                  itemName={item.name}
                                  soldOut={item.soldOut}
                                  disabled={!shop.open}
                                  size="sm"
                                  addAriaLabel={
                                    info.isDrink
                                      ? `Customize and add ${item.name}`
                                      : `Add ${item.name}`
                                  }
                                  onAdd={() => handleMenuItemAddClick(item)}
                                  onIncrement={() => adjustItemQty(item, 1)}
                                  onDecrement={() => adjustItemQty(item, -1)}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      </main>

      {/* 7. Complete Customizable Storefront Footer */}
      <StorefrontFooter
        cafeName={activeCafeName}
        homeContent={hc}
        paymentMethods={resolvePaymentMethods(shop)}
        reviewRewardsEnabled={shop.reviewRewards?.enabled !== false}
        directionsHref={directionsHref}
        customizing={customizing}
        onPatchHome={patchDraftHome}
        onFocusFooterField={(field) => focusCustomizerField(field, "text")}
        onOpenOrders={() => {
          const latest = activeRecentOrders[0] ?? previousOrders[0];
          if (latest) {
            void navigate({ to: "/order/$id", params: { id: latest.id } });
          } else {
            setEditDetailsModalOpen(true);
            toast.info("Place an order first to track live pickup updates.");
          }
        }}
        onJumpToSection={(sectionId) => {
          if (sectionId === "rewards") {
            if (shop.loyalty?.enabled) {
              setStampModalOpen(true);
              return;
            }
            document.getElementById("top")?.scrollIntoView({ behavior: "smooth" });
            return;
          }
          if (sectionId === "menu") {
            document.getElementById("our-menu-section")?.scrollIntoView({ behavior: "smooth" });
            return;
          }
          if (sectionId === "featured") {
            document.getElementById("top")?.scrollIntoView({ behavior: "smooth" });
            return;
          }
          document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth" });
        }}
      />

      {/* Floating Customize Toolbar when side drawer is closed */}
      {customizing && !sheetOpen ? (
        <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 shadow-xl">
          <span className="hidden px-2 text-xs font-semibold text-foreground sm:inline">
            Editing Home Page
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSheetOpen(true)}
            className="h-8 gap-1.5 rounded-full text-xs"
          >
            <PanelRightOpen className="size-3.5" />
            Editor Panel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={savingHome}
            onClick={() => void handleSaveDraft()}
            className="h-8 gap-1.5 rounded-full text-xs"
          >
            <Save className="size-3.5" />
            {savingHome ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleDiscardDraft}
            className="h-8 rounded-full px-2.5 text-xs text-muted-foreground"
          >
            Exit
          </Button>
        </div>
      ) : null}

      {/* 6. Sticky Bottom Cart Bar */}
      {cartCount > 0 && !(customizing && !sheetOpen) ? (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:left-auto lg:right-6 lg:w-96 lg:px-0">
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-3 rounded-full bg-[#0052FF] px-5 text-white shadow-xl shadow-[#0052FF]/30 transition-transform active:scale-[0.985]"
          >
            <span className="flex items-center gap-2.5 font-display text-sm font-bold sm:text-base">
              <span className="flex size-7 items-center justify-center rounded-full bg-[#FFD400] text-xs font-extrabold tabular-nums text-[#0B1B3B]">
                {cartCount}
              </span>
              <span>
                View Cart ({cartCount} {cartCount === 1 ? "item" : "items"})
              </span>
            </span>
            <span className="font-display text-base font-extrabold tabular-nums sm:text-lg">
              {money(cartTotal, shop.currency)}
            </span>
          </button>
        </div>
      ) : null}

      {/* Drink Customizer Bottom Sheet */}
      <DrinkCustomizerSheet
        item={customizingDrink}
        currency={shop.currency}
        onClose={() => setCustomizingDrink(null)}
        onAddToCart={addCustomizedDrink}
      />

      {/* Live Home Customizer Side Panel (Admin only via /?customize=1) */}
      <HomeCustomizerSheet
        open={customizing && sheetOpen}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        focusedField={focusedField}
        draft={draft}
        items={shop.items}
        currency={shop.currency}
        loyalty={shop.loyalty}
        saving={savingHome}
        onChangeDraft={setDraft}
        onSave={handleSaveDraft}
        onDiscard={handleDiscardDraft}
        onClose={() => setSheetOpen(false)}
      />

      {/* Admin Passcode Unlock Dialog for Home Customization */}
      <CustomizeUnlockDialog
        open={unlockOpen}
        onOpenChange={setUnlockOpen}
        status={adminStatusQuery.data}
        onUnlocked={() => {
          void queryClient.invalidateQueries({ queryKey: ["admin-status"] });
          enterCustomizeMode("text");
        }}
      />

      {/* 6. Polished Checkout Drawer */}
      <Drawer open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DrawerContent className="max-h-[92dvh] rounded-t-3xl">
          <div className="mx-auto w-full max-w-md overflow-y-auto px-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-2xl font-extrabold tracking-tight">
                Your cart
              </DrawerTitle>
              <DrawerDescription>
                {fulfillment === "delivery"
                  ? "Delivered on-demand via Lalamove straight to your door."
                  : "Pick up at the counter when your order number is called."}
              </DrawerDescription>
            </DrawerHeader>

            {hydratedCartLines.length === 0 ? (
              <div className="my-6 rounded-2xl border border-dashed border-border bg-secondary/40 px-4 py-10 text-center">
                <ShoppingBag className="mx-auto size-8 text-muted-foreground/60" aria-hidden />
                <p className="font-display mt-3 text-base font-bold text-foreground">
                  Your cart is empty
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tap + Add on any drink or pastry to start your pickup order.
                </p>
                <Button
                  type="button"
                  className="mt-4 rounded-full px-5"
                  onClick={() => setCheckoutOpen(false)}
                >
                  Browse menu
                </Button>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-border border-y border-border">
                  {hydratedCartLines.map(({ entry, item, lineTotal, subtitle }) => (
                    <li
                      key={entry.key}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-foreground">
                          {item.name}
                        </p>
                        {subtitle ? (
                          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
                        ) : null}
                        <p className="mt-0.5 font-display text-xs font-bold tabular-nums text-primary">
                          {money(lineTotal, shop.currency)}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/50 p-1">
                        <button
                          type="button"
                          className="flex size-8 items-center justify-center rounded-full bg-card text-foreground shadow-2xs transition-colors hover:bg-secondary"
                          onClick={() => updateEntryQty(entry.key, -1)}
                          aria-label={`One less ${item.name}`}
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="min-w-6 text-center font-display text-sm font-bold tabular-nums">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          className="flex size-8 items-center justify-center rounded-full bg-card text-foreground shadow-2xs transition-colors hover:bg-secondary"
                          onClick={() => updateEntryQty(entry.key, 1)}
                          aria-label={`One more ${item.name}`}
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 grid gap-4">
                  {/* Fulfillment Mode Switcher: Counter Pickup vs Lalamove Delivery */}
                  {deliverySettings.enabled ? (
                    <div className="grid gap-2">
                      <div
                        role="radiogroup"
                        aria-label="Order fulfillment method"
                        className="grid grid-cols-2 gap-1.5 rounded-2xl bg-secondary/70 p-1"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={fulfillment === "pickup"}
                          onClick={() => {
                            setFulfillment("pickup");
                            setProblem(null);
                          }}
                          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap ${
                            fulfillment === "pickup"
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
                          <span>Counter Pickup</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={fulfillment === "delivery"}
                          onClick={() => {
                            setFulfillment("delivery");
                            setProblem(null);
                          }}
                          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap ${
                            fulfillment === "delivery"
                              ? "bg-[#F26722] text-white shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Bike className="size-3.5 shrink-0" aria-hidden />
                          <span>Lalamove Delivery</span>
                        </button>
                      </div>

                      {fulfillment === "delivery" ? (
                        <div className="space-y-3 rounded-2xl border border-[#F26722]/30 bg-[#FFF7F3] p-3.5 dark:border-[#F26722]/40 dark:bg-[#F26722]/10">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-display text-xs font-extrabold text-foreground">
                                Lalamove · {VEHICLE_LABELS[deliverySettings.vehicleType]}
                              </p>
                              {deliverySettings.serviceAreaNote ? (
                                <p className="text-[11px] text-muted-foreground">
                                  {deliverySettings.serviceAreaNote}
                                </p>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              disabled={locatingGps}
                              onClick={() => void handlePinCurrentLocation()}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:border-[#F26722] hover:text-[#F26722] disabled:opacity-50"
                            >
                              <LocateFixed className="size-3.5" aria-hidden />
                              {locatingGps ? "Pinning…" : deliveryCoords ? "GPS Pinned" : "Pin GPS"}
                            </button>
                          </div>

                          <div className="grid gap-1.5">
                            <Label htmlFor="delivery-address" className="text-xs font-semibold">
                              Drop-off address
                            </Label>
                            <Input
                              id="delivery-address"
                              className="h-10 rounded-xl bg-card text-sm"
                              placeholder="House/Unit #, Street, Barangay, City (or paste Maps link)"
                              value={deliveryAddress}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setDeliveryAddress(nextVal);
                                const parsed = extractCoordsFromText(nextVal);
                                if (parsed) {
                                  setDeliveryCoords(parsed);
                                }
                                setProblem(null);
                              }}
                            />
                            {deliveryCoords ? (
                              <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                                <span className="font-mono tabular-nums">
                                  GPS pin: {deliveryCoords.lat.toFixed(5)},{" "}
                                  {deliveryCoords.lng.toFixed(5)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDeliveryCoords(null)}
                                  className="font-semibold text-muted-foreground hover:text-foreground hover:underline"
                                >
                                  Clear pin
                                </button>
                              </div>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div className="grid gap-1">
                              <Label htmlFor="delivery-landmark" className="text-xs font-semibold">
                                Landmark / Unit
                              </Label>
                              <Input
                                id="delivery-landmark"
                                className="h-9 rounded-xl bg-card text-xs"
                                placeholder="e.g. Lobby, Blue Gate"
                                value={deliveryLandmark}
                                onChange={(e) => setDeliveryLandmark(e.target.value)}
                              />
                            </div>
                            <div className="grid gap-1">
                              <Label htmlFor="delivery-notes" className="text-xs font-semibold">
                                Rider notes (optional)
                              </Label>
                              <Input
                                id="delivery-notes"
                                className="h-9 rounded-xl bg-card text-xs"
                                placeholder="Call upon arrival"
                                value={deliveryNotes}
                                onChange={(e) => setDeliveryNotes(e.target.value)}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-[#F26722]/20 pt-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                              <MapPin className="size-3.5 text-[#F26722]" aria-hidden />
                              {deliveryFeePreview.paidToRider
                                ? "Delivery fee paid to Lalamove rider"
                                : deliveryFeePreview.freeApplied
                                  ? "Free Lalamove delivery applied"
                                  : quotingDelivery
                                    ? "Checking Lalamove rate…"
                                    : "Lalamove delivery fee"}
                            </span>
                            <span className="font-display font-bold tabular-nums text-foreground">
                              {deliveryFeePreview.paidToRider
                                ? "Rider rate"
                                : deliveryFeePreview.freeApplied
                                  ? "FREE"
                                  : money(deliveryFeePreview.fee, shop.currency)}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Auto-filled Customer Summary or Inline Editor */}
                  {showCompactCustomerCard ? (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-secondary/45 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {fulfillment === "delivery" ? "Recipient" : "Pickup for"}
                        </p>
                        <p className="font-display truncate text-sm font-bold text-foreground">
                          {name.trim()}
                        </p>
                        <p className="text-xs font-medium tabular-nums text-muted-foreground">
                          {phoneGroups(normalizePhilippineMobile(phone) ?? phone)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingCheckoutDetails(true)}
                        className="h-9 shrink-0 gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                      >
                        <Pencil className="size-3.5" aria-hidden />
                        <span>Edit</span>
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3.5 rounded-2xl border border-border bg-card p-3.5">
                      <div className="grid gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="name">Your name</Label>
                          {savedDetails ? (
                            <button
                              type="button"
                              onClick={handleClearSavedDetails}
                              className="text-xs font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-destructive hover:underline"
                            >
                              Clear saved
                            </button>
                          ) : null}
                        </div>
                        <Input
                          id="name"
                          className="h-11 rounded-xl text-base"
                          autoComplete="name"
                          placeholder="Juan Dela Cruz"
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            setProblem(null);
                          }}
                        />
                      </div>

                      <div className="grid gap-1.5">
                        <Label htmlFor="phone">Mobile number</Label>
                        <PhilippinePhoneInput
                          id="phone"
                          className="h-11 rounded-xl text-base"
                          placeholder="09171234567"
                          value={phone}
                          showHelperText
                          onValueChange={(nextVal) => {
                            setPhone(nextVal);
                            setProblem(null);
                          }}
                        />
                      </div>

                      <label
                        htmlFor="remember-details"
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-secondary/50 px-3 py-2.5"
                      >
                        <Checkbox
                          id="remember-details"
                          checked={rememberDetails}
                          onCheckedChange={(checked) => setRememberDetails(checked === true)}
                          className="mt-0.5"
                        />
                        <span className="min-w-0 leading-snug">
                          <span className="block text-xs font-semibold text-foreground">
                            Remember my details for next time
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            Pre-fills checkout on this browser. No account needed.
                          </span>
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Payment Method Selector */}
                  <fieldset className="grid gap-2">
                    <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Payment method
                    </legend>
                    <RadioGroup
                      value={selectedPaymentMethod?.id ?? "gcash"}
                      onValueChange={(v) => setSelectedPaymentId(v)}
                      className="grid grid-cols-2 gap-2"
                    >
                      {onlinePaymentMethods.map((method) => {
                        const radioId = `pay-method-${method.id}`;
                        const displayLabel =
                          method.kind === "cash" && method.id === "cash"
                            ? "Pay at Counter"
                            : method.name;
                        const kindHint =
                          method.kind === "ewallet"
                            ? "E-Wallet"
                            : method.kind === "bank"
                              ? "Digital Bank"
                              : method.kind === "card"
                                ? "Card"
                                : "Counter";
                        return (
                          <Label
                            key={method.id}
                            htmlFor={radioId}
                            className="flex min-h-13 cursor-pointer items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2 text-left text-sm font-semibold transition-all hover:border-primary/45 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:text-accent-foreground has-[:checked]:shadow-xs"
                          >
                            <RadioGroupItem id={radioId} value={method.id} className="shrink-0" />
                            <span
                              className="flex size-7 shrink-0 items-center justify-center rounded-lg text-white"
                              style={{ backgroundColor: method.accentColor || "#0052FF" }}
                            >
                              {method.kind === "cash" ? (
                                <Banknote className="size-3.5 text-slate-950" aria-hidden />
                              ) : method.kind === "bank" ? (
                                <Landmark className="size-3.5" aria-hidden />
                              ) : method.kind === "card" ? (
                                <CreditCard className="size-3.5" aria-hidden />
                              ) : (
                                <Smartphone className="size-3.5" aria-hidden />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block truncate text-xs font-bold sm:text-sm">
                                {displayLabel}
                              </span>
                              <span className="block truncate text-[10px] font-medium text-muted-foreground">
                                {kindHint}
                              </span>
                            </span>
                          </Label>
                        );
                      })}
                    </RadioGroup>
                    {selectedPaymentMethod && selectedPaymentMethod.kind !== "cash" ? (
                      <div className="rounded-2xl border border-primary/20 bg-accent/55 px-3.5 py-2.5 text-xs leading-relaxed text-accent-foreground">
                        {selectedPaymentMethod.accountNumber ? (
                          <p>
                            Send{" "}
                            <span className="font-bold tabular-nums">
                              {money(checkoutGrandTotal, shop.currency)}
                            </span>{" "}
                            via <span className="font-bold">{selectedPaymentMethod.name}</span> to{" "}
                            <span className="font-mono font-bold">
                              {/^09\d{9}$/.test(
                                selectedPaymentMethod.accountNumber.replace(/\D/g, ""),
                              )
                                ? phoneGroups(selectedPaymentMethod.accountNumber)
                                : selectedPaymentMethod.accountNumber}
                            </span>
                            {selectedPaymentMethod.accountName
                              ? ` (${selectedPaymentMethod.accountName})`
                              : ""}
                            .{" "}
                            {selectedPaymentMethod.id === "gcash" ? (
                              <>
                                Tap <span className="font-semibold">Open GCash App</span> on the
                                next screen and notify us once sent.
                              </>
                            ) : selectedPaymentMethod.qrDataUrl ? (
                              <>
                                Scan or save the {selectedPaymentMethod.name} QR on the next screen
                                and tap <span className="font-semibold">Notify Cafe</span> once
                                sent.
                              </>
                            ) : (
                              <>
                                Copy the account details on the next screen and tap{" "}
                                <span className="font-semibold">Notify Cafe</span> once sent.
                              </>
                            )}
                          </p>
                        ) : (
                          <p>
                            On the next screen, we&apos;ll show{" "}
                            <span className="font-semibold">{selectedPaymentMethod.name}</span>{" "}
                            {selectedPaymentMethod.qrDataUrl ? "QR & payment" : "payment"} details
                            and a quick button to notify our counter once paid.
                          </p>
                        )}
                        {selectedPaymentMethod.instructions ? (
                          <p className="mt-1 text-[11px] font-medium opacity-85">
                            {selectedPaymentMethod.instructions}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </fieldset>

                  {problem ? (
                    <p role="alert" className="text-sm font-medium text-destructive">
                      {problem}
                    </p>
                  ) : null}

                  <Button
                    type="button"
                    className={`h-13 justify-between rounded-full px-6 font-display text-base font-bold shadow-lg ${
                      fulfillment === "delivery"
                        ? "bg-[#F26722] text-white shadow-[#F26722]/25 hover:bg-[#e05b19]"
                        : "bg-primary text-primary-foreground shadow-primary/25 hover:bg-primary/95"
                    }`}
                    disabled={order.isPending || hydratedCartLines.length === 0}
                    onClick={send}
                  >
                    <span>
                      {order.isPending
                        ? "Placing order…"
                        : fulfillment === "delivery"
                          ? "Place Lalamove Order"
                          : "Place Pickup Order"}
                    </span>
                    <span className="tabular-nums">{money(checkoutGrandTotal, shop.currency)}</span>
                  </Button>
                </div>
              </>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
