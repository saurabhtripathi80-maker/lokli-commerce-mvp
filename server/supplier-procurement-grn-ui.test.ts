import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supplier GRN retry and quantity visibility", () => {
  it("reuses the same idempotency key while a receipt request is unresolved", () => {
    const source = readFileSync("client/src/components/SupplierProcurementPanel.tsx", "utf8");
    expect(source).toContain("receiveRequestIds[d.id]??crypto.randomUUID()");
    expect(source).toContain("p_idempotency_key:requestId");
    expect(source).toContain("setReceiveRequestIds(v=>({...v,[d.id]:requestId}))");
    expect(source).toContain("if(e)setError(e.message);else{");
    expect(source).toContain("delete next[d.id]");
  });

  it("clears received quantity and lot drafts after a successful GRN", () => {
    const source = readFileSync("client/src/components/SupplierProcurementPanel.tsx", "utf8");
    expect(source).toContain("setReceiveQty(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;})");
    expect(source).toContain("setAcceptedQty(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;})");
    expect(source).toContain("setLotDrafts(v=>{const next={...v};lineIds.forEach(id=>delete next[id]);return next;})");
  });

  it("shows rejected or damaged quantities separately from accepted stock", () => {
    const source = readFileSync("client/src/components/SupplierProcurementPanel.tsx", "utf8");
    expect(source).toContain("const damagedFor=(dispatchLineId:string)");
    expect(source).toContain("Rejected / damaged {qty(damagedFor(dl.id))}");
    expect(source).toContain("Accepted {qty(acceptedFor(dl.id))}");
  });
});
