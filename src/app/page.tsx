import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatShortDate } from "@/lib/trips/format";
import { tripIsOver } from "@/lib/trips/time-zone";
import type { Place } from "@/lib/trips/types";

type TripRow = { access_code: string; title: string; start_date: string; end_date: string; stage: string | null; start_place: Place | null };

const STAGE_LABEL: Record<string, string> = { draft: "Draft", sent: "Sent to client", approved: "Approved", confirmed: "Confirmed" };

function TripList({ trips }: { trips: TripRow[] }) {
  return (
    <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#212121]">
      {trips.map((t) => (
        <li key={t.access_code}>
          <Link href={`/trips/${t.access_code}/calendar`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-white/5">
            <span className="font-medium">{t.title}</span>
            <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs">{t.access_code}</span>
            <span className="text-sm text-white/60">
              {formatShortDate(t.start_date)} – {formatShortDate(t.end_date)}
            </span>
            <span className="ml-auto text-xs text-white/60">{STAGE_LABEL[t.stage ?? "draft"] ?? t.stage}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.kind !== "staff") redirect("/login");

  const { data } = await createAdminClient()
    .from("trips")
    .select("access_code, title, start_date, end_date, stage, start_place")
    .order("start_date", { ascending: true });
  const trips = (data ?? []) as TripRow[];
  const upcoming = trips.filter((t) => !tripIsOver(t.end_date, t.start_place));
  const past = trips.filter((t) => tripIsOver(t.end_date, t.start_place)).reverse();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-semibold">Trips</h1>
        <Link href="/trips/new" className="ml-auto rounded-lg bg-[#2D5A47] px-4 py-2 text-sm font-medium text-white">
          New trip
        </Link>
      </div>
      <h2 className="mb-3 mt-8 text-sm font-medium uppercase tracking-wide text-white/60">Upcoming</h2>
      {upcoming.length ? <TripList trips={upcoming} /> : <p className="text-sm text-white/50">No upcoming trips.</p>}
      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-sm font-medium uppercase tracking-wide text-white/60">Past</h2>
          <TripList trips={past} />
        </>
      )}
    </main>
  );
}
