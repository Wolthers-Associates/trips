"use client";

import { useId, useState } from "react";
import { addCropEstimateAction } from "@/app/trips/[key]/note-actions";
import { cropOnIso, isAfterTomorrow, nextCrop } from "@/lib/crop-estimates/crop";
import { formatNoteTime } from "@/lib/notes/format";
import type { VisitNote } from "@/lib/notes/types";
import { COPY } from "./NotePhotos";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

type Sent = NonNullable<VisitNote["cropEstimate"]>;

const BAGS = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const bagsText = (v: number | null) => (v === null || Number.isNaN(v) ? "—" : BAGS.format(v));

/** What was typed, in million bags: null when blank, NaN when it isn't a number. "4,2" is 4.2; ".5" and "4." count. */
function parseBags(text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(t) ? Number(t.replace(",", ".")) : Number.NaN;
}

/** As the server checks them (sys keeps three decimals): what's wrong with the figures, or null. */
function figuresProblem(arabica: number | null, conilon: number | null): string | null {
  if (Number.isNaN(arabica)) return "Type arabica as a number, like 4.2.";
  if (Number.isNaN(conilon)) return "Type conilon as a number, like 1.5.";
  if (arabica === null && conilon === null) return "Give arabica, conilon or both.";
  const inRange = (v: number | null) => v === null || (Math.round(v * 1000) / 1000 > 0 && Math.round(v * 1000) / 1000 < 150);
  if (!inRange(arabica) || !inRange(conilon)) return "Figures are million bags, between 0 and 150.";
  return null;
}

function totalOf(arabica: number | null, conilon: number | null): number | null {
  return arabica === null && conilon === null ? null : (arabica ?? 0) + (conilon ?? 0);
}

/** The day a note's estimate was added, as the note screen's band says it ("14 Dec 2026"; formatNoteTime gives "14 Dec 2026, 14:00"). */
export const addedDay = (addedAt: string, timeZone: string) => formatNoteTime(addedAt, timeZone).split(",")[0];

/** Whether More offers the box: an estimate already sent always shows; otherwise not before the visit (sys refuses a day after tomorrow). */
export const cropOffered = (note: VisitNote, visitDay: string) => note.cropEstimate !== null || !isAfterTomorrow(visitDay, new Date());

// Staff only (VisitNotes renders it for staff): sends the crop estimate a host gave on the visit to sys, once per note.
// Open by itself on a Crop and harvest report note, or when the note screen's More opened it; otherwise behind
// "Add crop estimate". Not offered on a visit more than a day ahead. Once sent it shows what went, and is corrected in sys.
export default function CropEstimateBox({
  note,
  visitDay,
  companyName,
  surface,
  timeZone = "America/Sao_Paulo",
  startOpen = false,
  onAdded,
}: {
  note: VisitNote;
  /** The visit's day (YYYY-MM-DD): its crop and the next are offered. */
  visitDay: string;
  /** The visited company, as fantasy_name ?? name. */
  companyName: string;
  surface: NotesSurface;
  /** The trip's clock, for the day it was added. */
  timeZone?: string;
  /** Opened from the note screen's More: the form is up at once, not behind "Add crop estimate". */
  startOpen?: boolean;
  onAdded?: () => void;
}) {
  const tone = TONES[surface];
  const id = useId();
  const [open, setOpen] = useState(startOpen || note.template === "crop-report");
  // The visit's crop is picked to start with, as in sys's own form; the next is one tap away.
  const [crop, setCrop] = useState(() => cropOnIso(visitDay));
  const [arabica, setArabica] = useState("");
  const [conilon, setConilon] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Sent | null>(null);
  const label = `Crop estimate from ${companyName}`;

  const sent = added ?? note.cropEstimate;
  if (sent) {
    return (
      <section aria-label={label} className="mt-2 text-xs">
        <p className={`font-medium ${tone.ink}`}>Added to crop estimates · {addedDay(sent.addedAt, timeZone)}</p>
        <p className={`tabular-nums ${tone.dim}`}>
          {sent.crop} · Arabica {bagsText(sent.arabica)} · Conilon {bagsText(sent.conilon)} · Total {bagsText(totalOf(sent.arabica, sent.conilon))} million bags
        </p>
      </section>
    );
  }

  // Not before the visit: sys refuses a given_on after tomorrow, and so does the action.
  if (isAfterTomorrow(visitDay, new Date())) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`-mx-2 mt-1 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${tone.dim} ${TAP}`}
      >
        <span aria-hidden="true" className="text-sm leading-none">+</span>
        Add crop estimate
      </button>
    );
  }

  const a = parseBags(arabica);
  const c = parseBags(conilon);
  const visitCrop = cropOnIso(visitDay);
  const crops = [visitCrop, nextCrop(visitCrop)];

  async function add() {
    // Said here, before the server is asked.
    const problem = figuresProblem(a, c);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const res = await addCropEstimateAction(note.id, { crop, arabica: a, conilon: c });
      if (!res.ok) return setError(res.error);
      setAdded({ crop, arabica: a, conilon: c, addedAt: res.value?.addedAt ?? new Date().toISOString() });
      onAdded?.();
    } catch {
      setError(COPY.offline);
    } finally {
      setBusy(false);
    }
  }

  const field = `mt-0.5 block w-full rounded-md border px-2 py-1.5 text-xs tabular-nums ${tone.field} ${TAP} ${NO_ZOOM}`;
  return (
    <section aria-label={label} className={`mt-2 space-y-2 rounded-md border p-2 text-xs ${tone.line}`}>
      <div>
        <p className={`font-semibold ${tone.ink}`}>Crop estimate</p>
        <p className={tone.dim}>{companyName} · million 60-kg bags</p>
      </div>
      <div role="group" aria-label="Crop" className="flex gap-1">
        {crops.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={crop === x}
            onClick={() => setCrop(x)}
            className={`rounded-md px-3 py-1 font-medium tabular-nums ${tone.secondary} ${tone.pressed} ${TAP}`}
          >
            {x}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${id}-arabica`} className={tone.ink2}>
            Arabica
          </label>
          <input id={`${id}-arabica`} inputMode="decimal" autoComplete="off" value={arabica} onChange={(e) => setArabica(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-conilon`} className={tone.ink2}>
            Conilon
          </label>
          <input id={`${id}-conilon`} inputMode="decimal" autoComplete="off" value={conilon} onChange={(e) => setConilon(e.target.value)} className={field} />
        </div>
      </div>
      <p aria-live="polite" className={`tabular-nums ${tone.ink2}`}>
        Total {bagsText(Number.isNaN(a) || Number.isNaN(c) ? null : totalOf(a, c))}
      </p>
      {error && (
        <p role="alert" className={tone.error}>
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void add()}
        className={`w-full rounded-md px-3 py-1.5 font-semibold disabled:opacity-50 sm:w-auto ${tone.primary} ${TAP}`}
      >
        {busy ? "Adding…" : "Add to crop estimates"}
      </button>
    </section>
  );
}
