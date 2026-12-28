export const DEFAULT_FAVICON_URL = "/favicon.png";

export function resolveEffectiveFavicon(
  settings?: {
    faviconDataUrl?: string | null | undefined;
    logoDataUrl?: string | null | undefined;
  } | null,
): string {
  const custom = settings?.faviconDataUrl?.trim();
  if (custom) return custom;
  const logo = settings?.logoDataUrl?.trim();
  if (logo) return logo;
  return DEFAULT_FAVICON_URL;
}

function quickHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Returns a Google-crawlable HTTP URL for `<link rel="icon">` in SSR `<head>`.
 * Google Search ignores `data:` URIs, so uploaded data-URL favicons are served
 * via `/api/favicon?v=<hash>` with proper image headers and cache busting.
 */
export function resolveCrawlableFaviconUrl(
  settings?: {
    faviconDataUrl?: string | null | undefined;
    logoDataUrl?: string | null | undefined;
  } | null,
): string {
  const effective = resolveEffectiveFavicon(settings);
  if (effective.startsWith("data:image/")) {
    return `/api/favicon?v=${quickHash(effective)}`;
  }
  return effective;
}

export function inferFaviconMimeType(href: string): string {
  const lower = href.toLowerCase();
  if (lower.startsWith("data:image/svg+xml") || lower.endsWith(".svg")) return "image/svg+xml";
  if (
    lower.startsWith("data:image/x-icon") ||
    lower.startsWith("data:image/vnd.microsoft.icon") ||
    lower.endsWith(".ico")
  ) {
    return "image/x-icon";
  }
  if (lower.startsWith("data:image/jpeg") || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lower.startsWith("data:image/webp") || lower.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function upsertHeadIconLink(rel: string, href: string, type?: string): void {
  if (typeof document === "undefined" || !document.head) return;
  const existing = Array.from(
    document.head.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`),
  );
  // Replace existing icon link elements so browsers bust their cached tab favicon immediately.
  for (const el of existing) {
    el.remove();
  }
  const link = document.createElement("link");
  link.rel = rel;
  if (type) link.type = type;
  link.href = href;
  document.head.appendChild(link);
}

/**
 * Updates browser tab & bookmark icons in document.head immediately.
 */
export function applyDocumentFavicon(href: string | null | undefined): void {
  if (typeof document === "undefined" || !document.head) return;
  const target = href?.trim() || DEFAULT_FAVICON_URL;
  const mime = inferFaviconMimeType(target);
  upsertHeadIconLink("icon", target, mime);
  upsertHeadIconLink("shortcut icon", target, mime);
  upsertHeadIconLink("apple-touch-icon", target);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image file."));
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Prepares an uploaded image for browser favicon use.
 * Preserves small SVGs and ICOs directly; renders PNG/JPG/WebP into a crisp 128×128 PNG.
 */
export async function compressFaviconImage(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();
  const isIco =
    file.type === "image/x-icon" ||
    file.type === "image/vnd.microsoft.icon" ||
    lowerName.endsWith(".ico");
  const isSvg = file.type === "image/svg+xml" || lowerName.endsWith(".svg");

  if (!file.type.startsWith("image/") && !isIco && !isSvg) {
    throw new Error("Please select an image or icon file (PNG, ICO, SVG, JPG, or WebP).");
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (isIco || isSvg) {
    if (rawDataUrl.length > 400_000) {
      throw new Error("Favicon file is too large. Please pick an image under 300 KB.");
    }
    return rawDataUrl;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        // 144x144 (48x3) matches Google Search's recommended multiple-of-48px favicon guidance.
        const size = 144;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.clearRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const drawW = Math.round(img.width * scale);
        const drawH = Math.round(img.height * scale);
        const offsetX = Math.round((size - drawW) / 2);
        const offsetY = Math.round((size - drawH) / 2);
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => reject(new Error("Could not load that image. Try a PNG or JPG."));
    img.src = rawDataUrl;
  });
}
