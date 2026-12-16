"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { newItemId, savePlan } from "@/lib/plan-edits/outbox";
import { driveEnds, mapsUrl, returnDriveFrom } from "@/lib/planner/chain";
import { exitPlace, placedBlocks } from "@/lib/planner/drives";
import { blocksOfGroup } from "@/lib/planner/membership";
import { deleteConfirm } from "@/lib/trips/blocks";
import { tripDays } from "@/lib/trips/format";
import { mealName } from "@/lib/trips/meals";
import { itemsOnDay } from "@/lib/trips/segments";
import { isLegKind, type PlanItem, type TripView } from "@/lib/trips/types";
import BlockEditDialog from "./BlockEditDialog";
import ConfirmDialog from "./ConfirmDialog";
import ContextMenu, { type MenuEntry } from "./ContextMenu";
import { blockBefore, blockEntries, nightEntries, slotEntries, type Entry, type MenuAction } from "./menu-entries";
import type { DrawerView } from "./SideDrawer";

type At = { x: number; y: number };
type Menu = { at: At; label: string; entries: MenuEntry[] };
type Result<T> = ({ ok: true; value?: T } | { ok: false; error: string }) & { queued?: boolean };

// When an action throws instead of answering (the network dropped, say).
const FAILED = "Something went wrong. Try again, or reload the page.";

