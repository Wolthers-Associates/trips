import { createAdminClient } from "@/lib/supabase/admin";

export { makeTripKey } from "./key-format";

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

// Keys are letters, digits, dashes and underscores. Anything else (notably
// PostgREST's * wildcard) is rejected before it can reach an ilike.
const KEY_SHAPE = /^[A-Za-z0-9_-]{1,40}$/;

/** Route params may arrive encoded; a malformed one is simply not a key. */
export function decodeKeyParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return "";
  }
}

export async function resolveTripKey(
  key: string,
): Promise<{ tripId: string; canonicalKey: string; isAlias: boolean } | null> {
  if (!KEY_SHAPE.test(key)) return null;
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
