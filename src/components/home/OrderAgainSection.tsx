import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Pencil,
  RotateCcw,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";

import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SavedCustomerDetails } from "@/lib/order-storage";
import { money, phoneGroups, validatePhilippineMobile, type PreviousOrder } from "@/lib/shop";

interface OrderAgainSectionProps {
  savedDetails: SavedCustomerDetails | null;
  previousOrders: PreviousOrder[];
  loadingOrders: boolean;
  currency: string;
  shopOpen: boolean;
  onOrderAgain: (order: PreviousOrder) => void;
  onSaveDetails: (details: { name: string; phone: string }) => void;
  onClearDetails: () => void;
  onClearHistory: () => void;
}

function formatOrderDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const timeStr = d.toLocaleTimeString("en-PH", {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay) return `Today · ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday · ${timeStr}`;

  return d.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
  });
}

function formatOrderStatusLabel(status: string): string {
  switch (status) {
    case "done":
      return "Completed";
    case "ready":
      return "Ready";
    case "preparing":
      return "Preparing";
    case "declined":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "voided":
      return "Voided";
    default:
      return "Placed";
  }
}

function extractFirstName(fullName: string | undefined): string {
  if (!fullName) return "";
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 24);
}

export function OrderAgainSection({
  savedDetails,
  previousOrders,
  loadingOrders,
  currency,
  shopOpen,
  onOrderAgain,
  onSaveDetails,
  onClearDetails,
  onClearHistory,
}: OrderAgainSectionProps) {
  const [editingDetails, setEditingDetails] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [showAllOrders, setShowAllOrders] = useState(false);

  const hasSavedDetails = Boolean(savedDetails && (savedDetails.name || savedDetails.phone));
  const hasOrders = previousOrders.length > 0;

  if (!hasSavedDetails && !hasOrders) {
    return null;
  }

  const firstName = extractFirstName(savedDetails?.name);
  const greeting = firstName
    ? `Welcome back, ${firstName}! Ready for another cup?`
    : "Welcome back! Ready for another cup?";

  const visibleOrders = showAllOrders ? previousOrders : previousOrders.slice(0, 3);

  function startEditing() {
    setEditName(savedDetails?.name ?? "");
    setEditPhone(savedDetails?.phone ?? "");
    setEditError(null);
    setEditingDetails(true);
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      setEditError("Enter at least 2 characters for your name.");
      return;
    }
    const phoneCheck = validatePhilippineMobile(editPhone);
    if (!phoneCheck.ok) {
      setEditError(phoneCheck.message);
      return;
    }
    onSaveDetails({ name: cleanName, phone: phoneCheck.normalized });
    setEditingDetails(false);
    setEditError(null);
  }

  return (
    <section
      id="order-again"
      aria-labelledby="order-again-heading"
      className="mt-6 rounded-2xl border border-primary/15 bg-card p-4 shadow-xs sm:p-5"
    >
      {/* Returning customer welcome & saved details header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Coffee className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2
              id="order-again-heading"
              className="font-display text-base font-bold tracking-tight text-foreground sm:text-lg"
            >
              {greeting}
            </h2>
            {hasSavedDetails && !editingDetails ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <UserRound className="size-3.5 text-primary" aria-hidden />
                  {savedDetails?.name}
                </span>
                {savedDetails?.phone ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="font-mono">{phoneGroups(savedDetails.phone)}</span>
                  </>
                ) : null}
                <span className="text-[11px] text-muted-foreground">(auto-filled at checkout)</span>
              </div>
            ) : !editingDetails ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pick a past order below to add it to your cart in one tap.
              </p>
            ) : null}
          </div>
        </div>

        {hasSavedDetails && !editingDetails ? (
          <div className="flex shrink-0 items-center gap-1.5 self-start sm:self-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startEditing}
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-medium"
            >
              <Pencil className="size-3" />
              Edit details
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearDetails}
              className="h-8 gap-1 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-destructive"
            >
              <X className="size-3.5" />
              Clear
            </Button>
          </div>
        ) : null}
      </div>

      {/* Inline editor for saved customer details */}
      {editingDetails ? (
        <form
          onSubmit={handleSaveEdit}
          className="mt-4 rounded-xl border border-border bg-secondary/40 p-3.5"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="saved-name" className="text-xs font-semibold">
                Your name
              </Label>
              <Input
                id="saved-name"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  setEditError(null);
                }}
                placeholder="Juan Dela Cruz"
                className="h-9 bg-background text-sm"
                autoComplete="name"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="saved-phone" className="text-xs font-semibold">
                Mobile number
              </Label>
              <PhilippinePhoneInput
                id="saved-phone"
                value={editPhone}
                showInlineError={false}
                onValueChange={(nextVal) => {
                  setEditPhone(nextVal);
                  setEditError(null);
                }}
                placeholder="09171234567"
                className="h-9 bg-background text-sm"
              />
            </div>
          </div>
          {editError ? (
            <p role="alert" className="mt-2 text-xs font-medium text-destructive">
              {editError}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setEditingDetails(false);
                setEditError(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" className="h-8 gap-1.5 text-xs font-semibold">
              <Check className="size-3.5" />
              Save details
            </Button>
          </div>
        </form>
      ) : null}

      {/* Order Again section */}
      {hasOrders ? (
        <div className="mt-4 border-t border-border pt-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-foreground">
                Order Again
              </h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {previousOrders.length} {previousOrders.length === 1 ? "order" : "orders"}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-destructive"
            >
              <Trash2 className="size-3" />
              Clear history
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleOrders.map((prevOrder) => {
              const availableCount = prevOrder.lines.filter((l) => l.available).length;
              const allUnavailable = availableCount === 0;
              const displayTotal = allUnavailable
                ? prevOrder.total
                : prevOrder.currentTotal > 0
                  ? prevOrder.currentTotal
                  : prevOrder.total;
              const totalChanged =
                !allUnavailable &&
                prevOrder.currentTotal > 0 &&
                prevOrder.currentTotal !== prevOrder.total;

              return (
                <article
                  key={prevOrder.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-background/80 p-3.5 transition-colors hover:border-primary/30"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-display font-bold text-foreground">
                        Order #{prevOrder.number}
                      </span>
                      <span className="truncate">
                        {formatOrderDate(prevOrder.at)}
                        {prevOrder.status ? ` · ${formatOrderStatusLabel(prevOrder.status)}` : ""}
                      </span>
                    </div>

                    <ul className="mt-2.5 space-y-1.5 text-sm">
                      {prevOrder.lines.map((line, idx) => (
                        <li
                          key={`${prevOrder.id}-${line.itemId ?? line.name}-${idx}`}
                          className="flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p
                              className={
                                line.available
                                  ? "truncate font-medium text-foreground"
                                  : "truncate text-muted-foreground line-through"
                              }
                            >
                              <span className="font-semibold tabular-nums">{line.qty}×</span>{" "}
                              {line.name}
                            </p>
                            {line.size || (line.addons && line.addons.length > 0) ? (
                              <p className="truncate text-[11px] text-muted-foreground">
                                {[
                                  line.size,
                                  line.addons && line.addons.length > 0
                                    ? line.addons.join(", ")
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                            {!line.available ? (
                              <p className="text-[11px] font-semibold text-low">
                                {line.soldOut ? "Currently sold out" : "No longer on menu"}
                              </p>
                            ) : line.currentPrice !== null && line.currentPrice !== line.price ? (
                              <p className="text-[11px] text-muted-foreground tabular-nums">
                                Now {money(line.currentPrice, currency)} each (was{" "}
                                {money(line.price, currency)})
                              </p>
                            ) : null}
                          </div>
                          <span
                            className={
                              line.available
                                ? "shrink-0 text-xs font-semibold tabular-nums text-foreground"
                                : "shrink-0 text-xs tabular-nums text-muted-foreground line-through"
                            }
                          >
                            {money((line.currentPrice ?? line.price) * line.qty, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {prevOrder.hasUnavailableItems && !allUnavailable ? (
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <AlertCircle className="size-3 shrink-0 text-low" aria-hidden />
                        Only available items will be added to your cart.
                      </p>
                    ) : null}
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-border/80 pt-3">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold tabular-nums text-foreground">
                        {money(displayTotal, currency)}
                      </p>
                      {totalChanged ? (
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          Was {money(prevOrder.total, currency)}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!shopOpen || allUnavailable}
                      onClick={() => onOrderAgain(prevOrder)}
                      className="h-9 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                    >
                      <RotateCcw className="size-3.5" />
                      {allUnavailable ? "Unavailable" : "Order Again"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {previousOrders.length > 3 ? (
            <div className="mt-3 text-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAllOrders((v) => !v)}
                className="h-8 gap-1 text-xs font-semibold text-primary"
              >
                {showAllOrders ? (
                  <>
                    Show fewer
                    <ChevronUp className="size-3.5" />
                  </>
                ) : (
                  <>
                    Show all {previousOrders.length} previous orders
                    <ChevronDown className="size-3.5" />
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </div>
      ) : loadingOrders ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">Loading your previous orders…</p>
        </div>
      ) : null}
    </section>
  );
}
