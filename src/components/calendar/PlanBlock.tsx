import { driveDetail } from "@/lib/trips/describe";
import { formatClock } from "@/lib/trips/format";
import { PLACE_KINDS, type PlaceKind, type PlanItem } from "@/lib/trips/types";

const isPlace = (item: PlanItem) => PLACE_KINDS.includes(item.kind as PlaceKind);

// Soft fills, no left accent bar (agreed calendar mockup v3).
export function blockClass(item: PlanItem): string {
  if (item.kind === "drive") return "bg-cal-drive text-cal-ink-2";
  if (item.kind === "meal") return "bg-cal-meal text-cal-meal-ink";
  if (isPlace(item)) return "bg-cal-card border border-cal-swatch-line text-cal-ink";
  if (item.kind === "visit" && item.status === "proposed") return "bg-cal-card border border-dashed border-accent text-cal-ink";
  if (item.kind === "visit" && item.status === "declined") return "bg-cal-error text-cal-error-ink line-through";
  return "bg-cal-visit text-cal-visit-ink";
}

const VISIT_STATUS = { confirmed: "Confirmed", proposed: "Awaiting supplier", declined: "Declined" } as const;

export default function PlanBlock({ item, warning, className = "", style }: { item: PlanItem; warning?: string | null; className?: string; style?: React.CSSProperties }) {
  const range = item.startMin != null && item.endMin != null ? `${formatClock(item.startMin)} – ${formatClock(item.endMin)}` : null;
  return (
    <div className={`h-full overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight ${warning && item.kind === "drive" ? "bg-cal-error text-cal-error-ink" : blockClass(item)} ${className}`} style={style}>
      {item.kind === "drive" ? (
        <>
          {warning && <p className="font-semibold">{warning}</p>}
          <p>{driveDetail(item)}</p>
          {item.roadNames.length > 0 && <p>({item.roadNames.join(", ")})</p>}
        </>
      ) : (
        <>
          <p className="font-semibold">{item.title}</p>
          {(item.kind === "visit" || isPlace(item)) && item.place?.town && <p>{item.place.town}</p>}
          {range && <p>{range}</p>}
          {item.kind === "visit" && item.status && <p>{VISIT_STATUS[item.status]}</p>}
        </>
      )}
    </div>
  );
}
