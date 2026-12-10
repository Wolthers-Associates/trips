"use client";

import { memo, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { addNextVisitAction, planTripAction } from "@/app/trips/[key]/actions";
import { companyDisplayName, companyPlace } from "@/lib/companies/display";
import type { CompanyHit } from "@/lib/companies/search";
import type { CompanyGroup } from "@/lib/companies/same-company";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import { skippedDaysNote } from "@/lib/trips/format";
import CompanyGroupList from "./CompanyGroupList";
import NewCompanyDialog from "./NewCompanyDialog";
import SupplierHover from "./SupplierHover";

type Host = { name: string; role: string | null };

/** `other`: not selling to this client, shown greyed under the ranked ones (SupplierSuggestion.other). */
type Row = { companyId: string; name: string; detail: string; other?: boolean };

/** A phone: 600px and under, where the list is a sheet over the calendar and a tap anywhere on a row ticks it. */
/** Lower case, no accents: "Patrocínio" is found by "patrocinio". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const isPhone = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 600px)").matches;

function DraggableSupplier({ row, checked, onToggle, highlighted }: { row: Row; checked: boolean; onToggle: () => void; highlighted?: boolean }) {
  // DndCalendar draws the copy that follows the pointer (DragOverlay); the row stays put, dimmed.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `supplier:${row.companyId}`, data: { name: row.name } });
  return (
    <div
      id={`supplier-row-${row.companyId}`}
      ref={setNodeRef}
      className={`flex items-start gap-2 border-b border-cal-line ${highlighted ? "bg-brand-tint" : "bg-cal-card"} px-3 py-2 [@media(hover:none)]:pr-8 ${isDragging ? "opacity-40" : ""} max-[600px]:min-h-[46px] max-[600px]:items-center max-[600px]:gap-2.5 max-[600px]:border-0 max-[600px]:px-2.5 max-[600px]:py-1.5 ${checked ? "max-[600px]:bg-brand-tint" : ""}`}
    >
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5 max-[600px]:mt-0 max-[600px]:size-[18px] max-[600px]:flex-none max-[600px]:accent-brand" aria-label={`Include ${row.name}`} />
      <div {...listeners} {...attributes} onClick={() => isPhone() && onToggle()} className="min-w-0 flex-1 cursor-grab">
        {/* Greyed until ticked: once in the plan it reads like the rest. */}
        <p className={`truncate text-xs max-[600px]:text-[13.5px] ${row.other && !checked ? "font-medium text-cal-ink-3" : "font-semibold"}`}>{row.name}</p>
        <p className={`truncate text-[11px] text-cal-ink-3 max-[600px]:text-[11.5px] ${row.other && !checked ? "opacity-75" : ""}`}>{row.detail}</p>
      </div>
    </div>
  );
}

// Staff only: suppliers ranked by bags shipped to this client (from sys
// contracts), plus any supplier to introduce. Tick and plan, or drag into a day.
// On a phone (600px and under) it sits in a sheet over the calendar (SupplierSheet,
// which names it): no frame, the rows as one tight card, and Plan route floating
// over the sheet (beside its line at the peek), gone while the ticked ones are just
// what's in the plan already.
// Memoised: the phone's supplier sheet renders on every move of a finger on its handle, the list needn't.
export default memo(SupplierPanel);

