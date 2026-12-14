import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import CommentsSection from "@/components/itinerary/CommentsSection";
import ItineraryPage from "@/components/itinerary/ItineraryPage";
import { parseTheme, THEME_COOKIE } from "@/lib/prefs";
import type { TripComment } from "@/lib/trips/comments";
import { tripTimeZone, todayIn } from "@/lib/trips/time-zone";
import { duringTrip, sampleTrip, sampleWeather } from "../sample-trip";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ audience?: string; when?: string }> };

const SAMPLE_COMMENTS: TripComment[] = [
  { name: "Maria Souza", body: "Great plan, the Cooxupé visit was the highlight. Thank you!", rating: 5, createdAt: "2026-12-03T14:20:00.000Z", isStaff: false },
  { name: "Daniel Wolthers", body: "Glad you liked it. We will confirm Carpec by Friday.", rating: null, createdAt: "2026-12-03T16:05:00.000Z", isStaff: true },
];

// A made-up trip id, for the day cards' meeting notes (kept on this browser under it; saving fails here).
const DEV_TRIP_ID = "0d9c8b7a-6f5e-4d3c-9b2a-1f0e9d8c7b6a";

// Development only: the trip page with sample data, so it can be checked without signing in or a trip.
// By default the trip is moved so its second day is today; `?when=planned` keeps the July 2027 dates;
// `?audience=visitor` shows a guest's version. Posting a comment calls the server and will fail here;
// the page is for looking only.
export default async function DevTripPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const { audience, when } = await searchParams;
  const base = sampleTrip();
  const trip = when === "planned" ? base : duringTrip(base, todayIn(tripTimeZone(base)));
  const isStaff = audience !== "visitor" && audience !== "client";
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const account =
    audience === "visitor"
      ? null
      : audience === "client"
        ? { name: "Thomas Johansson", audience: "client" as const, email: "thomas@johjoh.com" }
        : { name: "Daniel Wolthers", audience: "staff" as const };
  return (
    <ItineraryPage
      trip={trip}
      isStaff={isStaff}
      account={account}
      theme={theme}
      weather={sampleWeather(trip)}
      // Staff see the Notes and Meetings parts, empty, to look at; guests and clients see the page as before.
      {...(isStaff ? { notes: {}, noteWriter: true, draftOwner: "dev-owner", meetings: { tripId: DEV_TRIP_ID, notes: {}, writer: true } } : {})}
    >
      <CommentsSection tripKey={trip.key} comments={SAMPLE_COMMENTS} staffName={isStaff ? "Daniel Wolthers" : null} />
    </ItineraryPage>
  );
}
