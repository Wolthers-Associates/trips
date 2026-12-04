import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";

// A company's active contacts, for choosing who hosts a visit. Never email or phone.
export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const companyId = request.nextUrl.searchParams.get("companyId");
  if (!companyId) return NextResponse.json({ contacts: [] });
  const { data } = await createAdminClient()
    .from("contacts")
    .select("id, name, role")
    .eq("company_id", companyId)
    .eq("is_active", true)
    .order("name");
  return NextResponse.json({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contacts: (data ?? [])
      .map((c: any) => ({ id: c.id, name: c.name, role: c.role ?? null }))
      .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)),
  });
}
