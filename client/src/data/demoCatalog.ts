export type DemoProduct = {
  id: string;
  name: string;
  brand: string;
  pack: string;
  category: string;
  mrp: number;
  price: number;
  tone: string;
  glyph: string;
  stock: "In stock" | "Low stock";
};

export const demoCategories = [
  { name: "Grocery", glyph: "▦", tone: "bg-[#efe2be]" }, { name: "Dairy", glyph: "◒", tone: "bg-[#dbe8ec]" },
  { name: "Snacks", glyph: "◇", tone: "bg-[#f2ddcf]" }, { name: "Beverages", glyph: "◉", tone: "bg-[#e4ecce]" },
  { name: "Personal Care", glyph: "◌", tone: "bg-[#ead9e8]" }, { name: "Household", glyph: "✦", tone: "bg-[#dce5df]" },
  { name: "Staples", glyph: "▤", tone: "bg-[#eee5d1]" }, { name: "Bakery", glyph: "◓", tone: "bg-[#f1d8bd]" },
];

export type BrandType = "Established" | "MSME" | "Emerging" | "Neutral";
export type BrandProfile = { id: string; name: string; type: BrandType; story: string; qualityStandard: string; city: string; productIds: string[]; tone: string };

export const brandDirectory: BrandProfile[] = [
  { id: "northline", name: "Northline Foods", type: "MSME", story: "A Gorakhpur family business making dependable everyday staples for local stores.", qualityStandard: "FSSAI registered · batch traceability", city: "Gorakhpur", productIds: ["mdh", "fortune-oil"], tone: "bg-[#e4efe1]" },
  { id: "earthbasket", name: "EarthBasket Naturals", type: "Emerging", story: "Small-batch grains and pantry essentials sourced from farmer collectives.", qualityStandard: "FSSAI registered · ingredient-led sourcing", city: "Lucknow", productIds: ["aashirvaad-atta", "tata-salt-1kg"], tone: "bg-[#f3e4c8]" },
  { id: "dailyharvest", name: "Daily Harvest Co.", type: "Neutral", story: "A value-first private label built for transparent pricing and reliable availability.", qualityStandard: "FSSAI registered · packaged-date controls", city: "Patna", productIds: ["bread", "amul-butter"], tone: "bg-[#dfe9ed]" },
  { id: "heritage", name: "Heritage Everyday", type: "Established", story: "Familiar household products with consistent packs across the LOKLI network.", qualityStandard: "FSSAI registered · standard QC checks", city: "New Delhi", productIds: ["parleg-800g", "good-day"], tone: "bg-[#eadbea]" },
];

export const brandSkuBadges: Record<string, ("Bestseller" | "Newly added")[]> = {
  "mdh": ["Bestseller"],
  "tata-salt-1kg": ["Bestseller"],
  "amul-butter": ["Newly added"],
  "bread": ["Newly added"],
};

export const getBrandSkuBadges = (productId: string) => brandSkuBadges[productId] ?? [];

