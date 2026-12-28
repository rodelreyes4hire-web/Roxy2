import jsQR from "jsqr";
import { Camera, ImageUp, QrCode } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseLoyaltyQr, type ParsedLoyaltyQr } from "@/lib/shop";

interface QrScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (result: ParsedLoyaltyQr) => void;
  title?: string;
  description?: string;
}

function decodeImageElement(
  source: HTMLImageElement | HTMLVideoElement,
  maxDim = 720,
): string | null {
  const srcW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth || source.width;
  const srcH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight || source.height;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const result = jsQR(imageData.data, width, height, { inversionAttempts: "attemptBoth" });
  return result?.data ?? null;
}

export function QrScannerDialog({
  open,
  onOpenChange,
  onDetected,
  title = "Scan customer QR",
  description = "Point your camera at the customer's QR code, take a photo of it, or paste/scan with a handheld reader.",
}: QrScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [manualText, setManualText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "live" | "unavailable">(
    "idle",
  );
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!open) {
      setCameraState("idle");
      setCameraMessage(null);
      setError(null);
      setManualText("");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("unavailable");
      setCameraMessage(
        "Live camera preview isn't available here. Use \"Take photo of QR\" below or your phone's Camera app directly.",
      );
      return;
    }

    let stopped = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    setCameraState("starting");
    setCameraMessage(null);
    setError(null);

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      .then(async (media) => {
        if (stopped) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = media;
        video.setAttribute("playsinline", "true");
        await video.play();
        if (stopped) return;
        setCameraState("live");

        const scan = () => {
          if (stopped) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2) {
            const decoded = decodeImageElement(v, 720);
            if (decoded) {
              const parsed = parseLoyaltyQr(decoded);
              if (parsed) {
                stopped = true;
                onDetectedRef.current(parsed);
                onOpenChangeRef.current(false);
                return;
              }
            }
          }
          if (!stopped) {
            timerId = window.setTimeout(scan, 160);
          }
        };
        scan();
      })
      .catch(() => {
        if (!stopped) {
          setCameraState("unavailable");
          setCameraMessage(
            'Camera access was blocked or unavailable. Tap "Take photo of QR" below to scan using your phone camera.',
          );
        }
      });

    return () => {
      stopped = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  function handlePhotoFile(file: File | undefined) {
    if (!file) return;
    setDecodingPhoto(true);
    setError(null);
    const reader = new FileReader();
    reader.onerror = () => {
      setDecodingPhoto(false);
      setError("Could not read that photo. Please try again.");
    };
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : "";
      if (!src) {
        setDecodingPhoto(false);
        setError("Empty photo file.");
        return;
      }
      const img = new Image();
      img.onerror = () => {
        setDecodingPhoto(false);
        setError("Unsupported photo format.");
      };
      img.onload = () => {
        const decoded = decodeImageElement(img, 1200);
        setDecodingPhoto(false);
        if (fileRef.current) fileRef.current.value = "";
        if (!decoded) {
          setError("No QR code found in that photo. Move closer and make sure the QR is clear.");
          return;
        }
        const parsed = parseLoyaltyQr(decoded);
        if (!parsed) {
          setError("That QR code isn't a valid stamp or claim code.");
          return;
        }
        onDetected(parsed);
        onOpenChange(false);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseLoyaltyQr(manualText);
    if (!parsed) {
      setError("Unrecognized QR code or mobile number.");
      return;
    }
    setError(null);
    onDetected(parsed);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <QrCode className="size-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {cameraState !== "unavailable" ? (
            <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-border bg-secondary/50">
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                className={`size-full object-cover ${cameraState === "live" ? "opacity-100" : "opacity-0"}`}
              />
              {cameraState !== "live" ? (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
                  <Camera className="size-8" />
                  <p className="text-xs">Starting camera…</p>
                </div>
              ) : (
                <div
                  className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.3)]"
                  aria-hidden
                />
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-3 text-center text-xs text-muted-foreground">
              {cameraMessage}
            </div>
          )}

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handlePhotoFile(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant={cameraState === "unavailable" ? "default" : "secondary"}
              disabled={decodingPhoto}
              onClick={() => fileRef.current?.click()}
              className="w-full"
            >
              <ImageUp className="size-4" />
              {decodingPhoto ? "Reading QR photo…" : "Take photo of QR"}
            </Button>
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <Label htmlFor="qr-manual-input" className="text-xs">
              USB scanner or paste QR link / mobile number
            </Label>
            <div className="flex gap-2">
              <Input
                id="qr-manual-input"
                placeholder="0917 123 4567"
                value={manualText}
                onChange={(e) => {
                  setManualText(e.target.value);
                  setError(null);
                }}
              />
              <Button type="submit" disabled={!manualText.trim()}>
                Apply
              </Button>
            </div>
            {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
          </form>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
