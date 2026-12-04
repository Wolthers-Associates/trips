"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { planTripAction } from "@/app/trips/[key]/actions";
import { companyDisplayName, companyPlace } from "@/lib/companies/display";
import { SYS_COMPANIES_URL } from "@/components/shell/menu";
import type { CompanyHit } from "@/lib/companies/search";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import SupplierHover from "./SupplierHover";

type Host = { name: string; role: string | null };

type Row = { companyId: string; name: string; detail: string };

function DraggableSupplier({ row, checked, onToggle, highlighted }: { row: Row; checked: boolean; onToggle: () => void; highlighted?: boolean }) {
  // DndCalendar draws the copy that follows the pointer (DragOverlay); the row stays put, dimmed.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `supplier:${row.companyId}`, data: { name: row.name } });
  return (
    <div
      id={`supplier-row-${row.companyId}`}
      ref={setNodeRef}
      className={`mt-1.5 flex items-start gap-2 rounded-md border border-cal-line ${highlighted ? "bg-brand-tint" : "bg-cal-card"} px-2 py-1.5 [@media(hover:none)]:pr-8 ${isDragging ? "opacity-40" : ""}`}
    >
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5" aria-label={`Include ${row.name}`} />
      <div {...listeners} {...attributes} className="min-w-0 flex-1 cursor-grab">
        <p className="truncate text-xs font-semibold">{row.name}</p>
        <p className="truncate text-[11px] text-cal-ink-3">{row.detail}</p>
      </div>
    </div>
  );
}

// Staff only: suppliers ranked by bags shipped to this client (from sys
// contracts), plus any supplier to introduce. Tick and plan, or drag into a day.
export default function SupplierPanel({
  tripKey,
  suggestions,
  planned = [],
  hosts = {},
}: {
  tripKey: string;
  suggestions: SupplierSuggestion[];
  /** Companies already visited in the plan: ticked, so re-planning keeps them. */
  planned?: { companyId: string; name: string }[];
  /** The host of each company's visit on this trip, for the hover card. */
  hosts?: Record<string, Host>;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => [...new Set(planned.map((p) => p.companyId))]);
  const [extra, setExtra] = useState<Row[]>(() =>
    planned
      .filter((p, i) => !suggestions.some((s) => s.companyId === p.companyId) && planned.findIndex((q) => q.companyId === p.companyId) === i)
      .map((p) => ({ companyId: p.companyId, name: p.name, detail: "in the plan" })),
  );
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CompanyHit[] | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  const [report, setReport] = useState<string[]>([]);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits(null);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      fetch(`/api/companies/search?q=${encodeURIComponent(query.trim())}`)
        .then((r) => r.json())
        .then((d) => { if (!stale) setHits(d.companies ?? []); })
        .catch(() => { if (!stale) setHits([]); });
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [query]);

  function goTo(id: string) {
    document.getElementById(`supplier-row-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setFlash(id);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 1500);
    setQuery("");
  }

  const rows: Row[] = [
    ...suggestions.map((s) => ({
      companyId: s.companyId,
      name: s.name,
      detail: [companyPlace(s.town, s.state), `${s.bags.toLocaleString("en-US")} bags`, s.lastVisit ? `last visited ${s.lastVisit.slice(0, 4)}` : "never visited"]
        .filter(Boolean)
        .join(" · "),
    })),
    ...extra,
  ];
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  function plan() {
    start(async () => {
      let result = await planTripAction(tripKey, selected, false);
      if (result.ok && result.value?.status === "needs_confirm") {
        if (!window.confirm("This trip already has a plan. Replace it with a new route? Confirmed visits and chosen hotels are kept.")) return;
        result = await planTripAction(tripKey, selected, true);
      }
      if (!result.ok) return setReport([result.error]);
      const planned = result.value!;
      setReport([
        ...planned.unlocated.map((u) => `${u.name}: needs location (no address or city in sys)`),
        ...planned.unscheduled.map((u) => `${u.name}: didn't fit in the trip's days`),
      ]);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col rounded-xl border border-cal-border bg-cal-panel lg:h-full lg:min-h-0 lg:rounded-none lg:border-0">
      <div data-scroll className="p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      <h3 className="text-xs font-semibold">Suggested suppliers</h3>
      <p className="text-[11px] text-cal-ink-3">Ranked by bags shipped to this client, from sys contracts</p>
      {rows.length === 0 && <p className="mt-2 text-[11px] text-cal-ink-3">No contracts found for this client in the last 3 years.</p>}
      {rows.map((r) => (
        <SupplierHover key={r.companyId} companyId={r.companyId} tripKey={tripKey} host={hosts[r.companyId] ?? null} touchButton>
          <DraggableSupplier row={r} checked={selected.includes(r.companyId)} onToggle={() => toggle(r.companyId)} highlighted={flash === r.companyId} />
        </SupplierHover>
      ))}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="+ Add a supplier"
        className="mt-2 w-full rounded-md border border-dashed border-accent bg-cal-card px-2 py-1.5 text-xs placeholder:text-accent"
      />
      {hits && (
        <ul className="mt-1 max-h-40 overflow-auto rounded-md border border-cal-line bg-cal-card text-xs">
          {hits.map((h) => {
            const display = companyDisplayName(h.name, h.fantasyName);
            const legal = display !== h.name ? h.name : null;
            const place = companyPlace(h.city, h.state);
            const sub = [place, legal].filter(Boolean).join(" · ");
            const tip = [display, legal, h.address?.trim(), [place, h.country?.trim()].filter(Boolean).join(", ")].filter(Boolean).join("\n");
            const listed = rows.some((r) => r.companyId === h.id);
            return (
              <li key={h.id}>
                <button
                  title={tip}
                  className="flex w-full items-start justify-between gap-2 px-2 py-1.5 text-left hover:bg-cal-chip"
                  onClick={() => {
                    if (listed) return goTo(h.id);
                    setExtra([...extra, { companyId: h.id, name: display, detail: [companyPlace(h.city, h.state), "to introduce"].filter(Boolean).join(" · ") }]);
                    setSelected([...selected, h.id]);
                    setQuery("");
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{display}</span>
                    {sub && <span className="block truncate text-[11px] text-cal-ink-3">{sub}</span>}
                  </span>
                  {listed && <span className="shrink-0 text-[11px] text-accent">in the list ↑</span>}
                </button>
              </li>
            );
          })}
          <li>
            <a href={SYS_COMPANIES_URL} target="_blank" rel="noreferrer" className="block px-2 py-1.5 text-accent hover:bg-cal-chip">
              + New company in sys ↗
            </a>
          </li>
        </ul>
      )}
      </div>
      <div className="flex-none p-3 pt-0 lg:border-t lg:border-cal-border lg:pt-3">
      <button
        onClick={plan}
        disabled={pending || selected.length === 0}
        className="w-full rounded-md bg-brand py-1.5 text-xs font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Planning route…" : `Plan route with ${selected.length} supplier${selected.length === 1 ? "" : "s"}`}
      </button>
      {report.length > 0 && (
        <ul className="mt-2 space-y-1 text-[11px] text-cal-error-ink">
          {report.map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
      </div>
    </div>
  );
}
