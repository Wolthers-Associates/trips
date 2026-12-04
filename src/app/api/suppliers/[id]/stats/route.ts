import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { loadSupplierStats } from "@/lib/suppliers/stats";
import { createAdminClient } from "@/lib/supabase/admin";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";

// Sales numbers for one supplier on one trip, fetched on hover. Staff only:
// they are never part of the page's data. Client ids come from the trip, not the query.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });

  const { id } = await params;
  const trip = await resolveTripKey(decodeKeyParam(request.nextUrl.searchParams.get("trip") ?? ""));
  if (!trip) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await createAdminClient().from("trip_clients").select("company_id").eq("trip_id", trip.tripId);
  if (error) throw new Error(`Trip clients failed: ${error.message}`);
  const clientIds = (data ?? []).map((r: { company_id: string }) => r.company_id);

  const stats = await loadSupplierStats(id, clientIds);
  if (!stats) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ stats });
}
