// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlatformTopbar } from "@/components/PlatformTopbar";

vi.mock("wouter", () => ({ Link: ({ href, children, ...props }: { href: string; children: unknown; [key: string]: unknown }) => createElement("a", { href, ...props }, children), useLocation: () => ["/", vi.fn()] }));
vi.mock("@/components/LokliMark", () => ({ LokliMark: () => createElement("span", null, "LOKLI") }));
vi.mock("@/contexts/PlatformRoleContext", () => ({ usePlatformRole: () => ({ clearRole: vi.fn() }) }));
vi.mock("@/lib/trpc", () => ({ trpc: { useUtils: () => ({ platform: { notifications: { invalidate: vi.fn() }, notificationCounts: { invalidate: vi.fn() } } }), platform: { notificationCounts: { useQuery: () => ({ data: { orders: 6, "purchase-orders": 3, production: 2, distribution: 4 } }) }, notifications: { useQuery: () => ({ data: [] }) }, markNotificationRead: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) }, markAllNotificationsRead: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) } } } }));

afterEach(() => cleanup());

describe("PlatformTopbar hamburger navigation", () => {
  it("opens Customer navigation and exposes settings destination", () => {
    render(createElement(PlatformTopbar, { role: "customer" }));
    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("dialog", { name: "Customer app navigation" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Notifications/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go back" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Customer settings" }).getAttribute("href")).toBe("/customer/settings");
    const switchRole = screen.getByRole("button", { name: "Switch role" });
    expect(switchRole).toBeTruthy();
    fireEvent.click(switchRole);
    expect(screen.getByRole("dialog", { name: "Switch workspace?" })).toBeTruthy();
    const cancelSwitch = screen.getByRole("button", { name: "Cancel" });
    expect(cancelSwitch).toBeTruthy();
    fireEvent.click(cancelSwitch);
    expect(screen.queryByRole("dialog", { name: "Customer app navigation" })).toBeNull();
  });

  it("opens the recent notification center from the bell", () => {
    render(createElement(PlatformTopbar, { role: "manufacturer" }));
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    expect(screen.getByRole("dialog", { name: "Recent notifications" })).toBeTruthy();
    expect(screen.getByText("Recent alerts and messages")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("shows only permitted Admin destinations for a support administrator", () => {
    render(createElement(PlatformTopbar, { role: "admin", adminRole: "Support admin" }));
    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("link", { name: "Admin overview" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Settlements" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Platform analytics" })).toBeNull();
  });
});
