import { Pencil } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

interface EditableHomeTextProps {
  editingMode: boolean;
  value: string;
  displayValue?: string | undefined;
  placeholder?: string | undefined;
  multiline?: boolean | undefined;
  fieldLabel: string;
  className?: string | undefined;
  inputClassName?: string | undefined;
  onChange: (next: string) => void;
  onFocusField?: (() => void) | undefined;
}

export function EditableHomeText({
  editingMode,
  value,
  displayValue,
  placeholder,
  multiline = false,
  fieldLabel,
  className = "",
  inputClassName = "",
  onChange,
  onFocusField,
}: EditableHomeTextProps) {
  const [inlineEditing, setInlineEditing] = useState(false);

  const rendered = displayValue ?? value;

  if (!editingMode) {
    return <span className={className}>{rendered}</span>;
  }

  function startInline() {
    onFocusField?.();
    setInlineEditing(true);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (e.key === "Escape" || (!multiline && e.key === "Enter")) {
      e.preventDefault();
      setInlineEditing(false);
    }
  }

  if (inlineEditing) {
    if (multiline) {
      return (
        <textarea
          autoFocus
          rows={3}
          aria-label={`Edit ${fieldLabel}`}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setInlineEditing(false)}
          onKeyDown={handleKeyDown}
          onClick={(e) => e.stopPropagation()}
          className={`w-full rounded-lg border-2 border-accent bg-background/95 px-2.5 py-1.5 text-sm font-normal text-foreground shadow-sm focus:outline-none ${inputClassName}`}
        />
      );
    }
    return (
      <input
        type="text"
        autoFocus
        aria-label={`Edit ${fieldLabel}`}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setInlineEditing(false)}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className={`min-w-[140px] max-w-full rounded-lg border-2 border-accent bg-background/95 px-2.5 py-1 text-foreground shadow-sm focus:outline-none ${inputClassName}`}
      />
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      title={`Click to edit ${fieldLabel}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        startInline();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          startInline();
        }
      }}
      className={`group/edit relative inline-flex cursor-text items-center gap-1.5 rounded-md border border-dashed border-current/45 px-1.5 py-0.5 transition-colors hover:border-accent hover:bg-black/10 ${className}`}
    >
      <span>{rendered || placeholder || "Click to edit"}</span>
      <Pencil className="size-3 shrink-0 opacity-75 group-hover/edit:opacity-100" aria-hidden />
    </span>
  );
}
