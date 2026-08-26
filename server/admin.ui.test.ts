// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHub from "@/pages/AdminHub";
import { CustomerSettings } from "@/pages/CustomerHome";

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("@/components/PlatformTopbar", () => ({ PlatformTopbar: () => createElement("div", { "data-testid": "admin-topbar" }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: toastSuccess }) }));
vi.mock("@/lib/trpc", () => ({ trpc: { platform: { addressSearch: { useQuery: () => ({ data: [] }) }, saveAnalyticsExport: { useMutation: () => ({ mutate: vi.fn() }) } } } }));

afterEach(() => cleanup());

describe("Admin control center", () => {
  it("separates Manufacturer, Retailer, and Customer profile controls", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Manage profiles" }));
    expect(screen.getByText("Separate controls for every side of LOKLI.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retailer" }));
    expect(screen.getByText("Sahu Grocery · Gorakhpur")).toBeTruthy();
    expect(screen.queryByText("Purvanchal Foods Pvt Ltd")).toBeNull();
  });

  it("opens disputes and returns, support, and backup controls", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Disputes & returns" }));
    expect(screen.getByText("Customer and business exceptions")).toBeTruthy();
    expect(screen.getByText("RET-778")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Support & backup" }));
    expect(screen.getByText("Backup and recovery")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Run backup" }));
    expect(screen.getByText("Backup completed · just now")).toBeTruthy();
    expect(toastSuccess).toHaveBeenCalledWith("Encrypted backup completed.");
  });
});

describe("Admin governance and delivery controls", () => {
  it("filters audit logs, opens a change drawer, and exports visible events", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Policies & audit" }));
    expect(screen.getByText("Trace every sensitive change.")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Audit action type"), "Permission");
    await user.click(screen.getByRole("button", { name: /Role permission changed/ }));
    expect(screen.getByText("Operations admin → Finance admin")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close detail" }));
    vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: vi.fn() });
    toastSuccess.mockClear();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(toastSuccess).toHaveBeenCalledWith("Audit logs exported as CSV.");
  });

  it("refreshes delivery status and escalates a delayed SLA", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Delivery partners" }));
    expect(screen.getByText("Delayed")).toBeTruthy();
    const escalationButtons = screen.getAllByRole("button", { name: "Escalate" });
    await user.click(escalationButtons[escalationButtons.length - 1]);
    expect(screen.getByRole("button", { name: "Escalated" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(toastSuccess).toHaveBeenCalledWith("Delivery partner statuses refreshed.");
  });
});

describe("Admin section coverage", () => {
  it("provides the governance, SLA, delivery, audit, and support sections", async () => {
    render(createElement(AdminHub));
    for (const section of ["Approvals", "Operations & SLA", "Delivery partners", "Policies & audit", "Support & backup", "Admin settings"]) {
      expect(screen.getByRole("button", { name: section })).toBeTruthy();
    }
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Admin settings" }));
    await user.click(screen.getByRole("button", { name: "Save permissions" }));
    expect(screen.getByRole("button", { name: "Permissions saved" })).toBeTruthy();
    cleanup();
    render(createElement(CustomerSettings));
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.getByRole("button", { name: "Preferences saved" })).toBeTruthy();
  });
});


describe("Analytics and Customer map controls", () => {
  it("switches interactive platform analytics periods and exposes the growth chart", async () => {
    const user = userEvent.setup();
    render(createElement(AdminHub));
    await user.click(screen.getByRole("button", { name: "Platform analytics" }));
    expect(screen.getByText("Revenue and user growth.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "90d" }));
    expect(screen.getByRole("img", { name: "User growth chart" })).toBeTruthy();
    expect((screen.getByLabelText("Analytics start date") as HTMLInputElement).value).toBe("2026-05-28");
    vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: vi.fn() });
    toastSuccess.mockClear();
    await user.click(screen.getByRole("button", { name: "Download chart data" }));
    expect(toastSuccess).toHaveBeenCalledWith("Chart data downloaded.");
  });

  it("exposes the Customer map pin control", async () => {
    const user = userEvent.setup();
    render(createElement(CustomerSettings));
    await user.click(screen.getByRole("button", { name: "Delivery location map" }));
    expect(screen.getByText(/map pin saved/)).toBeTruthy();
    await user.type(screen.getByLabelText("Search delivery location"), "Golghar");
    await user.click(screen.getByRole("button", { name: "Search location" }));
    expect(toastSuccess).toHaveBeenCalledWith("Location found and pin updated.");
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (success: (position: { coords: { longitude: number; latitude: number } }) => void) => success({ coords: { longitude: 83.37, latitude: 26.76 } }) } });
    await user.click(screen.getByRole("button", { name: "Use Current Location" }));
    expect(toastSuccess).toHaveBeenCalledWith("Current location pinned.");
  });
});
