"use client";

import { useEffect, useState } from "react";
import { nearbyAirportsAction, searchPlacesTextAction } from "@/app/trips/[key]/block-actions";
import type { TextHit, TransportKind } from "@/lib/places/text-search";
import type { BlockPlace } from "@/lib/trips/blocks";
import { fieldClass, labelClass } from "./sheet-form";

const toPlace = (h: TextHit): BlockPlace => ({ name: h.name, placeId: h.placeId, lat: h.lat, lng: h.lng, town: h.town, types: h.types ?? null });

// One place search in a sheet: Google, after 300 ms and at least 3 letters, biased to where the day is and, for a
// flight or train, to airports or stations. The picked place's name stays in the box; typing over it forgets the
// place (onClear) and searches again. `onPick` also gets the place's zone, from the server. For a flight, an
// empty box that gets the focus lists the airports with flights nearest where the day is.
export default function PlaceField({
  tripKey,
  label,
  day,
  afterItemId,
  kind,
  value,
  placeholder,
  onPick,
  onClear,
}: {
  tripKey: string;
  label: string;
  day: string;
  afterItemId?: string;
  kind?: TransportKind;
  value: BlockPlace | null;
  placeholder?: string;
  onPick: (place: BlockPlace, zone: string | null) => void;
  /** The picked place was typed over or the box emptied: nothing is picked any more. */
  onClear?: () => void;
}) {
  const [query, setQuery] = useState(value?.name ?? "");
  // The name of the place picked: the box shows it, and it isn't searched for.
  const [picked, setPicked] = useState<string | null>(value?.name ?? null);
  const [hits, setHits] = useState<TextHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = query.trim();
  const searching = q.length >= 3 && query !== picked;
  const [nearby, setNearby] = useState<TextHit[] | null>(null);
  const [focused, setFocused] = useState(false);
  const showNearby = kind === "airport" && focused && !q && !!nearby?.length;
  function loadNearby() {
    if (kind !== "airport" || nearby !== null) return;
    setNearby([]);
    nearbyAirportsAction(tripKey, { day, afterItemId })
      .then((r) => setNearby(r.ok ? (r.value ?? []) : []))
      .catch(() => setNearby([]));
  }

  useEffect(() => {
    setHits(null);
    setError(null);
    if (!searching) return;
    let stale = false;
    const t = setTimeout(() => {
      searchPlacesTextAction(tripKey, q, { lodging: false, day, afterItemId, kind })
        .then((r) => {
          if (stale) return;
          if (r.ok) setHits(r.value ?? []);
          else { setHits([]); setError(r.error); }
        })
        .catch(() => {
          if (!stale) { setHits([]); setError("Google search isn't answering. Try again in a minute."); }
        });
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [q, searching, tripKey, day, afterItemId, kind]);

  function pick(h: TextHit) {
    setPicked(h.name);
    setQuery(h.name);
    onPick(toPlace(h), h.zone ?? null);
  }

  const note = "mt-1 text-sm text-cal-ink-3 sm:text-[11px]";
  return (
    <div className="mt-2">
      <label className={labelClass}>
        {label}
        <input
          value={query}
          onChange={(e) => {
            const text = e.target.value;
            setQuery(text);
            if (text !== picked && (picked !== null || !text.trim())) {
              setPicked(null);
              onClear?.();
            }
          }}
          placeholder={placeholder ?? (kind === "airport" ? "Town, airport or code (UDI)" : undefined)}
          autoComplete="off"
          onFocus={() => { setFocused(true); loadNearby(); }}
          // Late enough that a tap on a nearby airport lands first.
          onBlur={() => setTimeout(() => setFocused(false), 200)}
          className={fieldClass}
        />
      </label>
      {error && <p className="mt-1 text-sm text-cal-error-ink sm:text-[11px]">{error}</p>}
      {searching && hits === null && <p className={note}>Searching…</p>}
      {searching && !error && hits?.length === 0 && <p className={note}>Nothing found. Try another name.</p>}
      {showNearby && <p className={note}>Airports with flights nearest here</p>}
      {(searching ? (hits ?? []) : showNearby ? nearby! : []).map((h) => (
          <button
            key={h.placeId}
            type="button"
            onClick={() => pick(h)}
            className="mt-1.5 block w-full rounded-md border border-cal-line bg-cal-card px-2 py-1.5 text-left hover:border-accent [@media(hover:none)]:min-h-11"
          >
            <span className="block truncate text-base font-semibold sm:text-xs">{h.name}</span>
            <span className="block truncate text-sm text-cal-ink-3 sm:text-[11px]">{[h.address, h.town && !h.address.includes(h.town) ? h.town : null].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
    </div>
  );
}
