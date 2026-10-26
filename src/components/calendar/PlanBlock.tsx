import { driveDetail } from "@/lib/trips/describe";
import { formatClock } from "@/lib/trips/format";
import type { PlanItem } from "@/lib/trips/types";

// Soft fills, no left accent bar (agreed calendar mockup v3).
export function blockClass(item: PlanItem): string {
  if (item.kind === "drive") return "bg-[#f1f1f1] text-[#555]";
  if (item.kind === "meal") return "bg-[#fdf3e1] text-[#6b5320]";
  if (item.kind === "visit" && item.status === "proposed") return "bg-white border border-dashed border-[#2D5A47] text-[#1a1a1a]";
  if (item.kind === "visit" && item.status === "declined") return "bg-[#f4e4e2] text-[#7a2f29] line-through";
  return "bg-[#e3eee8] text-[#1a1a1a]";
}

const VISIT_STATUS = { confirmed: "Confirmed", proposed: "Awaiting supplier", declined: "Declined" } as const;

export default function PlanBlock({ item, className = "", style }: { item: PlanItem; className?: string; style?: React.CSSProperties }) {
  const range = item.startMin != null && item.endMin != null ? `${formatClock(item.startMin)} – ${formatClock(item.endMin)}` : null;
  return (
    <div className={`h-full overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight ${blockClass(item)} ${className}`} style={style}>
      {item.kind === "drive" ? (
        <>
          <p>{driveDetail(item)}</p>
          {item.roadNames.length > 0 && <p>({item.roadNames.join(", ")})</p>}
        </>
      ) : (
        <>
          <p className="font-semibold">{item.title}</p>
          {item.kind === "visit" && item.place?.town && <p>{item.place.town}</p>}
          {range && <p>{range}</p>}
          {item.kind === "visit" && item.status && <p>{VISIT_STATUS[item.status]}</p>}
        </>
      )}
    </div>
  );
}
