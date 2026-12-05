import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { searchCompanies } from "@/lib/companies/search";
import { groupHits } from "@/lib/companies/same-company";

export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const params = request.nextUrl.searchParams;
  const q = params.get("q") ?? "";
  const roleParam = params.get("role");
  const role = roleParam === "buyer" || roleParam === "host" ? roleParam : "any";
  const companies = params.get("grouped") === "1" ? await searchCompanies(q, role, 50) : await searchCompanies(q, role);
  return NextResponse.json({ companies, groups: groupHits(companies) });
}
