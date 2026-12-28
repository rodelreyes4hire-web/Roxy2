import QRCode from "qrcode";
import { useEffect, useState } from "react";

interface StampQrCodeProps {
  value: string;
  size?: number;
  label?: string;
  alt?: string;
}

export function StampQrCode({
  value,
  size = 180,
  label,
  alt = "Customer stamp QR code",
}: StampQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: Math.max(320, size * 2),
      margin: 4,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (!active) return;
        setDataUrl(url);
        setFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setDataUrl(null);
        setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="flex items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-2 shadow-sm"
        style={{ width: size + 16, height: size + 16 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={alt}
            width={size}
            height={size}
            className="size-full object-contain"
          />
        ) : failed ? (
          <span className="px-2 text-center text-xs text-muted-foreground">QR unavailable</span>
        ) : (
          <div
            className="size-full animate-pulse rounded-lg bg-secondary"
            aria-label="Generating QR code"
          />
        )}
      </div>
      {label ? <p className="text-center text-[11px] font-medium opacity-80">{label}</p> : null}
    </div>
  );
}
