export type CatalogueIdentity = {
  title: string;
  brand: string;
  pack: string;
  barcode?: string | null;
};

export type CatalogueCandidate = CatalogueIdentity & {
  productId: string;
  skuId: string;
  mrpPaise: number | null;
  score: number;
  reasons: string[];
};

const BRAND_PREFIXES = new Set(["the"]);
const GENERIC_WORDS = new Set([
  "product", "pack", "combo", "new", "original", "regular", "value",
  "pcs", "pc", "piece", "pieces", "g", "gm", "gms", "kg", "ml", "l",
]);

export function normalizeCatalogueText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function catalogueTokens(value: string): string[] {
  return normalizeCatalogueText(value)
    .split(" ")
    .filter((token) => token.length > 1 && !GENERIC_WORDS.has(token) && !BRAND_PREFIXES.has(token));
}

export function extractProductVariantTokens(value: string): string[] {
  const text = normalizeCatalogueText(value);
  const variantWords = new Set([
    " elaichi", " cardamom", " masala", " turmeric", " haldi", " jeera",
    " cumin", " chilli", " chili", " tomato", " onion", " garlic", " ginger",
    " lemon", " lime", " orange", " mango", " strawberry", " chocolate",
    " vanilla", " strawberry", " mint", " neem", " aloe", " rose",
    " lavender", " sandal", " sensitive", " baby", " adult", " sugarfree",
    " sugar free", " unscented", " classic", " premium", " strong",
  ]);
  const found = [...variantWords].filter((word) => text.includes(word.trim()));
  const numeric = text.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  const foundNumeric = Array.from(new Set([...found, ...numeric]));
  return foundNumeric.sort();
}

function tokenSimilarity(a: string, b: string): number {
  const left = new Set(catalogueTokens(a));
  const right = new Set(catalogueTokens(b));
  if (!left.size || !right.size) return 0;
  const intersection = Array.from(left).filter((token) => right.has(token)).length;
  return intersection / new Set([...Array.from(left), ...Array.from(right)]).size;
}

export function scoreCatalogueCandidate(input: CatalogueIdentity, candidate: CatalogueIdentity): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const inputBarcode = (input.barcode ?? "").replace(/\D/g, "");
  const candidateBarcode = (candidate.barcode ?? "").replace(/\D/g, "");
  if (inputBarcode && candidateBarcode && inputBarcode === candidateBarcode) {
    return { score: 100, reasons: ["Exact GTIN/barcode"] };
  }

  const brandExact = normalizeCatalogueText(input.brand) === normalizeCatalogueText(candidate.brand);
  const titleExact = normalizeCatalogueText(input.title) === normalizeCatalogueText(candidate.title);
  const packExact = normalizeCatalogueText(input.pack) === normalizeCatalogueText(candidate.pack);
  const titleSimilarity = tokenSimilarity(input.title, candidate.title);
  const variantA = extractProductVariantTokens(input.title);
  const variantB = extractProductVariantTokens(candidate.title);
  const variantsConflict = variantA.length > 0 && variantB.length > 0 && variantA.join("|") !== variantB.join("|");

  let score = 0;
  if (brandExact) { score += 35; reasons.push("Brand matches"); }
  else if (tokenSimilarity(input.brand, candidate.brand) >= 0.8) { score += 18; reasons.push("Brand text is similar — verify spelling"); }

  if (titleExact) { score += 35; reasons.push("Product title matches"); }
  else if (titleSimilarity >= 0.75) { score += 25; reasons.push("Product title is similar"); }
  else if (titleSimilarity >= 0.5) { score += 15; reasons.push("Some product-name words match"); }

  if (packExact) { score += 25; reasons.push("Pack label matches"); }
  if (variantsConflict) { score = Math.min(score, 35); reasons.push("Variant/flavour differs — do not merge"); }
  else if (variantA.length && variantA.join("|") === variantB.join("|")) { score += 5; reasons.push("Variant tokens match"); }

  return { score: Math.min(score, 99), reasons };
}

export function rankCatalogueCandidates<T extends CatalogueIdentity>(
  input: CatalogueIdentity,
  candidates: T[],
  limit = 5,
): Array<T & { score: number; reasons: string[] }> {
  return candidates
    .map((candidate) => ({ ...candidate, ...scoreCatalogueCandidate(input, candidate) }))
    .filter((candidate) => candidate.score >= 35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  "Atta, Flour & Grains": ["atta", "flour", "maida", "besan", "sooji", "suji", "rice", "chawal", "wheat", "gehu"],
  "Pulses & Dals": ["dal", "dhal", "lentil", "chana", "rajma", "moong", "masoor", "urad", "toor"],
  "Dairy & Eggs": ["milk", "doodh", "curd", "dahi", "paneer", "butter", "ghee", "cheese", "egg", "anda"],
  "Edible Oils & Ghee": ["oil", "tel", "sunflower", "mustard", "sarso", "groundnut", "soyabean"],
  "Snacks & Biscuits": ["biscuit", "cookie", "namkeen", "chips", "bhujia", "snack", "wafer"],
  "Beverages": ["water", "juice", "drink", "cola", "tea", "chai", "coffee", "squash"],
  "Personal Care": ["shampoo", "soap", "toothpaste", "toothbrush", "facewash", "lotion", "deodorant"],
  "Household Cleaning": ["detergent", "washing", "dishwash", "dish wash", "phenyl", "cleaner", "bleach"],
  "Baby Care": ["diaper", "nappy", "baby", "infant", "wipes"],
  "Spices & Masala": ["masala", "spice", "haldi", "turmeric", "mirchi", "chilli", "jeera", "cumin", "dhania"],
};

export function suggestCatalogueCategoryNames(title: string, existingCategoryNames: string[]): string[] {
  const normalized = normalizeCatalogueText(title);
  const matched = Object.entries(CATEGORY_KEYWORDS)
    .filter(([, keywords]) => keywords.some((keyword) => normalized.includes(normalizeCatalogueText(keyword))))
    .map(([name]) => name);
  return existingCategoryNames.filter((name) => matched.some((hint) => {
    const normalizedName = normalizeCatalogueText(name);
    return normalizedName === normalizeCatalogueText(hint)
      || normalizedName.includes(normalizeCatalogueText(hint))
      || normalizeCatalogueText(hint).includes(normalizedName);
  }));
}
