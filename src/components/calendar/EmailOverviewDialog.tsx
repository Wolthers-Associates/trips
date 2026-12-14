"use client";

import { useEffect, useState, useTransition } from "react";
import { previewOverviewAction, sendOverviewAction } from "@/app/trips/[key]/actions";

export default function EmailOverviewDialog({
  tripKey,
  defaultTo,
  defaultIntro,
  onClose,
}: {
  tripKey: string;
  defaultTo: string[];
  defaultIntro: string;
  onClose: () => void;
}) {
  const [to, setTo] = useState(defaultTo.join(", "));
  const [intro, setIntro] = useState(defaultIntro);
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [sending, startSend] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => previewOverviewAction(tripKey, intro).then(setHtml), 300);
    return () => clearTimeout(t);
  }, [tripKey, intro]);

  function send() {
    startSend(async () => {
      const result = await sendOverviewAction(tripKey, { to: to.split(/[,;\s]+/), intro });
      setStatus(result.ok ? "Sent." : (result.error ?? "Not sent."));
      if (result.ok) setTimeout(onClose, 900);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal aria-label="Email overview">
      <div className="flex h-[calc(100dvh-2rem)] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-cal-card text-cal-ink shadow-2xl">
        <div className="flex items-center border-b border-cal-border px-5 py-3">
          <h2 className="font-semibold">Email overview to the client</h2>
          <button onClick={onClose} className="ml-auto text-sm text-cal-muted" aria-label="Close">Close</button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="block text-sm">
            <span className="text-cal-muted">To</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-cal-field-line px-3 py-2" placeholder="name@company.com, …" />
          </label>
          <label className="block text-sm">
            <span className="text-cal-muted">Opening</span>
            <textarea value={intro} onChange={(e) => setIntro(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-cal-field-line px-3 py-2" />
          </label>
        </div>
        <iframe title="Email preview" srcDoc={html} className="min-h-0 flex-1 border-y border-cal-border bg-[#f4f4f4]" />
        <div className="flex items-center gap-3 px-5 py-3">
          {/* The email carries the itinerary as a PDF too, for those who'd rather not open the site. */}
          <a
            href={`/trips/${encodeURIComponent(tripKey)}/itinerary.pdf?intro=${encodeURIComponent(intro)}`}
            target="_blank"
            rel="noopener"
            className="text-sm text-accent hover:underline"
          >
            PDF attached · preview
          </a>
          {status && <span className="text-sm text-cal-muted">{status}</span>}
          <button onClick={send} disabled={sending} className="ml-auto rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
