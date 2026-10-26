import { NextResponse } from "next/server";
import { buildStaticMapUrl } from "@/lib/email/static-map";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";

// The email's route image, fetched server-side so the Google key never
// appears in an email. Rendered from the public view of the trip.
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) return new NextResponse("Not found", { status: 404 });

  const trip = await loadTripView(resolved.tripId, { kind: "public" });
  const res = await fetch(buildStaticMapUrl(trip, process.env.GOOGLE_MAPS_SERVER_KEY ?? ""));
  if (!res.ok) return new NextResponse("Map unavailable", { status: 502 });

  return new NextResponse(await res.arrayBuffer(), {
    headers: { "Content-Type": res.headers.get("Content-Type") ?? "image/png", "Cache-Control": "public, max-age=86400" },
  });
}
