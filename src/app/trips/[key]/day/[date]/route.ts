import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { buildDayIcs } from "@/lib/trips/ics";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string; date: string }> }) {
  const { key, date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return new NextResponse("Bad date", { status: 400 });
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) return new NextResponse("Not found", { status: 404 });

  const trip = await loadTripView(resolved.tripId, await getViewer());
  return new NextResponse(buildDayIcs(trip, date), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${trip.key}-${date}.ics"`,
    },
  });
}
