import { CheckCircle2 } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import {
  formatPhilippineMobileInput,
  normalizePhilippineMobile,
  validatePhilippineMobile,
} from "@/lib/shop";
import { cn } from "@/lib/utils";

export interface PhilippinePhoneInputProps extends Omit<
  ComponentProps<typeof Input>,
  "type" | "inputMode" | "value" | "onChange" | "maxLength"
> {
  value: string;
  onValueChange: (normalizedValue: string) => void;
  /** Show inline validation error when blurred with an incomplete or invalid number. */
  showInlineError?: boolean | undefined;
  /** Allow empty field without showing an error on blur (e.g. optional staff fields). */
  optional?: boolean | undefined;
  /** External error message override. */
  error?: string | null | undefined;
  /** Show a compact helper/valid indicator below the input. */
  showHelperText?: boolean | undefined;
}

export function PhilippinePhoneInput({
  value,
  onValueChange,
  onBlur,
  showInlineError = true,
  optional = false,
  error,
  showHelperText = false,
  className,
  placeholder = "09171234567",
  ...rest
}: PhilippinePhoneInputProps) {
  const [touched, setTouched] = useState(false);

  const normalized = normalizePhilippineMobile(value);
  const validation = validatePhilippineMobile(value);
  const inlineError =
    error ??
    (showInlineError && touched && !(optional && !value.trim()) && !validation.ok
      ? validation.message
      : null);

  return (
    <div className="space-y-1">
      <div className="relative">
        <Input
          {...rest}
          type="tel"
          inputMode="numeric"
          autoComplete={rest.autoComplete ?? "tel"}
          placeholder={placeholder}
          value={value}
          aria-invalid={Boolean(inlineError) || undefined}
          onChange={(e) => {
            const formatted = formatPhilippineMobileInput(e.target.value);
            onValueChange(formatted);
          }}
          onBlur={(e) => {
            setTouched(true);
            const cleaned = normalizePhilippineMobile(value) ?? formatPhilippineMobileInput(value);
            if (cleaned !== value) {
              onValueChange(cleaned);
            }
            onBlur?.(e);
          }}
          className={cn(
            "font-mono tabular-nums",
            normalized ? "pr-9" : "",
            inlineError ? "border-destructive focus-visible:ring-destructive/30" : "",
            className,
          )}
        />
        {normalized ? (
          <CheckCircle2
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-emerald-600"
            aria-hidden
          />
        ) : null}
      </div>
      {inlineError ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {inlineError}
        </p>
      ) : showHelperText ? (
        <p className="text-[11px] text-muted-foreground">
          {normalized
            ? `Normalized Philippine mobile: ${normalized}`
            : "Accepts 09, +639, 639, or 9 — auto-formats to 09XXXXXXXXX."}
        </p>
      ) : null}
    </div>
  );
}
