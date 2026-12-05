import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { companyDisplayName } from "@/lib/companies/display";
import { sameCompanyOffices } from "@/lib/companies/offices";

// The active contacts of every office of a company, for choosing who hosts a visit. Never email or phone.
// The visited office's people come first; the other offices follow, sorted by heading. Another office's
// heading is its town, plus its own name when that differs from the visited office's, so a wrong match shows.
const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const companyId = request.nextUrl.searchParams.get("companyId");
  if (!companyId) return NextResponse.json({ groups: [] });

  try {
    const offices = await sameCompanyOffices(companyId);
    if (!offices.length) return NextResponse.json({ groups: [] });

    const { data, error } = await createAdminClient()
      .from("contacts")
      .select("id, name, role, company_id")
      .in("company_id", offices.map((o) => o.id))
      .eq("is_active", true);
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as { id: string; name: string; role: string | null; company_id: string }[];
    const visitedName = plain(companyDisplayName(offices[0].name, offices[0].fantasyName));

    const groups = offices
      .map((o, i) => {
        const display = companyDisplayName(o.name, o.fantasyName);
        const town = o.city?.trim();
        const label = i === 0 || !town ? display : plain(display) === visitedName ? town : `${town} · ${display}`;
        const contacts = rows
          .filter((c) => c.company_id === o.id)
          .map((c) => ({ id: c.id, name: c.name, role: c.role ?? null }))
          .sort((a, b) => a.name.localeCompare(b.name, "pt"));
        return { companyId: o.id, label, visited: i === 0, contacts };
      })
      .filter((g) => g.contacts.length > 0);

    const [visited, others] = [groups.filter((g) => g.visited), groups.filter((g) => !g.visited)];
    others.sort((a, b) => a.label.localeCompare(b.label, "pt"));
    return NextResponse.json({ groups: [...visited, ...others] });
  } catch (e) {
    console.error("Company contacts failed", e);
    return NextResponse.json({ error: "Could not load contacts" }, { status: 500 });
  }
}
