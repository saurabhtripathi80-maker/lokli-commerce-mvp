export type NormalizedPack = { quantity: number; unit: "g" | "ml" | "piece" | "tablet"; displayLabel: string; sourceUnit: string };

const clean = (value: string) => value.toLowerCase().replace(/,/g, "").replace(/\s+/g, " ").trim();

function toBase(value: number, unit: string): { quantity: number; unit: NormalizedPack["unit"] } | null {
  const u = unit.toLowerCase().replace(/\./g, "").trim();
  if (["kg", "kilogram", "kilograms", "किलो", "किलोग्राम"].includes(u)) return { quantity: value * 1000, unit: "g" };
  if (["g", "gm", "gms", "gram", "grams", "ग्राम"].includes(u)) return { quantity: value, unit: "g" };
  if (["l", "lt", "ltr", "litre", "liter", "litres", "liters", "लीटर"].includes(u)) return { quantity: value * 1000, unit: "ml" };
  if (["ml", "millilitre", "milliliter", "millilitres", "milliliters", "मिलीलीटर"].includes(u)) return { quantity: value, unit: "ml" };
  if (["dozen", "doz", "दर्जन"].includes(u)) return { quantity: value * 12, unit: "piece" };
  if (["pair", "pairs", "जोड़ी"].includes(u)) return { quantity: value * 2, unit: "piece" };
  if (["pc", "pcs", "piece", "pieces", "unit", "units", "count", "nos", "no", "अदद"].includes(u)) return { quantity: value, unit: "piece" };
  if (["tablet", "tablets", "tab", "tabs"].includes(u)) return { quantity: value, unit: "tablet" };
  return null;
}

export function normalizeIndianPackSize(input: string): NormalizedPack | null {
  const label = clean(input).replace(/×/g, "x");
  if (!label) return null;

  const multi = label.match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|gms?|grams?|l|ltr|litres?|liters?|ml|millilit(?:re|er)s?)$/i);
  if (multi) {
    const packs = Number(multi[1]);
    const inner = toBase(Number(multi[2]), multi[3]);
    if (!inner || packs <= 0 || inner.quantity <= 0) return null;
    return { quantity: packs * inner.quantity, unit: inner.unit, displayLabel: input.trim(), sourceUnit: multi[3] };
  }

  const match = label.match(/^(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|gms?|grams?|l|ltr|litres?|liters?|ml|millilit(?:re|er)s?|dozen|doz|pair|pairs|pcs?|pieces?|units?|count|nos?|tablets?|tabs?)$/i);
  if (match) {
    const converted = toBase(Number(match[1]), match[2]);
    if (!converted || converted.quantity <= 0) return null;
    return { ...converted, displayLabel: input.trim(), sourceUnit: match[2] };
  }

  const packOf = label.match(/^(?:pack\s*of|set\s*of)\s*(\d+(?:\.\d+)?)$/i);
  if (packOf && Number(packOf[1]) > 0) return { quantity: Number(packOf[1]), unit: "piece", displayLabel: input.trim(), sourceUnit: "pack of" };
  return null;
}

export function formatBaseQuantity(quantity: number, unit: NormalizedPack["unit"]): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(quantity) + " " + unit;
}
