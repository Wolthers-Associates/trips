import { driveDetail, isWalk } from "@/lib/trips/describe";
import { formatClock } from "@/lib/trips/format";
import { PlaneIcon, TrainIcon, WalkIcon } from "./LegIcons";
import { isPlaceKind, type PlanItem } from "@/lib/trips/types";

const isPlace = (item: PlanItem) => isPlaceKind(item.kind);

// Soft fills, no left accent bar (agreed calendar mockup v3).
export function blockClass(item: PlanItem): string {
  if (item.kind === "drive") return "bg-cal-drive text-cal-ink-2";
  if (item.kind === "flight") return "bg-cal-flight text-cal-flight-ink";
  if (item.kind === "train") return "bg-cal-train text-cal-train-ink";
  if (item.kind === "event") return "bg-cal-event text-cal-event-ink";
  if (item.kind === "meal") return "bg-cal-meal text-cal-meal-ink";
  if (isPlace(item)) return "bg-cal-card border border-cal-swatch-line text-cal-ink";
  if (item.kind === "visit" && item.status === "proposed") return "bg-cal-card border border-dashed border-accent text-cal-ink";
  if (item.kind === "visit" && item.status === "declined") return "bg-cal-error text-cal-error-ink line-through";
  return "bg-cal-visit text-cal-visit-ink";
}

const VISIT_STATUS = { confirmed: "Confirmed", proposed: "Awaiting supplier", declined: "Declined" } as const;

export default function PlanBlock({ item, warning, className = "", style }: { item: PlanItem; warning?: string | null; className?: string; style?: React.CSSProperties }) {
  const range = item.startMin != null && item.endMin != null ? `${formatClock(item.startMin)} – ${formatClock(item.endMin)}` : null;
  const leg = item.kind === "flight" || item.kind === "train";
  // A flight's landing piece says when it lands; the first piece of an overnight one, when it leaves.
  const legTime = item.piece === "last" && item.endMin != null ? `lands ${formatClock(item.endMin)}` : item.piece === "first" && item.endMin === 1440 && item.startMin != null ? `leaves ${formatClock(item.startMin)}` : range;
  return (
    <div className={`h-full overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight ${warning && item.kind === "drive" ? "bg-cal-error text-cal-error-ink" : blockClass(item)} ${className}`} style={style}>
      {item.kind === "drive" ? (
        <>
          {warning && <p className="font-semibold">{warning}</p>}
          <p>{isWalk(item) && <WalkIcon />}{driveDetail(item)}</p>
          {item.roadNames.length > 0 && <p>({item.roadNames.join(", ")})</p>}
        </>
      ) : leg ? (
        <>
          <p className="font-semibold">{item.kind === "flight" ? <PlaneIcon /> : <TrainIcon />}{item.title}</p>
          {legTime && <p>{legTime}</p>}
        </>
      ) : item.kind === "event" ? (
        <>
          <p className="text-[9px] uppercase tracking-wide">Event</p>
          <p className="font-semibold">{item.title}</p>
          {range && <p>{range}</p>}
          {item.subtitle && <p>{item.subtitle}</p>}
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
