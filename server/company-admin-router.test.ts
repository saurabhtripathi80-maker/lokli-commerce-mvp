import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";

describe("retired Company Admin API surface", () => {
  it("does not register the previous Company Admin router", () => {
    expect(Object.keys(appRouter._def.record)).not.toContain("companyAdmin");
  });

  it("keeps the customer, retailer, platform and auth routers registered", () => {
    expect(Object.keys(appRouter._def.record)).toEqual(
      expect.arrayContaining(["system", "retailer", "platform", "auth"]),
    );
  });
});
