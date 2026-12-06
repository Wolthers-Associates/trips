import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { companyDisplayName } from "@/lib/companies/display";
import { STREET_COLUMNS, addressFormOf } from "@/lib/companies/address";

// A company's address as sys keeps it, in the shape of the "Add/Edit address" dialog.
export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const companyId = request.nextUrl.searchParams.get("companyId");
  if (!companyId) return NextResponse.json({ error: "companyId is required" }, { status: 400 });

  const { data, error } = await createAdminClient()
    .from("companies")
    .select(`name, fantasy_name, ${STREET_COLUMNS}, zip_code, city, state, country, address`)
    .eq("id", companyId)
    .maybeSingle();
  if (error) {
    console.error("Company address failed", error);
    return NextResponse.json({ error: "Could not load the address" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ name: companyDisplayName(data.name, data.fantasy_name), address: addressFormOf(data) });
}
