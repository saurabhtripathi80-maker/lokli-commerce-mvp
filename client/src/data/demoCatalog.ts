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


export const customerCategories = [
  { name: "Dairy, Bread & Eggs", glyph: "◒", tone: "bg-[#dbe8ec]", match: ["Dairy", "Bakery"] },
  { name: "Fruits & Vegetables", glyph: "✿", tone: "bg-[#d9ead2]", match: ["Fruits & Vegetables"] },
  { name: "Cold Drinks & Juices", glyph: "◉", tone: "bg-[#e4ecce]", match: ["Beverages"] },
  { name: "Snacks & Munchies", glyph: "◇", tone: "bg-[#f2ddcf]", match: ["Snacks"] },
  { name: "Breakfast & Instant Food", glyph: "≋", tone: "bg-[#f5e4c5]", match: ["Breakfast & Instant Food", "Grocery"] },
  { name: "Sweet Tooth", glyph: "◆", tone: "bg-[#ead9e8]", match: ["Sweet Tooth", "Snacks"] },
  { name: "Bakery & Biscuits", glyph: "◓", tone: "bg-[#f1d8bd]", match: ["Bakery", "Snacks"] },
  { name: "Tea, Coffee & Health Drink", glyph: "◒", tone: "bg-[#e5d7c5]", match: ["Grocery", "Beverages"] },
  { name: "Atta, Rice & Dal", glyph: "▤", tone: "bg-[#eee5d1]", match: ["Staples"] },
  { name: "Masala, Oil & More", glyph: "▦", tone: "bg-[#f1d25b]", match: ["Grocery", "Staples"] },
  { name: "Sauces & Spreads", glyph: "●", tone: "bg-[#e8c9b7]", match: ["Grocery"] },
  { name: "Chicken, Meat & Fish", glyph: "✦", tone: "bg-[#f0d0c8]", match: ["Chicken, Meat & Fish"] },
  { name: "Organic & Healthy Living", glyph: "♧", tone: "bg-[#d6e7d2]", match: ["Organic & Healthy Living"] },
  { name: "Baby Care", glyph: "♡", tone: "bg-[#dce9f2]", match: ["Baby Care"] },
  { name: "Pharma & Wellness", glyph: "+", tone: "bg-[#d8e9df]", match: ["Pharma & Wellness"] },
  { name: "Cleaning Essentials", glyph: "✧", tone: "bg-[#dce5df]", match: ["Household"] },
  { name: "Home & Office", glyph: "⌂", tone: "bg-[#e3e0d5]", match: ["Home & Office", "Household"] },
  { name: "Personal Care", glyph: "◌", tone: "bg-[#ead9e8]", match: ["Personal Care"] },
  { name: "Pet Care", glyph: "🐾", tone: "bg-[#eadfc8]", match: ["Pet Care"] },
] as const;

export const customerPromos = [
  { title: "Daily essentials, delivered fresh", subtitle: "Farm-fresh goodness, fruits, vegetables, eggs and more", cta: "Shop now", image: "/manus-storage/grocery-essentials_ccdcacbc.jpg", tone: "bg-[#2d7b3c]", match: "Dairy, Bread & Eggs" },
  { title: "Baby care essentials", subtitle: "Everything for a calmer diaper run", cta: "Order now", image: "/manus-storage/baby-care_f40561f4.avif", tone: "bg-[#daeaf5]", match: "Baby Care" },
  { title: "Wellness delivered locally", subtitle: "Everyday pharmacy and self-care essentials", cta: "Explore wellness", image: "/manus-storage/pharmacy_675d1dc6.avif", tone: "bg-[#e4f2e8]", match: "Pharma & Wellness" },
  { title: "Care for every companion", subtitle: "Pet food and daily care, delivered fast", cta: "Shop pet care", image: "/manus-storage/pet-care_d4797e14.avif", tone: "bg-[#f1e4ce]", match: "Pet Care" },
] as const;
