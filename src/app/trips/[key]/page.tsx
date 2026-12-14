import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import CommentsSection from "@/components/itinerary/CommentsSection";
import ItineraryPage from "@/components/itinerary/ItineraryPage";
import { getViewer } from "@/lib/auth/viewer";
import { canWriteMeetings, canWriteOnTrip, readerFor, type NoteReader } from "@/lib/notes/access";
import { draftOwnerOf } from "@/lib/notes/draft-owner";
import { meetingNotesFor, notesForItems } from "@/lib/notes/load";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import { listComments } from "@/lib/trips/comments";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import type { TripView } from "@/lib/trips/types";
import { tripWeather } from "@/lib/weather/trip-weather";

type Props = { params: Promise<{ key: string }> };

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Notes on the trip's company visits, for staff and for clients on this trip. Null (no Notes section) for
// link-only visitors and for a signed-in client on other trips (here they are link-only visitors too), and
// whenever the notes can't be read: a notes failure must never take the itinerary down.
async function visitNotes(reader: NoteReader | null, trip: TripView, tripId: string) {
  if (!reader || !canWriteOnTrip(reader, tripId)) return null;
  try {
    const visits = trip.items.filter((i) => i.kind === "visit" && i.companyId).map((i) => i.id);
    return { notes: await notesForItems(visits, reader), noteWriter: true, draftOwner: draftOwnerOf(reader) };
  } catch (error) {
    console.error("Trip page: notes did not load", error);
    return null;
  }
}

// The trip's meeting notes (in the car, over dinner, between visits), for the same readers. Loaded apart, so
// a failure here keeps the visit notes: the day cards then have no Meetings part.
async function meetingNotes(reader: NoteReader | null, tripId: string) {
  if (!reader || !canWriteOnTrip(reader, tripId)) return undefined;
  try {
    return { tripId, notes: await meetingNotesFor(tripId, reader), writer: canWriteMeetings(reader) };
  } catch (error) {
    console.error("Trip page: meeting notes did not load", error);
    return undefined;
  }
}

// The main view: anyone with the link sees it. Staff-only fields are
// stripped by loadTripView before anything reaches the page.
export default async function TripItineraryPage({ params }: Props) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) notFound();
  if (resolved.isAlias || resolved.canonicalKey !== decodeKeyParam(key)) redirect(`/trips/${resolved.canonicalKey}`);

  const viewer = await getViewer();
  // Who may read notes, and a client's name. Null for link-only visitors and for a client on no trip.
  const reader = readerFor(viewer).catch((error) => {
    console.error("Trip page: could not tell who is reading", error);
    return null;
  });
  const [trip, comments, noteReader] = await Promise.all([loadTripView(resolved.tripId, viewer), listComments(resolved.tripId), reader]);
  const [weather, notes, meetings] = await Promise.all([
    tripWeather(trip),
    visitNotes(noteReader, trip, resolved.tripId),
    meetingNotes(noteReader, resolved.tripId),
  ]);
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const account =
    viewer.kind === "staff"
      ? { name: viewer.name, audience: "staff" as const }
      : viewer.kind === "client"
        ? { name: noteReader?.kind === "client" ? noteReader.name : viewer.email, audience: "client" as const, email: viewer.email }
        : null;
  return (
    <ItineraryPage
      trip={trip}
      isStaff={viewer.kind === "staff"}
      account={account}
      theme={theme}
      weather={weather}
      notes={notes?.notes}
      noteWriter={notes?.noteWriter}
      draftOwner={notes?.draftOwner}
      meetings={meetings}
    >
      <CommentsSection tripKey={trip.key} comments={comments} staffName={viewer.kind === "staff" ? viewer.name : null} />
    </ItineraryPage>
  );
}
