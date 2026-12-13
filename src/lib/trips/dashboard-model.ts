// What the main page shows for each trip, worked out from the loaded rows.
// Pure and client-safe: the page builds the cards on the server and the
// browser searches and sorts them.
import { isWalk } from "./describe";
import { formatDateRange, tripDays } from "./format";
import { todayIn, tripTimeZone } from "./time-zone";
import type { Place, TripStage, VisitStatus } from "./types";

export interface DashboardItem {
  kind: "visit" | "drive" | "overnight";
  day: string;
  title: string;
  town: string | null;
  lat: number | null;
  lng: number | null;
  distanceM: number | null;
  status: VisitStatus | null;
  /** The visited company's trade and legal names (visit titles hold the legal name); empty for other items. */
  hosts: string[];
}

export interface DashboardTrip {
  key: string;
  title: string;
  startDate: string;
  endDate: string;
  stage: TripStage;
  startPlace: Place | null;
  /** Display names, already `fantasy_name ?? name`. */
  clients: string[];
  staff: string[];
  guests: string[];
  items: DashboardItem[];
  comments: number;
}

export type When = { phase: "ongoing" | "upcoming" | "past"; label: string; fill: number };

export interface RouteStop {
  town: string;
  nights: number;
  days: string[];
  lat: number | null;
  lng: number | null;
}

export interface TripCard {
  key: string;
  title: string;
  startDate: string;
  endDate: string;
  dates: string;
  shortDates: string;
  dayCount: number;
  stage: TripStage;
  client: string;
  when: When;
  route: RouteStop[];
  driveM: number;
  planned: boolean;
  visits: { total: number; confirmed: number; declined: number; label: string };
  staff: { name: string; initials: string }[];
  guests: { count: number; label: string };
  comments: number;
  /** Title, key, client, towns and visit titles: lowercase, without accents. */
  search: string;
}

export type SortColumn = "key" | "trip" | "dates" | "when" | "route" | "visits" | "team" | "stage" | "comments";

const DAY_MS = 86_400_000;
const STAGE_ORDER: Record<TripStage, number> = { draft: 0, sent: 1, approved: 2, confirmed: 3 };

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** `day` plus `months` calendar months, clamped to the end of a shorter month (31 Dec + 2 = 28 Feb). */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

