// @vitest-environment jsdom
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Home from "@/pages/Home";

afterEach(() => cleanup());

describe("Lokli home navigation", () => {
  it("shows a separate Company Admin entry without a duplicate participant Login button", () => {
    render(<Home />);
    const adminLinks = screen.getAllByRole("link", { name: "Admin" });
    expect(adminLinks.length).toBeGreaterThan(0);
    for (const link of adminLinks) {
      expect(link.getAttribute("href")).toBe("/auth?next=/company-admin");
    }
    expect(screen.queryByText("Participant Login")).toBeNull();
    expect(screen.queryByText("Admin Login")).toBeNull();
  });

  it("uses Choose module for workspace selection actions", () => {
    render(<Home />);
    expect(screen.getAllByText("Choose module").length).toBeGreaterThan(0);
    expect(screen.queryByText("Open module")).toBeNull();
    expect(screen.queryByText("Modules", { exact: true })).toBeNull();
  });
});
