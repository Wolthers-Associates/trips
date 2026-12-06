"use client";

import { useEffect, useState } from "react";
import { companyPlace } from "@/lib/companies/display";
import type { SupplierStats } from "@/lib/suppliers/stats";

// Staff only: sales numbers for one supplier. Fetched on demand, kept for the life of the page.
const cache = new Map<string, SupplierStats | null>();
const inflight = new Map<string, Promise<SupplierStats | null>>();

export function resetSupplierStatsCache() {
  cache.clear();
  inflight.clear();
}

function load(companyId: string, tripKey: string): Promise<SupplierStats | null> {
  const key = `${tripKey}:${companyId}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = fetch(`/api/suppliers/${encodeURIComponent(companyId)}/stats?trip=${encodeURIComponent(tripKey)}`)
    .then(async (r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`stats ${r.status}`);
      const d = (await r.json()) as { stats: SupplierStats };
      return d.stats;
    })
    .then((stats) => {
      cache.set(key, stats);
      return stats;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function useSupplierStats(companyId: string, tripKey: string): SupplierStats | null | "loading" | "error" {
  const key = `${tripKey}:${companyId}`;
  const [failed, setFailed] = useState<string | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    if (cache.has(key)) return;
    let live = true;
    load(companyId, tripKey)
      .then(() => live && bump((n) => n + 1))
      .catch(() => live && setFailed(key));
    return () => {
      live = false;
    };
  }, [key, companyId, tripKey]);
  if (cache.has(key)) return cache.get(key) ?? null;
  return failed === key ? "error" : "loading";
}

const num = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;

function lastVisitLabel(date: string | null): string {
  if (!date) return "Never";
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "Never";
  return new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", year: "numeric" }).format(d);
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-cal-ink-3">{label}</div>
      <div className="text-[13px] font-semibold">{value}</div>
    </div>
  );
}

export default function SupplierCard({
  companyId,
  tripKey,
  host,
  hostPicker,
  inPanel = false,
}: {
  companyId: string;
  tripKey: string;
  host: { name: string; role: string | null } | null;
  hostPicker?: React.ReactNode;
  /** Inside the visit panel: no name or town (the panel's heading gives them) and no frame, so it spans the panel. */
  inPanel?: boolean;
}) {
  const stats = useSupplierStats(companyId, tripKey);
  const year = new Intl.DateTimeFormat("en", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date());
  const data = typeof stats === "object" && stats !== null ? stats : null;
  // The trade name only, never the legal name.
  const place = data ? companyPlace(data.town, data.state) : null;

  return (
    <div className={`w-full text-cal-ink ${inPanel ? "" : "rounded-xl border border-cal-border bg-cal-card p-3.5"}`}>
      {!inPanel && data && <div className="text-sm font-semibold">{data.name}</div>}
      {!inPanel && place && <div className="text-[11px] text-cal-ink-3">{place}</div>}
      <div className={`${inPanel ? "" : "mt-2 "}flex items-center gap-2 rounded-lg bg-cal-hl px-2 py-1.5`}>
        {hostPicker ? (
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-cal-ink-3">Hosted by</div>
            {hostPicker}
          </div>
        ) : host ? (
          <>
            <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-brand text-[10px] font-semibold text-white">{initials(host.name)}</span>
            <div className="min-w-0">
              <div className="text-[11px] text-cal-ink-3">Hosted by</div>
              <div className="text-[12.5px] font-semibold">{host.name}{host.role ? ` (${host.role})` : ""}</div>
            </div>
          </>
        ) : (
          <div className="text-[12.5px] text-cal-ink-2">No host chosen yet</div>
        )}
      </div>
      {data ? (
        <div className="mt-2.5 grid gap-2">
          <Figure label={`${year}, all clients`} value={`${plural(data.bagsYearAll, "bag")} · ${plural(data.contractsYearAll, "contract")}`} />
          <Figure label={`${year}, this client`} value={`${plural(data.bagsYearClients, "bag")} · ${plural(data.contractsYearClients, "contract")}`} />
          <Figure label="3 years, this client" value={plural(data.bags3yClients, "bag")} />
          <Figure label="Last visit" value={lastVisitLabel(data.lastVisit)} />
        </div>
      ) : (
        <p className="mt-2.5 text-[11px] text-cal-ink-3">{stats === "loading" ? "Loading…" : "Couldn't load the numbers."}</p>
      )}
      <div className="mt-2.5 border-t border-cal-line pt-2 text-[11px] text-cal-ink-3">Staff only · from sys contracts</div>
    </div>
  );
}
