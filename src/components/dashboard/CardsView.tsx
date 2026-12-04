import type { Audience } from "@/components/shell/menu";
import type { TripCard } from "@/lib/trips/dashboard-model";
import AddTripBar from "./AddTripBar";
import { plural } from "./bits";
import TripCardView from "./TripCardView";

const grid = "grid grid-cols-3 gap-5 max-[1050px]:grid-cols-2 max-[700px]:grid-cols-1 max-[600px]:gap-2.5";

export default function CardsView({
  current,
  past,
  searching,
  audience = "staff",
}: {
  current: TripCard[];
  past: TripCard[];
  searching: boolean;
  audience?: Audience;
}) {
  const staff = audience === "staff";
  return (
    <section>
      {/* The "+" bar hangs off the first card (or the empty box), so it always matches its height.
          Below 1360px it needs room on the left; clients have no bar, so their cards stay in line with the headings. */}
      <div className={staff ? "max-[1360px]:pl-14 max-[600px]:pl-0" : undefined}>
        <div className={grid}>
          {current.length === 0 ? (
            <div className="relative col-span-full">
              {staff && <AddTripBar />}
              <div className="rounded-[14px] border border-dashed border-line bg-card px-6 py-10 text-center text-sm text-ink-3 max-[600px]:rounded-none max-[600px]:border-x-0">
                {searching ? "No upcoming trips match your search" : "No upcoming trips"}
              </div>
            </div>
          ) : (
            current.map((card, i) =>
              i === 0 ? (
                <div key={card.key} className="relative">
                  {staff && <AddTripBar />}
                  <TripCardView card={card} audience={audience} />
                </div>
              ) : (
                <TripCardView key={card.key} card={card} audience={audience} />
              ),
            )
          )}
        </div>
      </div>

      {past.length > 0 && (
        <>
          <div className="mb-3.5 mt-10 flex items-baseline gap-2.5 max-[600px]:mt-[30px] max-[600px]:px-4">
            <h2 className="m-0 text-base font-semibold tracking-[-0.01em]">Past</h2>
            <span className="text-[13px] text-ink-3">{plural(past.length, "trip")}</span>
          </div>
          <div className={grid}>
            {past.map((card) => (
              <TripCardView key={card.key} card={card} past audience={audience} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
