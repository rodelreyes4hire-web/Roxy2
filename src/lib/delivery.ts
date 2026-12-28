import { z } from "zod";

function sanitizeDeliveryUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const DELIVERY_PARTNERS = ["lalamove"] as const;
export type DeliveryPartnerId = (typeof DELIVERY_PARTNERS)[number];

export const LALAMOVE_VEHICLES = ["MOTORCYCLE", "SEDAN", "MPV"] as const;
export type LalamoveVehicleType = (typeof LALAMOVE_VEHICLES)[number];

export const DELIVERY_FEE_MODES = ["customer_pays_rider", "flat", "lalamove_api"] as const;
export type DeliveryFeeMode = (typeof DELIVERY_FEE_MODES)[number];

export const DELIVERY_DISPATCH_STATUSES = [
  "pending_booking",
  "assigning_driver",
  "on_going",
  "picked_up",
  "completed",
  "canceled",
] as const;
export type DeliveryDispatchStatus = (typeof DELIVERY_DISPATCH_STATUSES)[number];

export interface DeliverySettings {
  enabled: boolean;
  partner: DeliveryPartnerId;
  feeMode: DeliveryFeeMode;
  flatFee: number;
  freeDeliveryMinimum: number;
  minimumOrderAmount: number;
  vehicleType: LalamoveVehicleType;
  pickupAddress: string;
  pickupContactName: string;
  pickupContactPhone: string;
  pickupLat?: number | null | undefined;
  pickupLng?: number | null | undefined;
  pickupNotes: string;
  serviceAreaNote: string;
  allowCashOnDelivery: boolean;
}

export interface OrderDeliveryInfo {
  mode: "delivery";
  partner: DeliveryPartnerId;
  address: string;
  landmark?: string | undefined;
  notes?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
  feeMode: DeliveryFeeMode;
  fee: number;
  vehicleType: LalamoveVehicleType;
  status: DeliveryDispatchStatus;
  lalamoveOrderId?: string | undefined;
  quotationId?: string | undefined;
  shareLink?: string | undefined;
  driverName?: string | undefined;
  driverPhone?: string | undefined;
  driverPlate?: string | undefined;
  bookedAt?: string | undefined;
  updatedAt?: string | undefined;
}

export interface DeliveryOrderRequestInput {
  address: string;
  landmark?: string | undefined;
  notes?: string | undefined;
  lat?: number | undefined;
  lng?: number | undefined;
  vehicleType?: LalamoveVehicleType | undefined;
}

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  enabled: true,
  partner: "lalamove",
  feeMode: "customer_pays_rider",
  flatFee: 65,
  freeDeliveryMinimum: 0,
  minimumOrderAmount: 0,
  vehicleType: "MOTORCYCLE",
  pickupAddress: "",
  pickupContactName: "",
  pickupContactPhone: "",
  pickupLat: null,
  pickupLng: null,
  pickupNotes: "Ask at the counter for Lalamove pickup.",
  serviceAreaNote: "On-demand delivery via Lalamove.",
  allowCashOnDelivery: false,
};

export const deliverySettingsSchema = z.object({
  enabled: z.boolean().default(DEFAULT_DELIVERY_SETTINGS.enabled),
  partner: z.enum(DELIVERY_PARTNERS).default("lalamove"),
  feeMode: z.enum(DELIVERY_FEE_MODES).default("customer_pays_rider"),
  flatFee: z.number().min(0).max(5_000).default(DEFAULT_DELIVERY_SETTINGS.flatFee),
  freeDeliveryMinimum: z.number().min(0).max(50_000).default(0),
  minimumOrderAmount: z.number().min(0).max(50_000).default(0),
  vehicleType: z.enum(LALAMOVE_VEHICLES).default("MOTORCYCLE"),
  pickupAddress: z.string().trim().max(240).default(""),
  pickupContactName: z.string().trim().max(80).default(""),
  pickupContactPhone: z.string().trim().max(24).default(""),
  pickupLat: z.number().min(-90).max(90).nullable().optional(),
  pickupLng: z.number().min(-180).max(180).nullable().optional(),
  pickupNotes: z.string().trim().max(240).default(DEFAULT_DELIVERY_SETTINGS.pickupNotes),
  serviceAreaNote: z.string().trim().max(160).default(DEFAULT_DELIVERY_SETTINGS.serviceAreaNote),
  allowCashOnDelivery: z.boolean().default(false),
});

