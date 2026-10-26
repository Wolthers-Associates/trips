"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDraggable } from "@dnd-kit/core";
import { planTripAction } from "@/app/trips/[key]/actions";
import type { CompanyHit } from "@/lib/companies/search";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";

type Row = { companyId: string; name: string; detail: string };

function DraggableSupplier({ row, checked, onToggle }: { row: Row; checked: boolean; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `supplier:${row.companyId}`, data: { name: row.name } });
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 50, position: "relative" } : undefined}
      className={`mt-1.5 flex items-start gap-2 rounded-md border border-[#eee] bg-white px-2 py-1.5 ${isDragging ? "shadow-lg" : ""}`}
    >
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5" aria-label={`Include ${row.name}`} />
      <div {...listeners} {...attributes} className="min-w-0 flex-1 cursor-grab">
        <p className="truncate text-xs font-semibold">{row.name}</p>
        <p className="truncate text-[11px] text-[#777]">{row.detail}</p>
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
}: {
  tripKey: string;
  suggestions: SupplierSuggestion[];
  /** Companies already visited in the plan: ticked, so re-planning keeps them. */
  planned?: { companyId: string; name: string }[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => [...new Set(planned.map((p) => p.companyId))]);
  const [extra, setExtra] = useState<Row[]>(() =>
    planned
      .filter((p, i) => !suggestions.some((s) => s.companyId === p.companyId) && planned.findIndex((q) => q.companyId === p.companyId) === i)
      .map((p) => ({ companyId: p.companyId, name: p.name, detail: "in the plan" })),
  );
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CompanyHit[]>([]);
  const [report, setReport] = useState<string[]>([]);
  const [pending, start] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => {
      if (query.trim().length < 2) return setHits([]);
      fetch(`/api/companies/search?role=host&q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => setHits(d.companies ?? []));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const rows: Row[] = [
    ...suggestions.map((s) => ({
      companyId: s.companyId,
      name: s.name,
      detail: [s.town, `${s.bags.toLocaleString("en-US")} bags`, s.lastVisit ? `last visited ${s.lastVisit.slice(0, 4)}` : "never visited"]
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
    <div className="rounded-xl border border-[#e3e3e3] bg-[#fafafa] p-3">
      <h3 className="text-xs font-semibold">Suggested suppliers</h3>
      <p className="text-[11px] text-[#777]">Ranked by bags shipped to this client, from sys contracts</p>
      {rows.length === 0 && <p className="mt-2 text-[11px] text-[#777]">No contracts found for this client in the last 3 years.</p>}
      {rows.map((r) => (
        <DraggableSupplier key={r.companyId} row={r} checked={selected.includes(r.companyId)} onToggle={() => toggle(r.companyId)} />
      ))}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="+ Add a supplier to introduce"
        className="mt-2 w-full rounded-md border border-dashed border-[#2D5A47] bg-white px-2 py-1.5 text-xs placeholder:text-[#2D5A47]"
      />
      {hits.length > 0 && (
        <ul className="mt-1 max-h-40 overflow-auto rounded-md border border-[#eee] bg-white text-xs">
          {hits.filter((h) => !rows.some((r) => r.companyId === h.id)).map((h) => (
            <li key={h.id}>
              <button
                className="w-full px-2 py-1.5 text-left hover:bg-[#f2f4f1]"
                onClick={() => {
                  setExtra([...extra, { companyId: h.id, name: h.name, detail: [h.city, "to introduce"].filter(Boolean).join(" · ") }]);
                  setSelected([...selected, h.id]);
                  setQuery("");
                }}
              >
                {h.name}{h.city && <span className="text-[#777]"> · {h.city}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        onClick={plan}
        disabled={pending || selected.length === 0}
        className="mt-3 w-full rounded-md bg-[#2D5A47] py-1.5 text-xs font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Planning route…" : `Plan route with ${selected.length} supplier${selected.length === 1 ? "" : "s"}`}
      </button>
      {report.length > 0 && (
        <ul className="mt-2 space-y-1 text-[11px] text-[#7a2f29]">
          {report.map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
    </div>
  );
}
