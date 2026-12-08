import { driveDetail, isWalk } from "@/lib/trips/describe";
import { formatClock } from "@/lib/trips/format";
import { includesLunch, programmeRows } from "@/lib/trips/programme";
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

// About how tall a visit block's heading is (title, town, times, status), in px.
const HEADING_PX = 56;

/**
 * A visit's programme inside its block (agreed mockup, 2026-12-08): the parts follow the heading, each under a
 * dashed line and as tall as its time on the grid, so a long block lines its parts up near their times. Nothing
 * overlaps: a part never starts before the one above it ends.
 */
function Programme({ item, pxPerHour }: { item: PlanItem; pxPerHour?: number }) {
  const rows = programmeRows(item.programme, item.startMin, item.endMin);
  if (!rows.length) return null;
  const px = (min: number) => (pxPerHour ? (min * pxPerHour) / 60 : 0);
  return (
    <div className="mt-0.5">
      {rows.map((r, i) => {
        // The first part shares its time with the heading above it.
        const tall = px(r.endMin - r.startMin) - (i === 0 ? HEADING_PX - px(r.startMin - item.startMin!) : 0);
        return (
          <p key={r.startMin} className={i > 0 ? "border-t border-dashed border-current/40 pt-0.5" : ""} style={i < rows.length - 1 ? { minHeight: Math.max(0, tall) } : undefined}>
            <span className="mr-1 opacity-80">{formatClock(r.startMin)}</span>
            <span className={includesLunch([{ at: 0, label: r.label, person: null }]) ? "text-cal-meal-ink" : "font-medium"}>{r.label}</span>
            {r.person && <span className="block opacity-80">with {r.person}</span>}
          </p>
        );
      })}
    </div>
  );
}

export default function PlanBlock({ item, warning, className = "", style, pxPerHour }: {
  item: PlanItem;
  warning?: string | null;
  className?: string;
  style?: React.CSSProperties;
  /** The grid's scale, to put a visit's programme at its times. */
  pxPerHour?: number;
}) {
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
          {item.kind === "visit" && <Programme item={item} pxPerHour={pxPerHour} />}
        </>
      )}
    </div>
  );
}
