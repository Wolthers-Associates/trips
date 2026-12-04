import { blockBox, GRID, laneBox } from "@/lib/planner/layout";
import { formatShortDate, tripDays } from "@/lib/trips/format";
import { PLACE_KINDS, type PlaceKind, type PlanItem, type TripView } from "@/lib/trips/types";
import PlanBlock from "./PlanBlock";

export type BlockRenderer = (item: PlanItem, box: React.CSSProperties) => React.ReactNode;
export type ColumnRenderer = (day: string, children: React.ReactNode) => React.ReactNode;
export type OvernightRenderer = (day: string, overnight: PlanItem | undefined) => React.ReactNode;

// The day names and the hotel row never scroll; they only keep the gutter.
const FIXED_PART = "lg:overflow-hidden lg:[scrollbar-gutter:stable]";

const HOURS = Array.from({ length: GRID.toHour - GRID.fromHour }, (_, i) => GRID.fromHour + i);

function dayRoute(items: PlanItem[]): string {
  const towns = items.filter((i) => (i.kind === "visit" || PLACE_KINDS.includes(i.kind as PlaceKind)) && i.place?.town).map((i) => i.place!.town!);
  const unique = towns.filter((t, i) => towns.indexOf(t) === i);
  return unique.length > 1 ? `${unique[0]} → ${unique[unique.length - 1]}` : (unique[0] ?? "");
}

const BedIcon = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto">
    <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />
  </svg>
);

// A Teams-style week: one column per trip day, hours down the side, an
// overnight row under each day. Editing wraps columns and blocks via the
// render props; without them the grid is read-only. Three stacked grids share
// one column template inside one horizontal scroller; the middle one (the
// hours) is `bodyRef` and scrolls vertically when the hours don't fit. From
// 1024px wide all three reserve the same scrollbar gutter, so the day names and
// the hotel row line up with the hours whether or not those scroll, and the
// container is at least as wide as the grid, so none of the three scrolls
// sideways on its own.
export default function WeekGrid({
  trip,
  pxPerHour = GRID.pxPerHour,
  bodyRef,
  renderBlock,
  renderColumn,
  renderOvernight,
}: {
  trip: TripView;
  pxPerHour?: number;
  bodyRef?: React.Ref<HTMLDivElement>;
  renderBlock?: BlockRenderer;
  renderColumn?: ColumnRenderer;
  renderOvernight?: OvernightRenderer;
}) {
  const days = tripDays(trip.startDate, trip.endDate);
  const groupIndex = new Map(trip.groups.map((g, i) => [g.id, i]));
  const lanes = trip.groups.length;
  const height = (GRID.toHour - GRID.fromHour) * pxPerHour;
  const template = { gridTemplateColumns: `44px repeat(${days.length}, minmax(150px, 1fr))` };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-x-auto">
      <div className="flex min-h-0 min-w-[720px] flex-1 flex-col lg:min-w-min">
        <div className={`grid ${FIXED_PART}`} style={template}>
          <div />
          {days.map((day) => (
            <div key={day} className="border-b border-l border-cal-line px-2 py-2 text-xs font-semibold">
              {formatShortDate(day)}
              <span className="block font-normal text-cal-ink-3">{dayRoute(trip.items.filter((i) => i.day === day))}</span>
            </div>
          ))}
        </div>

        <div ref={bodyRef} className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden lg:[scrollbar-gutter:stable]">
          <div className="grid" style={template}>
            <div className="relative" style={{ height }}>
              {HOURS.map((h) => (
                <div key={h} className="-translate-y-1.5 pr-1.5 text-right text-[10px] text-cal-faint lg:first:translate-y-0" style={{ height: pxPerHour }}>
                  {String(h).padStart(2, "0")}
                </div>
              ))}
            </div>

            {days.map((day) => {
              const blocks = trip.items
                .filter((i) => i.day === day && i.kind !== "overnight" && i.startMin != null)
                .map((item) => {
                  const { top, height: h } = blockBox(item.startMin!, item.endMin ?? item.startMin! + 30, { pxPerHour });
                  const lane = laneBox(groupIndex.get(item.groupId) ?? 0, lanes);
                  const box: React.CSSProperties = {
                    position: "absolute",
                    top,
                    height: h,
                    left: `calc(${lane.leftPct}% + 3px)`,
                    width: `calc(${lane.widthPct}% - 6px)`,
                  };
                  return (
                    <div key={item.id}>{renderBlock ? renderBlock(item, box) : <PlanBlock item={item} style={box} />}</div>
                  );
                });
              const column = (
                <div
                  className="relative border-l border-cal-line"
                  style={{
                    height,
                    backgroundImage: `repeating-linear-gradient(var(--t-cal-card) 0 ${pxPerHour - 1}px, var(--t-cal-hour) ${pxPerHour - 1}px ${pxPerHour}px)`,
                  }}
                >
                  {blocks}
                </div>
              );
              return <div key={day}>{renderColumn ? renderColumn(day, column) : column}</div>;
            })}
          </div>
        </div>

        <div className={`grid ${FIXED_PART}`} style={template}>
          <div className="flex items-center justify-center border-t border-cal-line text-cal-faint">
            <BedIcon />
          </div>
          {days.map((day) => {
            const overnight = trip.items.find((i) => i.day === day && i.kind === "overnight");
            return (
              <div key={day} className="border-l border-t border-cal-line px-2 py-2 text-[11px] text-cal-ink-2">
                {renderOvernight ? renderOvernight(day, overnight) : overnight ? overnight.title.replace("Overnight · ", "Overnight: ") : ""}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