// Staff only: the right-click menu on the calendar, and what each entry does.
// `start` is the calendar's transition, so the grid dims while an action runs.
export function usePlanMenus({
  trip,
  show,
  openVisit,
  onError,
  start,
}: {
  trip: TripView;
  show: (v: DrawerView) => void;
  openVisit: (item: PlanItem) => void;
  onError?: (message: string | null) => void;
  start: React.TransitionStartFunction;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editing, setEditing] = useState<PlanItem | null>(null);
  const [confirm, setConfirm] = useState<PlanItem | null>(null);
  const mainGroup = trip.groups[0]?.id ?? "";
  const close = () => setMenu(null);

  function run<T>(work: () => Promise<Result<T>>, then?: (value: T | undefined) => void) {
    start(async () => {
      onError?.(null);
      try {
        const result = await work();
        if (!result.ok) return onError?.(result.error);
        // Waiting on this device: the calendar already shows it, and a refresh with no signal would lose the page.
        if (!result.queued) router.refresh();
        then?.(result.value);
      } catch {
        onError?.(FAILED);
      }
    });
  }

  function open(label: string, at: At, entries: Entry[], perform: (action: MenuAction) => void) {
    if (entries.length === 0) return;
    setMenu({ at, label, entries: entries.map((e) => ({ label: e.label, onSelect: () => perform(e.action) })) });
  }

  function openSlot(day: string, startMin: number, at: At) {
    open("Add to this day", at, slotEntries(trip.items, startMin), (action) => {
      if (action === "add-start") show({ kind: "find", purpose: { kind: "add", block: "start", day, startMin } });
      else if (action === "add-stop") show({ kind: "find", purpose: { kind: "add", block: "stop", day, startMin } });
      else if (action === "add-finish") {
        // We drive them to the drop-off: it follows the drive from the day's last block before the click.
        const before = blockBefore(blocksOfGroup(trip.items, mainGroup), day, startMin);
        const after = before ? { itemId: before.id, title: before.title } : undefined;
        show({ kind: "find", purpose: { kind: "add", block: "finish", day, startMin, after } });
      }
      else if (action === "add-visit") show({ kind: "find", purpose: { kind: "add-visit", day, startMin } });
      else if (action === "hotel-night") show({ kind: "find", purpose: { kind: "hotel", day, groupId: mainGroup } });
      else if (action === "add-leg") show({ kind: "leg", day, startMin });
      else if (action === "add-event") show({ kind: "event", day, startMin });
      else if (action === "add-meal") {
        const id = newItemId();
        run(
          () => savePlan(trip.key, "addMeal", [trip.key, day, startMin, id], `Add ${mealName(startMin).toLowerCase()}`, { id }),
          (added) => added && show({ kind: "meal", day, itemId: added.id, startMin, at }),
        );
      }
    });
  }

  // A flight, train or event opens its sheet. A multi-day one may be one day's piece: the sheet edits the whole row.
  function editLeg(item: PlanItem) {
    const whole = trip.items.find((i) => i.id === item.id) ?? item;
    if (isLegKind(whole.kind)) show({ kind: "leg", day: whole.day, item: whole });
    else if (whole.kind === "event") show({ kind: "event", day: whole.day, startMin: whole.startMin ?? 540, item: whole });
  }

  function openBlock(item: PlanItem, at: At) {
    const group = item.kind === "drive" ? blocksOfGroup(trip.items, item.groupId) : [];
    const ends = item.kind === "drive" ? driveEnds(group, item, trip) : null;
    const last = item.kind === "drive" ? returnDriveFrom(group, item, trip) : null;
    // A drive's sort is the index of the block it runs into; the evening drive's is past the last one.
    const arrivesAt = item.kind === "drive" ? placedBlocks(itemsOnDay(group, item.day))[item.sort] : undefined;
    // Where the trip would end: a flight or train's last stop is where it lands. A visit's place can be its
    // address: the visit is named by its company.
    const lastPlace = last ? exitPlace(last) : null;
    const lastName = last && lastPlace ? (last.kind === "visit" ? last.title : lastPlace.label) : undefined;
    const canDropOff = !trip.items.some((i) => i.kind === "finish");
    open(item.title, at, blockEntries(item, { canMap: ends !== null, endsAt: lastName, arrivesAt, canDropOff }), (action) => {
      if (action === "edit-visit") openVisit(item);
      else if (action === "edit-block") setEditing(item);
      else if (action === "edit-leg" || action === "edit-event") editLeg(item);
      else if (action === "walk-instead" && arrivesAt) run(() => savePlan(trip.key, "setArriveBy", [arrivesAt.id, "walk"], `Walk to ${arrivesAt.title}`));
      else if (action === "drive-instead" && arrivesAt) run(() => savePlan(trip.key, "setArriveBy", [arrivesAt.id, null], `Drive to ${arrivesAt.title}`));
      else if (action === "next") show({ kind: "find", purpose: { kind: "next", afterItemId: item.id, afterTitle: item.title, day: item.day } });
      else if (action === "drop-off-after")
        show({ kind: "find", purpose: { kind: "add", block: "finish", day: item.endDay ?? item.day, startMin: item.endMin ?? item.startMin ?? 720, after: { itemId: item.id, title: item.title } } });
      else if (action === "delete") setConfirm(item);
      else if (action === "change-restaurant") show({ kind: "meal", day: item.day, itemId: item.id, startMin: item.startMin ?? 720 });
      else if (action === "open-maps" && ends) window.open(mapsUrl(ends.from, ends.to), "_blank", "noopener");
      // A drop-off at the last stop: the trip ends there, and the drive home goes.
      else if (action === "end-here" && last && lastPlace && lastName) {
        const p = lastPlace;
        const place = { name: lastName, placeId: p.placeId ?? null, lat: p.lat, lng: p.lng, town: p.town ?? null };
        const id = newItemId();
        run(() => savePlan(trip.key, "addBlock", [trip.key, "finish", place, { afterItemId: last.id }, id], `End the trip at ${lastName}`, { id }));
      }
    });
  }

  function openNight(day: string, overnight: PlanItem | undefined, at: At) {
    open("Hotel", at, nightEntries(overnight), (action) => {
      if (action === "remove-hotel" && overnight) setConfirm(overnight);
      else show({ kind: "find", purpose: { kind: "hotel", day, groupId: mainGroup } });
    });
  }

  const confirmText = confirm ? deleteConfirm(confirm) : null;
  const overlays = (
    <>
      {menu && <ContextMenu x={menu.at.x} y={menu.at.y} label={menu.label} entries={menu.entries} onClose={close} />}
      {typeof document !== "undefined" &&
        confirm &&
        confirmText &&
        createPortal(
          <ConfirmDialog
            text={confirmText.text}
            confirmLabel={confirmText.confirmLabel}
            onCancel={() => setConfirm(null)}
            onConfirm={() => {
              const { id, title } = confirm;
              setConfirm(null);
              run(() => savePlan(trip.key, "deleteItem", [id], `Delete ${title.replace(/^Overnight · /, "")}`));
            }}
          />,
          document.body,
        )}
      {typeof document !== "undefined" &&
        editing &&
        createPortal(
          <BlockEditDialog
            key={editing.id}
            tripKey={trip.key}
            item={editing}
            days={tripDays(trip.startDate, trip.endDate)}
            onChangePlace={() => {
              show({ kind: "find", purpose: { kind: "edit-place", itemId: editing.id, day: editing.day } });
              setEditing(null);
            }}
            onClose={() => setEditing(null)}
          />,
          document.body,
        )}
    </>
  );

  return { openSlot, openBlock, openNight, edit: setEditing, editLeg, overlays };
}
