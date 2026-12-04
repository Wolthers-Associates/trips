"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameTripAction } from "@/app/trips/[key]/actions";
import { ErrorText } from "./StageControl";

// Staff controls for the trip itself, in the calendar's header line.

// The trip's name, as a button: a click turns it into a small form.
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
        aria-label="Rename trip"
        title={title}
        onClick={() => {
          setName(title);
          setError(null);
          setEditing(true);
        }}
        className="block max-w-full truncate text-left hover:underline"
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
          className="w-64 rounded-md border border-cal-field-line px-1.5 py-1 text-sm [@media(hover:none)]:min-h-11"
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
