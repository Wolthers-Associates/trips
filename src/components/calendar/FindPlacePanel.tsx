"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { searchPlacesTextAction } from "@/app/trips/[key]/block-actions";
import { newItemId, savePlan, type SaveResult } from "@/lib/plan-edits/outbox";
import type { FarmChoice } from "@/lib/trips/farm-night";
import type { CompanyHit } from "@/lib/companies/search";
import type { CompanyGroup } from "@/lib/companies/same-company";
import CompanyGroupList from "./CompanyGroupList";
import NewCompanyDialog from "./NewCompanyDialog";
import { hotelsComUrl } from "@/lib/places/hotels-com";
import type { TextHit } from "@/lib/places/text-search";
import { blockTitle, type BlockAt, type BlockPlace } from "@/lib/trips/blocks";
import { shortPlaceName } from "@/lib/places/short-name";
import { formatClock, formatShortDate } from "@/lib/trips/format";
import type { PlaceKind } from "@/lib/trips/types";

export type FindPurpose =
  /** `after`: the block goes where the drive from that one arrives, not at `startMin`. */
  | { kind: "add"; block: PlaceKind; day: string; startMin: number; after?: { itemId: string; title: string } }
  | { kind: "add-visit"; day: string; startMin: number }
  | { kind: "next"; afterItemId: string; afterTitle: string; day: string }
  | { kind: "hotel"; day: string; groupId: string }
  | { kind: "edit-place"; itemId: string; day: string };

type Tab = "hotel" | "farm" | "town" | "company";
const TAB_LABEL: Record<Tab, string> = { hotel: "Hotel", farm: "Farm house", town: "Town or address", company: "Company" };
const ORDER: Tab[] = ["hotel", "town", "company"];

function tabsFor(p: FindPurpose): Tab[] {
  if (p.kind === "add" || p.kind === "edit-place") return ["hotel", "town"];
  if (p.kind === "add-visit") return ["company"];
  if (p.kind === "hotel") return ["hotel", "farm"];
  return ORDER;
}

const BLOCK_HEADING: Record<PlaceKind, string> = { start: "Start here (pick up)", stop: "Add a stop", finish: "Drive to the drop-off" };

function heading(p: FindPurpose): string {
  const when = (day: string, min: number) => `${formatShortDate(day)}, ${formatClock(min)}`;
  if (p.kind === "add" && p.after) return `${BLOCK_HEADING[p.block]} after ${p.after.title}`;
  if (p.kind === "add") return `${BLOCK_HEADING[p.block]} · ${when(p.day, p.startMin)}`;
  if (p.kind === "add-visit") return `Add a company visit · ${when(p.day, p.startMin)}`;
  if (p.kind === "next") return `Next destination after ${p.afterTitle}`;
  if (p.kind === "hotel") return `Hotel for this night · ${formatShortDate(p.day)}`;
  return "Change place";
}

const toPlace = (h: TextHit): BlockPlace => ({ name: h.name, placeId: h.placeId, lat: h.lat, lng: h.lng, town: h.town, types: h.types ?? null });

