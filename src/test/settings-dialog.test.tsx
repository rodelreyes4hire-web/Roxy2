import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { expect, test, vi } from "vitest";

import { SettingsDialog } from "@/components/staff/SettingsDialog";
import type { CafeSettings } from "@/lib/shop";

const baseSettings: CafeSettings = {
  cafeName: "Roxpresso",
  currency: "₱",
  shopOpen: true,
  gcashNumber: "09089289389",
  gcashName: "Roxpresso",
  targetFoodCost: 0.3,
  examples: true,
  logoDataUrl: null,
  logoSize: "medium",
  menuSize: "regular",
};

test("SettingsDialog opens, expands color wheel, and changes options without update loops", () => {
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const onSave = vi.fn();
  render(
    <SettingsDialog
      open={true}
      onOpenChange={() => {}}
      settings={baseSettings}
      busy={false}
      onSaveSettings={onSave}
      onClearExamples={() => {}}
      onResetExamples={() => {}}
    />,
  );

  fireEvent.click(screen.getByText("Customize with color wheel"));
  const wheel = screen.getByLabelText("Main color wheel");
  vi.spyOn(wheel, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 184,
    bottom: 184,
    width: 184,
    height: 184,
    toJSON: () => ({}),
  });
  fireEvent.pointerDown(wheel, { clientX: 140, clientY: 90, pointerId: 1 });
  fireEvent.pointerMove(wheel, { clientX: 60, clientY: 130, pointerId: 1 });
  fireEvent.pointerUp(wheel, { clientX: 60, clientY: 130, pointerId: 1 });

  fireEvent.click(screen.getByText("Highlight"));
  fireEvent.click(screen.getByText("Badges"));
  fireEvent.click(screen.getByText("Compact"));
  fireEvent.change(screen.getByLabelText("Hex color code"), { target: { value: "#33AA55" } });
  fireEvent.change(screen.getByLabelText("Color brightness"), { target: { value: "45" } });
  fireEvent.click(screen.getByText("Reset"));

  expect(onSave).toHaveBeenCalledWith({ menuSize: "compact" });
  const loopErrors = errSpy.mock.calls
    .map((args) => String(args[0] ?? ""))
    .filter((msg) => msg.includes("Maximum update depth"));
  errSpy.mockRestore();
  expect(loopErrors).toEqual([]);
});

test("SettingsDialog waits for server confirmation before showing saved toast and warns if databaseEphemeral", async () => {
  const successSpy = vi.spyOn(toast, "success").mockImplementation(() => "");
  let rejectSave!: (err: Error) => void;
  const onSaveFail = vi.fn(
    () =>
      new Promise((_, reject) => {
        rejectSave = reject;
      }),
  );

  const { rerender } = render(
    <SettingsDialog
      open={true}
      onOpenChange={() => {}}
      settings={baseSettings}
      busy={false}
      databaseEphemeral={true}
      onSaveSettings={onSaveFail}
      onClearExamples={() => {}}
      onResetExamples={() => {}}
    />,
  );

  expect(screen.getByText("Temporary storage active on Vercel")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Cafe name"), { target: { value: "New Brew" } });
  fireEvent.click(screen.getByText("Save cafe details"));

  expect(onSaveFail).toHaveBeenCalledWith({
    cafeName: "New Brew",
    gcashNumber: "09089289389",
    gcashName: "Roxpresso",
    gcashPaymentUrl: null,
  });
  expect(successSpy).not.toHaveBeenCalled();

  rejectSave(new Error("Network error"));
  await Promise.resolve();
  expect(successSpy).not.toHaveBeenCalled();

  const onSaveOk = vi.fn().mockResolvedValue({ ...baseSettings, cafeName: "New Brew" });
  rerender(
    <SettingsDialog
      open={true}
      onOpenChange={() => {}}
      settings={baseSettings}
      busy={false}
      databaseEphemeral={false}
      onSaveSettings={onSaveOk}
      onClearExamples={() => {}}
      onResetExamples={() => {}}
    />,
  );

  fireEvent.click(screen.getByText("Save cafe details"));
  await waitFor(() => {
    expect(successSpy).toHaveBeenCalledWith("Cafe settings saved.");
  });
  successSpy.mockRestore();
});
