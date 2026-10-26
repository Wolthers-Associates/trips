import { blockBox, GRID, laneBox } from "@/lib/planner/layout";
import { formatShortDate, tripDays } from "@/lib/trips/format";
import type { PlanItem, TripView } from "@/lib/trips/types";
import PlanBlock from "./PlanBlock";

export type BlockRenderer = (item: PlanItem, box: React.CSSProperties) => React.ReactNode;
export type ColumnRenderer = (day: string, children: React.ReactNode) => React.ReactNode;
export type OvernightRenderer = (day: string, overnight: PlanItem | undefined) => React.ReactNode;

const HOURS = Array.from({ length: GRID.toHour - GRID.fromHour }, (_, i) => GRID.fromHour + i);
const HEIGHT = (GRID.toHour - GRID.fromHour) * GRID.pxPerHour;

function dayRoute(items: PlanItem[]): string {
  const towns = items.filter((i) => i.kind === "visit" && i.place?.town).map((i) => i.place!.town!);
  const unique = towns.filter((t, i) => towns.indexOf(t) === i);
  return unique.length > 1 ? `${unique[0]} → ${unique[unique.length - 1]}` : (unique[0] ?? "");
}

// A Teams-style week: one column per trip day, hours down the side, an
// overnight row under each day. Editing wraps columns and blocks via the
// render props; without them the grid is read-only.
export default function WeekGrid({
  trip,
  renderBlock,
  renderColumn,
  renderOvernight,
}: {
  trip: TripView;
  renderBlock?: BlockRenderer;
  renderColumn?: ColumnRenderer;
  renderOvernight?: OvernightRenderer;
}) {
  const days = tripDays(trip.startDate, trip.endDate);
  const groupIndex = new Map(trip.groups.map((g, i) => [g.id, i]));
  const lanes = trip.groups.length;

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[720px]" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(150px, 1fr))` }}>
        <div />
        {days.map((day) => (
          <div key={day} className="border-b border-l border-[#eee] px-2 py-2 text-xs font-semibold">
            {formatShortDate(day)}
            <span className="block font-normal text-[#777]">{dayRoute(trip.items.filter((i) => i.day === day))}</span>
          </div>
        ))}

        <div className="relative" style={{ height: HEIGHT }}>
          {HOURS.map((h) => (
            <div key={h} className="-translate-y-1.5 pr-1.5 text-right text-[10px] text-[#999]" style={{ height: GRID.pxPerHour }}>
              {String(h).padStart(2, "0")}
            </div>
          ))}
        </div>

        {days.map((day) => {
          const blocks = trip.items
            .filter((i) => i.day === day && i.kind !== "overnight" && i.startMin != null)
            .map((item) => {
              const { top, height } = blockBox(item.startMin!, item.endMin ?? item.startMin! + 30);
              const lane = laneBox(groupIndex.get(item.groupId) ?? 0, lanes);
              const box: React.CSSProperties = {
                position: "absolute",
                top,
                height,
                left: `calc(${lane.leftPct}% + 3px)`,
                width: `calc(${lane.widthPct}% - 6px)`,
              };
              return (
                <div key={item.id}>{renderBlock ? renderBlock(item, box) : <PlanBlock item={item} style={box} />}</div>
              );
            });
          const column = (
            <div
              className="relative border-l border-[#eee]"
              style={{
                height: HEIGHT,
                backgroundImage: `repeating-linear-gradient(#fff 0 ${GRID.pxPerHour - 1}px, #f2f2f2 ${GRID.pxPerHour - 1}px ${GRID.pxPerHour}px)`,
              }}
            >
              {blocks}
            </div>
          );
          return <div key={day}>{renderColumn ? renderColumn(day, column) : column}</div>;
        })}

        <div />
        {days.map((day) => {
          const overnight = trip.items.find((i) => i.day === day && i.kind === "overnight");
          return (
            <div key={day} className="border-l border-t border-[#eee] px-2 py-2 text-[11px] text-[#555]">
              {renderOvernight ? renderOvernight(day, overnight) : overnight ? overnight.title.replace("Overnight · ", "Overnight: ") : ""}
            </div>
          );
        })}
      </div>
    </div>
  );
}