function normalise(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Where a trip stands on `today` (YYYY-MM-DD, on the trip's own clock). */
export function describeWhen(startDate: string, endDate: string, today: string): When {
  if (endDate < today) return { phase: "past", label: "Completed", fill: 1 };
  if (startDate <= today) {
    const day = daysBetween(startDate, today) + 1;
    const of = tripDays(startDate, endDate).length;
    return { phase: "ongoing", label: `Day ${day} of ${of}`, fill: day / of };
  }
  const days = daysBetween(today, startDate);
  if (days === 1) return { phase: "upcoming", label: "Tomorrow", fill: 0 };
  if (days <= 14) return { phase: "upcoming", label: `In ${days} days`, fill: 0 };
  if (startDate < addMonths(today, 2)) return { phase: "upcoming", label: `In ${Math.floor(days / 7)} weeks`, fill: 0 };
  let months = 2;
  while (addMonths(today, months + 1) <= startDate) months++;
  return { phase: "upcoming", label: `In ${months} months`, fill: 0 };
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = words[0][0];
  return (words.length === 1 ? first : first + words[words.length - 1][0]).toUpperCase();
}

function routeOf(items: DashboardItem[]): RouteStop[] {
  const stops = new Map<string, RouteStop>();
  const seen = new Set<string>();
  const nights = items.filter((i) => i.kind === "overnight").sort((a, b) => a.day.localeCompare(b.day));
  for (const night of nights) {
    const town = night.town ?? night.title.replace(/^Overnight · /, "");
    // "Guaxupé" from Google and "Guaxupe" from a supplier's address are one town: it keeps the name seen first.
    const id = normalise(town);
    if (seen.has(`${night.day}|${id}`)) continue;
    seen.add(`${night.day}|${id}`);
    const stop = stops.get(id) ?? { town, nights: 0, days: [], lat: night.lat, lng: night.lng };
    stop.nights++;
    stop.days.push(night.day);
    stops.set(id, stop);
  }
  return [...stops.values()];
}

function visitsOf(items: DashboardItem[], phase: When["phase"]): TripCard["visits"] {
  const visits = items.filter((i) => i.kind === "visit");
  const total = visits.length;
  const confirmed = visits.filter((v) => v.status === "confirmed").length;
  const declined = visits.filter((v) => v.status === "declined").length;
  let label: string;
  if (total === 0) label = "No visits yet";
  else if (phase === "past") label = plural(total, "visit");
  else if (declined > 0) label = `${confirmed}/${total} · ${declined} declined`;
  else label = `${confirmed}/${total} confirmed`;
  return { total, confirmed, declined, label };
}

function guestsOf(guests: string[]): TripCard["guests"] {
  const count = guests.length;
  if (count === 0) return { count, label: "No guests" };
  const names = guests.map((g) => g.trim().split(/\s+/)[0]);
  return { count, label: count <= 3 ? `${plural(count, "guest")} · ${names.join(", ")}` : plural(count, "guest") };
}

export function toTripCard(trip: DashboardTrip, now: Date): TripCard {
  const located = trip.items.map((i) => ({ place: i.lat !== null && i.lng !== null ? { label: "", lat: i.lat, lng: i.lng } : null }));
  const today = todayIn(tripTimeZone({ startPlace: trip.startPlace, items: located }), now);
  const when = describeWhen(trip.startDate, trip.endDate, today);
  const route = routeOf(trip.items);
  const client = trip.clients.join(", ");
  const visitNames = trip.items.filter((i) => i.kind === "visit").flatMap((i) => [i.title, ...i.hosts]);

  return {
    key: trip.key,
    title: trip.title,
    startDate: trip.startDate,
    endDate: trip.endDate,
    dates: formatDateRange(trip.startDate, trip.endDate),
    shortDates: formatDateRange(trip.startDate, trip.endDate, false),
    dayCount: tripDays(trip.startDate, trip.endDate).length,
    stage: trip.stage,
    client,
    when,
    route,
    driveM: trip.items.reduce((sum, i) => sum + (i.kind === "drive" && !isWalk(i) ? (i.distanceM ?? 0) : 0), 0),
    planned: trip.items.some((i) => i.kind === "visit" || i.kind === "drive"),
    visits: visitsOf(trip.items, when.phase),
    staff: trip.staff.map((name) => ({ name, initials: initials(name) })),
    guests: guestsOf(trip.guests),
    comments: trip.comments,
    search: normalise([trip.title, trip.key, client, ...route.map((r) => r.town), ...visitNames].join(" ")),
  };
}

/** "Current & upcoming": on the road first, then by start date. "Past": the most recent first. */
export function splitCards(cards: TripCard[]): { current: TripCard[]; past: TripCard[] } {
  const current = cards
    .filter((c) => c.when.phase !== "past")
    .sort((a, b) => Number(b.when.phase === "ongoing") - Number(a.when.phase === "ongoing") || a.startDate.localeCompare(b.startDate));
  const past = cards.filter((c) => c.when.phase === "past").sort((a, b) => b.endDate.localeCompare(a.endDate));
  return { current, past };
}

export function matchesSearch(card: TripCard, query: string): boolean {
  return normalise(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => card.search.includes(word));
}

const SORT_KEY: Record<SortColumn, (c: TripCard) => string | number> = {
  key: (c) => c.key,
  trip: (c) => c.title.toLowerCase(),
  dates: (c) => c.startDate,
  when: (c) => c.startDate,
  route: (c) => c.route[0]?.town.toLowerCase() ?? "",
  visits: (c) => (c.visits.total ? c.visits.confirmed / c.visits.total : -1),
  team: (c) => c.staff.length,
  stage: (c) => STAGE_ORDER[c.stage],
  comments: (c) => c.comments,
};

/** A stable sort: rows that tie keep the order they came in. */
export function sortCards(cards: TripCard[], column: SortColumn, dir: "asc" | "desc"): TripCard[] {
  const key = SORT_KEY[column];
  const sign = dir === "asc" ? 1 : -1;
  return [...cards].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    return x < y ? -sign : x > y ? sign : 0;
  });
}
