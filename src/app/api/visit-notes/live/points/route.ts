import { NextResponse, type NextRequest } from "next/server";
import { BEFORE_LINES, MAX_POINT_LINES, MAX_SECTION, saidLines, stringList, SUGGESTED_POINTS } from "@/lib/notes/live";
import { refuseLive } from "@/lib/notes/live-access";
import { livePoints } from "@/lib/notes/live-points";

export const maxDuration = 60;

// What is worth noting in the last lines of live text, sorted under the note's sections. For anyone who may write a
// note there. Nothing is stored.
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const refusal = await refuseLive(body?.itemId);
    if (refusal) return refusal;
    const lines = saidLines(body?.lines, MAX_POINT_LINES);
    if (!lines.length) return NextResponse.json({ error: "Nothing was said" }, { status: 400 });

    const result = await livePoints({
      sections: stringList(body?.sections, 30, MAX_SECTION),
      before: saidLines(body?.before, BEFORE_LINES),
      lines,
      suggested: stringList(body?.suggested, SUGGESTED_POINTS, 280),
    });
    if (result.status === "failed") return NextResponse.json({ error: "No suggestions right now" }, { status: 502 });
    return NextResponse.json({ points: result.points });
  } catch (e) {
    console.error("Live suggestions route failed", e);
    return NextResponse.json({ error: "No suggestions right now" }, { status: 500 });
  }
}
