// Per-browser display choices, kept in cookies so the server renders the
// right theme and view on the first paint. Not synced across devices.
export const THEME_COOKIE = "trips_theme";
export const VIEW_COOKIE = "trips_view";

/** "auto" follows the device's setting; it's what an absent cookie means. */
export type ThemePref = "light" | "dark" | "auto";
export type ViewPref = "cards" | "table";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

export function parseTheme(value: string | undefined): ThemePref {
  return value === "light" || value === "dark" ? value : "auto";
}

export function parseView(value: string | undefined): ViewPref {
  return value === "table" ? "table" : "cards";
}

/** A `document.cookie` string that remembers `value` for a year, or forgets the choice when `value` is null. */
export function prefCookie(name: string, value: string | null): string {
  return `${name}=${value ?? ""}; Path=/; Max-Age=${value === null ? 0 : ONE_YEAR_S}; SameSite=Lax`;
}
