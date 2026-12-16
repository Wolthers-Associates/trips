"use client";

import { useState } from "react";
import { feedLinks } from "@/lib/trips/feed-links";

const ROW = "flex min-h-11 w-full items-center rounded px-3 text-left text-sm text-it-ink hover:bg-it-chip";

/** Puts the trip in the reader's own calendar, where it follows changes to the plan. */
// The list hangs from the card's row (its `relative` parent), not from the word, so it stays on a phone's screen.
export default function SubscribeMenu({ tripKey }: { tripKey: string }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const links = feedLinks(tripKey);

  async function copy() {
    try {
      await navigator.clipboard.writeText(links.url);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <details>
      <summary className="cursor-pointer list-none text-sm text-it-link hover:text-it-link-hover [&::-webkit-details-marker]:hidden">Subscribe</summary>
      <div className="absolute right-0 z-40 mt-2 w-64 rounded-lg border border-it-line bg-it-card p-1 shadow-lg">
        <a href={links.apple} className={ROW}>iPhone, iPad or Mac</a>
        <a href={links.google} target="_blank" rel="noreferrer" className={ROW}>Google Calendar</a>
        <a href={links.outlook} target="_blank" rel="noreferrer" className={ROW}>Outlook</a>
        <button type="button" onClick={copy} className={ROW}>
          <span aria-live="polite">{copied === "yes" ? "Link copied" : "Copy calendar link"}</span>
        </button>
        {copied === "failed" && <p className="break-all px-3 pb-2 text-xs text-it-dim">{links.url}</p>}
        <p className="border-t border-it-line px-3 py-2 text-xs text-it-dim">
          Follows changes to the plan. Your calendar decides how often it checks; Google can take several hours. For Google, use a computer.
        </p>
      </div>
    </details>
  );
}
