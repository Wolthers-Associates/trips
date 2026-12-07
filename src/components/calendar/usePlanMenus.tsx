"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addBlockAction, addLunchAction, deleteItemAction } from "@/app/trips/[key]/block-actions";
import { driveEnds, mapsUrl, returnDriveFrom } from "@/lib/planner/chain";
import { blocksOfGroup } from "@/lib/planner/membership";
import { deleteConfirm } from "@/lib/trips/blocks";
import { tripDays } from "@/lib/trips/format";
import type { PlanItem, TripView } from "@/lib/trips/types";
import BlockEditDialog from "./BlockEditDialog";
import ConfirmDialog from "./ConfirmDialog";
import ContextMenu, { type MenuEntry } from "./ContextMenu";
import { blockEntries, nightEntries, slotEntries, type Entry, type MenuAction } from "./menu-entries";
import type { DrawerView } from "./SideDrawer";

type At = { x: number; y: number };
type Menu = { at: At; label: string; entries: MenuEntry[] };
type Result<T> = { ok: true; value?: T } | { ok: false; error: string };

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
        router.refresh();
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
    open("Add to this day", at, slotEntries(trip.items), (action) => {
      if (action === "add-start") show({ kind: "find", purpose: { kind: "add", block: "start", day, startMin } });
      else if (action === "add-stop") show({ kind: "find", purpose: { kind: "add", block: "stop", day, startMin } });
      else if (action === "add-finish") show({ kind: "find", purpose: { kind: "add", block: "finish", day, startMin } });
      else if (action === "add-visit") show({ kind: "find", purpose: { kind: "add-visit", day, startMin } });
      else if (action === "hotel-night") show({ kind: "find", purpose: { kind: "hotel", day, groupId: mainGroup } });
      else if (action === "add-lunch")
        run(
          () => addLunchAction(trip.key, day, startMin),
          (added) => added && show({ kind: "lunch", day, itemId: added.id }),
        );
    });
  }

  function openBlock(item: PlanItem, at: At) {
    const ends = item.kind === "drive" ? driveEnds(blocksOfGroup(trip.items, item.groupId), item, trip) : null;
    const last = item.kind === "drive" ? returnDriveFrom(blocksOfGroup(trip.items, item.groupId), item, trip) : null;
    // A visit's place can be its address: the visit is named by its company.
    const lastName = last?.place ? (last.kind === "visit" ? last.title : last.place.label) : undefined;
    open(item.title, at, blockEntries(item, { canMap: ends !== null, endsAt: lastName }), (action) => {
      if (action === "edit-visit") openVisit(item);
      else if (action === "edit-block") setEditing(item);
      else if (action === "next") show({ kind: "find", purpose: { kind: "next", afterItemId: item.id, afterTitle: item.title, day: item.day } });
      else if (action === "delete") setConfirm(item);
      else if (action === "change-restaurant") show({ kind: "lunch", day: item.day, itemId: item.id });
      else if (action === "open-maps" && ends) window.open(mapsUrl(ends.from, ends.to), "_blank", "noopener");
      // A drop-off at the last stop: the trip ends there, and the drive home goes.
      else if (action === "end-here" && last?.place && lastName) {
        const p = last.place;
        run(() => addBlockAction(trip.key, "finish", { name: lastName, placeId: p.placeId ?? null, lat: p.lat, lng: p.lng, town: p.town ?? null }, { afterItemId: last.id }));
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
              const id = confirm.id;
              setConfirm(null);
              run(() => deleteItemAction(id));
            }}
          />,
          document.body,
        )}
      {typeof document !== "undefined" &&
        editing &&
        createPortal(
          <BlockEditDialog
            key={editing.id}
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

  return { openSlot, openBlock, openNight, edit: setEditing, overlays };
}
