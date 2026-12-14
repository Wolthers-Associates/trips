"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { MeetingInfo } from "@/lib/notes/types";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

type Hit = {
  id: string;
  name: string;
  fantasyName: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
};

const MAX_TITLE = 120;
const SEARCH_DELAY_MS = 250;
const SHOWN = 6;

const nameOf = (c: Hit) => c.fantasyName?.trim() || c.name;
const placeOf = (c: Hit) =>
  [c.city, c.state || c.country].filter(Boolean).join(", ");

// A meeting note's own details, above its text: what the meeting was, and who it was with (a company in sys, or
// none). Both optional. The company is found as on the planner (staff only, from 2 letters); with no signal the
// search says so, and the company can be added later.
export default function MeetingDetails({
  value,
  onChange,
  surface,
  disabled = false,
}: {
  value: MeetingInfo;
  onChange: (next: MeetingInfo) => void;
  surface: NotesSurface;
  disabled?: boolean;
}) {
  const tone = TONES[surface];
  const titleId = useId();
  const withId = useId();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searchState, setSearchState] = useState<
    "idle" | "searching" | "none" | "offline"
  >("idle");
  const ticket = useRef(0);

  useEffect(() => {
    const q = query.trim();
    const mine = ++ticket.current;
    if (q.length < 2) {
      setHits([]);
      setSearchState("idle");
      return;
    }
    setSearchState("searching");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/companies/search?q=${encodeURIComponent(q)}`,
          { cache: "no-store" },
        );
        if (mine !== ticket.current) return;
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { companies?: Hit[] };
        const found = Array.isArray(body.companies)
          ? body.companies.slice(0, SHOWN)
          : [];
        setHits(found);
        setSearchState(found.length ? "idle" : "none");
      } catch {
        if (mine !== ticket.current) return;
        setHits([]);
        setSearchState("offline");
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  function pick(c: Hit) {
    onChange({ ...value, companyId: c.id, companyName: nameOf(c) });
    setQuery("");
    setHits([]);
  }

  const field = `w-full rounded-md border px-2.5 py-1.5 text-sm ${tone.field} ${NO_ZOOM} ${TAP}`;
  return (
    <div data-meeting-details="" className="grid gap-2 sm:grid-cols-2">
      <div>
        <label
          htmlFor={titleId}
          className={`mb-0.5 block text-xs font-medium ${tone.dim}`}
        >
          What was it?
        </label>
        <input
          id={titleId}
          type="text"
          value={value.title}
          maxLength={MAX_TITLE}
          disabled={disabled}
          placeholder="Dinner with the buyers, car to Varginha…"
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          className={field}
        />
      </div>
      <div>
        <label
          htmlFor={withId}
          className={`mb-0.5 block text-xs font-medium ${tone.dim}`}
        >
          With
        </label>
        {value.companyId ? (
          <div
            className={`flex items-center gap-2 rounded-md border px-2.5 py-1 text-sm ${tone.field} ${TAP}`}
          >
            <span id={withId} className="min-w-0 flex-1 truncate">
              {value.companyName ?? "A company"}
            </span>
            <button
              type="button"
              disabled={disabled}
              aria-label={`Remove ${value.companyName ?? "the company"}`}
              onClick={() =>
                onChange({ ...value, companyId: null, companyName: null })
              }
              className={`flex-none rounded px-1.5 text-base leading-none ${tone.dim} ${TAP}`}
            >
              ×
            </button>
          </div>
        ) : (
          <>
            <input
              id={withId}
              type="search"
              value={query}
              disabled={disabled}
              autoComplete="off"
              placeholder="A company (optional)"
              onChange={(e) => setQuery(e.target.value)}
              className={field}
            />
            {hits.length > 0 && (
              <ul
                aria-label="Companies found"
                className={`mt-1 overflow-hidden rounded-md border ${tone.line}`}
              >
                {hits.map((c) => (
                  <li
                    key={c.id}
                    className={`border-b last:border-b-0 ${tone.line}`}
                  >
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => pick(c)}
                      className={`block w-full px-2.5 py-1.5 text-left text-sm ${TAP}`}
                    >
                      <span className={tone.ink}>{nameOf(c)}</span>
                      {placeOf(c) && (
                        <span className={`ml-1.5 text-xs ${tone.dim}`}>
                          {placeOf(c)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchState === "none" && (
              <p className={`mt-1 text-xs ${tone.dim}`}>
                No company by that name in sys.
              </p>
            )}
            {searchState === "offline" && (
              <p className={`mt-1 text-xs ${tone.dim}`}>
                No signal to search. Add the company later.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
