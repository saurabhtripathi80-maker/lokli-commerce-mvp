// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminHub from "@/pages/AdminHub";

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock("@/components/PlatformTopbar", () => ({ PlatformTopbar: () => createElement("div", { "data-testid": "admin-topbar" }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: toastSuccess }) }));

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

describe("Admin section coverage", () => {
  it("provides the governance, SLA, delivery, audit, and support sections", () => {
    render(createElement(AdminHub));
    for (const section of ["Approvals", "Operations & SLA", "Delivery partners", "Policies & audit", "Support & backup"]) {
      expect(screen.getByRole("button", { name: section })).toBeTruthy();
    }
  });
});
