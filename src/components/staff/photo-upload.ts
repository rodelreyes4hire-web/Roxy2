/** Reads an image File and compresses it to a square-friendly JPEG data URL for shared storage. */
export function compressMenuPhoto(file: File, maxSize = 640, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        reject(new Error("Empty image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/** Reads a logo File and preserves transparency as PNG (resizing down to maxSize px). */
export function compressLogoImage(file: File, maxSize = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected logo."));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        reject(new Error("Empty logo file."));
        return;
      }
      if (file.type === "image/svg+xml" && src.length <= 200_000) {
        resolve(src);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const png = canvas.toDataURL("image/png");
        resolve(png.length <= 600_000 ? png : canvas.toDataURL("image/webp", 0.9));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/** Reads a custom banner artwork File and resizes cleanly without distortion for Storage upload. */
export function prepareHeroBannerImage(
  file: File,
  variant: "desktop" | "mobile" = "desktop",
): Promise<string> {
  const maxWidth = variant === "mobile" ? 1080 : 1600;
  const maxHeight = variant === "mobile" ? 1080 : 1000;
  return new Promise((resolve, reject) => {
    const allowedMime = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!allowedMime.includes(file.type)) {
      reject(new Error("Select a PNG, JPG, or WebP banner image."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected banner image."));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        reject(new Error("Empty banner image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or unreadable image format."));
      img.onload = () => {
        const sourceWidth = Math.max(1, img.naturalWidth || img.width || maxWidth);
        const sourceHeight = Math.max(1, img.naturalHeight || img.height || maxHeight);
        const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not prepare image canvas."));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        if (
          file.type === "image/png" ||
          file.type === "image/webp" ||
          file.type === "image/svg+xml"
        ) {
          const webp = canvas.toDataURL("image/webp", 0.9);
          if (webp.startsWith("data:image/webp") && webp.length <= 2_400_000) {
            resolve(webp);
            return;
          }
          const png = canvas.toDataURL("image/png");
          if (png.length <= 2_400_000) {
            resolve(png);
            return;
          }
        }

        const jpg = canvas.toDataURL("image/jpeg", 0.88);
        resolve(jpg.length <= 2_400_000 ? jpg : canvas.toDataURL("image/jpeg", 0.76));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Prepares a single universal 16:9 (1600x900) banner slide image with center-cover framing
 * so every uploaded slide has one exact consistent size across desktop and mobile.
 */
export function prepareBannerSlideImage(file: File): Promise<string> {
  const targetWidth = 1600;
  const targetHeight = 900;
  const targetRatio = targetWidth / targetHeight;

  return new Promise((resolve, reject) => {
    const allowedMime = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!allowedMime.includes(file.type)) {
      reject(new Error("Select a PNG, JPG, or WebP banner image."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected banner image."));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        reject(new Error("Empty banner image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or unreadable image format."));
      img.onload = () => {
        const sw = Math.max(1, img.naturalWidth || img.width || targetWidth);
        const sh = Math.max(1, img.naturalHeight || img.height || targetHeight);
        const sourceRatio = sw / sh;

        // Center-crop source to exact 16:9 without any stretching
        let sx = 0;
        let sy = 0;
        let sCropW = sw;
        let sCropH = sh;
        if (sourceRatio > targetRatio) {
          sCropW = Math.round(sh * targetRatio);
          sx = Math.round((sw - sCropW) / 2);
        } else if (sourceRatio < targetRatio) {
          sCropH = Math.round(sw / targetRatio);
          sy = Math.round((sh - sCropH) / 2);
        }

        const outW = Math.min(targetWidth, Math.max(640, sCropW));
        const outH = Math.round(outW / targetRatio);

        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not prepare image canvas."));
          return;
        }
        ctx.fillStyle = "#0052FF";
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(img, sx, sy, sCropW, sCropH, 0, 0, outW, outH);

        const webp = canvas.toDataURL("image/webp", 0.88);
        if (webp.startsWith("data:image/webp") && webp.length <= 1_400_000) {
          resolve(webp);
          return;
        }
        const jpg = canvas.toDataURL("image/jpeg", 0.86);
        resolve(jpg.length <= 1_400_000 ? jpg : canvas.toDataURL("image/jpeg", 0.74));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function compressBannerImage(
  file: File,
  _maxWidth = 1600,
  _maxHeight = 1000,
): Promise<string> {
  return prepareHeroBannerImage(file, "desktop");
}

/** Compresses a GCash receipt screenshot cleanly to a crisp, lightweight JPEG data URL. */
export function prepareReceiptImage(file: File): Promise<string> {
  const maxWidth = 1000;
  const maxHeight = 1400;
  return new Promise((resolve, reject) => {
    const allowedMime = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedMime.includes(file.type)) {
      reject(new Error("Select a PNG, JPG, or WebP receipt screenshot."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected receipt image."));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        reject(new Error("Empty receipt image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or unreadable receipt image."));
      img.onload = () => {
        const sourceWidth = Math.max(1, img.naturalWidth || img.width || maxWidth);
        const sourceHeight = Math.max(1, img.naturalHeight || img.height || maxHeight);
        const scale = Math.min(1, maxWidth / sourceWidth, maxHeight / sourceHeight);
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not prepare receipt image."));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const jpg = canvas.toDataURL("image/jpeg", 0.82);
        resolve(jpg.length <= 900_000 ? jpg : canvas.toDataURL("image/jpeg", 0.68));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
