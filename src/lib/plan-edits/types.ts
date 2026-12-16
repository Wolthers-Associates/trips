import type * as blocks from "@/app/trips/[key]/block-actions";
import type * as legs from "@/app/trips/[key]/leg-actions";
import type * as plan from "@/app/trips/[key]/actions";

// Every change to a trip's schedule that the calendar can save with no signal. The browser keeps one of these until
// the server has answered it (outbox.ts); the server runs it (run.ts). Types only: nothing here reaches the bundle.

interface PlanActions {
  deleteItem: typeof blocks.deleteItemAction;
  addMeal: typeof blocks.addMealAction;
  addBlock: typeof blocks.addBlockAction;
  updateBlock: typeof blocks.updateBlockAction;
  moveItem: typeof plan.moveItemAction;
  addVisit: typeof plan.addVisitAction;
  setVisitTimes: typeof plan.setVisitTimesAction;
  setVisitProgramme: typeof plan.setVisitProgrammeAction;
  setVisitStatus: typeof plan.setVisitStatusAction;
  setOvernight: typeof plan.setOvernightAction;
  setFarmNight: typeof plan.setFarmNightAction;
  setMealPlace: typeof plan.setMealPlaceAction;
  addLeg: typeof legs.addLegAction;
  updateLeg: typeof legs.updateLegAction;
  addEvent: typeof legs.addEventAction;
  updateEvent: typeof legs.updateEventAction;
  addStopBy: typeof legs.addStopByAction;
  setArriveBy: typeof legs.setArriveByAction;
}

export type EditName = keyof PlanActions;
export type EditArgs<N extends EditName> = Parameters<PlanActions[N]>;
export type EditCall = { [N in EditName]: { name: N; args: EditArgs<N> } }[EditName];

export type EditResult = { ok: true; value?: { id: string; title?: string } } | { ok: false; error: string; code?: "GONE" | "UNEXPECTED" };
