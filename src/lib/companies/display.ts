/** A company's display name: its trimmed fantasy name if not empty, else its legal name. */
export function companyDisplayName(name: string | null | undefined, fantasyName: string | null | undefined): string {
  const fantasy = fantasyName?.trim();
  return fantasy ? fantasy : (name ?? "");
}

/** Mirrors the SQL helper trip_country_key: lower-case, accents stripped, trimmed; blank is null; Brazil spellings merge. */
export function countryKey(country: string | null | undefined): string | null {
  if (country == null) return null;
  const k = country.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  if (k === "") return null;
  return k === "brasil" || k === "br" ? "brazil" : k;
}

/** "Santos, SP", "Santos", "SP", or null: the place that tells a company's branches apart. */
export function companyPlace(city: string | null | undefined, state: string | null | undefined): string | null {
  const parts = [city?.trim(), state?.trim()].filter((p): p is string => !!p);
  return parts.length ? parts.join(", ") : null;
}
