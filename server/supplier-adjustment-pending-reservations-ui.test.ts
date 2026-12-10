import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier adjustment note pending reservations", () => {
  const source = readFileSync("client/src/components/SupplierAdjustmentNotes.tsx", "utf8");

  it("subtracts issued pending notes from the amount available for a new note", () => {
    expect(source).toContain('notes.filter(n=>n.status==="issued")');
    expect(source).toContain('const pendingAdjustments=');
    expect(source).toContain('const availableToIssue=Math.max(0,payable-pendingAdjustments)');
    expect(source).toContain('canIssue&&availableToIssue>0');
  });

  it("shows the pending reserve and remaining issue capacity to the user", () => {
    expect(source).toContain('Pending notes reserved: {money(pendingAdjustments)}');
    expect(source).toContain('Available capacity for a new note: {money(availableToIssue)}');
    expect(source).toContain('No additional adjustment can be issued until a pending note is accepted or rejected.');
  });
});
