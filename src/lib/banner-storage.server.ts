import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const HERO_BANNER_BUCKET = "hero-banners";
const MAX_BANNER_BYTES = 3 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Map<string, string>([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);

let bucketReadyPromise: Promise<void> | null = null;

function hasMatchingMagicBytes(mime: string, buf: Buffer): boolean {
  if (mime === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function parseValidatedBannerDataUrl(rawDataUrl: string): {
  mime: string;
  ext: string;
  buffer: Buffer;
  normalizedDataUrl: string;
} {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    rawDataUrl.trim(),
  );
  if (!match?.[1] || !match[2]) {
    throw new Error("Please upload a valid PNG, JPG, or WebP image.");
  }

  const mime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_TYPES.get(mime);
  if (!ext) {
    throw new Error("Unsupported banner image format. Use PNG, JPG, or WebP.");
  }

  const cleanBase64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BANNER_BYTES) {
    throw new Error("Banner image must be smaller than 3 MB.");
  }

  if (!hasMatchingMagicBytes(mime, buffer)) {
    throw new Error("Uploaded file does not match a valid PNG, JPG, or WebP image.");
  }

  return {
    mime,
    ext,
    buffer,
    normalizedDataUrl: `data:${mime};base64,${cleanBase64}`,
  };
}

export async function ensureHeroBannerBucket(client: SupabaseClient<Database>): Promise<void> {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const { data: buckets, error: listError } = await client.storage.listBuckets();
      if (listError) {
        throw listError;
      }
      const existing = (buckets ?? []).find(
        (b) => b.id === HERO_BANNER_BUCKET || b.name === HERO_BANNER_BUCKET,
      );
      if (existing) {
        const isPublic = (existing as { public?: boolean }).public;
        const storageWithUpdate = client.storage as unknown as {
          updateBucket?: (
            id: string,
            options: { public: boolean },
          ) => Promise<{ error: Error | null }>;
        };
        if (isPublic === false && typeof storageWithUpdate.updateBucket === "function") {
          await storageWithUpdate
            .updateBucket(HERO_BANNER_BUCKET, { public: true })
            .catch(() => undefined);
        }
        return;
      }

      const { error: createError } = await client.storage.createBucket(HERO_BANNER_BUCKET, {
        public: true,
        fileSizeLimit: MAX_BANNER_BYTES,
        allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
      });
      if (createError && !/already exists/i.test(createError.message)) {
        throw createError;
      }
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }
  await bucketReadyPromise;
}

export async function uploadHeroBannerImage(args: {
  variant: "desktop" | "mobile" | "receipt" | "gcash-qr" | "payment-qr";
  dataUrl: string;
  client: SupabaseClient<Database> | null;
}): Promise<{ url: string; storageBacked: boolean }> {
  const parsed = parseValidatedBannerDataUrl(args.dataUrl);

  if (!args.client) {
    return {
      url: parsed.normalizedDataUrl,
      storageBacked: false,
    };
  }

  try {
    await ensureHeroBannerBucket(args.client);

    const objectPath = `${args.variant}/${randomUUID()}.${parsed.ext}`;
    const { error: uploadError } = await args.client.storage
      .from(HERO_BANNER_BUCKET)
      .upload(objectPath, parsed.buffer, {
        contentType: parsed.mime,
        upsert: false,
        cacheControl: "31536000",
      });

    if (uploadError) {
      throw new Error(`Could not upload image to Supabase Storage: ${uploadError.message}`);
    }

    const { data } = args.client.storage.from(HERO_BANNER_BUCKET).getPublicUrl(objectPath);
    if (!data?.publicUrl) {
      throw new Error("Image uploaded, but public URL could not be resolved.");
    }

    return {
      url: data.publicUrl,
      storageBacked: true,
    };
  } catch (err) {
    if (
      (args.variant === "receipt" ||
        args.variant === "desktop" ||
        args.variant === "mobile" ||
        args.variant === "payment-qr") &&
      parsed.normalizedDataUrl.length <= 2_500_000
    ) {
      return {
        url: parsed.normalizedDataUrl,
        storageBacked: false,
      };
    }
    throw err;
  }
}

export function extractHeroBannerObjectPath(url: string | null | undefined): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${HERO_BANNER_BUCKET}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = decodeURIComponent(parsed.pathname.slice(idx + marker.length)).replace(
      /^\/+/,
      "",
    );
    if (!rawPath || rawPath.includes("..")) return null;
    if (
      !rawPath.startsWith("desktop/") &&
      !rawPath.startsWith("mobile/") &&
      !rawPath.startsWith("receipt/") &&
      !rawPath.startsWith("gcash-qr/") &&
      !rawPath.startsWith("payment-qr/")
    ) {
      return null;
    }
    return rawPath;
  } catch {
    return null;
  }
}

export async function deleteHeroBannerStorageUrls(
  client: SupabaseClient<Database> | null,
  urls: Array<string | null | undefined>,
): Promise<void> {
  if (!client) return;
  const storageApi = (client as unknown as { storage?: SupabaseClient<Database>["storage"] })
    .storage;
  if (!storageApi) return;

  const paths = [...new Set(urls.map(extractHeroBannerObjectPath).filter(Boolean))] as string[];
  if (paths.length === 0) return;

  try {
    await storageApi.from(HERO_BANNER_BUCKET).remove(paths);
  } catch {
    // Best-effort cleanup; avoid blocking settings saves or banner removal if cleanup fails.
  }
}

export function resetHeroBannerBucketCacheForTest(): void {
  bucketReadyPromise = null;
}
