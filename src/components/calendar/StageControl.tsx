"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameTripKeyAction, setStageAction } from "@/app/trips/[key]/actions";
import { STAGE_LABEL } from "@/lib/trips/format";
import type { TripStage } from "@/lib/trips/types";
import { MENU_ROW } from "@/components/shell/menu";

// Staff controls in the calendar's header line. Each keeps its own pending
// state and error, shown beside it.

// Capped, so a long message can't push the rest of the one-line header off the card.
export function ErrorText({ text }: { text: string }) {
  return (
    <span title={text} className="max-w-48 truncate text-red-600">
      {text}
    </span>
  );
}

export function StageSelect({ tripKey, stage }: { tripKey: string; stage: TripStage }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <span className="inline-flex flex-none items-center gap-2 text-xs">
      <label className="inline-flex items-center text-cal-ink-2">
        {/* For screen readers only: the stage's name says what it is. */}
        <span className="sr-only">Stage</span>
        <select
          value={stage}
          disabled={pending}
          onChange={(e) =>
            start(async () => {
              setError(null);
              const result = await setStageAction(tripKey, e.target.value as TripStage);
              if (!result.ok) return setError(result.error);
              router.refresh();
            })
          }
          className="rounded-full border border-cal-field-line bg-cal-card px-1.5 py-0.5 text-xs text-cal-ink max-[600px]:h-9 max-[600px]:rounded-lg max-[600px]:px-2 max-[600px]:text-[13px]"
        >
          {(Object.keys(STAGE_LABEL) as TripStage[]).map((s) => (
            <option key={s} value={s}>{STAGE_LABEL[s]}</option>
          ))}
        </select>
      </label>
      {error && <ErrorText text={error} />}
    </span>
  );
}

export function RenameKey({ tripKey, inMenu = false }: { tripKey: string; /** In the ☰ menu on a phone: a row beside Delete trip, its form across the menu's width. */ inMenu?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState(tripKey);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <span className={`${inMenu ? `grid ${editing ? "col-span-2 gap-1 px-2.5 py-1.5" : ""}` : "inline-flex flex-none items-center gap-2"} text-xs`}>
      {editing ? (
        <form
          className={`flex items-center gap-1.5 ${inMenu ? "flex-wrap" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const result = await renameTripKeyAction(tripKey, key);
              if (!result.ok) return setError(result.error);
              router.replace(`/trips/${result.value}/calendar`);
            });
          }}
        >
          <input
            value={key}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
            aria-label="New trip key"
            className="w-32 rounded-md border border-cal-field-line px-1.5 py-1 font-mono [@media(hover:none)]:min-h-11"
          />
          <button disabled={pending} className="rounded-md bg-brand px-2 py-1 text-white disabled:opacity-60 [@media(hover:none)]:min-h-11">Save key</button>
          <span className="text-cal-ink-3">Old links keep working.</span>
        </form>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className={inMenu ? MENU_ROW : "text-[13px] text-accent hover:underline"}>
          Rename key
        </button>
      )}
      {error && <ErrorText text={error} />}
    </span>
  );
}
