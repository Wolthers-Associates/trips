"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { setMealPlaceAction, setOvernightAction, suggestPlacesAction, type PlaceTarget } from "@/app/trips/[key]/actions";
import type { RankedPlace } from "@/lib/places/rank";
import { hotelsComUrl } from "@/lib/places/hotels-com";
import { formatShortDate } from "@/lib/trips/format";
import { mealName } from "@/lib/trips/meals";

function detail(p: RankedPlace): string {
  if (p.usedCount > 0) return `Used ${p.usedCount} ${p.usedCount === 1 ? "time" : "times"} by Wolthers · ${p.distanceKm.toFixed(0)} km`;
  return [p.rating ? `${p.rating.toFixed(1)} rating` : null, `${p.distanceKm < 1 ? "<1" : p.distanceKm.toFixed(0)} km`].filter(Boolean).join(" · ");
}

function PlaceRow({ place, hotelsUrl, onPick }: { place: RankedPlace; hotelsUrl: string | null; onPick: () => void }) {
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
        <p className="truncate text-sm text-cal-ink-3 sm:text-[11px]">{detail(place)}</p>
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

  useEffect(() => {
    setPlaces(null);
    setError(null);
    suggestPlacesAction(tripKey, target).then((result) => {
      if (result.ok) setPlaces(result.value ?? []);
      else {
        setPlaces([]);
        setError(result.error);
      }
    });
  }, [tripKey, target]);

  function pick(place: RankedPlace) {
    start(async () => {
      const result =
        target.kind === "hotel"
          ? await setOvernightAction(tripKey, target.groupId, target.day, place)
          : await setMealPlaceAction(target.itemId, place);
      if (!result.ok) return setError(result.error);
      router.refresh();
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
      {places === null && <p className="mt-2 text-sm text-cal-ink-3 sm:text-[11px]">Looking nearby…</p>}
      {error && <p className="mt-2 text-sm text-cal-error-ink sm:text-[11px]">{error}</p>}
      {!error && places?.length === 0 && <p className="mt-2 text-sm text-cal-ink-3 sm:text-[11px]">{target.kind === "hotel" ? "No visits this day to search near. Search by name above." : "Nothing found nearby. Plan a visit on this day first."}</p>}
      {places?.map((p) => (
        <PlaceRow
          key={p.placeId}
          place={p}
          hotelsUrl={target.kind === "hotel" ? hotelsComUrl({ name: p.name, town, checkIn: target.day, adults }) : null}
          onPick={() => pick(p)}
        />
      ))}
    </div>
  );
}
