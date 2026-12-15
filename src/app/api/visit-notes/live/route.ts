import { NextResponse, type NextRequest } from "next/server";
import { refuseLive } from "@/lib/notes/live-access";
import { liveKey } from "@/lib/notes/live-key";

// A key for one stream of live text while recording (lib/notes/live-stream.ts): the browser sends the sound to Soniox
// itself, and Soniox's own key stays here. `after` is why the last stream ended, so the log has it. Nothing is stored.
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { itemId?: unknown; after?: unknown } | null;
    const refusal = await refuseLive(body?.itemId);
    if (refusal) return refusal;
    if (typeof body?.after === "string" && body.after) console.error("Live text: the last stream ended with", JSON.stringify(body.after.slice(0, 300)));

    const got = await liveKey();
    if (got.status === "ok") return NextResponse.json({ key: got.key }, { headers: { "Cache-Control": "no-store" } });
    if (got.status === "failed") return NextResponse.json({ error: "Live text isn't available right now" }, { status: 502 });
    return NextResponse.json({ error: "Live text isn't set up", code: got.status }, { status: 503 });
  } catch (e) {
    console.error("Live text route failed", e);
    return NextResponse.json({ error: "Live text isn't available right now" }, { status: 500 });
  }
}
