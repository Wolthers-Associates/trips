import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";

// A company's sites (farm, mill, office) with coordinates, for choosing where a visit happens.
export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const companyId = request.nextUrl.searchParams.get("companyId");
  if (!companyId) return NextResponse.json({ locations: [] });
  const { data } = await createAdminClient()
    .from("company_locations")
    .select("id, name, city, latitude, longitude, is_headquarters")
    .eq("company_id", companyId)
    .order("name");
  return NextResponse.json({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    locations: (data ?? []).filter((l: any) => l.latitude != null && l.longitude != null).map((l: any) => ({ id: l.id, name: l.name, city: l.city })),
  });
}
