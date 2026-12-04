import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import CalendarPage from "@/components/calendar/CalendarPage";
import { getViewer } from "@/lib/auth/viewer";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import { suggestSuppliers, tripCountry } from "@/lib/suppliers/suggest";

type Props = { params: Promise<{ key: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function TripCalendarPage({ params }: Props) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) notFound();
  if (resolved.isAlias || resolved.canonicalKey !== decodeKeyParam(key)) redirect(`/trips/${resolved.canonicalKey}/calendar`);

  const viewer = await getViewer();
  const trip = await loadTripView(resolved.tripId, viewer);
  const isStaff = viewer.kind === "staff";
  // Commercial data: only fetched, and only sent to the page, for staff.
  const visitCompanyIds = [...new Set(trip.items.filter((i) => i.kind === "visit" && i.companyId).map((i) => i.companyId as string))];
  const suggestions = isStaff ? await suggestSuppliers(trip.clients.map((c) => c.id), await tripCountry(visitCompanyIds)) : [];
  return <CalendarPage trip={trip} isStaff={isStaff} suggestions={suggestions} />;
}
