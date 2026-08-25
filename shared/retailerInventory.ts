export type InventoryStatus = "Low stock" | "In stock";

export function getInventoryStatus(current: number, reorderPoint: number): InventoryStatus {
  return current <= reorderPoint ? "Low stock" : "In stock";
}
