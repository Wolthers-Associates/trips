// Server only: the admin client it uses carries the `server-only` guard.
import { createAdminClient } from "@/lib/supabase/admin";
import type { DashboardItem, DashboardTrip } from "./dashboard-model";
import { toPlace } from "./load";

/* eslint-disable @typescript-eslint/no-explicit-any */

const PAGE = 1000; // PostgREST's row cap per request.

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;

// Reads every row, a page at a time, so a table past the row cap is never cut short.
export async function readAll(query: (from: number, to: number) => Page): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(`DASHBOARD_READ_FAILED ${JSON.stringify(error)}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

function byTrip(rows: any[]): Map<string, any[]> {
  const map = new Map<string, any[]>();
  for (const row of rows) {
    const list = map.get(row.trip_id);
    if (list) list.push(row);
    else map.set(row.trip_id, [row]);
  }
  return map;
}

/**
 * Every trip, or only those whose ids are in `only`, with what the main page shows.
 * Explicit columns only: no commercial data.
 */
export async function loadDashboard(only?: string[]): Promise<DashboardTrip[]> {
  if (only && only.length === 0) return [];
  const admin = createAdminClient();
  // Typed loosely: the query builder's generics are too deep to carry through a helper.
  const limit = (q: any, column: string): any => (only ? q.in(column, only) : q);
  const [trips, clients, people, items, comments] = await Promise.all([
    readAll((from, to) =>
      limit(admin.from("trips").select("id, access_code, title, start_date, end_date, stage, start_place"), "id").order("id").range(from, to),
    ),
    readAll((from, to) =>
      limit(admin.from("trip_clients").select("trip_id, company_id, companies(name, fantasy_name)"), "trip_id").order("trip_id").order("company_id").range(from, to),
    ),
    readAll((from, to) =>
      limit(
        admin.from("trip_people").select("id, trip_id, role, sort, guest_name, user_profiles(full_name), contacts(name)"),
        "trip_id",
      )
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      limit(
        admin
          .from("trip_plan_items")
          .select("id, trip_id, kind, day, town, lat, lng, distance_m, status, title, companies(name, fantasy_name)"),
        "trip_id",
      )
        .in("kind", ["visit", "drive", "overnight"])
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) => limit(admin.from("trip_comments").select("id, trip_id"), "trip_id").order("id").range(from, to)),
  ]);

  const clientsOf = byTrip(clients);
  const peopleOf = byTrip(people);
  const itemsOf = byTrip(items);
  const commentsOf = byTrip(comments);
  const personName = (p: any): string => p.user_profiles?.full_name ?? p.contacts?.name ?? p.guest_name ?? "Guest";

  return trips.map((t): DashboardTrip => {
    const tripPeople = [...(peopleOf.get(t.id) ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    return {
      key: t.access_code,
      title: t.title,
      startDate: t.start_date,
      endDate: t.end_date,
      stage: t.stage ?? "draft",
      startPlace: toPlace(t.start_place),
      clients: (clientsOf.get(t.id) ?? [])
        .map((c) => c.companies?.fantasy_name?.trim() || c.companies?.name || "")
        .filter(Boolean),
      staff: tripPeople.filter((p) => p.role === "staff").map(personName),
      guests: tripPeople.filter((p) => p.role === "traveller").map(personName),
      items: (itemsOf.get(t.id) ?? []).map(
        (i): DashboardItem => ({
          kind: i.kind,
          day: i.day,
          title: i.title ?? "",
          town: i.town ?? null,
          lat: typeof i.lat === "number" ? i.lat : null,
          lng: typeof i.lng === "number" ? i.lng : null,
          distanceM: i.distance_m ?? null,
          status: i.status ?? null,
          hosts: [i.companies?.fantasy_name?.trim(), i.companies?.name].filter((n, k, all): n is string => !!n && all.indexOf(n) === k),
        }),
      ),
      comments: commentsOf.get(t.id)?.length ?? 0,
    };
  });
}