export const deliveryOrderRequestSchema = z.object({
  address: z.string().trim().min(5, "Enter your delivery address").max(260),
  landmark: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  vehicleType: z.enum(LALAMOVE_VEHICLES).optional(),
});

const safeShareLinkSchema = z
  .string()
  .trim()
  .max(600)
  .refine((v) => !v || sanitizeDeliveryUrl(v) !== null, "Invalid tracking URL");

export const orderDeliveryInfoSchema = z.object({
  mode: z.literal("delivery"),
  partner: z.enum(DELIVERY_PARTNERS),
  address: z.string().trim().min(1).max(260),
  landmark: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  feeMode: z.enum(DELIVERY_FEE_MODES),
  fee: z.number().min(0).max(50_000),
  vehicleType: z.enum(LALAMOVE_VEHICLES),
  status: z.enum(DELIVERY_DISPATCH_STATUSES),
  lalamoveOrderId: z.string().trim().max(120).optional(),
  quotationId: z.string().trim().max(120).optional(),
  shareLink: safeShareLinkSchema.optional(),
  driverName: z.string().trim().max(80).optional(),
  driverPhone: z.string().trim().max(32).optional(),
  driverPlate: z.string().trim().max(32).optional(),
  bookedAt: z.string().max(60).optional(),
  updatedAt: z.string().max(60).optional(),
});

const storedDeliveryOrdersSchema = z.record(z.string(), orderDeliveryInfoSchema);

export function resolveDeliverySettings(raw?: Partial<DeliverySettings> | null): DeliverySettings {
  if (!raw) return { ...DEFAULT_DELIVERY_SETTINGS };
  return {
    enabled: raw.enabled !== false,
    partner: raw.partner === "lalamove" ? "lalamove" : "lalamove",
    feeMode:
      raw.feeMode && (DELIVERY_FEE_MODES as readonly string[]).includes(raw.feeMode)
        ? raw.feeMode
        : DEFAULT_DELIVERY_SETTINGS.feeMode,
    flatFee:
      typeof raw.flatFee === "number" && Number.isFinite(raw.flatFee)
        ? Math.max(0, Math.min(5_000, Math.round(raw.flatFee)))
        : DEFAULT_DELIVERY_SETTINGS.flatFee,
    freeDeliveryMinimum:
      typeof raw.freeDeliveryMinimum === "number" && Number.isFinite(raw.freeDeliveryMinimum)
        ? Math.max(0, Math.min(50_000, Math.round(raw.freeDeliveryMinimum)))
        : 0,
    minimumOrderAmount:
      typeof raw.minimumOrderAmount === "number" && Number.isFinite(raw.minimumOrderAmount)
        ? Math.max(0, Math.min(50_000, Math.round(raw.minimumOrderAmount)))
        : 0,
    vehicleType:
      raw.vehicleType && (LALAMOVE_VEHICLES as readonly string[]).includes(raw.vehicleType)
        ? raw.vehicleType
        : "MOTORCYCLE",
    pickupAddress: raw.pickupAddress?.trim() ?? "",
    pickupContactName: raw.pickupContactName?.trim() ?? "",
    pickupContactPhone: raw.pickupContactPhone?.trim() ?? "",
    pickupLat:
      typeof raw.pickupLat === "number" &&
      Number.isFinite(raw.pickupLat) &&
      raw.pickupLat >= -90 &&
      raw.pickupLat <= 90
        ? raw.pickupLat
        : null,
    pickupLng:
      typeof raw.pickupLng === "number" &&
      Number.isFinite(raw.pickupLng) &&
      raw.pickupLng >= -180 &&
      raw.pickupLng <= 180
        ? raw.pickupLng
        : null,
    pickupNotes:
      raw.pickupNotes !== undefined
        ? raw.pickupNotes.trim()
        : DEFAULT_DELIVERY_SETTINGS.pickupNotes,
    serviceAreaNote:
      raw.serviceAreaNote !== undefined
        ? raw.serviceAreaNote.trim()
        : DEFAULT_DELIVERY_SETTINGS.serviceAreaNote,
    allowCashOnDelivery: Boolean(raw.allowCashOnDelivery),
  };
}

