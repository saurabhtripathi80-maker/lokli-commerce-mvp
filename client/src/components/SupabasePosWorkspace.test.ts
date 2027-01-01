import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer POS retry idempotency", () => {
  const source = readFileSync(
    "client/src/components/SupabasePosWorkspace.tsx",
    "utf8",
  );

  it("reuses a request key for an identical sale payload after an uncertain response", () => {
    expect(source).toMatch(/posRequestRef\s*=\s*useRef/);
    expect(source).toMatch(/requestFingerprint\s*=\s*JSON\.stringify/);
    expect(source).toMatch(/storeId,[\s\S]*items:\s*saleItems,[\s\S]*payments:\s*paymentEntries/);
    expect(source).toMatch(/posRequestRef\.current\?\.fingerprint\s*===\s*requestFingerprint/);
    expect(source).toMatch(/p_request_id:\s*requestId/);
    expect(source).not.toMatch(/p_request_id:\s*crypto\.randomUUID\(\)/);
  });

  it("clears the idempotency key only after the sale RPC succeeds", () => {
    const successResult = source.indexOf("const result = data as");
    const resetKey = source.indexOf("posRequestRef.current = null");
    expect(successResult).toBeGreaterThan(-1);
    expect(resetKey).toBeGreaterThan(successResult);
  });
});
