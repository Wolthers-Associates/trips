// The app bar's sections. sys owns companies and fleet; trips links to sys
// where a page exists and greys out what isn't built yet.
export type MenuId = "trips" | "fleet" | "companies" | "files";

export const MENU: { id: MenuId; label: string; href: string | null }[] = [
  { id: "trips", label: "Trips", href: "/" },
  { id: "fleet", label: "Fleet", href: null },
  { id: "companies", label: "Companies", href: "https://sys.wolthers.com/companies" },
  // Trip documents and what exporters share in meetings: a trips feature still to build.
  { id: "files", label: "Files", href: null },
];

export type Audience = "staff" | "client";

/** A client's menu is Trips only: fleet, companies and files are staff tools. */
export function menuFor(audience: Audience) {
  return audience === "client" ? MENU.filter((m) => m.id === "trips") : MENU;
}

export const PROFILE_URL = "https://sys.wolthers.com/settings";
export const SYS_COMPANIES_URL = "https://sys.wolthers.com/companies";