export const demoProducts: DemoProduct[] = [
  { id: "maggi-70g", name: "2-Minute Noodles", brand: "Maggi", pack: "70g", category: "Grocery", mrp: 14, price: 12, tone: "bg-[#f7db4f]", glyph: "≋", stock: "In stock" },
  { id: "parleg-800g", name: "Parle-G Biscuits", brand: "Parle-G", pack: "800g", category: "Snacks", mrp: 100, price: 90, tone: "bg-[#e9bc59]", glyph: "▦", stock: "In stock" },
  { id: "tata-salt-1kg", name: "Tata Salt", brand: "Tata", pack: "1kg", category: "Staples", mrp: 30, price: 27, tone: "bg-[#dce6ef]", glyph: "▤", stock: "In stock" },
  { id: "surf-matic-2kg", name: "Surf Excel Matic", brand: "Surf Excel", pack: "2kg", category: "Household", mrp: 390, price: 349, tone: "bg-[#b2dcf0]", glyph: "◫", stock: "Low stock" },
  { id: "aashirvaad-atta", name: "Whole Wheat Atta", brand: "Aashirvaad", pack: "5kg", category: "Staples", mrp: 310, price: 285, tone: "bg-[#d68b40]", glyph: "▤", stock: "In stock" },
  { id: "fortune-oil", name: "Sunflower Oil", brand: "Fortune", pack: "1L", category: "Grocery", mrp: 155, price: 139, tone: "bg-[#f1d25b]", glyph: "◉", stock: "In stock" },
  { id: "amul-taaza", name: "Taaza Milk", brand: "Amul", pack: "1L", category: "Dairy", mrp: 60, price: 57, tone: "bg-[#d5e8f1]", glyph: "◒", stock: "In stock" },
  { id: "good-day", name: "Good Day Cookies", brand: "Britannia", pack: "200g", category: "Snacks", mrp: 40, price: 36, tone: "bg-[#efcc92]", glyph: "◇", stock: "In stock" },
  { id: "cocacola", name: "Coca-Cola", brand: "Coca-Cola", pack: "750ml", category: "Beverages", mrp: 45, price: 40, tone: "bg-[#cf5747]", glyph: "◉", stock: "In stock" },
  { id: "thumsup", name: "Thums Up", brand: "Thums Up", pack: "750ml", category: "Beverages", mrp: 45, price: 40, tone: "bg-[#4e5b4f]", glyph: "◉", stock: "In stock" },
  { id: "dairy-milk", name: "Dairy Milk", brand: "Cadbury", pack: "110g", category: "Snacks", mrp: 120, price: 108, tone: "bg-[#75539a]", glyph: "▦", stock: "In stock" },
  { id: "colgate", name: "Strong Teeth", brand: "Colgate", pack: "200g", category: "Personal Care", mrp: 120, price: 105, tone: "bg-[#e36258]", glyph: "◌", stock: "In stock" },
  { id: "dettol", name: "Dettol Liquid", brand: "Dettol", pack: "250ml", category: "Personal Care", mrp: 85, price: 76, tone: "bg-[#88b98e]", glyph: "◌", stock: "In stock" },
  { id: "vim", name: "Dishwash Bar Pack", brand: "Vim", pack: "Pack of 3", category: "Household", mrp: 60, price: 52, tone: "bg-[#a7ce72]", glyph: "✦", stock: "Low stock" },
  { id: "clinic-plus", name: "Clinic Plus Shampoo", brand: "Clinic Plus", pack: "340ml", category: "Personal Care", mrp: 220, price: 195, tone: "bg-[#69a7df]", glyph: "◌", stock: "In stock" },
  { id: "surf-easy", name: "Easy Wash Detergent", brand: "Surf Excel", pack: "1kg", category: "Household", mrp: 210, price: 189, tone: "bg-[#75b6df]", glyph: "◫", stock: "In stock" },
  { id: "mdh", name: "Chana Masala", brand: "MDH", pack: "100g", category: "Grocery", mrp: 85, price: 75, tone: "bg-[#e19153]", glyph: "▦", stock: "In stock" },
  { id: "tata-tea", name: "Tata Tea Premium", brand: "Tata Tea", pack: "250g", category: "Grocery", mrp: 145, price: 129, tone: "bg-[#a75237]", glyph: "◒", stock: "In stock" },
  { id: "bread", name: "Fresh Bread", brand: "Britannia", pack: "400g", category: "Bakery", mrp: 45, price: 40, tone: "bg-[#e6c294]", glyph: "◓", stock: "In stock" },
  { id: "amul-butter", name: "Amul Butter", brand: "Amul", pack: "100g", category: "Dairy", mrp: 62, price: 58, tone: "bg-[#f4d356]", glyph: "◒", stock: "In stock" },
];

export const currency = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
