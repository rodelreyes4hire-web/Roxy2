// Server-only Manager PIN hashing (scrypt), verification, and permanent POS Audit Log store helpers.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import {
  POS_RESTRICTED_ACTIONS,
  type PosAuditLogEntry,
  type PosRestrictedAction,
  type PublicManagerPin,
  type StoredSaleOpsMeta,
} from "./shop";

export const MAX_AUDIT_LOGS = 500;
export const MAX_SALE_OPS_META = 2000;

export interface StoredManagerPinRecord {
  id: string;
  name: string;
  salt: string;
  hash: string;
  createdAt: string;
  lastUsedAt?: string | undefined;
}

export interface StoredPosOpsData {
  managerPins: StoredManagerPinRecord[];
  auditLogs: PosAuditLogEntry[];
  saleMetaByOrderId: Record<string, StoredSaleOpsMeta>;
  orderIdByClientId: Record<string, string>;
}

const storedManagerPinSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  salt: z.string().min(16).max(128),
  hash: z.string().min(32).max(256),
  createdAt: z.string().min(1).max(40),
  lastUsedAt: z.string().max(40).optional(),
});

const auditLogEntrySchema = z.object({
  id: z.string().min(1).max(64),
  at: z.string().min(1).max(40),
  action: z.enum(POS_RESTRICTED_ACTIONS),
  actionLabel: z.string().min(1).max(160),
  cashierOnDuty: z.string().min(1).max(60),
  approvingManager: z.string().min(1).max(60),
  reason: z.string().min(1).max(240),
  orderId: z.string().max(80).optional(),
  orderNumber: z.number().int().optional(),
  amount: z.number().optional(),
});

const storedSaleOpsMetaSchema = z.object({
  subtotal: z.number().min(0).optional(),
  rewardDiscount: z.number().min(0).optional(),
  rewardLabel: z.string().max(80).optional(),
  rewardCustomerKey: z.string().max(64).optional(),
  rewardPointsDeducted: z.number().int().min(0).optional(),
  rewardStampsDeducted: z.number().int().min(0).optional(),
  rewardEarnedPoints: z.number().int().min(0).optional(),
  rewardEarnedStamps: z.number().int().min(0).optional(),
  rewardReversed: z.boolean().optional(),
  promoLabel: z.string().max(80).optional(),
  promoDiscount: z.number().min(0).optional(),
  manualDiscount: z.number().min(0).optional(),
  manualDiscountReason: z.string().max(240).optional(),
  clientOrderId: z.string().max(80).optional(),
  syncedOffline: z.boolean().optional(),
});

const storedPosOpsSchema = z.object({
  managerPins: z.array(storedManagerPinSchema).max(20).default([]),
  auditLogs: z.array(auditLogEntrySchema).max(MAX_AUDIT_LOGS).default([]),
  saleMetaByOrderId: z.record(z.string(), storedSaleOpsMetaSchema).default({}),
  orderIdByClientId: z.record(z.string(), z.string()).default({}),
});

export function emptyStoredPosOpsData(): StoredPosOpsData {
  return {
    managerPins: [],
    auditLogs: [],
    saleMetaByOrderId: {},
    orderIdByClientId: {},
  };
}

export function parseStoredPosOpsData(raw: string | null | undefined): StoredPosOpsData {
  if (!raw) return emptyStoredPosOpsData();
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = storedPosOpsSchema.safeParse(parsedJson);
    if (!checked.success) return emptyStoredPosOpsData();
    return {
      managerPins: checked.data.managerPins,
      auditLogs: checked.data.auditLogs,
      saleMetaByOrderId: checked.data.saleMetaByOrderId,
      orderIdByClientId: checked.data.orderIdByClientId,
    };
  } catch {
    return emptyStoredPosOpsData();
  }
}

export function serializeStoredPosOpsData(data: StoredPosOpsData): string {
  const metaEntries = Object.entries(data.saleMetaByOrderId).slice(-MAX_SALE_OPS_META);
  const clientIdEntries = Object.entries(data.orderIdByClientId).slice(-MAX_SALE_OPS_META);
  const checked = storedPosOpsSchema.parse({
    managerPins: data.managerPins.slice(0, 20),
    auditLogs: data.auditLogs.slice(0, MAX_AUDIT_LOGS),
    saleMetaByOrderId: Object.fromEntries(metaEntries),
    orderIdByClientId: Object.fromEntries(clientIdEntries),
  });
  return JSON.stringify(checked);
}

export function isValidManagerPin(raw: string): boolean {
  return /^\d{4,6}$/.test(raw.trim());
}

