import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/viewer";
import { overviewPdf, pdfFileName } from "@/lib/email/send";
import { decodeKeyParam, resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";

// Staff only: the PDF the overview email attaches, with the opening typed in the dialog (?intro=), to check
// before sending. Built from the public view of the trip, like the email, so internal notes can't leak.
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    await requireStaff();
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
  const { key } = await params;
  const resolved = await resolveTripKey(decodeKeyParam(key));
  if (!resolved) return new NextResponse("Not found", { status: 404 });

  const trip = await loadTripView(resolved.tripId, { kind: "public" });
  const intro = new URL(request.url).searchParams.get("intro")?.slice(0, 2000) ?? "";
  const pdf = await overviewPdf(trip, intro);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(pdfFileName(trip))}`,
      "Cache-Control": "private, no-store",
    },
  });
}
