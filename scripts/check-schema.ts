// Verifies the trip planner migration is applied: every new table answers a
// zero-row select and both RPCs run. Exits non-zero if anything is missing.
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const TABLES = [
  "trip_key_aliases",
  "trip_clients",
  "trip_people",
  "trip_groups",
  "trip_plan_items",
  "trip_comments",
  "route_leg_cache",
];

async function main() {
  let missing = 0;
  const report = (name: string, error: { message: string } | null) => {
    if (error) missing++;
    console.log(error ? `MISSING ${name} (${error.message})` : `OK ${name}`);
  };

  for (const table of TABLES) {
    const { error } = await supabase.from(table).select("*").limit(0);
    report(table, error);
  }

  const { error: tripCols } = await supabase
    .from("trips")
    .select("stage, start_place, end_place, planned_by, plan_updated_at, last_sent_at")
    .limit(0);
  report("trips new columns", tripCols);

  const { error: suggestErr } = await supabase.rpc("trip_supplier_suggestions", { p_client_ids: [] });
  report("rpc trip_supplier_suggestions", suggestErr);

  const { error: searchErr } = await supabase.rpc("trip_search_companies", { p_query: "zz", p_role: "any", p_limit: 1 });
  report("rpc trip_search_companies", searchErr);

  process.exit(missing ? 1 : 0);
}

main();
