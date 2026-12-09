import type { PlanItem } from "./types";

/** A night at a supplier's farm house: the overnight row carries the company, its title says where. */
export const farmNightTitle = (company: string) => `Overnight · ${company} (farm house)`;

export interface FarmChoice {
  companyId: string;
  name: string;
  note: string;
}

const dayAfter = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
};

/**
 * The farms a night could be spent at, first to last: the day's visits, the latest first (where the day ends),
 * then the next day's, the earliest first (where the morning starts). One row per company.
 */
export function farmChoices(groupItems: PlanItem[], day: string): FarmChoice[] {
  const visits = (d: string) => groupItems.filter((i) => i.kind === "visit" && i.day === d && i.companyId && i.place);
  const byStart = (a: PlanItem, b: PlanItem) => (a.startMin ?? 0) - (b.startMin ?? 0);
  const rows = [
    ...visits(day).sort(byStart).reverse().map((i) => ({ i, note: "Visited this day" })),
    ...visits(dayAfter(day)).sort(byStart).map((i) => ({ i, note: "Visited the next day" })),
  ];
  const seen = new Set<string>();
  const out: FarmChoice[] = [];
  for (const { i, note } of rows) {
    if (seen.has(i.companyId!)) continue;
    seen.add(i.companyId!);
    out.push({ companyId: i.companyId!, name: i.title, note });
  }
  return out;
}
