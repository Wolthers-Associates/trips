import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { searchCompanies } from "@/lib/companies/search";

export async function GET(request: NextRequest) {
  if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Staff only" }, { status: 403 });
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const roleParam = request.nextUrl.searchParams.get("role");
  const role = roleParam === "buyer" || roleParam === "host" ? roleParam : "any";
  return NextResponse.json({ companies: await searchCompanies(q, role) });
}
