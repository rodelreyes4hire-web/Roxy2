import { type ClientAnalyticsMeta, type WebDeviceType, type WebLocationSource } from "./shop";

export interface ResolvedAnalyticsContext {
  city: string | null;
  region: string | null;
  country: string | null;
  locationLabel: string;
  locationSource: WebLocationSource;
  device: WebDeviceType;
  browser: string;
  source: string;
  referrerHost: string | null;
  path: string;
}

const REGION_DISPLAY =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

const TIMEZONE_LOCATIONS: Record<string, { city: string; country: string }> = {
  "Asia/Manila": { city: "Manila", country: "Philippines" },
  "Asia/Singapore": { city: "Singapore", country: "Singapore" },
  "Asia/Tokyo": { city: "Tokyo", country: "Japan" },
  "Asia/Seoul": { city: "Seoul", country: "South Korea" },
  "Asia/Hong_Kong": { city: "Hong Kong", country: "Hong Kong" },
  "Asia/Taipei": { city: "Taipei", country: "Taiwan" },
  "Asia/Bangkok": { city: "Bangkok", country: "Thailand" },
  "Asia/Kuala_Lumpur": { city: "Kuala Lumpur", country: "Malaysia" },
  "Asia/Jakarta": { city: "Jakarta", country: "Indonesia" },
  "Asia/Ho_Chi_Minh": { city: "Ho Chi Minh City", country: "Vietnam" },
  "Asia/Dubai": { city: "Dubai", country: "UAE" },
  "Asia/Riyadh": { city: "Riyadh", country: "Saudi Arabia" },
  "Asia/Kolkata": { city: "Mumbai", country: "India" },
  "Australia/Sydney": { city: "Sydney", country: "Australia" },
  "Australia/Melbourne": { city: "Melbourne", country: "Australia" },
  "America/Los_Angeles": { city: "Los Angeles", country: "United States" },
  "America/New_York": { city: "New York", country: "United States" },
  "America/Chicago": { city: "Chicago", country: "United States" },
  "America/Toronto": { city: "Toronto", country: "Canada" },
  "America/Vancouver": { city: "Vancouver", country: "Canada" },
  "Europe/London": { city: "London", country: "United Kingdom" },
  "Europe/Paris": { city: "Paris", country: "France" },
  "Europe/Berlin": { city: "Berlin", country: "Germany" },
};

function sanitizeHeaderValue(raw: string | null | undefined, maxLen = 80): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value || value.toLowerCase() === "unknown" || value === "XX" || value === "T1") {
    return null;
  }
  try {
    value = decodeURIComponent(value);
  } catch {
    // Keep original trimmed value if percent-encoding is malformed.
  }
  // Strip control characters and collapse whitespace
  let cleaned = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    cleaned += code < 32 || code === 127 ? " " : value[i]!;
  }
  value = cleaned.replace(/\s+/g, " ").trim();
  if (!value) return null;
  return value.slice(0, maxLen);
}

function formatCountryName(codeOrName: string | null): string | null {
  if (!codeOrName) return null;
  if (/^[A-Za-z]{2}$/.test(codeOrName)) {
    const upper = codeOrName.toUpperCase();
    try {
      const display = REGION_DISPLAY?.of(upper);
      if (display && display !== upper) return display;
    } catch {
      // Fall through to uppercase code
    }
    return upper;
  }
  return codeOrName;
}

function firstHeader(headers: Headers, names: string[]): string | null {
  for (const name of names) {
    const val = sanitizeHeaderValue(headers.get(name));
    if (val) return val;
  }
  return null;
}

