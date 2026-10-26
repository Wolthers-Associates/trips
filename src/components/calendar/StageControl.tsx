"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameTripKeyAction, setStageAction } from "@/app/trips/[key]/actions";
import type { TripStage } from "@/lib/trips/types";
import { STAGE_LABEL } from "./CalendarHeader";

export default function StageControl({ tripKey, stage }: { tripKey: string; stage: TripStage }) {
  const router = useRouter();
  const [editingKey, setEditingKey] = useState(false);
  const [key, setKey] = useState(tripKey);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[#eee] px-4 py-2 text-xs">
      <label className="flex items-center gap-1.5 text-[#555]">
        Stage
        <select
          value={stage}
          disabled={pending}
          onChange={(e) => start(async () => {
            await setStageAction(tripKey, e.target.value as TripStage);
            router.refresh();
          })}
          className="rounded-md border border-[#ddd] px-1.5 py-1"
        >
          {(Object.keys(STAGE_LABEL) as TripStage[]).map((s) => (
            <option key={s} value={s}>{STAGE_LABEL[s]}</option>
          ))}
        </select>
      </label>
      {editingKey ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              try {
                const next = await renameTripKeyAction(tripKey, key);
                router.replace(`/trips/${next}/calendar`);
              } catch (err) {
                const code = (err as Error).message;
                setError(code === "KEY_TAKEN" ? "Another trip uses that key." : "Use 2–20 letters, numbers, dashes or underscores.");
              }
            });
          }}
        >
          <input value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} className="w-32 rounded-md border border-[#ddd] px-1.5 py-1 font-mono" />
          <button className="rounded-md bg-[#2D5A47] px-2 py-1 text-white">Save key</button>
          <span className="text-[#777]">Old links keep working.</span>
        </form>
      ) : (
        <button onClick={() => setEditingKey(true)} className="text-[#2D5A47] hover:underline">Rename trip key</button>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </div>
  );
}
