export interface GeoCoords {
  lat: number;
  lng: number;
}

export type GeoErrorReason =
  | "unsupported"
  | "insecure_context"
  | "permissions_policy"
  | "permission_denied"
  | "position_unavailable"
  | "timeout";

export type GeoPositionResult =
  | { ok: true; coords: GeoCoords; accuracy: number | null }
  | { ok: false; reason: GeoErrorReason; message: string };

function isEmbeddedFrame(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function getPositionOnce(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function classifyGeolocationError(err: unknown): { reason: GeoErrorReason; message: string } {
  const geoErr = err as { code?: number; message?: string } | null;
  const rawMessage = typeof geoErr?.message === "string" ? geoErr.message.toLowerCase() : "";
  const code = typeof geoErr?.code === "number" ? geoErr.code : 0;

  if (
    rawMessage.includes("permissions policy") ||
    rawMessage.includes("feature policy") ||
    rawMessage.includes("disallowed") ||
    (code === 1 && isEmbeddedFrame())
  ) {
    return {
      reason: "permissions_policy",
      message:
        "Live GPS is restricted inside an embedded preview. Open the site in its own tab, or type your address and tap Pin GPS to locate it.",
    };
  }

  if (code === 1) {
    return {
      reason: "permission_denied",
      message:
        "Location access was blocked. Allow location permission in your browser settings, or type your address and tap Pin GPS.",
    };
  }

  if (code === 3) {
    return {
      reason: "timeout",
      message:
        "GPS signal timed out. Try moving near a window, or type your address and tap Pin GPS.",
    };
  }

  return {
    reason: "position_unavailable",
    message:
      "Couldn't detect GPS coordinates on this device. Type your address and tap Pin GPS to locate it.",
  };
}

/**
 * Requests current browser GPS coordinates with automatic fallback from
 * high-accuracy GPS to network/Wi-Fi positioning (more reliable on desktops/indoors).
 */
export async function requestCurrentGeoPosition(): Promise<GeoPositionResult> {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.geolocation) {
    return {
      ok: false,
      reason: "unsupported",
      message: "GPS isn't supported in this browser. Type your address to pin it instead.",
    };
  }

  if (window.isSecureContext === false) {
    return {
      ok: false,
      reason: "insecure_context",
      message: "GPS requires a secure (HTTPS) connection. Type your address instead.",
    };
  }

  try {
    const pos = await getPositionOnce({
      enableHighAccuracy: true,
      timeout: 8_000,
      maximumAge: 60_000,
    });
    return {
      ok: true,
      coords: {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
      },
      accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    };
  } catch (firstErr) {
    const first = classifyGeolocationError(firstErr);
    // Permission / policy denials won't succeed on retry — fail fast.
    if (first.reason === "permissions_policy" || first.reason === "permission_denied") {
      return { ok: false, ...first };
    }

    // Retry with lower-accuracy network/Wi-Fi location (often succeeds on desktops/indoors).
    try {
      const fallbackPos = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 300_000,
      });
      return {
        ok: true,
        coords: {
          lat: Number(fallbackPos.coords.latitude.toFixed(6)),
          lng: Number(fallbackPos.coords.longitude.toFixed(6)),
        },
        accuracy: Number.isFinite(fallbackPos.coords.accuracy)
          ? Math.round(fallbackPos.coords.accuracy)
          : null,
      };
    } catch (secondErr) {
      return { ok: false, ...classifyGeolocationError(secondErr) };
    }
  }
}

function toValidCoords(lat: number, lng: number): GeoCoords | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

/**
 * Extracts lat/lng from a pasted Google Maps URL or raw "lat, lng" string.
 */
export function extractCoordsFromText(raw: string): GeoCoords | null {
  const text = raw.trim();
  if (!text) return null;

  // Pattern 1: Google Maps @lat,lng (e.g. /@14.554729,121.024445,17z)
  const atMatch = text.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    return toValidCoords(Number(atMatch[1]), Number(atMatch[2]));
  }

  // Pattern 2: Query parameter q=lat,lng or ll=lat,lng or destination=lat,lng
  const queryMatch = text.match(
    /[?&](?:q|ll|query|destination)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i,
  );
  if (queryMatch) {
    return toValidCoords(Number(queryMatch[1]), Number(queryMatch[2]));
  }

  // Pattern 3: Google Maps !3dLAT!4dLNG pin format
  const bangMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (bangMatch) {
    return toValidCoords(Number(bangMatch[1]), Number(bangMatch[2]));
  }

  // Pattern 4: Plain "14.554729, 121.024445"
  const plainMatch = text.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  if (plainMatch) {
    return toValidCoords(Number(plainMatch[1]), Number(plainMatch[2]));
  }

  return null;
}
