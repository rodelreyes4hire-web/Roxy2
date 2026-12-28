import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
import {
  mockAdjustLoyalty,
  mockLookupLoyalty,
  mockPlaceOrder,
  mockReadCafe,
  mockResetExamples,
} from "@/lib/cafe-mock.server";
import { readSavedCustomerDetails, saveCustomerDetails } from "@/lib/order-storage";
import {
  formatPhilippineMobileInput,
  normalizePhilippineMobile,
  normalizePhoneDigits,
  orderInput,
  validatePhilippineMobile,
} from "@/lib/shop";

function ControlledPhoneField({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <PhilippinePhoneInput
      aria-label="Mobile number"
      value={value}
      onValueChange={setValue}
      showHelperText
    />
  );
}

describe("Philippine mobile number recognition & normalization", () => {
  it("normalizes 09, 639, +639, 00639, and 9XXXXXXXXX formats to 09XXXXXXXXX", () => {
    expect(normalizePhilippineMobile("09171234567")).toBe("09171234567");
    expect(normalizePhilippineMobile("639171234567")).toBe("09171234567");
    expect(normalizePhilippineMobile("+639171234567")).toBe("09171234567");
    expect(normalizePhilippineMobile("+63 917-123-4567")).toBe("09171234567");
    expect(normalizePhilippineMobile("0063 917 123 4567")).toBe("09171234567");
    expect(normalizePhilippineMobile("9171234567")).toBe("09171234567");
    expect(normalizePhilippineMobile("917-123 4567")).toBe("09171234567");
  });

  it("rejects incomplete, overly long, or non-Philippine numbers with helpful messages", () => {
    expect(normalizePhilippineMobile("0917123456")).toBeNull(); // 10 digits
    expect(normalizePhilippineMobile("091712345678")).toBeNull(); // 12 digits
    expect(normalizePhilippineMobile("+6391712345678")).toBeNull(); // 13 digits
    expect(normalizePhilippineMobile("08171234567")).toBeNull(); // invalid prefix
    expect(normalizePhilippineMobile("12345")).toBeNull();

    const incomplete = validatePhilippineMobile("0917123");
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) expect(incomplete.message).toMatch(/incomplete/i);

    const tooLong = validatePhilippineMobile("091712345678");
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.message).toMatch(/11 digits/i);

    const wrongPrefix = validatePhilippineMobile("08171234567");
    expect(wrongPrefix.ok).toBe(false);
    if (!wrongPrefix.ok) expect(wrongPrefix.message).toMatch(/Philippine mobile/i);
  });

  it("auto-formats pasted and typed inputs cleanly and enforces the 11-digit cap", () => {
    expect(formatPhilippineMobileInput("+63 917-123-4567")).toBe("09171234567");
    expect(formatPhilippineMobileInput("639171234567")).toBe("09171234567");
    expect(formatPhilippineMobileInput("917 123 4567")).toBe("09171234567");
    expect(formatPhilippineMobileInput("0917-123-4567")).toBe("09171234567");
    expect(formatPhilippineMobileInput("09171234567999")).toBe("09171234567");
    expect(formatPhilippineMobileInput("+639")).toBe("09");
    expect(formatPhilippineMobileInput("917")).toBe("917");
  });

  it("normalizes orderInput and saved customer details consistently", () => {
    const parsed = orderInput.parse({
      name: "Bea Santos",
      phone: "+63 917-123-4567",
      payment: "GCash",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
    });
    expect(parsed.phone).toBe("09171234567");

    const parsed10 = orderInput.parse({
      name: "Bea Santos",
      phone: "9171234567",
      payment: "Cash",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
    });
    expect(parsed10.phone).toBe("09171234567");

    expect(
      orderInput.safeParse({
        name: "Bea Santos",
        phone: "091712345678",
        payment: "Cash",
        lines: [{ itemId: "spanish-latte", qty: 1 }],
      }).success,
    ).toBe(false);

    window.localStorage.clear();
    const saved = saveCustomerDetails({ name: "Bea", phone: "+63 917-123-4567" });
    expect(saved?.phone).toBe("09171234567");
    expect(readSavedCustomerDetails()?.phone).toBe("09171234567");
  });

  it("prevents duplicate customer profiles across different Philippine phone formats", () => {
    mockResetExamples();
    const initialCount = mockReadCafe().customers?.length ?? 0;

    // Seeded Bea Santos is 09171234567 — adjusting with +63917... and 917... must hit the SAME profile
    const res1 = mockAdjustLoyalty({ phone: "+63 917-123-4567", stampsDelta: 1 });
    const res2 = mockAdjustLoyalty({ phone: "639171234567", stampsDelta: 1 });
    const res3 = mockAdjustLoyalty({ phone: "9171234567", stampsDelta: 1 });
    expect(res1.ok).toBe(true);
    expect(res2.ok).toBe(true);
    expect(res3.ok).toBe(true);

    expect(mockReadCafe().customers?.length).toBe(initialCount);
    const lookedUp = mockLookupLoyalty("+639171234567");
    expect(lookedUp?.phone).toBe("09171234567");
    expect(lookedUp?.stamps).toBe(9);

    // Placing an order with +639... saves normalized 09XXXXXXXXX
    const placed = mockPlaceOrder({
      name: "Bea Santos",
      phone: "+639171234567",
      payment: "GCash",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
    });
    expect(placed.ok).toBe(true);
    if (placed.ok) {
      expect(mockReadCafe().sales.find((s) => s.id === placed.order.id)?.phone).toBe("09171234567");
    }
    expect(normalizePhoneDigits("+63 917 123 4567")).toBe("09171234567");
  });

  it("renders numeric keypad input, auto-formats pasted numbers, and displays inline validation on blur", () => {
    render(<ControlledPhoneField />);
    const input = screen.getByLabelText("Mobile number") as HTMLInputElement;
    expect(input.getAttribute("inputmode")).toBe("numeric");

    fireEvent.change(input, { target: { value: "+63 917-123-4567" } });
    expect(input.value).toBe("09171234567");
    expect(screen.getByText(/Normalized Philippine mobile: 09171234567/i)).toBeTruthy();

    fireEvent.change(input, { target: { value: "0917123" } });
    fireEvent.blur(input);
    expect(screen.getByRole("alert").textContent).toMatch(/incomplete/i);
  });
});
