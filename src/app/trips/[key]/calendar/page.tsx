import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import CalendarPage from "@/components/calendar/CalendarPage";
import { TripMenuActions } from "@/components/calendar/TripControls";
import AppBar from "@/components/shell/AppBar";
import VisitorBar from "@/components/shell/VisitorBar";
import { clientAccess } from "@/lib/auth/client-access";
import { getViewer, type Viewer } from "@/lib/auth/viewer";
import { parseTheme, THEME_COOKIE, type ThemePref } from "@/lib/prefs";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import { tripTimeZone } from "@/lib/trips/time-zone";
import type { TripView } from "@/lib/trips/types";
import { suggestSuppliers, tripCountry } from "@/lib/suppliers/suggest";
import { tripWeather } from "@/lib/weather/trip-weather";

type Props = { params: Promise<{ key: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The main page's bar for anyone signed in (a client's name as on the main page);
// the logo and a theme switch for a visitor with the link. Staff find the trip's
// Rename key and Delete trip in its ☰ menu on a phone.
async function barFor(viewer: Viewer, theme: ThemePref, trip: Promise<TripView>): Promise<React.ReactNode> {
  if (viewer.kind === "staff") {
    const { key, title } = await trip;
    return <AppBar current="trips" name={viewer.name} theme={theme} pageLabel="This trip" pageActions={<TripMenuActions tripKey={key} title={title} />} />;
  }
  if (viewer.kind === "client") {
    const name = (await clientAccess(viewer.email))?.name ?? viewer.email;
    return <AppBar current="trips" name={name} email={viewer.email} audience="client" theme={theme} />;
  }
  return <VisitorBar theme={theme} />;
}

export default async function TripCalendarPage({ params }: Props) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) notFound();
  if (resolved.isAlias || resolved.canonicalKey !== decodeKeyParam(key)) redirect(`/trips/${resolved.canonicalKey}/calendar`);

  const viewer = await getViewer();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const loading = loadTripView(resolved.tripId, viewer);
  const [trip, bar] = await Promise.all([loading, barFor(viewer, theme, loading)]);
  const isStaff = viewer.kind === "staff";
  // Commercial data: only fetched, and only sent to the page, for staff.
  const visitCompanyIds = [...new Set(trip.items.filter((i) => i.kind === "visit" && i.companyId).map((i) => i.companyId as string))];
  const weatherPromise = tripWeather(trip);
  const [suggestions, weather] = await Promise.all([
    isStaff ? suggestSuppliers(trip.clients.map((c) => c.id), await tripCountry(visitCompanyIds)) : Promise.resolve([]),
    weatherPromise,
  ]);
  // Worked out here, not in the browser: tz-lookup carries the world's zone map.
  return <CalendarPage trip={trip} isStaff={isStaff} suggestions={suggestions} weather={weather} bar={bar} timeZone={tripTimeZone(trip)} />;
}
