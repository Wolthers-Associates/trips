import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import CalendarPage from "@/components/calendar/CalendarPage";
import AppBar from "@/components/shell/AppBar";
import VisitorBar from "@/components/shell/VisitorBar";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import { item, johJohTrip } from "@/test/trip-fixture";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ audience?: string }> };

// Development only: the calendar with sample data, so it can be checked without signing in or a database.
// `?audience=visitor` shows the link visitor's version. Anything that calls the server (dragging, saving,
// the hover card's numbers, "Hosted by" contacts) will fail here; the page is for looking only.
function sampleTrip() {
  const base = johJohTrip({ stage: "sent", changedSinceSent: true });
  const items = [
    ...base.items.map((i) =>
      i.title === "Cooxupé" ? { ...i, companyId: "co-cooxupe", hostContactId: "h1", hostName: "João Silva", hostRole: "Quality" } : i,
    ),
    item({ day: "2027-07-08", kind: "visit", startMin: 540, endMin: 630, title: "Minasul", status: "declined",
      place: { label: "Minasul", lat: -21.55, lng: -45.43, town: "Varginha" }, sort: 0 }),
    item({ day: "2027-07-08", kind: "visit", startMin: 840, endMin: 960, title: "Carpec", status: "confirmed",
      place: { label: "Carpec", lat: -22.12, lng: -45.13, town: "Carmo de Minas" }, sort: 1 }),
  ].map((i, n) => ({ ...i, id: `dev-item-${n}` }));
  return { ...base, items };
}

const SUGGESTIONS: SupplierSuggestion[] = [
  { companyId: "co-cooxupe", name: "Cooxupé", legalName: "Cooperativa Regional de Cafeicultores em Guaxupé Ltda", town: "Guaxupé", bags: 12400, contracts: 18, lastVisit: "2026-05-12" },
  { companyId: "co-carpec", name: "Carpec", legalName: "Carmo Coffees Ltda", town: "Carmo de Minas", bags: 3100, contracts: 6, lastVisit: null },
  { companyId: "co-minasul", name: "Minasul", legalName: "Cooperativa dos Cafeicultores da Zona de Varginha Ltda", town: "Varginha", bags: 8800, contracts: 11, lastVisit: "2025-10-02" },
];

export default async function DevCalendarPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const [{ audience }, jar] = await Promise.all([searchParams, cookies()]);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const trip = sampleTrip();
  if (audience === "visitor") {
    return <CalendarPage trip={trip} isStaff={false} suggestions={[]} bar={<VisitorBar theme={theme} />} />;
  }
  return <CalendarPage trip={trip} isStaff suggestions={SUGGESTIONS} bar={<AppBar current="trips" name="Daniel Wolthers" theme={theme} />} />;
}
