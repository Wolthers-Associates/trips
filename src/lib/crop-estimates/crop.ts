// Crop labels, copied from sys (wolthers-app src/lib/bi/estimates/crop.ts): "24/25" is the crop that starts in
// April 2024 (harvest 2024, shipped into 2025). Client-safe: no server imports.

const pad = (n: number) => String(n % 100).padStart(2, "0");

/** "24/25" to 2024. */
function cropStartYear(crop: string): number {
  return 2000 + Number(crop.slice(0, 2));
}

/** 2024 to "24/25". */
function cropOf(startYear: number): string {
  return `${pad(startYear)}/${pad(startYear + 1)}`;
}

/** The crop in the field today: it flips on 1 April (UTC). */
function currentCrop(today: Date): string {
  const y = today.getUTCFullYear();
  return cropOf(today.getUTCMonth() >= 3 ? y : y - 1);
}

export function nextCrop(crop: string): string {
  return cropOf(cropStartYear(crop) + 1);
}

/** The crop in the field on a YYYY-MM-DD date. */
export function cropOnIso(iso: string): string {
  return currentCrop(new Date(`${iso}T12:00:00Z`));
}
