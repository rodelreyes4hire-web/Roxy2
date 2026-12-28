import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  mockPlaceOrder,
  mockReadOrder,
  mockReadShop,
  mockUpdateOrderDelivery,
  mockUpdateSettings,
} from "@/lib/cafe-mock.server";
import {
  DEFAULT_DELIVERY_SETTINGS,
  formatLalamoveBookingClipboard,
  resolveOrderDeliveryFee,
  toPhilippineE164,
  type DeliverySettings,
  type OrderDeliveryInfo,
} from "@/lib/delivery";
import { buildLalamoveSignature, mapLalamoveApiStatus } from "@/lib/lalamove.server";
import { extractCoordsFromText } from "@/lib/geolocation";

describe("Geolocation coordinate extraction", () => {
  it("extracts coordinates from Google Maps URLs and plain lat/lng text", () => {
    expect(extractCoordsFromText("https://www.google.com/maps/@14.554729,121.024445,17z")).toEqual({
      lat: 14.554729,
      lng: 121.024445,
    });

    expect(extractCoordsFromText("https://maps.google.com/?q=14.5547,121.0244")).toEqual({
      lat: 14.5547,
      lng: 121.0244,
    });

    expect(
      extractCoordsFromText("https://www.google.com/maps/place/Test/data=!3d14.551!4d121.025"),
    ).toEqual({ lat: 14.551, lng: 121.025 });

    expect(extractCoordsFromText("14.554729, 121.024445")).toEqual({
      lat: 14.554729,
      lng: 121.024445,
    });

    expect(extractCoordsFromText("123 Ayala Ave, Makati")).toBeNull();
    expect(extractCoordsFromText("999.0, 200.0")).toBeNull();
  });
});

describe("Lalamove delivery helpers", () => {
  it("resolves delivery fees across all fee modes", () => {
    const base: DeliverySettings = {
      ...DEFAULT_DELIVERY_SETTINGS,
      flatFee: 75,
      freeDeliveryMinimum: 500,
    };

    expect(
      resolveOrderDeliveryFee({
        settings: { ...base, feeMode: "customer_pays_rider" },
        itemsSubtotal: 250,
      }),
    ).toEqual({ fee: 0, freeApplied: false, paidToRider: true });

    expect(
      resolveOrderDeliveryFee({
        settings: { ...base, feeMode: "flat" },
        itemsSubtotal: 250,
      }),
    ).toEqual({ fee: 75, freeApplied: false, paidToRider: false });

    expect(
      resolveOrderDeliveryFee({
        settings: { ...base, feeMode: "flat" },
        itemsSubtotal: 550,
      }),
    ).toEqual({ fee: 0, freeApplied: true, paidToRider: false });

    expect(
      resolveOrderDeliveryFee({
        settings: { ...base, feeMode: "lalamove_api" },
        itemsSubtotal: 250,
        quotedFee: 118.4,
      }),
    ).toEqual({ fee: 118, freeApplied: false, paidToRider: false });
  });

  it("normalizes Philippine mobile numbers into E.164 format", () => {
    expect(toPhilippineE164("09171234567")).toBe("+639171234567");
    expect(toPhilippineE164("0917-123-4567")).toBe("+639171234567");
    expect(toPhilippineE164("639171234567")).toBe("+639171234567");
    expect(toPhilippineE164("9171234567")).toBe("+639171234567");
    expect(toPhilippineE164("12345")).toBeNull();
    expect(toPhilippineE164("")).toBeNull();
  });

  it("produces deterministic HMAC-SHA256 signatures matching Lalamove v3 spec", () => {
    const timestamp = "1700000000000";
    const method = "POST" as const;
    const path = "/v3/quotations";
    const body = JSON.stringify({ data: { serviceType: "MOTORCYCLE" } });
    const apiSecret = "sk_test_lalamove_secret";

    const expected = createHmac("sha256", apiSecret)
      .update(`${timestamp}\r\n${method}\r\n${path}\r\n\r\n${body}`)
      .digest("hex");

    expect(
      buildLalamoveSignature({
        apiSecret,
        timestamp,
        method,
        path,
        body,
      }),
    ).toBe(expected);
  });

  it("maps Lalamove v3 statuses to internal dispatch statuses", () => {
    expect(mapLalamoveApiStatus("ASSIGNING_DRIVER")).toBe("assigning_driver");
    expect(mapLalamoveApiStatus("ON_GOING")).toBe("on_going");
    expect(mapLalamoveApiStatus("PICKED_UP")).toBe("picked_up");
    expect(mapLalamoveApiStatus("COMPLETED")).toBe("completed");
    expect(mapLalamoveApiStatus("CANCELED")).toBe("canceled");
    expect(mapLalamoveApiStatus("REJECTED")).toBe("canceled");
  });

  it("formats clipboard booking instructions cleanly", () => {
    const delivery: OrderDeliveryInfo = {
      mode: "delivery",
      partner: "lalamove",
      address: "123 Ayala Ave, Makati",
      landmark: "Across Greenbelt",
      notes: "Call on arrival",
      feeMode: "customer_pays_rider",
      fee: 0,
      vehicleType: "MOTORCYCLE",
      status: "pending_booking",
    };

    const text = formatLalamoveBookingClipboard({
      cafeName: "Roxpresso",
      orderNumber: 1042,
      customerName: "Bea Santos",
      customerPhone: "09171234567",
      delivery,
      settings: {
        ...DEFAULT_DELIVERY_SETTINGS,
        pickupAddress: "Roxpresso Roastery, BGC",
        pickupContactName: "Barista Counter",
        pickupContactPhone: "09170001111",
      },
      itemsSummary: "2x Spanish Latte",
    });

    expect(text).toContain("LALAMOVE BOOKING · Roxpresso Order #1042");
    expect(text).toContain("PICKUP: Roxpresso Roastery, BGC");
    expect(text).toContain("DROP-OFF: 123 Ayala Ave, Makati");
    expect(text).toContain("Landmark: Across Greenbelt");
    expect(text).toContain("Delivery Fee: Paid by customer to rider");
  });
});

