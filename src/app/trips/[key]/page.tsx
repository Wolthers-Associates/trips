import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import CommentsSection from "@/components/itinerary/CommentsSection";
import ItineraryPage from "@/components/itinerary/ItineraryPage";
import { clientAccess } from "@/lib/auth/client-access";
import { getViewer } from "@/lib/auth/viewer";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import { listComments } from "@/lib/trips/comments";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import { tripWeather } from "@/lib/weather/trip-weather";

type Props = { params: Promise<{ key: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The main view: anyone with the link sees it. Staff-only fields are
// stripped by loadTripView before anything reaches the page.
export default async function TripItineraryPage({ params }: Props) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) notFound();
  if (resolved.isAlias || resolved.canonicalKey !== decodeKeyParam(key)) redirect(`/trips/${resolved.canonicalKey}`);

  const viewer = await getViewer();
  const [trip, comments] = await Promise.all([loadTripView(resolved.tripId, viewer), listComments(resolved.tripId)]);
  const weatherPromise = tripWeather(trip);
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const account =
    viewer.kind === "staff"
      ? { name: viewer.name, audience: "staff" as const }
      : viewer.kind === "client"
        ? { name: (await clientAccess(viewer.email))?.name ?? viewer.email, audience: "client" as const, email: viewer.email }
        : null;
  const weather = await weatherPromise;
  return (
    <ItineraryPage trip={trip} isStaff={viewer.kind === "staff"} account={account} theme={theme} weather={weather}>
      <CommentsSection tripKey={trip.key} comments={comments} staffName={viewer.kind === "staff" ? viewer.name : null} />
    </ItineraryPage>
  );
}
