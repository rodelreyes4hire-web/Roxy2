import { createFileRoute } from "@tanstack/react-router";

import { sanitizeHttpUrl } from "@/lib/shop";

function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+)(;base64)?,(.*)$/s.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1];
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? "";
  try {
    if (isBase64) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return { mime, bytes };
    }
    const text = decodeURIComponent(payload);
    return { mime, bytes: new TextEncoder().encode(text) };
  } catch {
    return null;
  }
}

async function handleFavicon(request: Request): Promise<Response> {
  try {
    const { readShop } = await import("@/lib/shop.server");
    const shop = await readShop();
    const raw = shop.faviconDataUrl?.trim() || shop.logoDataUrl?.trim() || "";

    if (raw.startsWith("data:image/")) {
      const decoded = decodeDataUrl(raw);
      if (decoded) {
        return new Response(decoded.bytes, {
          status: 200,
          headers: {
            "content-type": decoded.mime,
            "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
          },
        });
      }
    }

    const safeExternal = raw ? sanitizeHttpUrl(raw) : null;
    if (safeExternal) {
      return Response.redirect(safeExternal, 302);
    }
  } catch {
    // Fall back to static favicon below
  }

  return Response.redirect(new URL("/favicon.png", request.url).toString(), 302);
}

export const Route = createFileRoute("/api/favicon")({
  server: {
    handlers: {
      GET: ({ request }) => handleFavicon(request),
    },
  },
});
