import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("manual purchase-order retry intent", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerPurchasing.tsx", "utf8");

  it("keeps a stable idempotency key for an unchanged PO payload", () => {
    expect(source).toContain("useRef<{fingerprint:string;key:string}|null>(null)");
    expect(source).toContain("const fingerprint=JSON.stringify(poPayload)");
    expect(source).toContain("manualPoRequest.current.fingerprint!==fingerprint");
    expect(source).toContain("p_idempotency_key:manualPoRequest.current.key");
  });

  it("does not discard the key on a failed request, but clears it after success", () => {
    expect(source).toContain("if(error)throw error;");
    expect(source).toContain("manualPoRequest.current=null;");
    expect(source).toContain("catch(error)");
    expect(source).toContain("finally");
    const createPoIndex = source.indexOf("const createPO");
    const successResetIndex = source.indexOf("manualPoRequest.current=null;", createPoIndex);
    const createPoCatchIndex = source.indexOf("} catch(error)", createPoIndex);
    expect(createPoIndex).toBeGreaterThan(-1);
    expect(successResetIndex).toBeGreaterThan(createPoIndex);
    expect(createPoCatchIndex).toBeGreaterThan(successResetIndex);
  });
});
