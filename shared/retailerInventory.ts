export type InventoryStatus = "Low stock" | "In stock";

export function getInventoryStatus(current: number, reorderPoint: number): InventoryStatus {
  return current <= reorderPoint ? "Low stock" : "In stock";
}

export function isBelowReorderPoint(current: number, reorderPoint: number): boolean {
  return current < reorderPoint;
}

export function filterLowStockRows<T extends { stock: InventoryStatus }>(rows: T[], lowStockOnly: boolean): T[] {
  return lowStockOnly ? rows.filter(row => row.stock === "Low stock") : rows;
}

export function searchInventoryRows<T extends { name: string; sku: string }>(rows: T[], search: string): T[] {
  const normalizedSearch = search.trim().toLowerCase();
  if (!normalizedSearch) return rows;
  return rows.filter(row => row.name.toLowerCase().includes(normalizedSearch) || row.sku.toLowerCase().includes(normalizedSearch));
}

export function searchRetailItems<T extends { name: string; brand: string; id: string }>(rows: T[], search: string, getIdentifiers: (row: T, index: number) => string[] = () => []): T[] {
  const normalizedSearch = search.trim().toLowerCase();
  if (!normalizedSearch) return rows;
  return rows.filter((row, index) => [row.name, row.brand, row.id, ...getIdentifiers(row, index)].some(value => value.toLowerCase().includes(normalizedSearch)));
}

export function applyInventorySale<T extends { id: string; current: number }>(rows: T[], soldQuantities: Record<string, number>): T[] {
  return rows.map(row => ({ ...row, current: Math.max(0, row.current - Math.max(0, soldQuantities[row.id] ?? 0)) }));
}

export function validateReorderPoint(value: string | number): string | null {
  const numericValue = Number(value);
  if (!Number.isInteger(numericValue) || numericValue < 0) {
    return "Reorder point must be a whole number of 0 or more.";
  }
  return null;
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
