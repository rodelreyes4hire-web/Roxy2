import { createHmac, randomUUID } from "node:crypto";

import {
  toPhilippineE164,
  type DeliveryDispatchStatus,
  type LalamoveVehicleType,
} from "./delivery";
import { sanitizeHttpUrl } from "./shop";

const LALAMOVE_HOSTS = {
  sandbox: "https://rest.sandbox.lalamove.com",
  production: "https://rest.lalamove.com",
} as const;

export interface LalamoveConfigStatus {
  configured: boolean;
  env: "sandbox" | "production";
  market: string;
}

function readLalamoveCredentials(): {
  apiKey: string;
  apiSecret: string;
  env: "sandbox" | "production";
  market: string;
  baseUrl: string;
} | null {
  const apiKey = process.env["LALAMOVE_API_KEY"]?.trim() ?? "";
  const apiSecret = process.env["LALAMOVE_API_SECRET"]?.trim() ?? "";
  const rawEnv = process.env["LALAMOVE_ENV"]?.trim().toLowerCase();
  const env: "sandbox" | "production" = rawEnv === "production" ? "production" : "sandbox";
  const market = (process.env["LALAMOVE_MARKET"]?.trim().toUpperCase() || "PH").slice(0, 4);
  if (!apiKey || !apiSecret) return null;
  return {
    apiKey,
    apiSecret,
    env,
    market,
    baseUrl: LALAMOVE_HOSTS[env],
  };
}

export function getLalamoveConfigStatus(): LalamoveConfigStatus {
  const rawEnv = process.env["LALAMOVE_ENV"]?.trim().toLowerCase();
  const env: "sandbox" | "production" = rawEnv === "production" ? "production" : "sandbox";
  const market = (process.env["LALAMOVE_MARKET"]?.trim().toUpperCase() || "PH").slice(0, 4);
  const configured = Boolean(
    process.env["LALAMOVE_API_KEY"]?.trim() && process.env["LALAMOVE_API_SECRET"]?.trim(),
  );
  return { configured, env, market };
}

export function buildLalamoveSignature(params: {
  apiSecret: string;
  timestamp: string;
  method: "GET" | "POST" | "DELETE" | "PATCH";
  path: string;
  body: string;
}): string {
  const raw = `${params.timestamp}\r\n${params.method}\r\n${params.path}\r\n\r\n${params.body}`;
  return createHmac("sha256", params.apiSecret).update(raw).digest("hex");
}