export default function FindPlacePanel({
  tripKey,
  purpose,
  adults,
  farms = [],
  onDone,
  children,
}: {
  tripKey: string;
  purpose: FindPurpose;
  adults: number;
  /** For a night: the suppliers visited that day and the next, to sleep at their farm. */
  farms?: FarmChoice[];
  onDone: (added: { id: string; title: string; kind: PlaceKind } | null) => void;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const tabs = tabsFor(purpose);
  const [tab, setTab] = useState<Tab>(purpose.kind === "next" ? "company" : tabs[0]);
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<TextHit[] | null>(null);
  const [companies, setCompanies] = useState<CompanyGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [making, setMaking] = useState(false);
  const busy = useRef(false);
  const q = query.trim();
  const afterItemId = purpose.kind === "next" ? purpose.afterItemId : purpose.kind === "add" ? purpose.after?.itemId : undefined;
  // A farm house is a company: its tab searches companies, like the Company tab.
  const byCompany = tab === "company" || tab === "farm";

  useEffect(() => {
    setPlaces(null);
    setCompanies(null);
    setError(null);
    if (q.length < 3) return;
    let stale = false;
    const t = setTimeout(() => {
      if (byCompany) {
        fetch(`/api/companies/search?q=${encodeURIComponent(q)}&grouped=1`)
          .then((r) => r.json())
          .then((d) => { if (!stale) setCompanies(d.groups ?? []); })
          .catch(() => { if (!stale) { setCompanies([]); setError("Company search isn't answering. Try again in a minute."); } });
      } else {
        searchPlacesTextAction(tripKey, q, { lodging: tab === "hotel", day: purpose.day, afterItemId }).then((r) => {
          if (stale) return;
          if (r.ok) setPlaces(r.value ?? []);
          else { setPlaces([]); setError(r.error); }
        }).catch(() => {
          if (!stale) { setPlaces([]); setError("Google search isn't answering. Try again in a minute."); }
        });
      }
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [q, tab, byCompany, tripKey, purpose.day, afterItemId]);

  function finish(result: SaveResult, added: { id: string; title: string; kind: PlaceKind } | null) {
    if (!result.ok) return setError(result.error);
    if (!result.queued) router.refresh();
    onDone(added);
  }

  // A ref, not `pending`: state read in a handler can be stale within the same tick.
  function guarded(run: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    start(async () => {
      try { await run(); } finally { busy.current = false; }
    });
  }

  function pickPlace(h: TextHit) {
    guarded(async () => {
      if (purpose.kind === "add" || purpose.kind === "next") {
        const kind: PlaceKind = purpose.kind === "add" ? purpose.block : "stop";
        const at: BlockAt =
          purpose.kind === "next" ? { afterItemId: purpose.afterItemId } : purpose.after ? { afterItemId: purpose.after.itemId } : { day: purpose.day, startMin: purpose.startMin };
        const id = newItemId();
        const title = blockTitle(kind, shortPlaceName(toPlace(h)));
        const r = await savePlan(tripKey, "addBlock", [tripKey, kind, toPlace(h), at, id], `Add ${h.name}`, { id, title });
        return finish(r, r.ok && r.value ? { title, ...r.value, kind } : null);
      }
      if (purpose.kind === "hotel") return finish(await savePlan(tripKey, "setOvernight", [tripKey, purpose.groupId, purpose.day, h, newItemId()], `Hotel: ${h.name}`), null);
      if (purpose.kind === "edit-place") return finish(await savePlan(tripKey, "updateBlock", [purpose.itemId, { place: toPlace(h) }], `Change place to ${h.name}`), null);
    });
  }

  function pickFarm(companyId: string, name: string) {
    if (purpose.kind !== "hotel") return;
    guarded(async () => finish(await savePlan(tripKey, "setFarmNight", [tripKey, purpose.groupId, purpose.day, companyId, newItemId()], `Night at ${name}`, { title: name }), null));
  }

  function pickCompany(c: CompanyHit) {
    if (tab === "farm") return pickFarm(c.id, c.name);
    if (purpose.kind !== "next" && purpose.kind !== "add-visit") return;
    const at: BlockAt = purpose.kind === "next" ? { afterItemId: purpose.afterItemId } : { day: purpose.day, startMin: purpose.startMin };
    const id = newItemId();
    guarded(async () => finish(await savePlan(tripKey, "addVisit", [tripKey, c.id, at, id], `Add ${c.name}`, { id, title: c.name }), null));
  }

  const rows = byCompany ? companies : places;
  const rowClass = "mt-1.5 flex items-stretch rounded-md border border-cal-line bg-cal-card hover:border-accent [@media(hover:none)]:min-h-11";
  // Bigger on a phone, where the panel is a drawer you hold in one hand.
  const note = "mt-2 text-sm text-cal-ink-3 sm:text-[11px]";

  return (
    <div className={`rounded-xl border border-cal-border bg-cal-panel p-3 max-sm:rounded-none max-sm:border-0 max-sm:p-0 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start max-sm:items-center">
        <h3 className="text-lg font-semibold leading-snug sm:text-xs">{heading(purpose)}</h3>
        <button onClick={() => onDone(null)} className="ml-auto flex-none pl-3 text-sm text-cal-ink-3 sm:text-[11px] [@media(hover:none)]:min-h-11">Close</button>
      </div>
      {tabs.length > 1 && (
        <div role="tablist" className="mt-2 flex gap-1">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-sm sm:text-xs [@media(hover:none)]:min-h-11 ${tab === t ? "border-brand bg-brand text-white" : "border-cal-field-line"}`}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      )}
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={TAB_LABEL[tab]}
        placeholder={byCompany ? "Company name" : tab === "hotel" ? "Hotel name" : "Town or address"}
        className="mt-2 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
      />
      {error && <p className="mt-2 text-sm text-cal-error-ink sm:text-[11px]">{error}</p>}
      {q.length < 3 && tab === "farm" && (
        <>
          {farms.map((f) => (
            <div key={f.companyId} className={rowClass}>
              <button disabled={pending} onClick={() => pickFarm(f.companyId, f.name)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
                <p className="truncate text-base font-semibold sm:text-xs">{f.name}</p>
                <p className="truncate text-sm text-cal-ink-3 sm:text-[11px]">{f.note}</p>
              </button>
            </div>
          ))}
          <p className={note}>{farms.length ? "Or type a company name." : "Type the farm's company name."}</p>
        </>
      )}
      {q.length < 3 && tab !== "farm" && (children ?? <p className={note}>Type at least 3 letters.</p>)}
      {q.length >= 3 && rows === null && <p className={note}>Searching…</p>}
      {q.length >= 3 && !error && rows?.length === 0 && <p className={note}>Nothing found. Try another name.</p>}
      {q.length >= 3 && !byCompany && places?.map((h) => (
        <div key={h.placeId} className={rowClass}>
          <button disabled={pending} onClick={() => pickPlace(h)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
            <p className="truncate text-base font-semibold sm:text-xs">{h.name}</p>
            <p className="truncate text-sm text-cal-ink-3 sm:text-[11px]">
              {[h.address, h.town, h.rating ? `${h.rating.toFixed(1)} rating` : null].filter(Boolean).join(" · ")}
            </p>
          </button>
          {tab === "hotel" && (
            <a
              href={hotelsComUrl({ name: h.name, town: h.town, checkIn: purpose.day, adults })}
              target="_blank"
              rel="noreferrer"
              className="flex flex-none items-center px-2 text-sm text-accent hover:underline sm:text-[11px] [@media(hover:none)]:py-2"
            >
              Hotels.com ↗
            </a>
          )}
        </div>
      ))}
      {q.length >= 3 && byCompany && !!companies?.length && (
        <div className="mt-1.5 rounded-md border border-cal-line bg-cal-card">
          <CompanyGroupList groups={companies} onPick={pickCompany} disabled={pending} />
        </div>
      )}
      {/* Not in sys yet: made here and visited, without a trip to sys and back. */}
      {q.length >= 3 && tab === "company" && companies !== null && (
        <button type="button" disabled={pending} onClick={() => setMaking(true)} className="mt-2 text-sm text-accent hover:underline sm:text-[11px] [@media(hover:none)]:min-h-11">
          + New company
        </button>
      )}
      {making && <NewCompanyDialog kind="company" role="supplier" initialName={q} onCreated={(c) => pickCompany(c)} onClose={() => setMaking(false)} />}
    </div>
  );
}
