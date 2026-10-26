import { createAdminClient } from "@/lib/supabase/admin";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// JOH-JUL27: the client's first three letters, the start month and year.
export function makeTripKey(clientName: string, startDate: string): string {
  const letters = clientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const prefix = (letters + "XXX").slice(0, 3);
  const [year, month] = startDate.split("-");
  return `${prefix}-${MONTHS[Number(month) - 1]}${year.slice(2)}`;
}

export async function nextFreeKey(base: string, taken: (key: string) => Promise<boolean>): Promise<string> {
  if (!(await taken(base))) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!(await taken(candidate))) return candidate;
  }
}

// ilike without wildcards: old keys contain underscores (CPH_NESP_BT_0825).
function exactPattern(key: string): string {
  return key.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function resolveTripKey(
  key: string,
): Promise<{ tripId: string; canonicalKey: string; isAlias: boolean } | null> {
  const admin = createAdminClient();
  const { data: trip } = await admin
    .from("trips")
    .select("id, access_code")
    .ilike("access_code", exactPattern(key))
    .limit(1)
    .maybeSingle();
  if (trip) return { tripId: trip.id, canonicalKey: trip.access_code, isAlias: false };

  const { data: alias } = await admin
    .from("trip_key_aliases")
    .select("trip_id")
    .eq("key", key.toUpperCase())
    .maybeSingle();
  if (!alias) return null;

  const { data: target } = await admin.from("trips").select("access_code").eq("id", alias.trip_id).maybeSingle();
  if (!target) return null;
  return { tripId: alias.trip_id, canonicalKey: target.access_code, isAlias: true };
}

export async function isKeyTaken(key: string): Promise<boolean> {
  return (await resolveTripKey(key)) !== null;
}
