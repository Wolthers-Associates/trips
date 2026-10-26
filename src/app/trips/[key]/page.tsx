import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ItineraryPage from "@/components/itinerary/ItineraryPage";
import { getViewer } from "@/lib/auth/viewer";
import { resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";

type Props = { params: Promise<{ key: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The main view: anyone with the link sees it. Staff-only fields are
// stripped by loadTripView before anything reaches the page.
export default async function TripItineraryPage({ params }: Props) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeURIComponent(key));
  if (!resolved) notFound();
  if (resolved.isAlias || resolved.canonicalKey !== decodeURIComponent(key)) redirect(`/trips/${resolved.canonicalKey}`);

  const viewer = await getViewer();
  const trip = await loadTripView(resolved.tripId, viewer);
  return <ItineraryPage trip={trip} isStaff={viewer.kind === "staff"} />;
}
