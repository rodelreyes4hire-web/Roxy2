import { money, phoneGroups, sanitizeHttpUrl } from "./shop";

export type GcashLaunchPlatform = "custom-link" | "android" | "ios" | "web";

export interface GcashLaunchResult {
  platform: GcashLaunchPlatform;
  copiedNumber: boolean;
  href: string;
}

export function detectGcashPlatform(
  userAgent?: string,
): Exclude<GcashLaunchPlatform, "custom-link"> {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  return "web";
}

export function resolveGcashHref(
  customPaymentUrl?: string | null,
  userAgent?: string,
): { platform: GcashLaunchPlatform; href: string } {
  const safeCustom = sanitizeHttpUrl(customPaymentUrl);
  if (safeCustom) {
    return { platform: "custom-link", href: safeCustom };
  }
  const platform = detectGcashPlatform(userAgent);
  if (platform === "android") {
    return {
      platform: "android",
      href: "intent://#Intent;package=com.globe.gcash.android;scheme=gcash;S.browser_fallback_url=https%3A%2F%2Fwww.gcash.com%2F;end",
    };
  }
  if (platform === "ios") {
    return {
      platform: "ios",
      href: "gcash://",
    };
  }
  return {
    platform: "web",
    href: "https://www.gcash.com/",
  };
}

/**
 * Copies the cafe's GCash number to the clipboard (when available) and triggers direct GCash launch.
 * Uses anchor navigation rather than window.open to work cleanly inside mobile browsers and iframes.
 */
export async function launchGcashDirectly(opts: {
  gcashNumber?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
}): Promise<GcashLaunchResult> {
  let copiedNumber = false;
  const digits = opts.gcashNumber?.replace(/\D/g, "") ?? "";
  if (digits && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(digits);
      copiedNumber = true;
    } catch {
      copiedNumber = false;
    }
  }

  const target = resolveGcashHref(opts.gcashPaymentUrl);
  if (typeof document !== "undefined") {
    const a = document.createElement("a");
    a.href = target.href;
    if (target.platform === "web" || target.platform === "custom-link") {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return {
    platform: target.platform,
    copiedNumber,
    href: target.href,
  };
}

export function buildGcashSmsNotifyHref(args: {
  gcashNumber: string;
  cafeName: string;
  orderNumber: number;
  total: number;
  currency: string;
  methodName?: string | undefined;
  referenceNumber?: string | undefined;
  senderName?: string | undefined;
}): string {
  const digits = args.gcashNumber.replace(/\D/g, "");
  const method = args.methodName?.trim() || "GCash";
  const parts = [
    `Hi ${args.cafeName}! I just sent ${money(args.total, args.currency)} via ${method} (${phoneGroups(digits)}) for Order #${args.orderNumber}.`,
  ];
  if (args.referenceNumber?.trim()) {
    parts.push(`Ref #: ${args.referenceNumber.trim()}`);
  }
  if (args.senderName?.trim()) {
    parts.push(`From: ${args.senderName.trim()}`);
  }
  return `sms:${digits}?body=${encodeURIComponent(parts.join(" "))}`;
}
