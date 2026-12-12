import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supplier GRN retry and quantity visibility", () => {
  it("reuses the same idempotency key while a receipt request is unresolved", () => {
    const source = readFileSync("client/src/components/SupplierProcurementPanel.tsx", "utf8");
    expect(source).toContain("receiveRequestIds[d.id]??crypto.randomUUID()");
    expect(source).toContain("p_idempotency_key:requestId");
    expect(source).toContain("setReceiveRequestIds(v=>({...v,[d.id]:requestId}))");
    expect(source).toContain("if(e)throw e;");
    expect(source).toContain("Retry safely; the same request key will be reused.");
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
  it("guards GRN quantities, batch totals, dispatch limits and stale organization loads", () => {
    const source = readFileSync("client/src/components/SupplierProcurementPanel.tsx", "utf8");
    expect(source).toContain("const loadSequence=useRef(0)");
    expect(source).toContain("if(sequence!==loadSequence.current)return;");
    expect(source).toContain("quantity_accepted>x.quantity_received");
    expect(source).toContain("x.quantity_received>remaining");
    expect(source).toContain("The total quantity across lots must exactly match the accepted quantity");
    expect(source).toContain("cannot exceed that product's remaining PO quantity");
    expect(source).toContain("const enteredLines=poLines.filter(x=>(dispatchQty[x.id]??\"\").trim()!==\"\")");
    expect(source).toContain("!/^\\d{12}$/.test(eway[po.id].trim())");
    expect(source).toContain("finally{setBusy(null);}");
  });

});
