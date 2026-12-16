import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import CalendarPage from "@/components/calendar/CalendarPage";
import { TripMenuActions } from "@/components/calendar/TripControls";
import AppBar from "@/components/shell/AppBar";
import VisitorBar from "@/components/shell/VisitorBar";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import { todayIn, tripTimeZone } from "@/lib/trips/time-zone";
import { duringTrip, sampleOverseasTrip, sampleTrip, sampleWeather } from "../sample-trip";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ audience?: string; trip?: string; when?: string }> };

const SUGGESTIONS: SupplierSuggestion[] = [
  { companyId: "co-cooxupe", name: "Cooxupé", legalName: "Cooperativa Regional de Cafeicultores em Guaxupé Ltda", town: "Guaxupé", state: "MG", bags: 12400, contracts: 18, lastVisit: "2026-05-12" },
  { companyId: "co-carpec", name: "Carpec", legalName: "Carmo Coffees Ltda", town: "Carmo de Minas", state: "MG", bags: 3100, contracts: 6, lastVisit: null },
  { companyId: "co-minasul", name: "Minasul", legalName: "Cooperativa dos Cafeicultores da Zona de Varginha Ltda", town: "Varginha", state: "MG", bags: 8800, contracts: 11, lastVisit: "2025-10-02" },
  // Greyed: not selling to this client yet.
  { companyId: "co-daterra", name: "DaTerra", legalName: "DaTerra Atividades Rurais Ltda", town: "Patrocínio", state: "MG", bags: 0, contracts: 0, lastVisit: "2026-08-20", other: { bagsYear: 12800, visits: 3 } },
  { companyId: "co-expocaccer", name: "Expocaccer", legalName: "Cooperativa dos Cafeicultores do Cerrado Ltda", town: "Patrocínio", state: "MG", bags: 0, contracts: 0, lastVisit: null, other: { bagsYear: 6400, visits: 0 } },
];

// Development only: the calendar with sample data, so it can be checked without signing in or a database.
// `?audience=visitor` shows the link visitor's version; `?when=now` moves the trip so its second day is today. Anything that calls the server (dragging, saving,
// the hover card's numbers, "Hosted by" contacts) will fail here; the page is for looking only.
export default async function DevCalendarPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const [{ audience, trip: which, when }, jar] = await Promise.all([searchParams, cookies()]);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const base = which === "overseas" ? sampleOverseasTrip() : sampleTrip();
  const timeZone = tripTimeZone(base);
  const trip = when === "now" ? duringTrip(base, todayIn(timeZone)) : base;
  if (audience === "visitor") {
    return <CalendarPage trip={trip} isStaff={false} suggestions={[]} weather={sampleWeather(trip)} bar={<VisitorBar theme={theme} />} timeZone={timeZone} />;
  }
  return (
    <CalendarPage
      trip={trip}
      isStaff
      suggestions={SUGGESTIONS}
      weather={sampleWeather(trip)}
      timeZone={timeZone}
      bar={
        <AppBar current="trips" name="Daniel Wolthers" theme={theme} pageLabel="This trip" pageActions={<TripMenuActions tripKey={trip.key} title={trip.title} />} />
      }
    />
  );
}
