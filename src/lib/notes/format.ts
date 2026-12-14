// Client-safe. How a note's time and the writer's questions (delete, close a refused note) read.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "8 Jul 2027, 06:30" on the trip's clock, so the server and the browser print the same. */
export function formatNoteTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = (zone: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    );
  let p: Record<string, string>;
  try {
    p = parts(timeZone);
  } catch {
    p = parts("America/Sao_Paulo");
  }
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`;
}

/** Delete's question, naming what goes with the note. */
export function deletePrompt(photos: boolean, recordings: boolean): string {
  if (photos && recordings) return "Delete this note, its photos and recordings?";
  if (recordings) return "Delete this note and its recordings?";
  if (photos) return "Delete this note and its photos?";
  return "Delete this note?";
}

/**
 * Close's question for a note the server refuses for good (signed out, the visit gone from the plan): the refusal's
 * own reason, and that the device keeps the note.
 */
export function closeRefusedPrompt(reason: string): string {
  return `${reason} Your note is kept on this device. Close it anyway?`;
}
