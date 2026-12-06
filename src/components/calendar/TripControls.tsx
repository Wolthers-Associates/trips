"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { deleteTripAction, renameTripAction } from "@/app/trips/[key]/actions";
import { MENU_ROW_DANGER } from "@/components/shell/menu";
import { ErrorText, RenameKey } from "./StageControl";

// Staff controls for the trip itself, in the calendar's header line.

// The trip's name, as a button: a click turns it into a small form. Tap-sized on touch screens, but
// for phones, where it heads two short lines (the dates under it) and is the full width of the name.
export function RenameTrip({ tripKey, title }: { tripKey: string; title: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!editing) {
    return (
      <button
        type="button"
        aria-label={`Rename trip: ${title}`}
        title={title}
        onClick={() => {
          setName(title);
          setError(null);
          setEditing(true);
        }}
        className="block max-w-full truncate text-left hover:underline [@media(hover:none)]:min-[601px]:min-h-11"
      >
        {title}
      </button>
    );
  }

  return (
    <span className="inline-flex flex-none items-center gap-2 text-xs font-normal">
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const result = await renameTripAction(tripKey, name);
            if (!result.ok) return setError(result.error);
            router.refresh();
            setEditing(false);
          });
        }}
      >
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
          }}
          aria-label="Trip name"
          className="w-64 max-w-[60vw] rounded-md border border-cal-field-line px-1.5 py-1 text-sm [@media(hover:none)]:min-h-11"
        />
        <button disabled={pending} className="rounded-md bg-brand px-2 py-1 text-white disabled:opacity-60 [@media(hover:none)]:min-h-11">
          Save name
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-cal-ink-2 hover:underline [@media(hover:none)]:min-h-11">
          Cancel
        </button>
      </form>
      {error && <ErrorText text={error} />}
    </span>
  );
}

// "Delete trip": a link-style button (a menu row in the ☰ menu) that opens a dialog asking for the trip's key.
export function DeleteTrip({ tripKey, title, inMenu = false }: { tripKey: string; title: string; inMenu?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const matches = typed.trim().toUpperCase() === tripKey.toUpperCase();
  const close = () => {
    if (!pending) setOpen(false);
  };
  const label = `Type ${tripKey} to confirm`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTyped("");
          setError(null);
          setOpen(true);
        }}
        className={inMenu ? MENU_ROW_DANGER : "text-[13px] text-accent hover:underline [@media(hover:none)]:min-h-11"}
      >
        Delete trip
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={close}>
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label={`Delete ${title}`}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  close();
                }
              }}
              className="w-full max-w-sm rounded-xl border border-cal-border bg-cal-card p-4 shadow-xl"
            >
              <p className="text-sm text-cal-ink">{`Delete ${title} (${tripKey})? This removes its plan, people and comments for good.`}</p>
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                aria-label={label}
                placeholder={label}
                className="mt-3 w-full rounded-md border border-cal-field-line px-2 py-1.5 font-mono text-sm [@media(hover:none)]:min-h-11"
              />
              {error && (
                <p role="alert" className="mt-2 text-sm text-red-600">
                  {error}
                </p>
              )}
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={close}
                  disabled={pending}
                  className="rounded-lg border border-cal-border bg-cal-card px-3 py-2 text-sm text-cal-ink disabled:opacity-60 [@media(hover:none)]:min-h-11"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!matches || pending}
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const result = await deleteTripAction(tripKey, typed);
                      if (!result.ok) return setError(result.error);
                      router.replace("/");
                    })
                  }
                  className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-60 [@media(hover:none)]:min-h-11"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

// On a phone the calendar's header line keeps only the two views, Itinerary view and Email overview:
// renaming the key and deleting the trip move to the ☰ menu (AppBar's pageActions), side by side.
export function TripMenuActions({ tripKey, title }: { tripKey: string; title: string }) {
  return (
    <div className="grid grid-cols-2">
      <RenameKey tripKey={tripKey} inMenu />
      <DeleteTrip tripKey={tripKey} title={title} inMenu />
    </div>
  );
}
