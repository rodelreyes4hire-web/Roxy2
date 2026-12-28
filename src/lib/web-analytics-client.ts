import type { ClientAnalyticsMeta } from "./shop";

const VISITOR_ID_KEY = "roxpresso_vid";
const LAST_VISIT_PING_KEY = "roxpresso_last_visit_ping";
const VISIT_DEDUPE_MS = 10 * 60_000;

function generateVisitorId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `v_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `v_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function getOrCreateVisitorId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const created = generateVisitorId();
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return generateVisitorId();
  }
}

export function collectClientAnalyticsMeta(pathOverride?: string): ClientAnalyticsMeta {
  if (typeof window === "undefined") return {};

  const visitorId = getOrCreateVisitorId();
  const rawPath = pathOverride ?? window.location.pathname ?? "/";
  const path = rawPath.startsWith("/") ? rawPath.slice(0, 120) : "/";

  let utmSource: string | undefined;
  try {
    const params = new URLSearchParams(window.location.search);
    const utm = params.get("utm_source")?.trim();
    if (utm) utmSource = utm.slice(0, 60);
  } catch {
    // Ignore URLSearchParams errors
  }

  let referrer: string | undefined;
  try {
    if (typeof document !== "undefined" && document.referrer) {
      const ref = document.referrer.trim();
      if (ref.startsWith("http://") || ref.startsWith("https://")) {
        referrer = ref.slice(0, 300);
      }
    }
  } catch {
    // Ignore document.referrer errors
  }

  let timezone: string | undefined;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === "string") timezone = tz.slice(0, 80);
  } catch {
    // Ignore Intl errors
  }

  const screenWidth =
    typeof window.innerWidth === "number" && window.innerWidth >= 100
      ? Math.min(10_000, Math.round(window.innerWidth))
      : undefined;

  return {
    visitorId,
    path,
    ...(referrer ? { referrer } : {}),
    ...(utmSource ? { utmSource } : {}),
    ...(timezone ? { timezone } : {}),
    ...(screenWidth ? { screenWidth } : {}),
  };
}

/** Prevents spamming duplicate visit pings during quick reloads or React re-renders. */
export function shouldSendVisitPing(path: string, now = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(LAST_VISIT_PING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { path?: string; at?: number };
      if (
        parsed.path === path &&
        typeof parsed.at === "number" &&
        now - parsed.at < VISIT_DEDUPE_MS
      ) {
        return false;
      }
    }
    window.sessionStorage.setItem(LAST_VISIT_PING_KEY, JSON.stringify({ path, at: now }));
    return true;
  } catch {
    return true;
  }
}