export function parseStoredDeliveryOrders(
  raw: string | null | undefined,
): Record<string, OrderDeliveryInfo> {
  if (!raw) return {};
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = storedDeliveryOrdersSchema.safeParse(parsedJson);
    if (!checked.success) return {};
    return checked.data;
  } catch {
    return {};
  }
}

export function serializeStoredDeliveryOrders(records: Record<string, OrderDeliveryInfo>): string {
  const entries = Object.entries(records).slice(-1500);
  const checked = storedDeliveryOrdersSchema.parse(Object.fromEntries(entries));
  return JSON.stringify(checked);
}

/**
 * Computes the delivery fee charged on the store order total.
 * When feeMode === "customer_pays_rider", fee on the cafe bill is 0 because
 * the customer settles Lalamove delivery directly with the rider.
 */
export function resolveOrderDeliveryFee(params: {
  settings: DeliverySettings;
  itemsSubtotal: number;
  quotedFee?: number | null | undefined;
}): { fee: number; freeApplied: boolean; paidToRider: boolean } {
  const { settings, itemsSubtotal, quotedFee } = params;
  if (settings.feeMode === "customer_pays_rider") {
    return { fee: 0, freeApplied: false, paidToRider: true };
  }
  if (settings.freeDeliveryMinimum > 0 && itemsSubtotal >= settings.freeDeliveryMinimum) {
    return { fee: 0, freeApplied: true, paidToRider: false };
  }
  if (
    settings.feeMode === "lalamove_api" &&
    typeof quotedFee === "number" &&
    Number.isFinite(quotedFee) &&
    quotedFee >= 0
  ) {
    return { fee: Math.round(quotedFee), freeApplied: false, paidToRider: false };
  }
  return {
    fee: Math.max(0, Math.round(settings.flatFee)),
    freeApplied: false,
    paidToRider: false,
  };
}

export const DELIVERY_STATUS_LABELS: Record<DeliveryDispatchStatus, string> = {
  pending_booking: "Pending Lalamove booking",
  assigning_driver: "Finding Lalamove rider",
  on_going: "Rider heading to cafe",
  picked_up: "Picked up · On the way",
  completed: "Delivered via Lalamove",
  canceled: "Delivery canceled",
};

export const VEHICLE_LABELS: Record<LalamoveVehicleType, string> = {
  MOTORCYCLE: "Motorcycle",
  SEDAN: "Sedan",
  MPV: "MPV / Van",
};

export function toPhilippineE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("09") && digits.length === 11) {
    return `+63${digits.slice(1)}`;
  }
  if (digits.startsWith("639") && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith("9") && digits.length === 10) {
    return `+63${digits}`;
  }
  return null;
}

export function formatLalamoveBookingClipboard(params: {
  cafeName: string;
  orderNumber: number;
  customerName?: string | undefined;
  customerPhone?: string | undefined;
  delivery: OrderDeliveryInfo;
  settings?: DeliverySettings | undefined;
  itemsSummary: string;
}): string {
  const { cafeName, orderNumber, customerName, customerPhone, delivery, settings, itemsSummary } =
    params;
  const lines = [
    `LALAMOVE BOOKING · ${cafeName} Order #${orderNumber}`,
    `Vehicle: ${VEHICLE_LABELS[delivery.vehicleType]}`,
    `Items: ${itemsSummary}`,
    "",
    `PICKUP: ${settings?.pickupAddress || cafeName}`,
    settings?.pickupContactName || settings?.pickupContactPhone
      ? `Pickup Contact: ${[settings?.pickupContactName || cafeName, settings?.pickupContactPhone].filter(Boolean).join(" · ")}`
      : null,
    settings?.pickupNotes ? `Pickup Note: ${settings.pickupNotes}` : null,
    "",
    `DROP-OFF: ${delivery.address}`,
    delivery.landmark ? `Landmark: ${delivery.landmark}` : null,
    `Recipient: ${[customerName || "Customer", customerPhone].filter(Boolean).join(" · ")}`,
    delivery.notes ? `Drop-off Note: ${delivery.notes}` : null,
    delivery.feeMode === "customer_pays_rider"
      ? "Delivery Fee: Paid by customer to rider"
      : `Delivery Fee: Included on order`,
  ];
  return lines.filter((l): l is string => l !== null).join("\n");
}
