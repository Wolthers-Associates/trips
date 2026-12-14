"use client";

// Throwaway: does the Pencil draw over a note without typing into it, while a finger still scrolls?
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import LazyNoteEditor from "../LazyNoteEditor";
import { TAP, TONES } from "../tone";
import type { NoteDoc } from "@/lib/notes/types";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const SAMPLE = {
  type: "doc",
  content: [
    para("Arrived at the farm at nine. The owner walked us through the new drying beds before the cupping."),
    para("Harvest is about 70% done; the rain in October slowed the picking on the upper plots."),
    para("Asked about the 2027 crop: flowering looked even, no frost damage so far."),
  ],
} as unknown as NoteDoc;

interface Stats {
  type: string;
  pressure: number;
  perSecond: number;
  palm: number;
}

export default function PencilTest() {
  const tone = TONES.calendar;
  const [pen, setPen] = useState(false);
  const [finger, setFinger] = useState(false);
  const [textChanged, setTextChanged] = useState(false);
  const [stats, setStats] = useState<Stats>({ type: "-", pressure: 0, perSecond: 0, palm: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const penOn = useRef(false);
  const fingerDraws = useRef(false);
  // Pointers now down, by id; and the drawing one's last point.
  const down = useRef(new Map<number, string>());
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const stamps = useRef<number[]>([]);
  const palm = useRef(0);

  useEffect(() => {
    penOn.current = pen;
    if (pen) setTextChanged(false);
  }, [pen]);
  useEffect(() => {
    fingerDraws.current = finger;
  }, [finger]);

  // Keep the canvas's pixels matched to its box.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const fit = () => {
      const r = c.getBoundingClientRect();
      c.width = Math.round(r.width);
      c.height = Math.round(r.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  // Points per second, over the last second.
  useEffect(() => {
    const t = setInterval(() => {
      const cut = performance.now() - 1000;
      stamps.current = stamps.current.filter((s) => s > cut);
      setStats((s) => (s.perSecond === stamps.current.length ? s : { ...s, perSecond: stamps.current.length }));
    }, 500);
    return () => clearInterval(t);
  }, []);

  const draws = (type: string) => type === "pen" || (type === "touch" && fingerDraws.current);

  const segment = (e: ReactPointerEvent<HTMLCanvasElement>, from: { x: number; y: number }) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const r = c.getBoundingClientRect();
    const native = e.nativeEvent;
    const points = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    const list = points.length ? points : [native];
    ctx.strokeStyle = "currentColor";
    ctx.lineCap = "round";
    let prev = from;
    for (const p of list) {
      const x = p.clientX - r.left;
      const y = p.clientY - r.top;
      ctx.lineWidth = 1 + (p.pressure || 0.5) * 5;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      prev = { x, y };
      stamps.current.push(performance.now());
    }
    last.current = { id: e.pointerId, x: prev.x, y: prev.y };
    setStats((s) => ({ ...s, type: e.pointerType, pressure: e.pressure }));
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const penDown = [...down.current.values()].includes("pen");
    down.current.set(e.pointerId, e.pointerType);
    // A touch that begins while a pen is down is a palm.
    if (e.pointerType === "touch" && penDown) {
      palm.current += 1;
      setStats((s) => ({ ...s, type: "touch", palm: palm.current }));
      return;
    }
    if (!draws(e.pointerType)) {
      setStats((s) => ({ ...s, type: e.pointerType }));
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    last.current = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top };
    segment(e, last.current);
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const l = last.current;
    if (!l || l.id !== e.pointerId) return;
    segment(e, l);
  };

  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    down.current.delete(e.pointerId);
    if (last.current?.id === e.pointerId) last.current = null;
  };

  const toggle = (on: boolean) => `${TAP} rounded-lg px-4 text-sm ${on ? tone.primary : tone.secondary}`;

  return (
    <section aria-labelledby="pencil-h">
      <h2 id="pencil-h" className="mb-2 font-medium">
        Test 1: the pen
      </h2>
      <div className="mb-2 flex gap-2">
        <button type="button" aria-pressed={pen} onClick={() => setPen((v) => !v)} className={toggle(pen)}>
          Pen
        </button>
        <button type="button" aria-pressed={finger} onClick={() => setFinger((v) => !v)} className={toggle(finger)}>
          Finger draws
        </button>
      </div>
      <div className="relative">
        <LazyNoteEditor value={SAMPLE} editable={!pen} surface="calendar" label="Pen test note" onChange={() => penOn.current && setTextChanged(true)} />
        {/* Over the editor with Pen on. Touch scrolling stays the page's (touch-action: pan-y), the pen is ours. */}
        <canvas
          ref={canvas}
          aria-label="Drawing layer"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`absolute inset-0 h-full w-full ${pen ? "" : "pointer-events-none"} ${tone.ink}`}
          style={{ touchAction: finger ? "none" : "pan-y" }}
        />
      </div>
      <dl className={`mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm ${tone.ink2}`} aria-live="off">
        <dt>Last pointerType</dt>
        <dd>{stats.type}</dd>
        <dt>Last pressure</dt>
        <dd>{stats.pressure.toFixed(2)}</dd>
        <dt>Points per second</dt>
        <dd>{stats.perSecond}</dd>
        <dt>Touches ignored as palm</dt>
        <dd>{stats.palm}</dd>
        <dt>Text changed while Pen was on</dt>
        <dd>{textChanged ? "YES (Scribble got through)" : "no"}</dd>
      </dl>
    </section>
  );
}
