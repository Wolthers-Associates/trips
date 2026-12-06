// sys keeps a company's address as street, number and area (plus city, state, country).
// The old one-line `companies.address` column is often empty, so it is only a fallback.
export const STREET_COLUMNS = "street, street_number, neighbourhood";

interface StreetFields {
  street?: string | null;
  street_number?: string | null;
  neighbourhood?: string | null;
  address?: string | null;
}

// "S/N", "SN", "s.n." and the like mean "no number".
const NO_NUMBER = /^s\.?\s*\/?\s*n\.?$/i;

/** The street line of a company's address: "street, number, area", or the old address column; null if empty. */
export function streetLine(row: StreetFields): string | null {
  const street = row.street?.trim();
  if (street) {
    const number = row.street_number?.trim();
    const area = row.neighbourhood?.trim();
    return [street, number && !NO_NUMBER.test(number) ? number : null, area || null].filter(Boolean).join(", ");
  }
  return row.address?.trim() || null;
}