function resolveLocation(
  headers: Headers,
  timezone?: string,
): {
  city: string | null;
  region: string | null;
  country: string | null;
  locationLabel: string;
  locationSource: WebLocationSource;
} {
  const city = firstHeader(headers, [
    "x-vercel-ip-city",
    "cf-ipcity",
    "x-appengine-city",
    "x-geo-city",
    "x-city",
  ]);
  const region = firstHeader(headers, [
    "x-vercel-ip-country-region",
    "cf-region",
    "x-appengine-region",
    "x-geo-region",
    "x-region",
  ]);
  const rawCountry = firstHeader(headers, [
    "x-vercel-ip-country",
    "cf-ipcountry",
    "x-appengine-country",
    "x-geo-country",
    "x-country",
  ]);
  const country = formatCountryName(rawCountry);

  if (city || region || country) {
    const parts = [city, region && region !== city ? region : null, country].filter(
      (p): p is string => Boolean(p),
    );
    const deduped = parts.filter((part, idx) => parts.indexOf(part) === idx);
    return {
      city,
      region,
      country,
      locationLabel: deduped.join(", ").slice(0, 120),
      locationSource: "geo",
    };
  }

  // Fallback: infer coarse city/country from validated IANA timezone (e.g. Asia/Manila)
  const cleanTz = sanitizeHeaderValue(timezone, 80);
  if (cleanTz && /^[A-Za-z0-9_+-]+\/[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)?$/.test(cleanTz)) {
    const known = TIMEZONE_LOCATIONS[cleanTz];
    if (known) {
      const label = known.city === known.country ? known.city : `${known.city}, ${known.country}`;
      return {
        city: known.city,
        region: null,
        country: known.country,
        locationLabel: label,
        locationSource: "timezone",
      };
    }
    const segments = cleanTz.split("/");
    const lastSeg = segments[segments.length - 1]?.replace(/_/g, " ") ?? "";
    const firstSeg = segments[0] ?? "";
    if (lastSeg) {
      return {
        city: lastSeg,
        region: null,
        country: firstSeg || null,
        locationLabel: firstSeg ? `${lastSeg}, ${firstSeg}` : lastSeg,
        locationSource: "timezone",
      };
    }
  }

  return {
    city: null,
    region: null,
    country: null,
    locationLabel: "Unknown location",
    locationSource: "unknown",
  };
}

export function detectDevice(userAgent: string, screenWidth?: number): WebDeviceType {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    return "tablet";
  }
  if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry|opera mini/i.test(ua)) {
    return "mobile";
  }
  if (typeof screenWidth === "number") {
    if (screenWidth < 768) return "mobile";
    if (screenWidth < 1024) return "tablet";
  }
  return "desktop";
}

export function detectBrowser(userAgent: string): string {
  const ua = userAgent;
  if (/FBAN|FBAV|Instagram|Line\/|TikTok|BytedanceWebview/i.test(ua)) return "In-App";
  if (/EdgA?\/|Edge\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/Firefox\/|FxiOS/i.test(ua)) return "Firefox";
  if (/CriOS|Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\/|CriOS|Android/i.test(ua)) return "Safari";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  return "Other";
}

