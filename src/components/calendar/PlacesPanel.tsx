"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { setMealPlaceAction, setOvernightAction, suggestPlacesAction, type PlaceTarget } from "@/app/trips/[key]/actions";
import type { RankedPlace } from "@/lib/places/rank";
import { formatShortDate } from "@/lib/trips/format";

function detail(p: RankedPlace): string {
  if (p.usedCount > 0) return `Used ${p.usedCount} ${p.usedCount === 1 ? "time" : "times"} by Wolthers · ${p.distanceKm.toFixed(0)} km`;
  return [p.rating ? `${p.rating.toFixed(1)} rating` : null, `${p.distanceKm < 1 ? "<1" : p.distanceKm.toFixed(0)} km`].filter(Boolean).join(" · ");
}

function PlaceRow({ place, draggable, onPick }: { place: RankedPlace; draggable: boolean; onPick: () => void }) {
  // DndCalendar draws the copy that follows the pointer (DragOverlay); the row stays put, dimmed.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `hotel:${place.placeId}`, data: { place }, disabled: !draggable });
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onPick}
      className={`mt-1.5 block w-full rounded-md border border-[#eee] bg-white px-2 py-1.5 text-left hover:border-[#2D5A47] ${isDragging ? "opacity-40" : ""}`}
    >
      <p className="truncate text-xs font-semibold">{place.name}</p>
      <p className="truncate text-[11px] text-[#777]">{detail(place)}</p>
    </button>
  );
}

export default function PlacesPanel({ tripKey, target, onClose }: { tripKey: string; target: PlaceTarget; onClose: () => void }) {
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
    <div className={`rounded-xl border border-[#e3e3e3] bg-[#fafafa] p-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start">
        <h3 className="text-xs font-semibold">
          {target.kind === "hotel" ? "Hotels" : "Lunch"} · {formatShortDate(target.day)}
        </h3>
        <button onClick={onClose} className="ml-auto text-[11px] text-[#777]">Close</button>
      </div>
      {target.kind === "hotel" && <p className="text-[11px] text-[#777]">Click, or drag onto the night</p>}
      {places === null && <p className="mt-2 text-[11px] text-[#777]">Looking nearby…</p>}
      {error && <p className="mt-2 text-[11px] text-[#7a2f29]">{error}</p>}
      {!error && places?.length === 0 && <p className="mt-2 text-[11px] text-[#777]">Nothing found nearby. Plan a visit on this day first.</p>}
      {places?.map((p) => (
        <PlaceRow key={p.placeId} place={p} draggable={target.kind === "hotel"} onPick={() => pick(p)} />
      ))}
    </div>
  );
}