async function lalamoveRequest<T>(params: {
  method: "GET" | "POST" | "DELETE" | "PATCH";
  path: string;
  body?: unknown;
}): Promise<{ ok: true; data: T } | { ok: false; reason: string; statusCode?: number }> {
  const creds = readLalamoveCredentials();
  if (!creds) {
    return {
      ok: false,
      reason:
        "Lalamove API credentials are not configured on the server yet. Use Direct Booking or set LALAMOVE_API_KEY and LALAMOVE_API_SECRET.",
    };
  }
  const timestamp = String(Date.now());
  const bodyStr = params.body !== undefined ? JSON.stringify(params.body) : "";
  const signature = buildLalamoveSignature({
    apiSecret: creds.apiSecret,
    timestamp,
    method: params.method,
    path: params.path,
    body: bodyStr,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(`${creds.baseUrl}${params.path}`, {
      method: params.method,
      headers: {
        Authorization: `hmac ${creds.apiKey}:${timestamp}:${signature}`,
        Market: creds.market,
        "Request-ID": randomUUID(),
        Accept: "application/json",
        ...(params.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: params.body !== undefined ? bodyStr : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const apiMsg =
        typeof parsed?.["message"] === "string"
          ? parsed["message"]
          : Array.isArray(parsed?.["errors"]) &&
              typeof (parsed["errors"][0] as { message?: unknown })?.message === "string"
            ? String((parsed["errors"][0] as { message?: unknown }).message)
            : `Lalamove returned HTTP ${res.status}`;
      return { ok: false, reason: apiMsg, statusCode: res.status };
    }
    const payload = (parsed?.["data"] ?? parsed) as T;
    return { ok: true, data: payload };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not reach Lalamove API";
    return { ok: false, reason: msg };
  } finally {
    clearTimeout(timeout);
  }
}

export interface LalamoveQuotationResult {
  quotationId: string;
  fee: number;
  currency: string;
  pickupStopId: string;
  dropoffStopId: string;
  expiresAt?: string | undefined;
}

export async function requestLalamoveQuotation(params: {
  vehicleType: LalamoveVehicleType;
  pickup: { address: string; lat: number; lng: number };
  dropoff: { address: string; lat: number; lng: number };
}): Promise<{ ok: true; quote: LalamoveQuotationResult } | { ok: false; reason: string }> {
  const res = await lalamoveRequest<{
    quotationId?: string;
    expiresAt?: string;
    priceBreakdown?: { total?: string | number; currency?: string };
    stops?: { stopId?: string }[];
  }>({
    method: "POST",
    path: "/v3/quotations",
    body: {
      data: {
        serviceType: params.vehicleType,
        language: "en_PH",
        stops: [
          {
            coordinates: {
              lat: String(params.pickup.lat),
              lng: String(params.pickup.lng),
            },
            address: params.pickup.address,
          },
          {
            coordinates: {
              lat: String(params.dropoff.lat),
              lng: String(params.dropoff.lng),
            },
            address: params.dropoff.address,
          },
        ],
      },
    },
  });
  if (!res.ok) return res;
  const quotationId = res.data?.quotationId ?? "";
  const pickupStopId = res.data?.stops?.[0]?.stopId ?? "";
  const dropoffStopId = res.data?.stops?.[1]?.stopId ?? "";
  const totalNum = Number(res.data?.priceBreakdown?.total ?? 0);
  if (!quotationId || !pickupStopId || !dropoffStopId) {
    return { ok: false, reason: "Incomplete quotation returned by Lalamove." };
  }
  return {
    ok: true,
    quote: {
      quotationId,
      fee: Number.isFinite(totalNum) ? Math.round(totalNum) : 0,
      currency: res.data?.priceBreakdown?.currency ?? "PHP",
      pickupStopId,
      dropoffStopId,
      expiresAt: res.data?.expiresAt,
    },
  };
}

export function mapLalamoveApiStatus(raw: string | undefined): DeliveryDispatchStatus {
  switch ((raw ?? "").toUpperCase()) {
    case "ASSIGNING_DRIVER":
      return "assigning_driver";
    case "ON_GOING":
      return "on_going";
    case "PICKED_UP":
      return "picked_up";
    case "COMPLETED":
      return "completed";
    case "CANCELED":
    case "REJECTED":
    case "EXPIRED":
      return "canceled";
    default:
      return "assigning_driver";
  }
}

export async function createLalamoveOrder(params: {
  quotationId: string;
  pickupStopId: string;
  dropoffStopId: string;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  dropoffRemarks?: string | undefined;
  orderNumber: number;
}): Promise<
  | {
      ok: true;
      orderId: string;
      status: DeliveryDispatchStatus;
      shareLink?: string | undefined;
      fee?: number | undefined;
    }
  | { ok: false; reason: string }
> {
  const senderE164 = toPhilippineE164(params.senderPhone);
  const recipientE164 = toPhilippineE164(params.recipientPhone);
  if (!senderE164) {
    return {
      ok: false,
      reason: "Set a valid store pickup mobile number (09XXXXXXXXX) in Settings → Delivery first.",
    };
  }
  if (!recipientE164) {
    return {
      ok: false,
      reason: "Customer mobile number must be a valid Philippine mobile number for Lalamove.",
    };
  }

  const res = await lalamoveRequest<{
    orderId?: string;
    status?: string;
    shareLink?: string;
    priceBreakdown?: { total?: string | number };
  }>({
    method: "POST",
    path: "/v3/orders",
    body: {
      data: {
        quotationId: params.quotationId,
        sender: {
          stopId: params.pickupStopId,
          name: params.senderName.slice(0, 60),
          phone: senderE164,
        },
        recipients: [
          {
            stopId: params.dropoffStopId,
            name: params.recipientName.slice(0, 60),
            phone: recipientE164,
            ...(params.dropoffRemarks ? { remarks: params.dropoffRemarks.slice(0, 200) } : {}),
          },
        ],
        isPODEnabled: false,
        metadata: {
          storeOrderNumber: String(params.orderNumber),
        },
      },
    },
  });
  if (!res.ok) return res;
  const orderId = res.data?.orderId ?? "";
  if (!orderId) {
    return { ok: false, reason: "Lalamove did not return an order ID." };
  }
  const safeShareLink = sanitizeHttpUrl(res.data?.shareLink) ?? undefined;
  const totalFee = Number(res.data?.priceBreakdown?.total);
  return {
    ok: true,
    orderId,
    status: mapLalamoveApiStatus(res.data?.status),
    shareLink: safeShareLink,
    fee: Number.isFinite(totalFee) && totalFee >= 0 ? Math.round(totalFee) : undefined,
  };
}

export async function getLalamoveOrderStatus(lalamoveOrderId: string): Promise<
  | {
      ok: true;
      status: DeliveryDispatchStatus;
      shareLink?: string | undefined;
      driverName?: string | undefined;
      driverPhone?: string | undefined;
      driverPlate?: string | undefined;
    }
  | { ok: false; reason: string }
> {
  const safeId = encodeURIComponent(lalamoveOrderId.trim());
  const orderRes = await lalamoveRequest<{
    status?: string;
    shareLink?: string;
    driverId?: string;
  }>({
    method: "GET",
    path: `/v3/orders/${safeId}`,
  });
  if (!orderRes.ok) return orderRes;

  let driverName: string | undefined;
  let driverPhone: string | undefined;
  let driverPlate: string | undefined;

  const driverId = orderRes.data?.driverId?.trim();
  if (driverId) {
    const driverRes = await lalamoveRequest<{
      name?: string;
      phone?: string;
      plateNumber?: string;
    }>({
      method: "GET",
      path: `/v3/orders/${safeId}/drivers/${encodeURIComponent(driverId)}`,
    });
    if (driverRes.ok) {
      driverName = driverRes.data?.name?.trim() || undefined;
      driverPhone = driverRes.data?.phone?.trim() || undefined;
      driverPlate = driverRes.data?.plateNumber?.trim() || undefined;
    }
  }

  return {
    ok: true,
    status: mapLalamoveApiStatus(orderRes.data?.status),
    shareLink: sanitizeHttpUrl(orderRes.data?.shareLink) ?? undefined,
    driverName,
    driverPhone,
    driverPlate,
  };
}
