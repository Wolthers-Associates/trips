// Client-safe: no server imports here.
export type AudioBase = "audio/mp4" | "audio/webm" | "audio/ogg";

/** What the recorder tries, best first. */
export const RECORDER_TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"] as const;

export const MAX_PARTS = 60;
export const PART_MS = 300_000;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_TRANSCRIBE_BYTES = 14 * 1024 * 1024;

/** The first recorder type the browser supports (`MediaRecorder.isTypeSupported`), or null. */
export function pickRecorderType(isSupported: (type: string) => boolean): string | null {
  return RECORDER_TYPES.find((t) => isSupported(t)) ?? null;
}

/** The stored base type of a recorder's mime type: parameters dropped, m4a counted as mp4. Null for anything else. */
export function baseAudioType(mime: string): AudioBase | null {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (base === "audio/mp4" || base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/webm" || base === "audio/ogg") return base;
  return null;
}

export function audioExtension(base: AudioBase): "m4a" | "webm" | "ogg" {
  return base === "audio/mp4" ? "m4a" : base === "audio/webm" ? "webm" : "ogg";
}

/** The type Gemini wants for a stored part. */
export function geminiAudioType(base: AudioBase): "audio/m4a" | "audio/webm" | "audio/ogg" {
  return base === "audio/mp4" ? "audio/m4a" : base;
}
