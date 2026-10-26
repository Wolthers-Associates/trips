import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";

// Wolthers staff (internal sys profiles) plus the contacts of the given companies.
export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const companyIds = (request.nextUrl.searchParams.get("companyIds") ?? "").split(",").filter(Boolean);
  const admin = createAdminClient();

  const [staffRes, contactsRes] = await Promise.all([
    admin.from("user_profiles").select("id, full_name, email").eq("user_type", "internal").eq("is_active", true).order("full_name"),
    companyIds.length
      ? admin.from("contacts").select("id, name, email, company_id").in("company_id", companyIds).order("name")
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    staff: (staffRes.data ?? []).map((p: any) => ({ id: p.id, name: p.full_name ?? p.email, email: p.email })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contacts: (contactsRes.data ?? []).map((c: any) => ({ id: c.id, name: c.name, email: c.email, companyId: c.company_id })),
  });
}
