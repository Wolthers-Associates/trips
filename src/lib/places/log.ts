// One log line saying why a Google Places call failed. Never includes the key, headers or URL.
export async function logPlacesFailure(what: string, failure: Response | unknown): Promise<void> {
  let reason: string;
  if (failure instanceof Response || (failure && typeof failure === "object" && "status" in failure && "ok" in failure)) {
    const res = failure as Response;
    let status = "";
    let message = "";
    try {
      const body = await res.json();
      status = body?.error?.status ?? "";
      message = body?.error?.message ?? "";
    } catch {
      // body wasn't JSON; the HTTP status alone will do
    }
    reason = [`HTTP ${res.status}`, status, message].filter(Boolean).join(" ");
  } else {
    reason = failure instanceof Error ? failure.message : String(failure);
  }
  console.error(`${what} failed: ${reason}`);
}
