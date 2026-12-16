import { NextResponse } from "next/server";
import { buildTripFeed } from "@/lib/trips/feed";
import { tripPageUrl } from "@/lib/trips/feed-links";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";

// The calendar people subscribe to. Calendar apps fetch it signed out, so it is always the public view: what
// anyone with the trip's link sees. An old key answers too (no redirect), so a renamed trip keeps its subscribers.
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) return new NextResponse("Not found", { status: 404 });

  let feed: string;
  try {
    const trip = await loadTripView(resolved.tripId, { kind: "public" }, { strict: true });
    feed = buildTripFeed(trip, tripPageUrl(trip.key));
  } catch (error) {
    // Never an empty calendar: that would wipe the trip from every subscriber's phone. On an error they keep what they have.
    console.error("Trip calendar did not load", error);
    return new NextResponse("Try again later", { status: 503, headers: { "Retry-After": "600" } });
  }
  return new NextResponse(feed, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${resolved.canonicalKey}.ics"`,
      "Cache-Control": "no-cache",
      "X-Robots-Tag": "noindex",
    },
  });
}
