// Pure: a visit's programme, the suggested times inside it. Shared by the calendar, the itinerary, the email and
// the actions. Stored as minutes after the visit starts, so moving the visit moves its programme.

/** One part of a visit: `at` minutes after it starts. */
export type ProgrammePart = { at: number; label: string; person: string | null };
/** A part on the clock: it runs until the next part starts, the last one until the visit ends. */
export type ProgrammeRow = { startMin: number; endMin: number; label: string; person: string | null };

export const PROGRAMME_LIMITS = { rows: 12, label: 80, person: 80 } as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
/** What the column holds, read forgivingly: anything malformed is left out. */
export function parseProgramme(json: unknown): ProgrammePart[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((p: any) => p && Number.isInteger(p.at) && p.at >= 0 && p.at < 1440 && typeof p.label === "string" && p.label.trim())
    .map((p: any) => ({ at: p.at, label: p.label.trim(), person: typeof p.person === "string" && p.person.trim() ? p.person.trim() : null }))
    .sort((a, b) => a.at - b.at);
}

/** The parts on the clock, in order. Parts that start once the visit is over are left out. */
export function programmeRows(parts: ProgrammePart[] | undefined, startMin: number | null, endMin: number | null): ProgrammeRow[] {
  if (!parts?.length || startMin == null || endMin == null) return [];
  const on = [...parts].sort((a, b) => a.at - b.at).filter((p) => startMin + p.at < endMin);
  return on.map((p, i) => ({
    startMin: startMin + p.at,
    endMin: i + 1 < on.length ? startMin + on[i + 1].at : endMin,
    label: p.label,
    person: p.person,
  }));
}

/** Lunch is part of the visit: the day needs no lunch of its own. */
export function includesLunch(parts: ProgrammePart[] | undefined): boolean {
  return !!parts?.some((p) => /^(lunch|almo[cç]o)\b/i.test(p.label.trim()));
}
