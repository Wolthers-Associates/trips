"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { suggestPlacesAction, type PlaceTarget } from "@/app/trips/[key]/actions";
import { newItemId, savePlan } from "@/lib/plan-edits/outbox";
import type { RankedPlace } from "@/lib/places/rank";
import { hotelsComUrl } from "@/lib/places/hotels-com";
import { formatShortDate } from "@/lib/trips/format";
import { mealName } from "@/lib/trips/meals";

function detail(p: RankedPlace, withAddress = false): string {
  if (p.usedCount > 0) return `Used ${p.usedCount} ${p.usedCount === 1 ? "time" : "times"} by Wolthers · ${p.distanceKm.toFixed(0)} km`;
  const km = p.distanceKm < 0 ? null : `${p.distanceKm < 1 ? "<1" : p.distanceKm.toFixed(0)} km`;
  // A name search has no rating line to lean on: its address tells two branches apart.
  return [p.rating ? `${p.rating.toFixed(1)} rating` : null, km, withAddress && p.address ? p.address : null].filter(Boolean).join(" · ");
}

function PlaceRow({ place, hotelsUrl, onPick, withAddress }: { place: RankedPlace; hotelsUrl: string | null; onPick: () => void; withAddress?: boolean }) {
  // DndCalendar draws the copy that follows the pointer (DragOverlay); the row stays put, dimmed.
  // The pick button is the drag handle; the Hotels.com link sits beside it, never inside it.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `hotel:${place.placeId}`, data: { place }, disabled: hotelsUrl === null });
  return (
    <div
      ref={setNodeRef}
      className={`mt-1.5 flex items-stretch rounded-md border border-cal-line bg-cal-card hover:border-accent ${isDragging ? "opacity-40" : ""}`}
    >
      <button {...listeners} {...attributes} onClick={onPick} className="min-w-0 flex-1 px-2 py-1.5 text-left">
        <p className="truncate text-base font-semibold sm:text-xs">{place.name}</p>
        <p className="truncate text-sm text-cal-ink-3 sm:text-[11px]">{detail(place, withAddress)}</p>
        {place.closed && <p className="truncate text-sm text-cal-error-ink sm:text-[11px]">{place.closed}</p>}
      </button>
      {hotelsUrl && (
        <a
          href={hotelsUrl}
          target="_blank"
          rel="noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
          className="flex flex-none items-center px-2 text-sm text-accent hover:underline sm:text-[11px] [@media(hover:none)]:py-2"
        >
          Hotels.com ↗
        </a>
      )}
    </div>
  );
}

export default function PlacesPanel({ tripKey, target, town, adults, onClose }: { tripKey: string; target: PlaceTarget; town: string | null; adults: number; onClose: () => void }) {
  const router = useRouter();
  const [places, setPlaces] = useState<RankedPlace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A meal's restaurant can be searched by name; under 3 letters the nearby suggestions show.
  const [query, setQuery] = useState("");
  const q = target.kind === "meal" && query.trim().length >= 3 ? query.trim() : "";

  useEffect(() => {
    setPlaces(null);
    setError(null);
    let stale = false;
    const t = setTimeout(
      () => {
        suggestPlacesAction(tripKey, target, q || undefined)
          .then((result) => {
            if (stale) return;
            if (result.ok) setPlaces(result.value ?? []);
            else {
              setPlaces([]);
              setError(result.error);
            }
          })
          .catch(() => {
            if (!stale) {
              setPlaces([]);
              setError("Google search isn't answering. Try again in a minute.");
            }
          });
      },
      q ? 300 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [tripKey, target, q]);

  function pick(place: RankedPlace) {
    start(async () => {
      const result =
        target.kind === "hotel"
          ? await savePlan(tripKey, "setOvernight", [tripKey, target.groupId, target.day, place, newItemId()], `Hotel: ${place.name}`)
          : await savePlan(tripKey, "setMealPlace", [target.itemId, place], `${mealName(target.startMin)}: ${place.name}`);
      if (!result.ok) return setError(result.error);
      if (!result.queued) router.refresh();
      onClose();
    });
  }

  return (
    <div className={`rounded-xl border border-cal-border bg-cal-panel p-3 max-sm:rounded-none max-sm:border-0 max-sm:p-0 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start max-sm:items-center">
        <h3 className="text-lg font-semibold leading-snug sm:text-xs">
          {target.kind === "hotel" ? "Hotels" : mealName(target.startMin)} · {formatShortDate(target.day)}
        </h3>
        <button onClick={onClose} className="ml-auto flex-none pl-3 text-sm text-cal-ink-3 sm:text-[11px] [@media(hover:none)]:min-h-11">Close</button>
      </div>
      {target.kind === "hotel" && <p className="text-sm text-cal-ink-3 sm:text-[11px]">Click, or drag onto the night</p>}
      {target.kind === "meal" && (
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Restaurant name"
          placeholder="Search a restaurant by name"
          className="mt-2 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base sm:text-xs [@media(hover:none)]:min-h-11"
        />
      )}
      {places === null && <p className="mt-2 text-sm text-cal-ink-3 sm:text-[11px]">{q ? "Searching…" : "Looking nearby…"}</p>}
      {error && <p className="mt-2 text-sm text-cal-error-ink sm:text-[11px]">{error}</p>}
      {!error && places?.length === 0 && <p className="mt-2 text-sm text-cal-ink-3 sm:text-[11px]">{target.kind === "hotel" ? "No visits this day to search near. Search by name above." : q ? "Nothing found. Try another name." : "Nothing found nearby. Search by name above."}</p>}
      {places?.map((p) => (
        <PlaceRow
          key={p.placeId}
          place={p}
          hotelsUrl={target.kind === "hotel" ? hotelsComUrl({ name: p.name, town, checkIn: target.day, adults }) : null}
          onPick={() => pick(p)}
          withAddress={!!q}
        />
      ))}
    </div>
  );
}
