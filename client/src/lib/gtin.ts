export function isValidGtin(value: string): boolean {
  const normalized = value.trim().replace(/[ -]/g, "");
  if (!/^\d+$/.test(normalized) || ![8, 12, 13, 14].includes(normalized.length)) return false;
  let sum = 0, weight = 3;
  for (let index = normalized.length - 2; index >= 0; index -= 1) {
    sum += Number(normalized[index]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10 === Number(normalized[normalized.length - 1]);
}