function normalizeUtmLabel(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ._-]+/g, "")
    .slice(0, 40);
  if (!clean) return "Direct";
  if (clean === "fb" || clean.includes("facebook")) return "Facebook";
  if (clean === "ig" || clean.includes("instagram")) return "Instagram";
  if (clean.includes("tiktok")) return "TikTok";
  if (clean.includes("google")) return "Google";
  if (clean.includes("messenger")) return "Messenger";
  if (clean === "x" || clean.includes("twitter")) return "X / Twitter";
  if (clean.includes("youtube") || clean === "yt") return "YouTube";
  if (clean === "qr" || clean.includes("qrcode")) return "QR Code";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function resolveTrafficSource(args: {
  referrer?: string | null;
  utmSource?: string | null;
  requestHost?: string | null;
}): { source: string; referrerHost: string | null } {
  const utm = args.utmSource?.trim();
  let referrerHost: string | null = null;

  if (args.referrer?.trim()) {
    try {
      const parsed = new URL(args.referrer.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const host = parsed.hostname
          .toLowerCase()
          .replace(/^www\./, "")
          .slice(0, 100);
        const selfHost = args.requestHost
          ?.toLowerCase()
          .split(":")[0]
          ?.replace(/^www\./, "");
        if (host && host !== selfHost) {
          referrerHost = host;
        }
      }
    } catch {
      // Ignore malformed referrer URLs
    }
  }

  if (utm) {
    return { source: normalizeUtmLabel(utm), referrerHost };
  }

  if (!referrerHost) {
    return { source: "Direct", referrerHost: null };
  }

  if (
    referrerHost.endsWith("facebook.com") ||
    referrerHost === "fb.com" ||
    referrerHost === "fb.me"
  ) {
    return { source: "Facebook", referrerHost };
  }
  if (referrerHost.endsWith("instagram.com")) {
    return { source: "Instagram", referrerHost };
  }
  if (referrerHost.endsWith("messenger.com")) {
    return { source: "Messenger", referrerHost };
  }
  if (
    referrerHost === "t.co" ||
    referrerHost.endsWith("twitter.com") ||
    referrerHost.endsWith("x.com")
  ) {
    return { source: "X / Twitter", referrerHost };
  }
  if (referrerHost.endsWith("tiktok.com")) {
    return { source: "TikTok", referrerHost };
  }
  if (referrerHost.includes("google.")) {
    return { source: "Google", referrerHost };
  }
  if (referrerHost.endsWith("youtube.com") || referrerHost === "youtu.be") {
    return { source: "YouTube", referrerHost };
  }
  if (referrerHost.endsWith("bing.com")) {
    return { source: "Bing", referrerHost };
  }

  return { source: referrerHost.slice(0, 60), referrerHost };
}

export function extractRequestAnalyticsContext(
  request: Request | null | undefined,
  meta?: ClientAnalyticsMeta,
): ResolvedAnalyticsContext {
  const headers = request?.headers ?? new Headers();
  const userAgent = headers.get("user-agent") ?? "";
  const requestHost = headers.get("x-forwarded-host") ?? headers.get("host");
  const location = resolveLocation(headers, meta?.timezone);
  const device = detectDevice(userAgent, meta?.screenWidth);
  const browser = detectBrowser(userAgent);
  const { source, referrerHost } = resolveTrafficSource({
    referrer: meta?.referrer ?? headers.get("referer"),
    utmSource: meta?.utmSource,
    requestHost,
  });
  const safePath =
    meta?.path && meta.path.startsWith("/") ? meta.path.split("?")[0]!.slice(0, 120) : "/";

  return {
    ...location,
    device,
    browser,
    source,
    referrerHost,
    path: safePath,
  };
}

// Lightweight in-memory rate limiter for public visit events (prevents flooding/storage abuse).
const VISIT_WINDOW_MS = 5 * 60_000;
const VISIT_MAX_PER_WINDOW = 15;
const MAX_TRACKED_KEYS = 2000;
const visitBuckets = new Map<string, number[]>();

export function allowVisitEvent(key: string, now = Date.now()): boolean {
  const cleanKey = key.trim().slice(0, 64) || "anon";
  if (visitBuckets.size > MAX_TRACKED_KEYS) {
    // Prune expired buckets first
    for (const [k, stamps] of visitBuckets.entries()) {
      const fresh = stamps.filter((t) => now - t < VISIT_WINDOW_MS);
      if (fresh.length === 0) visitBuckets.delete(k);
      else visitBuckets.set(k, fresh);
    }
    if (visitBuckets.size > MAX_TRACKED_KEYS) {
      visitBuckets.clear();
    }
  }
  const existing = visitBuckets.get(cleanKey) ?? [];
  const recent = existing.filter((t) => now - t < VISIT_WINDOW_MS);
  if (recent.length >= VISIT_MAX_PER_WINDOW) {
    visitBuckets.set(cleanKey, recent);
    return false;
  }
  recent.push(now);
  visitBuckets.set(cleanKey, recent);
  return true;
}
