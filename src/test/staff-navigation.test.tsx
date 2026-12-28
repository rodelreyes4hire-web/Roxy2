import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    onClick,
    className,
    role,
  }: {
    to: string;
    children: ReactNode;
    onClick?: () => void;
    className?: string;
    role?: string;
  }) => (
    <a href={to} onClick={onClick} className={className} role={role}>
      {children}
    </a>
  ),
}));

import {
  loadNavLayoutMode,
  NAV_LAYOUT_STORAGE_KEY,
  NavLayoutQuickSwitcher,
  NavLayoutSelectorCard,
  saveNavLayoutMode,
  StaffBottomTabBar,
  StaffGroupedTopBar,
  StaffHamburgerDrawer,
  StaffHamburgerTrigger,
} from "@/components/staff/StaffNavigation";

describe("StaffNavigation layouts & persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults to Hamburger Drawer and persists layout changes in localStorage", () => {
    expect(loadNavLayoutMode()).toBe("drawer");

    saveNavLayoutMode("bottom");
    expect(window.localStorage.getItem(NAV_LAYOUT_STORAGE_KEY)).toBe("bottom");
    expect(loadNavLayoutMode()).toBe("bottom");

    saveNavLayoutMode("top");
    expect(loadNavLayoutMode()).toBe("top");

    // Invalid value safely falls back to default "drawer"
    window.localStorage.setItem(NAV_LAYOUT_STORAGE_KEY, "invalid-mode");
    expect(loadNavLayoutMode()).toBe("drawer");
  });

  it("renders Hamburger Drawer trigger with inventory alert dot and all 4 grouped sections (12 items)", () => {
    const onSelectTab = vi.fn();
    const onClose = vi.fn();
    const onToggle = vi.fn();

    render(
      <>
        <StaffHamburgerTrigger
          open={false}
          lowStockCount={4}
          waitingOnline={1}
          onClick={onToggle}
        />
        <StaffHamburgerDrawer
          open={true}
          onClose={onClose}
          activeTab="dashboard"
          onSelectTab={onSelectTab}
          cafeName="Roxpresso"
          waitingOnline={1}
          lowStockCount={4}
        />
      </>,
    );

    expect(screen.getByLabelText("4 inventory alerts")).toBeInTheDocument();

    // Verify all 4 section headings
    expect(screen.getByText("Operations")).toBeInTheDocument();
    expect(screen.getByText("Catalog & Stock")).toBeInTheDocument();
    expect(screen.getByText("Analytics & Finance")).toBeInTheDocument();
    expect(screen.getByText("Store & System")).toBeInTheDocument();

    // Verify all 12 items exist
    const expectedLabels = [
      "Dashboard",
      "POS / Till",
      "Orders",
      "Menu Management",
      "Inventory / Stock",
      "Rewards / Loyalty",
      "Sales & Reports",
      "Web Analytics",
      "Costs & Expenses",
      "Website Customizer",
      "Settings",
      "Online Store",
    ];
    for (const label of expectedLabels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    // Inventory alert count badge is preserved
    expect(screen.getByLabelText("4 low stock alerts")).toHaveTextContent("4");

    // Selecting an item switches tab and auto-closes drawer
    fireEvent.click(screen.getByRole("button", { name: /Web Analytics/i }));
    expect(onSelectTab).toHaveBeenCalledWith("analytics");
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking backdrop closes drawer
    fireEvent.click(screen.getByTestId("drawer-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(2);

    // Pressing Escape closes drawer
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("renders Bottom Tab Bar with 5 pinned items and a grouped More sheet with alerts", () => {
    const onSelectTab = vi.fn();

    render(
      <StaffBottomTabBar
        activeTab="dashboard"
        onSelectTab={onSelectTab}
        waitingOnline={2}
        lowStockCount={3}
      />,
    );

    // 5 pinned controls
    expect(screen.getByRole("button", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Orders/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reports" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
    const moreBtn = screen.getByRole("button", { name: /More/i });
    expect(moreBtn).toBeInTheDocument();
    expect(screen.getByLabelText("3 inventory alerts")).toBeInTheDocument();

    // Open More sheet
    fireEvent.click(moreBtn);
    expect(screen.getByText("POS / Till")).toBeInTheDocument();
    expect(screen.getByText("Inventory / Stock")).toBeInTheDocument();
    expect(screen.getByText("Costs & Expenses")).toBeInTheDocument();
    expect(screen.getByText("Web Analytics")).toBeInTheDocument();
    expect(screen.getByText("Rewards / Loyalty")).toBeInTheDocument();
    expect(screen.getByText("Website Customizer")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByText("Online Store")).toBeInTheDocument();

    // Selecting Inventory from More sheet updates tab
    fireEvent.click(screen.getByRole("button", { name: /Inventory \/ Stock/i }));
    expect(onSelectTab).toHaveBeenCalledWith("inventory");
  });

  it("renders Grouped Top Bar dropdowns with parent alert badge and active highlighting", () => {
    const onSelectTab = vi.fn();

    render(
      <StaffGroupedTopBar
        activeTab="inventory"
        onSelectTab={onSelectTab}
        waitingOnline={0}
        lowStockCount={5}
      />,
    );

    expect(screen.getByRole("button", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Orders" })).toBeInTheDocument();

    const catalogTrigger = screen.getByRole("button", { name: /Catalog/i });
    expect(catalogTrigger).toBeInTheDocument();
    // Parent highlighted in Roxpresso blue because activeTab is "inventory"
    expect(catalogTrigger.className).toContain("text-[#0057FF]");
    // Inventory alert count shown on Catalog trigger
    expect(screen.getByLabelText("5 low stock alerts")).toHaveTextContent("5");

    // Open Catalog dropdown
    fireEvent.click(catalogTrigger);
    expect(screen.getByRole("menuitem", { name: /Menu Management/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Inventory \/ Stock/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Rewards \/ Loyalty/i })).toBeInTheDocument();

    // Pick Rewards / Loyalty
    fireEvent.click(screen.getByRole("menuitem", { name: /Rewards \/ Loyalty/i }));
    expect(onSelectTab).toHaveBeenCalledWith("rewards");

    // Open Analytics dropdown and pick Costs & Expenses
    fireEvent.click(screen.getByRole("button", { name: /Analytics/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Costs & Expenses/i }));
    expect(onSelectTab).toHaveBeenCalledWith("costs");

    // Open Manage dropdown and check Online Store link
    fireEvent.click(screen.getByRole("button", { name: /Manage/i }));
    expect(screen.getByRole("menuitem", { name: /Website Customizer/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Settings/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Online Store/i })).toHaveAttribute("href", "/");
  });

  it("allows switching layouts via Settings card and header quick switcher", () => {
    const onChange = vi.fn();
    render(
      <>
        <NavLayoutSelectorCard mode="drawer" onChange={onChange} />
        <NavLayoutQuickSwitcher mode="drawer" onChange={onChange} />
      </>,
    );

    fireEvent.click(screen.getByRole("radio", { name: /Bottom Tab Bar/i }));
    expect(onChange).toHaveBeenCalledWith("bottom");

    fireEvent.click(screen.getByRole("button", { name: "Switch navigation layout" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Grouped Top Bar/i }));
    expect(onChange).toHaveBeenCalledWith("top");
  });
});
