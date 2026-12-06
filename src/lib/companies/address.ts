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

/** The address as the dialog edits it: one string per field, "" when empty. */
export interface AddressForm {
  street: string;
  number: string;
  area: string;
  zip: string;
  town: string;
  state: string;
  country: string;
}

/** What saving did to the visit: moved to the address, moved to the town centre, or left where it was. */
export type AddressOutcome = "address" | "town" | "unchanged";

/** Longest each line may be, in characters after trimming. */
export const ADDRESS_LIMITS: Record<keyof AddressForm, number> = { street: 200, number: 20, area: 100, zip: 20, town: 100, state: 50, country: 60 };

interface AddressRow extends StreetFields {
  zip_code?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

/** A company row from sys in the dialog's shape. Street falls back to the old address column. */
export function addressFormOf(row: AddressRow): AddressForm {
  return {
    street: row.street?.trim() || row.address?.trim() || "",
    number: row.street_number ?? "",
    area: row.neighbourhood ?? "",
    zip: row.zip_code ?? "",
    town: row.city ?? "",
    state: row.state ?? "",
    country: row.country ?? "",
  };
}
