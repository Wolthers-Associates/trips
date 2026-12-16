"use client";

import { useEffect, useState, useTransition } from "react";
import { useOutbox } from "@/components/shell/PlanSync";
import { previewOverviewAction, sendOverviewAction } from "@/app/trips/[key]/actions";

const NO_PREVIEW = "The preview didn't load. Is there signal?";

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
  // The email is made from the saved plan: changes still on this device would be missing from it.
  const unsaved = useOutbox().edits.filter((e) => e.tripKey === tripKey && e.state !== "sent").length;

  useEffect(() => {
    const t = setTimeout(
      () =>
        previewOverviewAction(tripKey, intro)
          .then((page) => {
            setHtml(page);
            setStatus((s) => (s === NO_PREVIEW ? null : s));
          })
          .catch(() => setStatus(NO_PREVIEW)),
      300,
    );
    return () => clearTimeout(t);
  }, [tripKey, intro, unsaved]);

  function send() {
    startSend(async () => {
      // Not tried again by itself: an email whose answer got lost may have gone out.
      const result = await sendOverviewAction(tripKey, { to: to.split(/[,;\s]+/), intro }).catch(() => ({ ok: false, error: "No answer, so it may not have been sent. Check before sending again." }));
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
        {unsaved > 0 && (
          <p role="status" className="mx-5 mb-3 rounded-md bg-cal-error px-3 py-2 text-sm text-cal-error-ink">
            {unsaved === 1 ? "A change is" : `${unsaved} changes are`} still on this device and would be missing from the email. You can send it once saved.
          </p>
        )}
        <iframe title="Email preview" srcDoc={html} className="min-h-0 flex-1 border-y border-cal-border bg-[#f4f4f4]" />
        <div className="flex flex-wrap items-center gap-3 px-5 py-3">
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
          <button onClick={send} disabled={sending || unsaved > 0} className="ml-auto rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
