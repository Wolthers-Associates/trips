"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addBlockAction, searchPlacesTextAction, updateBlockAction } from "@/app/trips/[key]/block-actions";
import { addVisitAction, setOvernightAction } from "@/app/trips/[key]/actions";
import { companyDisplayName, companyPlace } from "@/lib/companies/display";
import type { CompanyHit } from "@/lib/companies/search";
import { hotelsComUrl } from "@/lib/places/hotels-com";
import type { TextHit } from "@/lib/places/text-search";
import type { BlockAt, BlockPlace } from "@/lib/trips/blocks";
import { formatClock, formatShortDate } from "@/lib/trips/format";
import type { PlaceKind } from "@/lib/trips/types";

export type FindPurpose =
  | { kind: "add"; block: PlaceKind; day: string; startMin: number }
  | { kind: "add-visit"; day: string; startMin: number }
  | { kind: "next"; afterItemId: string; afterTitle: string; day: string }
  | { kind: "hotel"; day: string; groupId: string }
  | { kind: "edit-place"; itemId: string; day: string };

type Tab = "hotel" | "town" | "company";
const TAB_LABEL: Record<Tab, string> = { hotel: "Hotel", town: "Town or address", company: "Company" };
const ORDER: Tab[] = ["hotel", "town", "company"];

function tabsFor(p: FindPurpose): Tab[] {
  if (p.kind === "add" || p.kind === "edit-place") return ["hotel", "town"];
  if (p.kind === "add-visit") return ["company"];
  if (p.kind === "hotel") return ["hotel"];
  return ORDER;
}

const BLOCK_HEADING: Record<PlaceKind, string> = { start: "Start here (pick up)", stop: "Add a stop", finish: "Finish here (drop off)" };

function heading(p: FindPurpose): string {
  const when = (day: string, min: number) => `${formatShortDate(day)}, ${formatClock(min)}`;
  if (p.kind === "add") return `${BLOCK_HEADING[p.block]} · ${when(p.day, p.startMin)}`;
  if (p.kind === "add-visit") return `Add a company visit · ${when(p.day, p.startMin)}`;
  if (p.kind === "next") return `Next destination after ${p.afterTitle}`;
  if (p.kind === "hotel") return `Hotel for this night · ${formatShortDate(p.day)}`;
  return "Change place";
}

const toPlace = (h: TextHit): BlockPlace => ({ name: h.name, placeId: h.placeId, lat: h.lat, lng: h.lng, town: h.town });

export default function FindPlacePanel({
  tripKey,
  purpose,
  adults,
  onDone,
  children,
}: {
  tripKey: string;
  purpose: FindPurpose;
  adults: number;
  onDone: (added: { id: string; title: string; kind: PlaceKind } | null) => void;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const tabs = tabsFor(purpose);
  const [tab, setTab] = useState<Tab>(purpose.kind === "next" ? "company" : tabs[0]);
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<TextHit[] | null>(null);
  const [companies, setCompanies] = useState<CompanyHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const q = query.trim();
  const afterItemId = purpose.kind === "next" ? purpose.afterItemId : undefined;

  useEffect(() => {
    setPlaces(null);
    setCompanies(null);
    setError(null);
    if (q.length < 3) return;
    let stale = false;
    const t = setTimeout(() => {
      if (tab === "company") {
        fetch(`/api/companies/search?q=${encodeURIComponent(q)}`)
          .then((r) => r.json())
          .then((d) => { if (!stale) setCompanies(d.companies ?? []); })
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
  }, [q, tab, tripKey, purpose.day, afterItemId]);

  function finish(result: { ok: true; value?: unknown } | { ok: false; error: string }, added: { id: string; title: string; kind: PlaceKind } | null) {
    if (!result.ok) return setError(result.error);
    router.refresh();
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
        const at: BlockAt = purpose.kind === "add" ? { day: purpose.day, startMin: purpose.startMin } : { afterItemId: purpose.afterItemId };
        const r = await addBlockAction(tripKey, kind, toPlace(h), at);
        return finish(r, r.ok && r.value ? { ...r.value, kind } : null);
      }
      if (purpose.kind === "hotel") return finish(await setOvernightAction(tripKey, purpose.groupId, purpose.day, h), null);
      if (purpose.kind === "edit-place") return finish(await updateBlockAction(purpose.itemId, { place: toPlace(h) }), null);
    });
  }

  function pickCompany(c: CompanyHit) {
    if (purpose.kind !== "next" && purpose.kind !== "add-visit") return;
    const at: BlockAt = purpose.kind === "next" ? { afterItemId: purpose.afterItemId } : { day: purpose.day, startMin: purpose.startMin };
    guarded(async () => finish(await addVisitAction(tripKey, c.id, at), null));
  }

  const rows = tab === "company" ? companies : places;
  const rowClass = "mt-1.5 flex items-stretch rounded-md border border-cal-line bg-cal-card hover:border-accent [@media(hover:none)]:min-h-11";

  return (
    <div className={`rounded-xl border border-cal-border bg-cal-panel p-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start">
        <h3 className="text-xs font-semibold">{heading(purpose)}</h3>
        <button onClick={() => onDone(null)} className="ml-auto text-[11px] text-cal-ink-3 [@media(hover:none)]:min-h-11">Close</button>
      </div>
      {tabs.length > 1 && (
        <div role="tablist" className="mt-2 flex gap-1">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-md border px-2 py-1 text-xs [@media(hover:none)]:min-h-11 ${tab === t ? "border-brand bg-brand text-white" : "border-cal-field-line"}`}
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
        placeholder={tab === "company" ? "Company name" : tab === "hotel" ? "Hotel name" : "Town or address"}
        className="mt-2 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-xs [@media(hover:none)]:min-h-11"
      />
      {error && <p className="mt-2 text-[11px] text-cal-error-ink">{error}</p>}
      {q.length < 3 && (children ?? <p className="mt-2 text-[11px] text-cal-ink-3">Type at least 3 letters.</p>)}
      {q.length >= 3 && rows === null && <p className="mt-2 text-[11px] text-cal-ink-3">Searching…</p>}
      {q.length >= 3 && !error && rows?.length === 0 && <p className="mt-2 text-[11px] text-cal-ink-3">Nothing found. Try another name.</p>}
      {q.length >= 3 && tab !== "company" && places?.map((h) => (
        <div key={h.placeId} className={rowClass}>
          <button disabled={pending} onClick={() => pickPlace(h)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
            <p className="truncate text-xs font-semibold">{h.name}</p>
            <p className="truncate text-[11px] text-cal-ink-3">
              {[h.address, h.town, h.rating ? `${h.rating.toFixed(1)} rating` : null].filter(Boolean).join(" · ")}
            </p>
          </button>
          {tab === "hotel" && (
            <a
              href={hotelsComUrl({ name: h.name, town: h.town, checkIn: purpose.day, adults })}
              target="_blank"
              rel="noreferrer"
              className="flex flex-none items-center px-2 text-[11px] text-accent hover:underline [@media(hover:none)]:py-2"
            >
              Hotels.com ↗
            </a>
          )}
        </div>
      ))}
      {q.length >= 3 && tab === "company" && companies?.map((c) => (
        <div key={c.id} className={rowClass}>
          <button disabled={pending} onClick={() => pickCompany(c)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
            <p className="truncate text-xs font-semibold">{companyDisplayName(c.name, c.fantasyName)}</p>
            <p className="truncate text-[11px] text-cal-ink-3">{companyPlace(c.city, c.state)}</p>
          </button>
        </div>
      ))}
    </div>
  );
}
