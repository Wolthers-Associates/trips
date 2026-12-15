import "server-only";

const KEY_URL = "https://api.soniox.com/v1/auth/temporary-api-key";
const TIMEOUT_MS = 8_000;
/** Long enough to open the connection with; a stream already open goes on past it. */
const EXPIRES_S = 60;
/** The longest stream Soniox allows, and the most a note can hold. */
const MAX_STREAM_S = 18_000;

export type LiveKey = { status: "ok"; key: string } | { status: "unset" | "credit" | "failed" };

/** A Soniox key for one stream, safe to give to a browser. Never throws: the server's log says what went wrong. */
export async function liveKey(): Promise<LiveKey> {
  const apiKey = process.env.SONIOX_API_KEY;
  if (!apiKey) {
    console.error("Live text: SONIOX_API_KEY is not set");
    return { status: "unset" };
  }
  try {
    const res = await fetch(KEY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        usage_type: "transcribe_websocket",
        expires_in_seconds: EXPIRES_S,
        single_use: true,
        max_session_duration_seconds: MAX_STREAM_S,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("Live text: Soniox gave no key:", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return { status: res.status === 401 || res.status === 403 ? "unset" : res.status === 402 ? "credit" : "failed" };
    }
    const body = (await res.json()) as { api_key?: unknown };
    if (typeof body.api_key !== "string" || !body.api_key) {
      console.error("Live text: Soniox's answer has no key in it");
      return { status: "failed" };
    }
    return { status: "ok", key: body.api_key };
  } catch (e) {
    console.error("Live text: Soniox didn't answer:", e instanceof Error ? e.message : "unknown error");
    return { status: "failed" };
  }
}