describe("Lalamove mock order flow", () => {
  it("validates COD, minimum order, computes flat delivery fee, and updates rider tracking safely", () => {
    const shop = mockReadShop();
    const firstItem = shop.items[0];
    expect(firstItem).toBeDefined();

    mockUpdateSettings({
      delivery: {
        ...DEFAULT_DELIVERY_SETTINGS,
        enabled: true,
        feeMode: "flat",
        flatFee: 65,
        minimumOrderAmount: 100,
        allowCashOnDelivery: false,
      },
    });

    // Rejects cash when COD is disabled
    const codRejected = mockPlaceOrder({
      customer: "Bea Santos",
      phone: "09171234567",
      payment: "Cash",
      fulfillment: "delivery",
      delivery: { address: "456 Paseo de Roxas, Makati" },
      lines: [{ itemId: firstItem!.id, qty: 2 }],
    });
    expect(codRejected.ok).toBe(false);

    // Accepts digital payment and adds flat delivery fee
    const placed = mockPlaceOrder({
      customer: "Bea Santos",
      phone: "09171234567",
      payment: "GCash",
      fulfillment: "delivery",
      delivery: {
        address: "456 Paseo de Roxas, Makati",
        landmark: "Near Lobby B",
        notes: "Leave with guard",
      },
      lines: [{ itemId: firstItem!.id, qty: 2 }],
    });

    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.order.delivery?.partner).toBe("lalamove");
    expect(placed.order.delivery?.fee).toBe(65);
    expect(placed.order.total).toBe(firstItem!.price * 2 + 65);

    // Order tracker read returns delivery payload
    const loaded = mockReadOrder(placed.order.id);
    expect(loaded?.delivery?.address).toBe("456 Paseo de Roxas, Makati");

    // Staff updates rider & tracking share link
    const updated = mockUpdateOrderDelivery({
      orderId: placed.order.id,
      status: "picked_up",
      shareLink: "https://share.lalamove.com/track/demo-order",
      driverName: "Marco R.",
      driverPlate: "123 ABC",
      driverPhone: "09179998888",
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.delivery.status).toBe("picked_up");
    expect(updated.delivery.shareLink).toBe("https://share.lalamove.com/track/demo-order");
    expect(updated.delivery.driverName).toBe("Marco R.");

    // Malicious javascript: URLs are stripped
    const badLink = mockUpdateOrderDelivery({
      orderId: placed.order.id,
      shareLink: "javascript:alert(1)",
    });
    expect(badLink.ok).toBe(true);
    if (!badLink.ok) return;
    expect(badLink.delivery.shareLink).toBeUndefined();
  });
});
