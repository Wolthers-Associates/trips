import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { isEditCall, runPlanEdit } from "@/lib/plan-edits/run";

// Saves one edit from a phone's outbox. A plain route, not a server action: an action that hangs on a weak signal
// blocks every one after it, and a page opened before a deployment can no longer call them.
export async function POST(request: NextRequest) {
  // Cookies sign this request in, so it has to come from our own pages (server actions check the same).
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return NextResponse.json({ error: "Not from here" }, { status: 403 });
  try {
    if ((await getViewer()).kind !== "staff") return NextResponse.json({ error: "Sign in to save" }, { status: 401 });
    const body: unknown = await request.json().catch(() => null);
    if (!isEditCall(body)) return NextResponse.json({ error: "Unknown edit" }, { status: 400 });
    return NextResponse.json(await runPlanEdit(body));
  } catch (error) {
    console.error("Plan edit failed", error);
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }
}
