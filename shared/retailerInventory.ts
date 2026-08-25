export type InventoryStatus = "Low stock" | "In stock";

export function getInventoryStatus(current: number, reorderPoint: number): InventoryStatus {
  return current <= reorderPoint ? "Low stock" : "In stock";
}

export function isBelowReorderPoint(current: number, reorderPoint: number): boolean {
  return current < reorderPoint;
}

export function validateInventoryInput({
  purchasePrice,
  sku,
  existingSkus,
}: {
  purchasePrice: string | number;
  sku: string;
  existingSkus: string[];
}): string | null {
  const numericPurchasePrice = Number(purchasePrice);
  if (!Number.isFinite(numericPurchasePrice) || numericPurchasePrice <= 0) {
    return "Purchase price must be greater than ₹0.";
  }

  const normalizedSku = sku.trim().toLowerCase();
  if (!normalizedSku) {
    return "Enter a SKU to continue.";
  }

  if (existingSkus.some(existingSku => existingSku.trim().toLowerCase() === normalizedSku)) {
    return "That SKU already exists in this inventory list.";
  }

  return null;
}