export function hashManagerPin(pin: string, salt: string): string {
  return scryptSync(pin.trim(), salt, 32).toString("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function createManagerPinRecord(input: {
  name: string;
  pin: string;
  id?: string | undefined;
}): { ok: true; record: StoredManagerPinRecord } | { ok: false; reason: string } {
  const cleanName = input.name.trim();
  if (!cleanName) {
    return { ok: false, reason: "Enter a manager name." };
  }
  const cleanPin = input.pin.trim();
  if (!isValidManagerPin(cleanPin)) {
    return { ok: false, reason: "Manager PIN must be 4 to 6 digits." };
  }
  const salt = randomBytes(16).toString("hex");
  return {
    ok: true,
    record: {
      id: input.id?.trim() || randomUUID(),
      name: cleanName.slice(0, 60),
      salt,
      hash: hashManagerPin(cleanPin, salt),
      createdAt: new Date().toISOString(),
    },
  };
}

export function verifyManagerPinMatch(
  record: StoredManagerPinRecord,
  candidatePin: string,
): boolean {
  if (!isValidManagerPin(candidatePin)) return false;
  const computed = hashManagerPin(candidatePin, record.salt);
  return safeHexEqual(record.hash, computed);
}

export function verifyManagerPinAgainstStore(
  store: StoredPosOpsData,
  candidatePin: string,
):
  | { ok: true; manager: StoredManagerPinRecord }
  | { ok: false; needsPinSetup?: boolean; reason: string } {
  if (store.managerPins.length === 0) {
    return {
      ok: false,
      needsPinSetup: true,
      reason:
        "No Manager PIN is set yet. Ask the Manager/Owner to create a 4-to-6-digit PIN in Settings first.",
    };
  }
  if (!isValidManagerPin(candidatePin)) {
    return { ok: false, reason: "Enter a valid 4-to-6-digit Manager PIN." };
  }
  for (const record of store.managerPins) {
    if (verifyManagerPinMatch(record, candidatePin)) {
      record.lastUsedAt = new Date().toISOString();
      return { ok: true, manager: record };
    }
  }
  return { ok: false, reason: "Incorrect Manager PIN." };
}

export function toPublicManagerPin(record: StoredManagerPinRecord): PublicManagerPin {
  return {
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
  };
}

export function buildAuditActionLabel(args: {
  action: PosRestrictedAction;
  orderNumber?: number | undefined;
  amount?: number | undefined;
  details?: string | undefined;
}): string {
  if (args.details?.trim()) return args.details.trim().slice(0, 160);
  switch (args.action) {
    case "void_order":
      return args.orderNumber ? `Void Order #${args.orderNumber}` : "Void Paid Order";
    case "refund_order":
      return args.orderNumber ? `Refund / Cancel Order #${args.orderNumber}` : "Issue Refund";
    case "manual_discount":
      return args.amount !== undefined
        ? `Manual Discount (-₱${Math.round(args.amount * 100) / 100})`
        : "Manual Discount";
    case "open_cash_drawer":
      return "Open Cash Drawer (No Sale)";
    case "switch_to_owner":
      return "Switch Session to Manager / Owner";
  }
}

export function appendPosAuditLog(
  store: StoredPosOpsData,
  entry: Omit<PosAuditLogEntry, "id" | "at"> & { at?: string | undefined },
): PosAuditLogEntry {
  const created: PosAuditLogEntry = {
    id: randomUUID(),
    at: entry.at ?? new Date().toISOString(),
    action: entry.action,
    actionLabel: entry.actionLabel.trim().slice(0, 160),
    cashierOnDuty: entry.cashierOnDuty.trim().slice(0, 60) || "Cashier",
    approvingManager: entry.approvingManager.trim().slice(0, 60) || "Manager",
    reason: entry.reason.trim().slice(0, 240),
    ...(entry.orderId ? { orderId: entry.orderId } : {}),
    ...(entry.orderNumber !== undefined ? { orderNumber: entry.orderNumber } : {}),
    ...(entry.amount !== undefined ? { amount: entry.amount } : {}),
  };
  store.auditLogs.unshift(created);
  if (store.auditLogs.length > MAX_AUDIT_LOGS) {
    store.auditLogs = store.auditLogs.slice(0, MAX_AUDIT_LOGS);
  }
  return created;
}

const GLOBAL_POS_OPS_KEY = "__roxpresso_pos_ops_store__";

export function getInMemoryPosOpsStore(): StoredPosOpsData {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_POS_OPS_KEY]) {
    g[GLOBAL_POS_OPS_KEY] = emptyStoredPosOpsData();
  }
  return g[GLOBAL_POS_OPS_KEY] as StoredPosOpsData;
}

export function hydrateInMemoryPosOpsStore(next: StoredPosOpsData): void {
  const g = globalThis as Record<string, unknown>;
  g[GLOBAL_POS_OPS_KEY] = {
    managerPins: next.managerPins.map((p) => ({ ...p })),
    auditLogs: next.auditLogs.map((l) => ({ ...l })),
    saleMetaByOrderId: { ...next.saleMetaByOrderId },
    orderIdByClientId: { ...next.orderIdByClientId },
  };
}

export function resetInMemoryPosOpsStore(): void {
  const g = globalThis as Record<string, unknown>;
  g[GLOBAL_POS_OPS_KEY] = emptyStoredPosOpsData();
}