function SupplierPanel({
  tripKey,
  suggestions,
  planned = [],
  hosts = {},
  onTicked,
  peek = false,
  onPlanned,
  chaining = false,
}: {
  tripKey: string;
  suggestions: SupplierSuggestion[];
  /** Companies already visited in the plan: ticked, so re-planning keeps them. */
  planned?: { companyId: string; name: string }[];
  /** The host of each company's visit on this trip, for the hover card. */
  hosts?: Record<string, Host>;
  /** Told how many suppliers are ticked, now and on every change (counted on the phone's supplier sheet). */
  onTicked?: (count: number) => void;
  /** On a phone, the sheet is at its peek: Plan route (and its report) only. */
  peek?: boolean;
  /** A route was planned. */
  onPlanned?: () => void;
  /** The plan has blocks already: a supplier ticked goes straight in after the last one. */
  chaining?: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => [...new Set(planned.map((p) => p.companyId))]);
  const [extra, setExtra] = useState<Row[]>(() =>
    planned
      .filter((p, i) => !suggestions.some((s) => s.companyId === p.companyId) && planned.findIndex((q) => q.companyId === p.companyId) === i)
      .map((p) => ({ companyId: p.companyId, name: p.name, detail: "in the plan" })),
  );
  useEffect(() => onTicked?.(selected.length), [selected.length, onTicked]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CompanyGroup[] | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  const [report, setReport] = useState<string[]>([]);
  const [making, setMaking] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Suppliers being added after the last block, one after another: each goes after the one before it.
  const [adding, setAdding] = useState<string[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const plannedIds = new Set(planned.map((p) => p.companyId));

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits(null);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      fetch(`/api/companies/search?q=${encodeURIComponent(query.trim())}&grouped=1`)
        .then((r) => r.json())
        .then((d) => { if (!stale) setHits(d.groups ?? []); })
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
      other: Boolean(s.other),
      detail: (s.other
        ? [
            companyPlace(s.town, s.state),
            s.other.bagsYear > 0 ? `${s.other.bagsYear.toLocaleString("en-US")} bags in 12 months` : null,
            s.other.visits > 1 ? `visited ${s.other.visits}×` : null,
          ]
        : [companyPlace(s.town, s.state), `${s.bags.toLocaleString("en-US")} bags`, s.lastVisit ? `last visited ${s.lastVisit.slice(0, 4)}` : "never visited"]
      )
        .filter(Boolean)
        .join(" · "),
    })),
    ...extra,
  ];
  // The ranked ones and the ones added by hand, then the search, then the greyed others, narrowed as you type.
  const main = rows.filter((r) => !r.other);
  const allOthers = rows.filter((r) => r.other);
  const typed = fold(query).split(/\s+/).filter(Boolean);
  const others = allOthers.filter((r) => typed.every((t) => fold(`${r.name} ${r.detail}`).includes(t)));
  function pickSearched(h: CompanyHit) {
    if (rows.some((r) => r.companyId === h.id)) return goTo(h.id);
    const display = companyDisplayName(h.name, h.fantasyName);
    setExtra([...extra, { companyId: h.id, name: display, detail: [companyPlace(h.city, h.state), "to introduce"].filter(Boolean).join(" · ") }]);
    setSelected([...selected, h.id]);
    setQuery("");
    addNext(h.id, display);
  }

  // Wider screens: the rows run edge to edge across the panel, joined by their lines. Phone: one rounded card.
  // A plain function, not a component: a component made in here would be new each render, remounting the rows.
  function supplierRows(list: Row[]) {
    return (
      <div data-supplier-list="" className="-mx-3 mt-2 border-t border-cal-line max-[600px]:mx-0 max-[600px]:divide-y max-[600px]:divide-cal-line max-[600px]:overflow-hidden max-[600px]:rounded-xl max-[600px]:border max-[600px]:border-cal-line max-[600px]:bg-cal-card">
        {list.map((r) => (
          <SupplierHover key={r.companyId} companyId={r.companyId} tripKey={tripKey} host={hosts[r.companyId] ?? null} touchButton>
            <DraggableSupplier row={r} checked={selected.includes(r.companyId)} onToggle={() => toggle(r.companyId)} highlighted={flash === r.companyId} />
          </SupplierHover>
        ))}
      </div>
    );
  }

  function addNext(id: string, name: string) {
    if (!chaining || plannedIds.has(id)) return;
    setAdding((a) => [...a, name]);
    queue.current = queue.current.then(async () => {
      const result = await addNextVisitAction(tripKey, id).catch(() => ({ ok: false as const, error: "Something went wrong. Try again, or reload the page." }));
      setAdding((a) => a.filter((n) => n !== name));
      if (!result.ok) {
        setReport([result.error]);
        setSelected((s) => s.filter((x) => x !== id));
        return;
      }
      setReport([]);
      router.refresh();
    });
  }

  function toggle(id: string) {
    if (selected.includes(id)) return setSelected((s) => s.filter((x) => x !== id));
    setSelected((s) => [...s, id]);
    addNext(id, rows.find((r) => r.companyId === id)?.name ?? "");
  }
  // The ticked ones are just what's in the plan already: nothing to plan, so a phone doesn't show the button.
  const upToDate = plannedIds.size > 0 && selected.length === plannedIds.size && selected.every((id) => plannedIds.has(id));
  const offPhone = upToDate || selected.length === 0;
  const planLabel = pending ? "Planning route…" : `Plan route with ${selected.length} supplier${selected.length === 1 ? "" : "s"}`;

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
        ...(planned.skippedDays.length ? [skippedDaysNote(planned.skippedDays)] : []),
      ]);
      onPlanned?.();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col rounded-xl border border-cal-border bg-cal-panel lg:h-full lg:min-h-0 lg:rounded-none lg:border-0 max-[600px]:min-h-0 max-[600px]:flex-1 max-[600px]:rounded-none max-[600px]:border-0 max-[600px]:bg-transparent">
      <div data-scroll className={`p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto max-[600px]:min-h-0 max-[600px]:flex-1 max-[600px]:overflow-y-auto max-[600px]:overscroll-contain max-[600px]:pt-0 ${peek ? "max-[600px]:hidden" : ""} ${offPhone ? "max-[600px]:pb-[max(0.75rem,env(safe-area-inset-bottom))]" : "max-[600px]:pb-[calc(3.5rem+max(0.75rem,env(safe-area-inset-bottom)))]"}`}>
      <h3 className="text-xs font-semibold max-[600px]:hidden">Suggested suppliers</h3>
      <p className="text-[11px] text-cal-ink-3 max-[600px]:hidden">Ranked by bags shipped to this client, from sys contracts</p>
      {main.length === 0 && <p className="mt-2 text-[11px] text-cal-ink-3">No contracts found for this client in the last 3 years.</p>}
      {main.length > 0 && supplierRows(main)}
      {/* Search on top of the greyed ones: it narrows them as you type, and finds any other supplier in sys.
          A tick, here or on a match, puts the supplier in the calendar after the last stop. */}
      {allOthers.length > 0 && (
        <p data-other-suppliers="" className="mt-3 text-[11px] text-cal-ink-3">Not selling to this client yet · active with us or often visited</p>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search or add a supplier"
        aria-label="Search suppliers"
        className="mt-2 w-full rounded-md border border-dashed border-accent bg-cal-card px-2 py-1.5 text-base placeholder:text-accent sm:text-xs max-[600px]:rounded-xl max-[600px]:px-3 max-[600px]:py-2.5"
      />
      {others.length > 0 && supplierRows(others)}
      {query.trim() && allOthers.length > 0 && others.length === 0 && (
        <p className="mt-2 text-[11px] text-cal-ink-3">None of the suggested ones match.</p>
      )}
      {hits && (
        <>
          <p className="mt-3 text-[11px] text-cal-ink-3">Other suppliers in sys</p>
          <ul className="mt-1 max-h-48 overflow-auto rounded-md border border-cal-line bg-cal-card text-xs">
            <li><CompanyGroupList groups={hits} onPick={pickSearched} listedIds={rows.map((r) => r.companyId)} /></li>
            <li>
              <button type="button" onClick={() => setMaking(query)} className="block w-full px-2 py-1.5 text-left text-accent hover:bg-cal-chip">
                + New supplier
              </button>
            </li>
          </ul>
        </>
      )}
      </div>
      {making !== null && (
        <NewCompanyDialog kind="company" role="supplier" initialName={making} onCreated={(c) => pickSearched(c)} onClose={() => setMaking(null)} />
      )}
      {/* Wider screens: pinned under the list. Phone: the button floats against the sheet (SupplierSheet is
          its containing block), at the right end of the line at the peek and at the bottom right once pulled
          up; the report sits under the line. */}
      <div data-plan-route="" className="flex-none p-3 pt-0 lg:border-t lg:border-cal-border lg:pt-3 max-[600px]:contents">
      <button
        onClick={plan}
        disabled={pending || selected.length === 0}
        aria-label={planLabel}
        className={`w-full rounded-md bg-brand py-1.5 text-xs font-semibold text-white disabled:opacity-50 max-[600px]:absolute max-[600px]:right-3 max-[600px]:z-10 max-[600px]:w-auto max-[600px]:rounded-full max-[600px]:py-0 ${
          peek
            ? "max-[600px]:top-[1.125rem] max-[600px]:h-8 max-[600px]:px-3.5 max-[600px]:text-[13px]"
            : "max-[600px]:bottom-[max(0.75rem,env(safe-area-inset-bottom))] max-[600px]:h-11 max-[600px]:px-5 max-[600px]:text-sm max-[600px]:shadow-[0_6px_20px_-6px_rgb(0_0_0/0.55)]"
        } ${offPhone ? "max-[600px]:hidden" : ""}`}
      >
        <span className="max-[600px]:hidden">{planLabel}</span>
        <span className="hidden max-[600px]:inline">{pending ? "Planning…" : "Plan route"}</span>
      </button>
      {adding.length > 0 && (
        <p role="status" className="mt-2 text-[11px] text-cal-ink-3 max-[600px]:order-first max-[600px]:mt-0 max-[600px]:px-4 max-[600px]:pb-2">
          Adding {adding.join(", ")} after the last stop…
        </p>
      )}
      {report.length > 0 && (
        <ul className="mt-2 space-y-1 text-[11px] text-cal-error-ink max-[600px]:order-first max-[600px]:mt-0 max-[600px]:px-4 max-[600px]:pb-2">
          {report.map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
      </div>
    </div>
  );
}
