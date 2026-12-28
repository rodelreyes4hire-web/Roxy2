import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  CloudOff,
  Copy,
  Database,
  ExternalLink,
  LogOut,
  RefreshCw,
  Shield,
  Store,
  User,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { DashboardTab } from "@/components/staff/DashboardTab";
import { HeroBannerManager } from "@/components/staff/HeroBannerManager";
import { ManagerPinModal, type ManagerPinRequest } from "@/components/staff/ManagerPinModal";
import { MenuTab } from "@/components/staff/MenuTab";
import { OrdersTab } from "@/components/staff/OrdersTab";
import { PromotionsTab } from "@/components/staff/PromotionsTab";
import { RecipesTab } from "@/components/staff/RecipesTab";
import { RewardsTab } from "@/components/staff/RewardsTab";
import { SalesTab } from "@/components/staff/SalesTab";
import { SettingsDialog } from "@/components/staff/SettingsDialog";
import { StaffLoginGate } from "@/components/staff/StaffLoginGate";
import {
  isTabAllowedForRole,
  loadNavLayoutMode,
  NAV_LAYOUT_OPTIONS,
  NavLayoutQuickSwitcher,
  saveNavLayoutMode,
  StaffBottomTabBar,
  StaffGroupedTopBar,
  StaffHamburgerDrawer,
  StaffHamburgerTrigger,
  type NavLayoutMode,
  type StaffTab,
} from "@/components/staff/StaffNavigation";
import { CostsTab, StockTab } from "@/components/staff/StockAndCostsTabs";
import {
  TillTab,
  type CounterChargeLine,
  type CounterChargeOptions,
} from "@/components/staff/TillTab";
import { WebAnalyticsTab } from "@/components/staff/WebAnalyticsTab";
import {
  WorkspaceCustomizerTab,
  WorkspaceSettingsTab,
} from "@/components/staff/WorkspaceSettingsTab";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  createDevicePasskey,
  guessDeviceLabel,
  loadLocalBiometricPreference,
  requestDevicePasskeyAssertion,
  saveLocalBiometricPreference,
} from "@/lib/admin-biometric";
import { getAdminToken, setAdminToken, subscribeAdminToken } from "@/lib/admin-token";
import { exportFullBackupJson, isBackupDue, loadBackupPrefs } from "@/lib/data-backup";
import {
  recordAdminGoogleProfile,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from "@/lib/firebase";
import type { ImportedSaleRecord } from "@/lib/historical-sales";
import {
  buildLocalOfflineSale,
  cachePosSnapshot,
  enqueueOfflineOrder,
  generateOfflineOrderId,
  loadCachedPosSnapshot,
  loadOfflineOrderQueue,
  loadPosSessionRole,
  removeOfflineOrder,
  savePosSessionRole,
  updateOfflineOrderError,
  type OfflineQueuedOrder,
  type PosSessionRoleState,
} from "@/lib/pos-offline";
import { SUPABASE_SETUP_SQL } from "@/lib/setup-sql";
import {
  DEFAULT_HOME_CONTENT,
  emptyStoredWebAnalytics,
  isDigitalTransferOrder,
  isExcludedStatus,
  isLow,
  money,
  parseLoyaltyQr,
  salePaymentLabel,
  type CafeSnapshot,
  type Ingredient,
  type MenuItem,
  type OrderStatus,
  type ParsedLoyaltyQr,
  type Payment,
  type Sale,
  type Shop,
} from "@/lib/shop";
import type { DeliveryDispatchStatus } from "@/lib/delivery";
import {
  adjustCustomerLoyalty,
  moderateReviewRewardClaim,
  authorizePosOverride,
  beginAdminPasskeyLogin,
  beginAdminPasskeyRegistration,
  changeAdminPasscode,
  clearExamples,
  clearSalesHistory,
  createSale,
  deleteCustomerLoyalty,
  deleteIngredient,
  deleteManagerPin,
  deleteMenuItem,
  deleteOrder,
  dispatchOrderLalamove,
  finishAdminPasskeyLogin,
  finishAdminPasskeyRegistration,
  getAdminSessionStatus,
  getCafe,
  getLalamoveStatus,
  getPosOpsState,
  getWebAnalytics,
  importSales,
  listAdminPasskeys,
  loginAdmin,
  loginAdminWithGoogle,
  logoutAdmin,
  logOwnerPosAction,
  refreshOrderLalamove,
  removeAdminPasskey,
  resetCustomerLoyaltyPin,
  resetExamples,
  resetWebAnalytics,
  restoreCafeBackup,
  saveIngredient,
  saveManagerPin,
  saveMenuItem,
  setOrderStatus,
  setupAdminPasscode,
  syncHistoricalRewards,
  updateCafeSettings,
  updateCustomerLoyalty,
  updateOrderDelivery,
  verifyGcashPayment,
  type AdminSessionStatus,
} from "@/lib/shop.functions";

const adminStatusQuery = queryOptions({
  queryKey: ["admin-status"],
  queryFn: () => getAdminSessionStatus(),
  staleTime: 0,
});

const cafeQuery = queryOptions({
  queryKey: ["cafe"],
  queryFn: () => getCafe(),
  staleTime: 5_000,
  refetchInterval: 10_000,
});

function playStaffChime() {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    [783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export const Route = createFileRoute("/staff")({
  head: () => ({
    meta: [
      { title: "Admin Console — Roxpresso" },
      {
        name: "description",
        content:
          "Manage till orders, online queue, sales analytics, menu items, stock, costs, and brand settings.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(adminStatusQuery),
  component: StaffPage,
});

function isAdminAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { statusCode?: unknown; status?: unknown; message?: unknown };
  if (record.statusCode === 401 || record.status === 401) return true;
  if (typeof record.message === "string" && record.message.includes("ADMIN_AUTH_REQUIRED")) {
    return true;
  }
  return false;
}

function isMissingTablesClientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = String((err as { message?: unknown }).message ?? "").toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("42p01") ||
    msg.includes("pgrst205")
  );
}

function StaffPage() {
  const { data: adminStatus } = useSuspenseQuery(adminStatusQuery);
  const queryClient = useQueryClient();
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const [prefilledQr, setPrefilledQr] = useState<ParsedLoyaltyQr | null>(null);
  const authEpochRef = useRef(0);
  const pendingLogoutRef = useRef<Promise<unknown> | null>(null);
  const authenticatedRef = useRef(false);

  const authenticated = Boolean(token) || adminStatus.authenticated;
  authenticatedRef.current = authenticated;

  useEffect(() => {
    if (typeof window === "undefined" || !window.location.search) return;
    const parsed = parseLoyaltyQr(`${window.location.pathname}${window.location.search}`);
    if (parsed) {
      setPrefilledQr(parsed);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const clearPrefilledQr = useCallback(() => setPrefilledQr(null), []);

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  const callLogin = useServerFn(loginAdmin);
  const callGoogleLogin = useServerFn(loginAdminWithGoogle);
  const callSetup = useServerFn(setupAdminPasscode);
  const callLogout = useServerFn(logoutAdmin);
  const callBeginPasskeyLogin = useServerFn(beginAdminPasskeyLogin);
  const callFinishPasskeyLogin = useServerFn(finishAdminPasskeyLogin);

  const handleLogin = useCallback(
    async (passcode: string): Promise<{ ok: true } | { ok: false; reason: string }> => {
      if (pendingLogoutRef.current) {
        await pendingLogoutRef.current.catch(() => undefined);
      }
      authEpochRef.current += 1;
      const res = await callLogin({ data: { passcode } });
      if (!res.ok) {
        await queryClient.invalidateQueries({ queryKey: ["admin-status"] });
        return { ok: false, reason: res.reason };
      }
      setAdminToken(res.token);
      queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
        prev ? { ...prev, configured: true, authenticated: true } : prev,
      );
      return { ok: true };
    },
    [callLogin, queryClient],
  );

  const handleSetup = useCallback(
    async (passcode: string): Promise<{ ok: true } | { ok: false; reason: string }> => {
      if (pendingLogoutRef.current) {
        await pendingLogoutRef.current.catch(() => undefined);
      }
      authEpochRef.current += 1;
      const res = await callSetup({ data: { passcode } });
      if (!res.ok) {
        await queryClient.invalidateQueries({ queryKey: ["admin-status"] });
        return { ok: false, reason: res.reason };
      }
      setAdminToken(res.token);
      queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
        prev ? { ...prev, configured: true, authenticated: true } : prev,
      );
      return { ok: true };
    },
    [callSetup, queryClient],
  );

  const handlePasskeyLogin = useCallback(async (): Promise<
    { ok: true } | { ok: false; cancelled?: boolean; reason: string }
  > => {
    if (pendingLogoutRef.current) {
      await pendingLogoutRef.current.catch(() => undefined);
    }
    const start = await callBeginPasskeyLogin();
    if (!start.ok) {
      return { ok: false, reason: start.reason };
    }
    const assertion = await requestDevicePasskeyAssertion({
      challenge: start.challenge,
      allowCredentialIds: start.allowCredentialIds,
    });
    if (!assertion.ok) {
      return { ok: false, cancelled: assertion.cancelled, reason: assertion.reason };
    }
    authEpochRef.current += 1;
    const verified = await callFinishPasskeyLogin({ data: assertion.payload });
    if (!verified.ok) {
      return { ok: false, reason: verified.reason };
    }
    setAdminToken(verified.token);
    queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
      prev ? { ...prev, configured: true, authenticated: true } : prev,
    );
    toast.success(`Unlocked with ${verified.usedLabel}`);
    return { ok: true };
  }, [callBeginPasskeyLogin, callFinishPasskeyLogin, queryClient]);

  const handleGoogleLogin = useCallback(async (): Promise<
    { ok: true } | { ok: false; cancelled?: boolean; reason: string }
  > => {
    if (pendingLogoutRef.current) {
      await pendingLogoutRef.current.catch(() => undefined);
    }
    const popup = await signInWithGooglePopup();
    if (!popup.ok) {
      return popup;
    }
    authEpochRef.current += 1;
    const verified = await callGoogleLogin({ data: { idToken: popup.idToken } });
    if (!verified.ok) {
      await signOutFirebase();
      return { ok: false, reason: verified.reason };
    }
    setAdminToken(verified.token);
    queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
      prev ? { ...prev, authenticated: true } : prev,
    );
    void recordAdminGoogleProfile(popup.user).catch(() => {
      // Firestore audit sync is secondary to the verified session
    });
    toast.success(`Signed in as ${verified.email}`);
    return { ok: true };
  }, [callGoogleLogin, queryClient]);

  const handleSignOut = useCallback(
    (expired = false) => {
      if (!getAdminToken() && !authenticatedRef.current) return;
      authEpochRef.current += 1;
      const epoch = authEpochRef.current;
      authenticatedRef.current = false;
      setAdminToken(null);
      void signOutFirebase();
      queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
        prev ? { ...prev, authenticated: false } : prev,
      );
      queryClient.removeQueries({ queryKey: ["cafe"] });
      queryClient.removeQueries({ queryKey: ["web-analytics"] });
      queryClient.removeQueries({ queryKey: ["admin-passkeys"] });
      queryClient.removeQueries({ queryKey: ["lalamove-status"] });
      const logoutPromise = callLogout().finally(() => {
        if (pendingLogoutRef.current === logoutPromise) {
          pendingLogoutRef.current = null;
        }
        if (authEpochRef.current === epoch) {
          void queryClient.invalidateQueries({ queryKey: ["admin-status"] });
        }
      });
      pendingLogoutRef.current = logoutPromise;
      if (expired) {
        toast.error("Admin session expired. Please sign in again.");
      } else {
        toast.success("Signed out of admin console.");
      }
    },
    [callLogout, queryClient],
  );

  if (!authenticated) {
    return (
      <StaffLoginGate
        status={adminStatus}
        onLogin={handleLogin}
        onSetup={handleSetup}
        onPasskeyLogin={handlePasskeyLogin}
        onGoogleLogin={handleGoogleLogin}
      />
    );
  }

  return (
    <StaffDashboard
      adminStatus={adminStatus}
      prefilledQr={prefilledQr}
      onPrefillHandled={clearPrefilledQr}
      onSignOut={handleSignOut}
    />
  );
}

interface StaffDashboardProps {
  adminStatus: AdminSessionStatus;
  prefilledQr: ParsedLoyaltyQr | null;
  onPrefillHandled: () => void;
  onSignOut: (expired?: boolean) => void;
}

function StaffDashboard({
  adminStatus,
  prefilledQr,
  onPrefillHandled,
  onSignOut,
}: StaffDashboardProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<StaffTab>("dashboard");
  const [navLayout, setNavLayout] = useState<NavLayoutMode>("drawer");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(false);

  // Pillar 2: Session-level POS Role (Owner vs Cashier) & Manager PIN Override Modal
  const [roleState, setRoleState] = useState<PosSessionRoleState>({
    role: "owner",
    cashierName: "Barista 1",
  });
  const [cashierSwitchDialogOpen, setCashierSwitchDialogOpen] = useState(false);
  const [cashierNameDraft, setCashierNameDraft] = useState("Barista 1");
  const [pinRequest, setPinRequest] = useState<ManagerPinRequest | null>(null);
  const pinResolverRef = useRef<
    | ((result: { ok: true; approvingManager: string; reason: string } | { ok: false }) => void)
    | null
  >(null);

  // Pillar 3: Local-first Offline POS Cache & Chronological Auto-Sync Queue
  const [isOnline, setIsOnline] = useState(true);
  const [cachedCafe, setCachedCafe] = useState<CafeSnapshot | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedOrder[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineQueueDialogOpen, setOfflineQueueDialogOpen] = useState(false);
  const syncingRef = useRef(false);

  useEffect(() => {
    setNavLayout(loadNavLayoutMode());
    const savedRole = loadPosSessionRole();
    setRoleState(savedRole);
    setCashierNameDraft(savedRole.cashierName);
    if (savedRole.role === "cashier") {
      setTab((cur) => (isTabAllowedForRole(cur, "cashier") ? cur : "till"));
    }
    setCachedCafe(loadCachedPosSnapshot());
    setOfflineQueue(loadOfflineOrderQueue());
    if (typeof navigator !== "undefined") {
      setIsOnline(navigator.onLine);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (roleState.role === "cashier" && !isTabAllowedForRole(tab, "cashier")) {
      setTab("till");
    }
  }, [roleState.role, tab]);

  const handleChangeNavLayout = useCallback((next: NavLayoutMode) => {
    setNavLayout(next);
    setDrawerOpen(false);
    saveNavLayoutMode(next);
    const label = NAV_LAYOUT_OPTIONS.find((o) => o.id === next)?.label ?? next;
    toast.success(`Navigation layout switched to ${label}.`);
  }, []);

  const cafeResult = useQuery({
    ...cafeQuery,
    retry: (failureCount, err) =>
      !isAdminAuthError(err) && !isMissingTablesClientError(err) && failureCount < 2,
  });

  useEffect(() => {
    if (cafeResult.data) {
      cachePosSnapshot(cafeResult.data);
      setCachedCafe(cafeResult.data);
    }
  }, [cafeResult.data]);

  const posOpsResult = useQuery({
    queryKey: ["pos-ops"],
    queryFn: () => getPosOpsState(),
    staleTime: 30_000,
    retry: (failureCount, err) => !isAdminAuthError(err) && failureCount < 1,
  });

  const webAnalyticsResult = useQuery({
    queryKey: ["web-analytics"],
    queryFn: () => getWebAnalytics(),
    enabled: tab === "analytics" && roleState.role === "owner",
    staleTime: 15_000,
    refetchInterval: tab === "analytics" && roleState.role === "owner" ? 30_000 : false,
    retry: (failureCount, err) => !isAdminAuthError(err) && failureCount < 1,
  });

  const passkeysResult = useQuery({
    queryKey: ["admin-passkeys"],
    queryFn: () => listAdminPasskeys(),
    enabled: tab === "settings" && roleState.role === "owner",
    staleTime: 30_000,
    retry: (failureCount, err) => !isAdminAuthError(err) && failureCount < 1,
  });

  const lalamoveStatusResult = useQuery({
    queryKey: ["lalamove-status"],
    queryFn: () => getLalamoveStatus(),
    enabled: tab === "settings" || tab === "orders",
    staleTime: 60_000,
    retry: (failureCount, err) => !isAdminAuthError(err) && failureCount < 1,
  });

  useEffect(() => {
    if (prefilledQr) {
      setTab("till");
    }
  }, [prefilledQr]);

  useEffect(() => {
    if (
      (cafeResult.isError && isAdminAuthError(cafeResult.error)) ||
      (webAnalyticsResult.isError && isAdminAuthError(webAnalyticsResult.error))
    ) {
      onSignOut(true);
    }
  }, [
    cafeResult.error,
    cafeResult.isError,
    webAnalyticsResult.error,
    webAnalyticsResult.isError,
    onSignOut,
  ]);

  const handleMutationError = useCallback(
    (err: unknown, fallback: string) => {
      if (isAdminAuthError(err)) {
        onSignOut(true);
        return;
      }
      toast.error(err instanceof Error && err.message ? err.message : fallback);
    },
    [onSignOut],
  );

  const callCreateSale = useServerFn(createSale);
  const callImportSales = useServerFn(importSales);
  const callSetStatus = useServerFn(setOrderStatus);
  const callVerifyPayment = useServerFn(verifyGcashPayment);
  const callDeleteOrder = useServerFn(deleteOrder);
  const callSaveItem = useServerFn(saveMenuItem);
  const callDeleteItem = useServerFn(deleteMenuItem);
  const callSaveIng = useServerFn(saveIngredient);
  const callDeleteIng = useServerFn(deleteIngredient);
  const callUpdateSettings = useServerFn(updateCafeSettings);
  const callClearOrders = useServerFn(clearSalesHistory);
  const callClear = useServerFn(clearExamples);
  const callReset = useServerFn(resetExamples);
  const callRestoreBackup = useServerFn(restoreCafeBackup);
  const callAdjustLoyalty = useServerFn(adjustCustomerLoyalty);
  const callModerateReview = useServerFn(moderateReviewRewardClaim);
  const callUpdateLoyalty = useServerFn(updateCustomerLoyalty);
  const callSyncHistoricalRewards = useServerFn(syncHistoricalRewards);
  const callResetPin = useServerFn(resetCustomerLoyaltyPin);
  const callDeleteLoyalty = useServerFn(deleteCustomerLoyalty);
  const callChangePasscode = useServerFn(changeAdminPasscode);
  const callResetWebAnalytics = useServerFn(resetWebAnalytics);
  const callBeginPasskeyReg = useServerFn(beginAdminPasskeyRegistration);
  const callFinishPasskeyReg = useServerFn(finishAdminPasskeyRegistration);
  const callRemovePasskey = useServerFn(removeAdminPasskey);
  const callSaveManagerPin = useServerFn(saveManagerPin);
  const callDeleteManagerPin = useServerFn(deleteManagerPin);
  const callAuthorizePosOverride = useServerFn(authorizePosOverride);
  const callLogOwnerPosAction = useServerFn(logOwnerPosAction);
  const callUpdateOrderDelivery = useServerFn(updateOrderDelivery);
  const callDispatchLalamove = useServerFn(dispatchOrderLalamove);
  const callRefreshLalamove = useServerFn(refreshOrderLalamove);
  const seenPaymentNoticesRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const sales = cafeResult.data?.sales;
    const currency = cafeResult.data?.settings.currency ?? "₱";
    if (!sales) return;
    const sentOrders = sales.filter(
      (s) =>
        s.source === "online" &&
        isDigitalTransferOrder(s) &&
        !isExcludedStatus(s.status) &&
        s.status !== "done" &&
        s.gcashPayment?.status === "sent",
    );
    if (seenPaymentNoticesRef.current === null) {
      seenPaymentNoticesRef.current = new Set(
        sentOrders.map((s) => `${s.id}:${s.gcashPayment?.notifiedAt ?? ""}`),
      );
      return;
    }
    let alerted = false;
    for (const sale of sentOrders) {
      const key = `${sale.id}:${sale.gcashPayment?.notifiedAt ?? ""}`;
      if (seenPaymentNoticesRef.current.has(key)) continue;
      seenPaymentNoticesRef.current.add(key);
      alerted = true;
      const title = `${salePaymentLabel(sale)} payment sent — Order #${sale.number}`;
      const refPart = sale.gcashPayment?.referenceNumber
        ? ` · Ref: ${sale.gcashPayment.referenceNumber}`
        : "";
      const body = `${sale.customer ?? "Customer"} · ${money(sale.total, currency)}${refPart}`;
      toast.success(title, {
        description: body,
        duration: 12_000,
        action: {
          label: "View Orders",
          onClick: () => setTab("orders"),
        },
      });
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification(title, { body });
        } catch {
          // Ignore notification frame restrictions
        }
      }
    }
    if (alerted) {
      playStaffChime();
    }
  }, [cafeResult.data?.sales, cafeResult.data?.settings.currency]);

  const backupReminderShownRef = useRef(false);
  useEffect(() => {
    const snap = cafeResult.data;
    if (!snap || roleState.role !== "owner" || backupReminderShownRef.current) return;
    if (snap.sales.length === 0 && snap.items.length === 0) return;
    const prefs = loadBackupPrefs();
    if (!isBackupDue(prefs)) return;
    backupReminderShownRef.current = true;
    toast.info(
      prefs.lastBackupAt ? "Scheduled data backup is due" : "Protect your cafe data with a backup",
      {
        description:
          "Save a one-click JSON copy of your orders, customers, recipes, and inventory.",
        duration: 10_000,
        action: {
          label: "Back up now",
          onClick: () => {
            const next = exportFullBackupJson(snap);
            toast.success(`Full backup downloaded (${next.lastBackupSummary}).`);
          },
        },
      },
    );
  }, [cafeResult.data, roleState.role]);

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["cafe"] }),
      queryClient.invalidateQueries({ queryKey: ["shop"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-status"] }),
      queryClient.invalidateQueries({ queryKey: ["pos-ops"] }),
    ]);
  }

  // Chronological offline order auto-sync (uses clientOrderId for server-side idempotency)
  const syncOfflineQueue = useCallback(
    async (manual = false) => {
      if (syncingRef.current) return;
      const queued = loadOfflineOrderQueue();
      if (queued.length === 0) {
        setOfflineQueue([]);
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (manual) toast.error("Still offline — queued orders will sync once Wi-Fi returns.");
        return;
      }
      syncingRef.current = true;
      setSyncingOffline(true);
      let syncedCount = 0;
      let failedCount = 0;

      for (const order of queued) {
        try {
          await callCreateSale({
            data: {
              lines: order.lines,
              payment: order.payment,
              paymentMethodId: order.paymentMethodId,
              paymentMethod: order.paymentMethod,
              customer: order.customer,
              phone: order.phone,
              promoId: order.promoId,
              promoCode: order.promoCode,
              manualDiscount: order.manualDiscount,
              manualDiscountReason: order.manualDiscountReason,
              clientOrderId: order.clientOrderId,
              syncedOffline: true,
              at: order.createdAt,
            },
          });
          setOfflineQueue(removeOfflineOrder(order.clientOrderId));
          syncedCount += 1;
        } catch (err) {
          if (isAdminAuthError(err)) {
            onSignOut(true);
            break;
          }
          failedCount += 1;
          const msg = err instanceof Error && err.message ? err.message : "Sync failed";
          setOfflineQueue(updateOfflineOrderError(order.clientOrderId, msg));
          break;
        }
      }

      syncingRef.current = false;
      setSyncingOffline(false);

      if (syncedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["cafe"] }),
          queryClient.invalidateQueries({ queryKey: ["shop"] }),
        ]);
        toast.success(
          `Synced ${syncedCount} offline ${syncedCount === 1 ? "order" : "orders"} in chronological order.`,
        );
      } else if (manual && failedCount > 0) {
        toast.error("Could not sync offline orders yet. Check your connection and try again.");
      }
    },
    [callCreateSale, onSignOut, queryClient],
  );

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && !syncingRef.current) {
      void syncOfflineQueue(false);
    }
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  // Manager PIN override promise helper
  const requestManagerOverride = useCallback(
    (
      request: ManagerPinRequest,
    ): Promise<{ ok: true; approvingManager: string; reason: string } | { ok: false }> => {
      return new Promise((resolve) => {
        if (pinResolverRef.current) {
          pinResolverRef.current({ ok: false });
        }
        pinResolverRef.current = resolve;
        setPinRequest(request);
      });
    },
    [],
  );

  const handleCancelPinModal = useCallback(() => {
    setPinRequest(null);
    if (pinResolverRef.current) {
      const resolve = pinResolverRef.current;
      pinResolverRef.current = null;
      resolve({ ok: false });
    }
  }, []);

  const handleAuthorizePinModal = useCallback(
    async (payload: {
      pin: string;
      reason: string;
      cashierOnDuty: string;
    }): Promise<
      { ok: true; approvingManager: string; reason: string } | { ok: false; reason: string }
    > => {
      if (!pinRequest) return { ok: false, reason: "No pending action." };
      const res = await callAuthorizePosOverride({
        data: {
          pin: payload.pin,
          action: pinRequest.action,
          reason: payload.reason,
          cashierOnDuty: payload.cashierOnDuty,
          orderId: pinRequest.orderId,
          orderNumber: pinRequest.orderNumber,
          amount: pinRequest.amount,
          details: pinRequest.details,
        },
      });
      if (!res.ok) {
        return { ok: false, reason: res.reason };
      }
      await queryClient.invalidateQueries({ queryKey: ["pos-ops"] });
      setPinRequest(null);
      const outcome = {
        ok: true as const,
        approvingManager: res.approvingManager,
        reason: payload.reason,
      };
      if (pinResolverRef.current) {
        const resolve = pinResolverRef.current;
        pinResolverRef.current = null;
        resolve(outcome);
      }
      return outcome;
    },
    [callAuthorizePosOverride, pinRequest, queryClient],
  );

  const handleSaveManagerPin = useCallback(
    async (input: { name: string; pin: string }): Promise<boolean> => {
      try {
        await callSaveManagerPin({ data: input });
        await queryClient.invalidateQueries({ queryKey: ["pos-ops"] });
        toast.success(`Manager PIN saved for ${input.name}.`);
        return true;
      } catch (err) {
        handleMutationError(err, "Could not save Manager PIN.");
        return false;
      }
    },
    [callSaveManagerPin, handleMutationError, queryClient],
  );

  const handleDeleteManagerPin = useCallback(
    async (id: string): Promise<void> => {
      try {
        await callDeleteManagerPin({ data: { id } });
        await queryClient.invalidateQueries({ queryKey: ["pos-ops"] });
        toast.success("Manager PIN removed.");
      } catch (err) {
        handleMutationError(err, "Could not remove Manager PIN.");
      }
    },
    [callDeleteManagerPin, handleMutationError, queryClient],
  );

  const handleLogOwnerAction = useCallback(
    (input: {
      action: "manual_discount" | "open_cash_drawer" | "void_order" | "refund_order";
      reason: string;
      orderId?: string | undefined;
      orderNumber?: number | undefined;
      amount?: number | undefined;
      details?: string | undefined;
    }) => {
      void callLogOwnerPosAction({
        data: {
          ...input,
          approvingManager: "Owner / Manager",
          cashierOnDuty: "Owner / Manager",
        },
      })
        .then(() => queryClient.invalidateQueries({ queryKey: ["pos-ops"] }))
        .catch(() => undefined);
    },
    [callLogOwnerPosAction, queryClient],
  );

  const handleConfirmSwitchToCashier = useCallback(() => {
    const cleanName = cashierNameDraft.trim() || "Barista 1";
    const next: PosSessionRoleState = { role: "cashier", cashierName: cleanName };
    setRoleState(next);
    savePosSessionRole(next);
    setCashierSwitchDialogOpen(false);
    setTab("till");
    toast.success(`Switched to Barista / Cashier mode (${cleanName}).`);
  }, [cashierNameDraft]);

  const handleRequestSwitchToOwner = useCallback(async () => {
    if (!isOnline) {
      toast.error("Manager PIN verification requires an internet connection.");
      return;
    }
    const approved = await requestManagerOverride({
      action: "switch_to_owner",
      title: "Switch to Manager / Owner Mode",
      description:
        "Enter a Manager PIN to unlock Sales & Reports, Costs, Menu pricing, Inventory, and Settings.",
      defaultReason: "Manager shift handoff",
    });
    if (!approved.ok) return;
    const next: PosSessionRoleState = { role: "owner", cashierName: roleState.cashierName };
    setRoleState(next);
    savePosSessionRole(next);
    toast.success(`Manager / Owner mode unlocked by ${approved.approvingManager}.`);
  }, [isOnline, requestManagerOverride, roleState.cashierName]);

  const saleMut = useMutation({
    mutationFn: (vars: {
      lines: CounterChargeLine[];
      payment: Payment;
      paymentMethodId?: string | undefined;
      paymentMethod?: string | undefined;
      customer?: string | undefined;
      phone?: string | undefined;
      redeemFree?: boolean | undefined;
      verificationCode?: string | undefined;
      promoId?: string | undefined;
      promoCode?: string | undefined;
      manualDiscount?: number | undefined;
      manualDiscountReason?: string | undefined;
      clientOrderId?: string | undefined;
      syncedOffline?: boolean | undefined;
      at?: string | undefined;
    }) => callCreateSale({ data: vars }),
    onSuccess: refreshAll,
    onError: (err) => handleMutationError(err, "Could not record sale."),
  });

  const statusMut = useMutation({
    mutationFn: (vars: { id: string; status: OrderStatus; note?: string | undefined }) =>
      callSetStatus({ data: vars }),
    onSuccess: async (_, vars) => {
      await Promise.all([
        refreshAll(),
        queryClient.invalidateQueries({ queryKey: ["order", vars.id] }),
        queryClient.invalidateQueries({ queryKey: ["latest-order", vars.id] }),
      ]);
    },
    onError: (err) => handleMutationError(err, "Could not update order status."),
  });

  const verifyPaymentMut = useMutation({
    mutationFn: (vars: { orderId: string; verified: boolean }) => callVerifyPayment({ data: vars }),
    onSuccess: async (res, vars) => {
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) =>
        prev
          ? {
              ...prev,
              sales: prev.sales.map((s) =>
                s.id === vars.orderId ? { ...s, gcashPayment: res.notice } : s,
              ),
            }
          : prev,
      );
      await Promise.all([
        refreshAll(),
        queryClient.invalidateQueries({ queryKey: ["order", vars.orderId] }),
        queryClient.invalidateQueries({ queryKey: ["latest-order", vars.orderId] }),
      ]);
      toast.success(
        vars.verified
          ? "Payment confirmed — digital receipt unlocked."
          : "Payment confirmation undone.",
      );
    },
    onError: (err) => handleMutationError(err, "Could not update payment verification."),
  });

  const deleteOrderMut = useMutation({
    mutationFn: (id: string) => callDeleteOrder({ data: { id } }),
    onSuccess: async (_, id) => {
      await Promise.all([
        refreshAll(),
        queryClient.invalidateQueries({ queryKey: ["order", id] }),
        queryClient.invalidateQueries({ queryKey: ["latest-order", id] }),
      ]);
    },
    onError: (err) => handleMutationError(err, "Could not remove order."),
  });

  const saveItemMut = useMutation({
    mutationFn: (item: MenuItem) => callSaveItem({ data: item }),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Menu item saved.");
    },
    onError: (err) => handleMutationError(err, "Could not save menu item."),
  });

  const deleteItemMut = useMutation({
    mutationFn: (id: string) => callDeleteItem({ data: { id } }),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Removed from menu.");
    },
    onError: (err) => handleMutationError(err, "Could not remove menu item."),
  });

  const saveIngMut = useMutation({
    mutationFn: (ing: Ingredient) => callSaveIng({ data: ing }),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Stock updated.");
    },
    onError: (err) => handleMutationError(err, "Could not save ingredient."),
  });

  const deleteIngMut = useMutation({
    mutationFn: (id: string) => callDeleteIng({ data: { id } }),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Ingredient removed.");
    },
    onError: (err) => handleMutationError(err, "Could not remove ingredient."),
  });

  const settingsMut = useMutation({
    mutationFn: (patch: Parameters<typeof callUpdateSettings>[0]["data"]) =>
      callUpdateSettings({ data: patch }),
    onSuccess: async (updatedSettings) => {
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) =>
        prev ? { ...prev, settings: updatedSettings } : prev,
      );
      queryClient.setQueryData<Shop>(["shop"], (prev) =>
        prev
          ? {
              ...prev,
              cafeName: updatedSettings.cafeName,
              open: updatedSettings.shopOpen,
              gcashNumber: updatedSettings.gcashNumber,
              gcashName: updatedSettings.gcashName,
              gcashQrDataUrl: updatedSettings.gcashQrDataUrl ?? null,
              gcashPaymentUrl: updatedSettings.gcashPaymentUrl ?? null,
              paymentMethods: updatedSettings.paymentMethods,
              logoDataUrl: updatedSettings.logoDataUrl ?? null,
              logoSize: updatedSettings.logoSize,
              menuSize: updatedSettings.menuSize,
              loyalty: updatedSettings.loyalty,
              featuredBanner: updatedSettings.featuredBanner,
              homeContent: updatedSettings.homeContent,
              delivery: updatedSettings.delivery,
            }
          : prev,
      );
      queryClient.setQueryData<AdminSessionStatus>(["admin-status"], (prev) =>
        prev
          ? {
              ...prev,
              cafeName: updatedSettings.cafeName,
              logoDataUrl: updatedSettings.logoDataUrl ?? null,
              logoSize: updatedSettings.logoSize,
            }
          : prev,
      );
      await refreshAll();
    },
    onError: (err) => handleMutationError(err, "Could not save settings."),
  });

  const adjustLoyaltyMut = useMutation({
    mutationFn: (input: {
      phone?: string | undefined;
      name?: string | undefined;
      stampsDelta?: number | undefined;
      pointsDelta?: number | undefined;
      redeemFree?: boolean | undefined;
      verificationCode?: string | undefined;
    }) => callAdjustLoyalty({ data: input }),
    onSuccess: async (res) => {
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) => {
        if (!prev) return prev;
        const current = prev.customers ?? [];
        const exists = current.some((c) => c.phone === res.customer.phone);
        const nextCustomers = exists
          ? current.map((c) => (c.phone === res.customer.phone ? res.customer : c))
          : [res.customer, ...current];
        return { ...prev, customers: nextCustomers };
      });
      await refreshAll();
    },
    onError: (err) => handleMutationError(err, "Could not update loyalty rewards."),
  });

  const moderateReviewMut = useMutation({
    mutationFn: (input: {
      id: string;
      action: "approve" | "reject" | "delete";
      staffNote?: string | undefined;
    }) => callModerateReview({ data: input }),
    onSuccess: async (res) => {
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      await refreshAll();
    },
    onError: (err) => handleMutationError(err, "Could not update review claim."),
  });

  const updateLoyaltyMut = useMutation({
    mutationFn: (input: {
      currentKey: string;
      name: string;
      newPhone?: string | null | undefined;
      stamps: number;
      points: number;
      lifetimeVisits: number;
      rewardsRedeemed: number;
    }) => callUpdateLoyalty({ data: input }),
    onSuccess: async (res, vars) => {
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) => {
        if (!prev) return prev;
        const current = prev.customers ?? [];
        return {
          ...prev,
          customers: current.map((c) => (c.phone === vars.currentKey ? res.customer : c)),
        };
      });
      await refreshAll();
    },
    onError: (err) => handleMutationError(err, "Could not update member details."),
  });

  const syncHistoricalRewardsMut = useMutation({
    mutationFn: () => callSyncHistoricalRewards(),
    onSuccess: async (res) => {
      await refreshAll();
      if (res.imported > 0) {
        toast.success(
          `Added ${res.imported} reward ${res.imported === 1 ? "member" : "members"} from the Dec 18–23 sheet${res.skipped > 0 ? ` (${res.skipped} already present)` : ""}.`,
        );
      } else {
        toast.info("All Dec 18–23 sheet customers are already in the rewards list.");
      }
    },
    onError: (err) => handleMutationError(err, "Could not import reward members."),
  });

  const resetPinMut = useMutation({
    mutationFn: (phone: string) => callResetPin({ data: { phone } }),
    onSuccess: async (updated) => {
      if (updated) {
        queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) =>
          prev
            ? {
                ...prev,
                customers: (prev.customers ?? []).map((c) =>
                  c.phone === updated.phone ? updated : c,
                ),
              }
            : prev,
        );
      }
      await refreshAll();
      toast.success("Customer PIN reset.");
    },
    onError: (err) => handleMutationError(err, "Could not reset PIN."),
  });

  const deleteLoyaltyMut = useMutation({
    mutationFn: (phone: string) => callDeleteLoyalty({ data: { phone } }),
    onSuccess: async (_res, phone) => {
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) =>
        prev
          ? {
              ...prev,
              customers: (prev.customers ?? []).filter((c) => c.phone !== phone),
            }
          : prev,
      );
      await refreshAll();
      toast.success("Member removed.");
    },
    onError: (err) => handleMutationError(err, "Could not remove member."),
  });

  const clearOrdersMut = useMutation({
    mutationFn: () => callClearOrders(),
    onSuccess: async () => {
      queryClient.setQueryData<CafeSnapshot>(["cafe"], (prev) =>
        prev ? { ...prev, sales: [] } : prev,
      );
      await refreshAll();
      toast.success("All sales history and orders removed.");
      setSettingsOpen(false);
    },
    onError: (err) => handleMutationError(err, "Could not remove sales history and orders."),
  });

  const importSalesMut = useMutation({
    mutationFn: (records: readonly ImportedSaleRecord[]) =>
      callImportSales({ data: { records: [...records] } }),
    onSuccess: async (res) => {
      await refreshAll();
      if (res.imported > 0) {
        toast.success(
          `Imported ${res.imported} sales ${res.imported === 1 ? "record" : "records"}${res.skipped > 0 ? ` (${res.skipped} already present)` : ""}.`,
        );
      } else {
        toast.info("All sales records from this sheet are already imported.");
      }
    },
    onError: (err) => handleMutationError(err, "Could not import sales records."),
  });

  const clearMut = useMutation({
    mutationFn: () => callClear(),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Example data cleared.");
      setSettingsOpen(false);
    },
    onError: (err) => handleMutationError(err, "Could not clear examples."),
  });

  const resetMut = useMutation({
    mutationFn: () => callReset(),
    onSuccess: async () => {
      await refreshAll();
      toast.success("Example data restored.");
      setSettingsOpen(false);
    },
    onError: (err) => handleMutationError(err, "Could not reset examples."),
  });

  const clearAnalyticsMut = useMutation({
    mutationFn: () => callResetWebAnalytics(),
    onSuccess: async () => {
      queryClient.setQueryData(["web-analytics"], emptyStoredWebAnalytics());
      await queryClient.invalidateQueries({ queryKey: ["web-analytics"] });
      toast.success("Web analytics data reset.");
    },
    onError: (err) => handleMutationError(err, "Could not reset web analytics."),
  });

  const handleChangePasscode = useCallback(
    async (
      currentPasscode: string,
      newPasscode: string,
    ): Promise<{ ok: true } | { ok: false; reason: string }> => {
      try {
        const res = await callChangePasscode({ data: { currentPasscode, newPasscode } });
        if (!res.ok) return { ok: false, reason: res.reason };
        setAdminToken(res.token);
        return { ok: true };
      } catch (err) {
        if (isAdminAuthError(err)) {
          onSignOut(true);
          return { ok: false, reason: "Session expired. Please sign in again." };
        }
        return { ok: false, reason: "Could not update passcode. Please try again." };
      }
    },
    [callChangePasscode, onSignOut],
  );

  const handleEnrollPasskey = useCallback(async (): Promise<boolean> => {
    setPasskeyBusy(true);
    try {
      const start = await callBeginPasskeyReg();
      const created = await createDevicePasskey({
        challenge: start.challenge,
        rpName: start.rpName,
        userName: start.userName,
        userId: start.userId,
        excludeCredentialIds: start.excludeCredentialIds,
        label: guessDeviceLabel(),
      });
      if (!created.ok) {
        toast.error(created.reason);
        return false;
      }
      const saved = await callFinishPasskeyReg({
        data: {
          challenge: start.challenge,
          ...created.payload,
        },
      });
      if (!saved.ok) {
        toast.error(saved.reason);
        return false;
      }
      saveLocalBiometricPreference({
        credentialId: saved.passkey.credentialId,
        label: saved.passkey.label,
        autoLoginOnMobile: true,
        enrolledAt: saved.passkey.createdAt,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-passkeys"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-status"] }),
      ]);
      toast.success(`Fingerprint login enabled for ${saved.passkey.label}.`);
      return true;
    } catch (err) {
      handleMutationError(err, "Could not register fingerprint login.");
      return false;
    } finally {
      setPasskeyBusy(false);
    }
  }, [callBeginPasskeyReg, callFinishPasskeyReg, handleMutationError, queryClient]);

  const handleRemovePasskey = useCallback(
    async (credentialId: string): Promise<void> => {
      setPasskeyBusy(true);
      try {
        await callRemovePasskey({ data: { credentialId } });
        const local = loadLocalBiometricPreference();
        if (local?.credentialId === credentialId) {
          saveLocalBiometricPreference(null);
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["admin-passkeys"] }),
          queryClient.invalidateQueries({ queryKey: ["admin-status"] }),
        ]);
        toast.success("Fingerprint device removed.");
      } catch (err) {
        handleMutationError(err, "Could not remove fingerprint device.");
      } finally {
        setPasskeyBusy(false);
      }
    },
    [callRemovePasskey, handleMutationError, queryClient],
  );

  async function copySetupSql() {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      toast.success("SQL setup script copied. Paste it into your Supabase SQL Editor.");
    } catch {
      toast.error("Couldn't copy automatically. Select and copy the SQL script manually.");
    }
  }

  if (cafeResult.isPending && !cachedCafe) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b border-border bg-card">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              {adminStatus.logoDataUrl ? (
                <img
                  src={adminStatus.logoDataUrl}
                  alt={`${adminStatus.cafeName} logo`}
                  className="h-9 w-auto max-w-[140px] shrink-0 object-contain"
                />
              ) : (
                <span className="font-display truncate text-xl font-bold text-foreground">
                  {adminStatus.cafeName}
                </span>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onSignOut(false)}
              className="whitespace-nowrap"
            >
              <LogOut className="size-4" />
              Sign out
            </Button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-28 animate-pulse rounded-xl bg-secondary" />
            <div className="h-28 animate-pulse rounded-xl bg-secondary" />
            <div className="h-28 animate-pulse rounded-xl bg-secondary" />
          </div>
        </main>
      </div>
    );
  }

  const tablesMissing =
    Boolean(adminStatus.databaseTablesMissing) ||
    (cafeResult.isError && isMissingTablesClientError(cafeResult.error));

  if (tablesMissing) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b border-border bg-card">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
            <span className="font-display text-xl font-bold text-foreground">
              {adminStatus.cafeName} · Setup
            </span>
            <Button size="sm" variant="outline" onClick={() => onSignOut(false)}>
              <LogOut className="size-4" />
              Sign out
            </Button>
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Database className="size-5" />
              </span>
              <div>
                <h1 className="font-display text-xl font-bold text-foreground">
                  Initialize your Supabase database tables
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your Supabase keys are connected, but the cafe tables haven&apos;t been created
                  yet. Run this one-time SQL script in Supabase to activate your database.
                </p>
              </div>
            </div>

            <ol className="space-y-2 text-sm text-foreground">
              <li>1. Click &ldquo;Copy setup SQL&rdquo; below.</li>
              <li>2. Open your Supabase project → SQL Editor → New query.</li>
              <li>3. Paste the script, click Run, then click Retry connection below.</li>
            </ol>

            <div className="flex flex-wrap gap-2.5">
              <Button onClick={() => void copySetupSql()}>
                <Copy className="size-4" />
                Copy setup SQL
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  void refreshAll();
                  void cafeResult.refetch();
                }}
              >
                <RefreshCw className="size-4" />
                Retry connection
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const cafe = cafeResult.data ?? cachedCafe;

  if (!cafe) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          <h2 className="font-display text-lg font-bold text-foreground">
            Could not load staff data
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Check your connection and try again, or lock the admin dashboard.
          </p>
          <div className="mt-5 flex gap-2">
            <Button onClick={() => void cafeResult.refetch()} className="flex-1">
              Retry
            </Button>
            <Button variant="outline" onClick={() => onSignOut(false)} className="flex-1">
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isCashier = roleState.role === "cashier";
  const effectiveOffline = !isOnline || (!cafeResult.data && Boolean(cachedCafe));

  const busy =
    saleMut.isPending ||
    statusMut.isPending ||
    verifyPaymentMut.isPending ||
    deleteOrderMut.isPending ||
    saveItemMut.isPending ||
    deleteItemMut.isPending ||
    saveIngMut.isPending ||
    deleteIngMut.isPending ||
    settingsMut.isPending ||
    adjustLoyaltyMut.isPending ||
    resetPinMut.isPending ||
    deleteLoyaltyMut.isPending ||
    clearOrdersMut.isPending ||
    clearMut.isPending ||
    resetMut.isPending;

  const unverifiedGcashOrders = cafe.sales.filter(
    (s) =>
      s.source === "online" &&
      isDigitalTransferOrder(s) &&
      !isExcludedStatus(s.status) &&
      s.status !== "done" &&
      s.gcashPayment?.status === "sent",
  );
  const waitingOnline = cafe.sales.filter(
    (s) =>
      !isExcludedStatus(s.status) &&
      s.status !== "done" &&
      (s.status === "new" || (s.source === "online" && s.gcashPayment?.status === "sent")),
  ).length;
  const lowStockCount = cafe.ingredients.filter((i) => isLow(i)).length;

  async function handleChangeStatus(sale: Sale, status: OrderStatus, note?: string) {
    const previous = sale.status;
    let effectiveNote = note;

    if (isExcludedStatus(status)) {
      const actionType = status === "voided" ? "void_order" : "refund_order";
      if (isCashier) {
        if (effectiveOffline) {
          toast.error("Manager PIN verification requires an internet connection.");
          return;
        }
        const approved = await requestManagerOverride({
          action: actionType,
          title:
            status === "voided"
              ? `Authorize Void Order #${sale.number}`
              : `Authorize ${status === "declined" ? "Decline" : "Refund / Cancel"} Order #${sale.number}`,
          description:
            "Voiding or refunding an order requires a one-time Manager PIN override and audit reason.",
          orderId: sale.id,
          orderNumber: sale.number,
          amount: sale.total,
          defaultReason: note,
        });
        if (!approved.ok) return;
        effectiveNote = `${approved.reason} (Approved by ${approved.approvingManager})`;
      } else {
        handleLogOwnerAction({
          action: actionType,
          reason: note?.trim() || `Owner marked order #${sale.number} ${status}`,
          orderId: sale.id,
          orderNumber: sale.number,
          amount: sale.total,
        });
      }
    }

    statusMut.mutate({ id: sale.id, status, note: effectiveNote });
    const rewardNote =
      isExcludedStatus(status) && (sale.rewardRedeemed || sale.rewardAwarded)
        ? " & loyalty balance reversed"
        : "";
    const msg =
      status === "declined"
        ? `Order #${sale.number} declined (stock restored${rewardNote})`
        : status === "voided"
          ? `Order #${sale.number} voided (stock restored${rewardNote})`
          : status === "cancelled"
            ? `Order #${sale.number} cancelled (stock restored${rewardNote})`
            : `Order #${sale.number} marked ${status}`;
    toast(msg, {
      action:
        !isCashier && (isExcludedStatus(status) || previous !== status)
          ? {
              label: "Undo",
              onClick: () => statusMut.mutate({ id: sale.id, status: previous }),
            }
          : undefined,
    });
  }

  function handleDeleteOrder(sale: Sale) {
    if (isCashier) {
      toast.error("Only Managers / Owners can delete orders.");
      return;
    }
    deleteOrderMut.mutate(sale.id);
    toast.success(`Order #${sale.number} removed.`);
  }

  async function handleUpdateOrderDelivery(input: {
    orderId: string;
    status?: DeliveryDispatchStatus | undefined;
    shareLink?: string | null | undefined;
    driverName?: string | null | undefined;
    driverPhone?: string | null | undefined;
    driverPlate?: string | null | undefined;
    fee?: number | undefined;
  }): Promise<{ ok: boolean; reason?: string }> {
    try {
      const res = await callUpdateOrderDelivery({ data: input });
      if (res.ok) {
        await Promise.all([
          refreshAll(),
          queryClient.invalidateQueries({ queryKey: ["order", input.orderId] }),
          queryClient.invalidateQueries({ queryKey: ["latest-order", input.orderId] }),
        ]);
      }
      return res;
    } catch (err) {
      if (isAdminAuthError(err)) {
        onSignOut(true);
        return { ok: false, reason: "Session expired." };
      }
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : "Could not update delivery.",
      };
    }
  }

  async function handleDispatchLalamove(
    orderId: string,
  ): Promise<{ ok: boolean; reason?: string }> {
    try {
      const res = await callDispatchLalamove({ data: { orderId } });
      if (res.ok) {
        await Promise.all([
          refreshAll(),
          queryClient.invalidateQueries({ queryKey: ["order", orderId] }),
          queryClient.invalidateQueries({ queryKey: ["latest-order", orderId] }),
        ]);
      }
      return res;
    } catch (err) {
      if (isAdminAuthError(err)) {
        onSignOut(true);
        return { ok: false, reason: "Session expired." };
      }
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : "Could not book Lalamove.",
      };
    }
  }

  async function handleRefreshLalamove(orderId: string): Promise<{ ok: boolean; reason?: string }> {
    try {
      const res = await callRefreshLalamove({ data: { orderId } });
      if (res.ok) {
        await Promise.all([
          refreshAll(),
          queryClient.invalidateQueries({ queryKey: ["order", orderId] }),
          queryClient.invalidateQueries({ queryKey: ["latest-order", orderId] }),
        ]);
      }
      return res;
    } catch (err) {
      if (isAdminAuthError(err)) {
        onSignOut(true);
        return { ok: false, reason: "Session expired." };
      }
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : "Could not refresh Lalamove.",
      };
    }
  }

  async function handleCounterCharge(
    lines: CounterChargeLine[],
    payment: Payment,
    opts?: CounterChargeOptions,
  ): Promise<Sale | null> {
    const enqueueLocally = () => {
      const queuedOrder: OfflineQueuedOrder = {
        clientOrderId: generateOfflineOrderId(),
        createdAt: opts?.at || new Date().toISOString(),
        lines,
        payment,
        paymentMethodId: opts?.paymentMethodId,
        paymentMethod: opts?.paymentMethod,
        customer: opts?.customer,
        phone: opts?.phone,
        promoId: opts?.promoId,
        promoCode: opts?.promoCode,
        manualDiscount: opts?.manualDiscount,
        manualDiscountReason: opts?.manualDiscountReason,
        cashReceived: opts?.cashReceived,
        changeDue: opts?.changeDue,
      };
      const updatedQueue = enqueueOfflineOrder(queuedOrder);
      setOfflineQueue(updatedQueue);
      toast.info(
        `Saved offline (${queuedOrder.clientOrderId}) — ${updatedQueue.length} queued to auto-sync.`,
      );
      return buildLocalOfflineSale(queuedOrder, cafe!);
    };

    if (effectiveOffline) {
      if (opts?.redeemFree) {
        toast.error("Reward redemption is paused while offline.");
        return null;
      }
      return enqueueLocally();
    }

    const clientOrderId = generateOfflineOrderId();
    try {
      return await saleMut.mutateAsync({
        lines,
        payment,
        paymentMethodId: opts?.paymentMethodId,
        paymentMethod: opts?.paymentMethod,
        customer: opts?.customer,
        phone: opts?.phone,
        redeemFree: opts?.redeemFree,
        verificationCode: opts?.verificationCode,
        promoId: opts?.promoId,
        promoCode: opts?.promoCode,
        manualDiscount: opts?.manualDiscount,
        manualDiscountReason: opts?.manualDiscountReason,
        clientOrderId,
        at: opts?.at,
      });
    } catch (err) {
      const isNetworkFailure =
        typeof navigator !== "undefined" &&
        (!navigator.onLine || (err instanceof TypeError && /fetch|network/i.test(err.message)));
      if (isNetworkFailure && !opts?.redeemFree) {
        setIsOnline(false);
        return enqueueLocally();
      }
      return null;
    }
  }

  return (
    <div
      className={`min-h-screen bg-[#F8FAFC] text-[#0B1B3B] ${
        navLayout === "bottom" ? "pb-24" : "pb-12"
      }`}
    >
      {/* Consistent Top Header Across All Navigation Layouts */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {navLayout === "drawer" ? (
              <StaffHamburgerTrigger
                open={drawerOpen}
                lowStockCount={isCashier ? 0 : lowStockCount}
                waitingOnline={waitingOnline}
                onClick={() => setDrawerOpen((v) => !v)}
              />
            ) : null}

            {cafe.settings.logoDataUrl ? (
              <>
                <h1 className="sr-only">{cafe.settings.cafeName}</h1>
                <img
                  src={cafe.settings.logoDataUrl}
                  alt={`${cafe.settings.cafeName} logo`}
                  className={`w-auto shrink-0 object-contain ${
                    cafe.settings.logoSize === "small"
                      ? "h-7 max-w-[110px]"
                      : cafe.settings.logoSize === "large"
                        ? "h-9 max-w-[155px]"
                        : "h-8 max-w-[135px]"
                  }`}
                />
              </>
            ) : (
              <div className="flex items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#0057FF] text-xs font-extrabold text-[#FFD400]">
                  {cafe.settings.cafeName.slice(0, 1).toUpperCase()}
                </span>
                <h1 className="font-display truncate text-lg font-extrabold tracking-tight text-[#0B1B3B]">
                  {cafe.settings.cafeName}
                </h1>
              </div>
            )}
            <span className="hidden text-xs font-semibold text-[#64748B] sm:inline">
              · Coffee Operations
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Offline / Pending Sync Status Badge */}
            {effectiveOffline || offlineQueue.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  isOnline && offlineQueue.length > 0
                    ? void syncOfflineQueue(true)
                    : setOfflineQueueDialogOpen(true)
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  effectiveOffline
                    ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "border-[#0057FF]/30 bg-[#EFF6FF] text-[#0057FF] hover:bg-[#DBEAFE]"
                }`}
                title={
                  effectiveOffline
                    ? "Offline mode active — click to view queued orders"
                    : "Click to sync pending offline orders now"
                }
              >
                {effectiveOffline ? (
                  <WifiOff className="size-3.5 shrink-0 text-amber-600" />
                ) : (
                  <RefreshCw
                    className={`size-3.5 shrink-0 ${syncingOffline ? "animate-spin" : ""}`}
                  />
                )}
                <span>
                  {effectiveOffline
                    ? offlineQueue.length > 0
                      ? `Offline — ${offlineQueue.length} queued`
                      : "Offline mode"
                    : syncingOffline
                      ? `Syncing ${offlineQueue.length}…`
                      : `Sync ${offlineQueue.length} queued`}
                </span>
              </button>
            ) : null}

            {/* Session Role Switcher (Manager / Owner <-> Barista / Cashier) */}
            <button
              type="button"
              onClick={() =>
                isCashier ? void handleRequestSwitchToOwner() : setCashierSwitchDialogOpen(true)
              }
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap transition-colors ${
                isCashier
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
              }`}
              title={
                isCashier
                  ? "In Cashier mode — tap to unlock Manager / Owner with PIN"
                  : "Switch to Barista / Cashier till mode"
              }
            >
              {isCashier ? (
                <User className="size-3.5 shrink-0 text-amber-700" />
              ) : (
                <Shield className="size-3.5 shrink-0 text-[#0057FF]" />
              )}
              <span className="hidden md:inline">
                {isCashier ? `Cashier · ${roleState.cashierName}` : "Owner"}
              </span>
            </button>

            {!isCashier ? (
              <label className="hidden items-center gap-2 text-xs font-semibold text-[#0B1B3B] xl:flex">
                <span className="whitespace-nowrap">Online orders</span>
                <Switch
                  checked={cafe.settings.shopOpen}
                  disabled={busy || effectiveOffline}
                  onCheckedChange={(shopOpen) => settingsMut.mutate({ shopOpen })}
                  aria-label="Taking online orders"
                />
              </label>
            ) : null}

            <button
              type="button"
              onClick={() => setTab("till")}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0057FF] px-3.5 text-xs font-bold text-white whitespace-nowrap transition-opacity hover:opacity-95"
            >
              <Store className="size-3.5" />
              <span>Open POS Till</span>
            </button>

            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap transition-colors hover:bg-[#F8FAFC]"
              title="Open Online Store"
            >
              <span className="hidden sm:inline">Website</span>
              <ExternalLink className="size-3.5" />
            </Link>

            {!isCashier ? (
              <NavLayoutQuickSwitcher mode={navLayout} onChange={handleChangeNavLayout} />
            ) : null}

            <Button
              size="icon"
              variant="outline"
              className="size-9 shrink-0 rounded-lg border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
              onClick={() => onSignOut(false)}
              aria-label="Lock admin dashboard"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>

        {/* Option 3: Grouped Top Bar */}
        {navLayout === "top" ? (
          <StaffGroupedTopBar
            activeTab={tab}
            onSelectTab={setTab}
            waitingOnline={waitingOnline}
            lowStockCount={lowStockCount}
            role={roleState.role}
          />
        ) : null}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {unverifiedGcashOrders.length > 0 && tab !== "orders" ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0057FF]/30 bg-[#EFF6FF] px-4 py-3 text-[#0B1B3B]">
            <p className="text-sm font-semibold">
              {unverifiedGcashOrders.length === 1
                ? `${salePaymentLabel(unverifiedGcashOrders[0]!)} payment sent for Order #${unverifiedGcashOrders[0]!.number} (${money(unverifiedGcashOrders[0]!.total, cafe.settings.currency)}) — waiting for verification.`
                : `${unverifiedGcashOrders.length} digital payment notifications waiting for verification.`}
            </p>
            <Button
              size="sm"
              onClick={() => setTab("orders")}
              className="h-8 rounded-lg bg-[#0057FF] px-3 text-xs font-semibold text-white hover:bg-[#0057FF]/95"
            >
              Review in Orders
            </Button>
          </div>
        ) : null}

        {tab === "dashboard" && !isCashier ? (
          <DashboardTab cafe={cafe} onNavigate={(nextTab) => setTab(nextTab)} />
        ) : tab === "till" || (isCashier && tab !== "orders") ? (
          <TillTab
            cafe={cafe}
            busy={busy}
            role={roleState.role}
            cashierName={roleState.cashierName}
            isOffline={effectiveOffline}
            prefilledQr={prefilledQr}
            onPrefillHandled={onPrefillHandled}
            onRequestOverride={requestManagerOverride}
            onLogOwnerAction={handleLogOwnerAction}
            onCharge={handleCounterCharge}
          />
        ) : tab === "orders" ? (
          <OrdersTab
            cafe={cafe}
            busy={busy}
            role={roleState.role}
            lalamoveConfigured={Boolean(lalamoveStatusResult.data?.configured)}
            onToggleShopOpen={(shopOpen) => settingsMut.mutate({ shopOpen })}
            onChangeStatus={(sale, status, note) => void handleChangeStatus(sale, status, note)}
            onVerifyPayment={(sale, verified) =>
              verifyPaymentMut.mutate({ orderId: sale.id, verified })
            }
            onDeleteOrder={handleDeleteOrder}
            onOpenCounterTill={() => setTab("till")}
            onUpdateDelivery={handleUpdateOrderDelivery}
            onDispatchLalamove={handleDispatchLalamove}
            onRefreshLalamove={handleRefreshLalamove}
          />
        ) : tab === "sales" ? (
          <SalesTab
            cafe={cafe}
            busy={busy || importSalesMut.isPending}
            onChangeStatus={(sale, status) => void handleChangeStatus(sale, status)}
            onVerifyPayment={(sale, verified) =>
              verifyPaymentMut.mutate({ orderId: sale.id, verified })
            }
            onDeleteOrder={handleDeleteOrder}
            onClearAllOrders={() => clearOrdersMut.mutate()}
            onImportHistoricalSales={(records) => importSalesMut.mutate(records)}
            onSaveStockSpendEntries={(entries) => {
              const prevHc = cafe.settings.homeContent ?? DEFAULT_HOME_CONTENT;
              settingsMut.mutate({ homeContent: { ...prevHc, stockSpendEntries: entries } });
            }}
          />
        ) : tab === "analytics" ? (
          <WebAnalyticsTab
            analytics={webAnalyticsResult.data ?? emptyStoredWebAnalytics()}
            currency={cafe.settings.currency}
            loading={webAnalyticsResult.isPending}
            refreshing={webAnalyticsResult.isFetching}
            clearing={clearAnalyticsMut.isPending}
            onRefresh={() => void webAnalyticsResult.refetch()}
            onClear={() => clearAnalyticsMut.mutate()}
          />
        ) : tab === "menu" ? (
          <MenuTab
            cafe={cafe}
            busy={busy}
            onSaveItem={(item) => saveItemMut.mutate(item)}
            onDeleteItem={(item) => deleteItemMut.mutate(item.id)}
            onCreateIngredient={async (ing) => {
              await saveIngMut.mutateAsync(ing);
            }}
            onSaveMenuBadge={(itemId, badge) => {
              const prevHc = cafe.settings.homeContent ?? DEFAULT_HOME_CONTENT;
              const fallbackFeaturedId = cafe.settings.featuredBanner?.itemId || "spanish-latte";
              const baseMap: Record<string, string> = prevHc.menuBadges
                ? { ...prevHc.menuBadges }
                : { [fallbackFeaturedId]: "Favorite" };
              const clean = badge?.trim();
              if (clean) {
                baseMap[itemId] = clean;
              } else {
                delete baseMap[itemId];
              }
              settingsMut.mutate({ homeContent: { ...prevHc, menuBadges: baseMap } });
            }}
            onSaveItemOrder={(itemOrder, categoryItemOrder) => {
              const prevHc = cafe.settings.homeContent ?? DEFAULT_HOME_CONTENT;
              settingsMut.mutate({
                homeContent: {
                  ...prevHc,
                  itemOrder,
                  ...(categoryItemOrder !== undefined ? { categoryItemOrder } : {}),
                },
              });
            }}
            onSaveCategories={(customCategories, itemCategories, itemCategoryLists, meta) => {
              const prevHc = cafe.settings.homeContent ?? DEFAULT_HOME_CONTENT;
              settingsMut.mutate({
                homeContent: {
                  ...prevHc,
                  customCategories,
                  itemCategories,
                  itemCategoryLists,
                  ...(meta?.categoryOrder !== undefined
                    ? { categoryOrder: meta.categoryOrder }
                    : {}),
                  ...(meta?.hiddenCategories !== undefined
                    ? { hiddenCategories: meta.hiddenCategories }
                    : {}),
                },
              });
            }}
          />
        ) : tab === "recipes" ? (
          <RecipesTab cafe={cafe} onEditInMenu={() => setTab("menu")} />
        ) : tab === "inventory" ? (
          <StockTab
            cafe={cafe}
            busy={busy}
            onSaveIngredient={(ing) => saveIngMut.mutate(ing)}
            onDeleteIngredient={(ing) => deleteIngMut.mutate(ing.id)}
            onSaveIngredientYields={(ingredientYields) => settingsMut.mutate({ ingredientYields })}
          />
        ) : tab === "costs" ? (
          <CostsTab
            cafe={cafe}
            busy={busy}
            onSetTarget={(targetFoodCost) => settingsMut.mutate({ targetFoodCost })}
            onUpdatePrice={(item, price) => saveItemMut.mutate({ ...item, price })}
          />
        ) : tab === "promotions" ? (
          <PromotionsTab
            cafe={cafe}
            busy={busy}
            onSavePromotions={(promotions) => settingsMut.mutateAsync({ promotions })}
          />
        ) : tab === "rewards" ? (
          <RewardsTab
            cafe={cafe}
            busy={
              busy ||
              updateLoyaltyMut.isPending ||
              syncHistoricalRewardsMut.isPending ||
              moderateReviewMut.isPending
            }
            onSaveSettings={(patch) => settingsMut.mutate(patch)}
            onModerateReviewClaim={async (input) => {
              try {
                const res = await moderateReviewMut.mutateAsync(input);
                return res.ok;
              } catch {
                return false;
              }
            }}
            onAdjustCustomer={async (input) => {
              try {
                const res = await adjustLoyaltyMut.mutateAsync(input);
                return res.ok;
              } catch {
                return false;
              }
            }}
            onUpdateCustomer={async (input) => {
              try {
                const res = await updateLoyaltyMut.mutateAsync(input);
                return res.ok;
              } catch {
                return false;
              }
            }}
            onSyncHistoricalRewards={() => syncHistoricalRewardsMut.mutate()}
            onResetCustomerPin={(phone) => resetPinMut.mutate(phone)}
            onDeleteCustomer={(phone) => deleteLoyaltyMut.mutate(phone)}
          />
        ) : tab === "customizer" ? (
          <WorkspaceCustomizerTab
            cafe={cafe}
            busy={busy}
            onSaveSettings={(patch) => settingsMut.mutateAsync(patch)}
            onPublishBanner={(featuredBanner) => settingsMut.mutate({ featuredBanner })}
          />
        ) : (
          <WorkspaceSettingsTab
            cafe={cafe}
            settings={cafe.settings}
            busy={busy}
            navLayout={navLayout}
            onChangeNavLayout={handleChangeNavLayout}
            passkeys={passkeysResult.data ?? []}
            passkeysBusy={passkeyBusy}
            onEnrollPasskey={handleEnrollPasskey}
            onRemovePasskey={handleRemovePasskey}
            managerPins={posOpsResult.data?.managerPins ?? []}
            auditLogs={posOpsResult.data?.auditLogs ?? []}
            posOpsBusy={posOpsResult.isFetching}
            onSaveManagerPin={handleSaveManagerPin}
            onDeleteManagerPin={handleDeleteManagerPin}
            lalamoveStatus={lalamoveStatusResult.data}
            onSaveSettings={(patch) => settingsMut.mutateAsync(patch)}
            onRestoreBackup={async (payload) => {
              const res = await callRestoreBackup({
                data: payload as Parameters<typeof callRestoreBackup>[0]["data"],
              });
              await refreshAll();
              return res;
            }}
            onResetExamples={() => resetMut.mutate()}
            onOpenAdvancedSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      {/* Option 1: Slide-Over Left Hamburger Drawer */}
      {navLayout === "drawer" ? (
        <StaffHamburgerDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          activeTab={tab}
          onSelectTab={setTab}
          cafeName={cafe.settings.cafeName}
          logoDataUrl={cafe.settings.logoDataUrl}
          waitingOnline={waitingOnline}
          lowStockCount={lowStockCount}
          role={roleState.role}
        />
      ) : null}

      {/* Option 2: Fixed Bottom Tab Bar + "More" Slide-Up Sheet */}
      {navLayout === "bottom" ? (
        <StaffBottomTabBar
          activeTab={tab}
          onSelectTab={setTab}
          waitingOnline={waitingOnline}
          lowStockCount={lowStockCount}
          role={roleState.role}
        />
      ) : null}

      {/* Manager PIN Override Modal (single-action authorization without switching session) */}
      <ManagerPinModal
        request={pinRequest}
        cashierOnDuty={roleState.cashierName}
        hasConfiguredPins={(posOpsResult.data?.managerPins.length ?? 0) > 0}
        onCancel={handleCancelPinModal}
        onAuthorize={handleAuthorizePinModal}
      />

      {/* Switch to Barista / Cashier Session Dialog */}
      <Dialog open={cashierSwitchDialogOpen} onOpenChange={setCashierSwitchDialogOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Switch to Barista / Cashier Mode</DialogTitle>
            <DialogDescription>
              Locks COGS, margins, reports, menu pricing, inventory, and settings. Returning to
              Owner mode or voiding orders will require a Manager PIN.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {(posOpsResult.data?.managerPins.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                Tip: Add at least one Manager PIN under{" "}
                <button
                  type="button"
                  onClick={() => {
                    setCashierSwitchDialogOpen(false);
                    setTab("settings");
                  }}
                  className="font-bold underline"
                >
                  Settings → Manager Override PINs
                </button>{" "}
                before locking into Cashier mode.
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="cashier-duty-name" className="text-xs font-semibold">
                Cashier / Barista on duty
              </Label>
              <Input
                id="cashier-duty-name"
                value={cashierNameDraft}
                onChange={(e) => setCashierNameDraft(e.target.value)}
                placeholder="e.g. Carlo · Morning Shift"
                maxLength={40}
                className="h-10 text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCashierSwitchDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmSwitchToCashier}>
              <User className="size-4" />
              Enter Cashier Mode
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Offline Pending Sync Queue Inspector */}
      <Dialog open={offlineQueueDialogOpen} onOpenChange={setOfflineQueueDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2 text-amber-700">
              <CloudOff className="size-5" />
              <DialogTitle className="font-display">
                Offline Pending Sync Queue ({offlineQueue.length})
              </DialogTitle>
            </div>
            <DialogDescription>
              Orders recorded offline carry unique IDs and automatically sync in chronological order
              when internet returns.
            </DialogDescription>
          </DialogHeader>
          {offlineQueue.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
              No offline orders waiting to sync.
            </p>
          ) : (
            <ul className="max-h-[300px] divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {offlineQueue.map((item) => (
                <li key={item.clientOrderId} className="space-y-1 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-foreground">
                      {item.clientOrderId}
                    </span>
                    <span className="text-muted-foreground">
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    {item.lines.reduce((s, l) => s + l.qty, 0)} item(s) ·{" "}
                    {item.paymentMethod ?? item.payment}
                    {item.customer ? ` · ${item.customer}` : ""}
                  </p>
                  {item.lastError ? (
                    <p className="font-semibold text-destructive">{item.lastError}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOfflineQueueDialogOpen(false)}>
              Close
            </Button>
            {offlineQueue.length > 0 ? (
              <Button
                disabled={syncingOffline || !isOnline}
                onClick={() => void syncOfflineQueue(true)}
              >
                <RefreshCw className={`size-4 ${syncingOffline ? "animate-spin" : ""}`} />
                {syncingOffline ? "Syncing…" : "Sync Now"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={cafe.settings}
        busy={busy}
        onSaveSettings={(patch) => settingsMut.mutateAsync(patch)}
        onClearOrders={() => clearOrdersMut.mutate()}
        onClearExamples={() => clearMut.mutate()}
        onResetExamples={() => resetMut.mutate()}
        adminManagedByEnv={adminStatus.managedByEnv}
        passcodeEphemeral={adminStatus.passcodeEphemeral}
        databaseEphemeral={adminStatus.databaseEphemeral}
        onChangeAdminPasscode={handleChangePasscode}
        onOpenHomeEditor={() => {
          void navigate({ to: "/", search: { customize: true } });
        }}
        onOpenBannerEditor={() => {
          setSettingsOpen(false);
          setBannerOpen(true);
        }}
      />

      <Dialog open={bannerOpen} onOpenChange={setBannerOpen}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Featured Homepage Banner</DialogTitle>
          </DialogHeader>
          <HeroBannerManager
            cafe={cafe}
            busy={busy}
            onPublish={(featuredBanner) => settingsMut.mutate({ featuredBanner })}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
