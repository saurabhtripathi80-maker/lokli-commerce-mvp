export type PackOcrField = "brand" | "product" | "pack" | "mrp" | "barcode";
export type PackOcrCheck = { field: PackOcrField; expected: string; found: boolean; note: string };
export type PackOcrResult = { text: string; checks: PackOcrCheck[]; warnings: string[] };

const normalize = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\\s+/g, " ");
const tokensFound = (expected: string, text: string) => {
  const words = normalize(expected).split(" ").filter(word => word.length > 1);
  const actual = normalize(text);
  return words.length > 0 && words.every(word => actual.includes(word));
};

export function comparePackOcr(input: { text: string; brand: string; product: string; pack: string; mrpRupees: number; barcode?: string | null }): PackOcrResult {
  const text = input.text || "";
  const checks: PackOcrCheck[] = [
    { field: "brand", expected: input.brand, found: tokensFound(input.brand, text), note: "Brand name" },
    { field: "product", expected: input.product, found: tokensFound(input.product, text), note: "Product name" },
    { field: "pack", expected: input.pack, found: tokensFound(input.pack, text), note: "Pack size / variant" },
  ];
  const amount = input.mrpRupees.toFixed(2);
  const amountDigits = amount.replace(/\\.00$/, "");
  const amountCandidates = text.match(/(?:₹|rs\\.?\\s*)?\\s*\\d{1,5}(?:,\\d{3})*(?:\\.\\d{1,2})?/gi) || [];
  const mrpFound = amountCandidates.some(candidate => {
    const value = candidate.replace(/[^0-9.]/g, "");
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) && Math.abs(parsed - input.mrpRupees) < 0.011;
  }) || normalize(text).includes(normalize(amountDigits));
  checks.push({ field: "mrp", expected: "₹" + amount, found: mrpFound, note: "MRP" });
  if (input.barcode?.trim()) {
    const expectedDigits = input.barcode.replace(/\\D/g, "");
    const textDigits = text.replace(/\\D/g, "");
    checks.push({ field: "barcode", expected: input.barcode, found: expectedDigits.length >= 8 && textDigits.includes(expectedDigits), note: "Barcode digits" });
  }
  const warnings = checks.filter(check => !check.found).map(check => check.note + " was not confidently detected by OCR. Check the original photo manually.");
  return { text, checks, warnings };
}

export async function recognizePackPhoto(file: File, onProgress: (value: number) => void = () => undefined): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) throw new Error("Unsupported pack photo format.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Pack photo exceeds the 5 MB limit.");
  const moduleUrl = "https://esm.sh/tesseract.js@6.0.1";
  const tesseract: any = await import(/* @vite-ignore */ moduleUrl);
  const worker = await tesseract.createWorker("eng+hin", undefined, {
    logger: (message: any) => {
      if (message.status === "recognizing text") onProgress(Math.round((message.progress || 0) * 100));
    },
  });
  try {
    const result = await worker.recognize(file);
    return String(result.data.text || "").trim();
  } finally {
    await worker.terminate();
  }
}
