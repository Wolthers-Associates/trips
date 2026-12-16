import { ITEM_GONE, UNEXPECTED } from "./messages";
import type { EditCall, EditName, EditResult } from "./types";

// Runs one saved edit. The browser sends an edit again when no answer came back, so each of these gives the same plan
// the second time: an added item carries the id the browser gave it, and the rest set a value or delete a row.

const NAMES: Record<EditName, true> = {
  deleteItem: true, addMeal: true, addBlock: true, updateBlock: true, moveItem: true, addVisit: true, setVisitTimes: true,
  setVisitProgramme: true, setVisitStatus: true, setOvernight: true, setFarmNight: true, setMealPlace: true, addLeg: true,
  updateLeg: true, addEvent: true, updateEvent: true, addStopBy: true, setArriveBy: true,
};

export function isEditCall(value: unknown): value is EditCall {
  const v = value as { name?: unknown; args?: unknown } | null;
  return typeof v?.name === "string" && Object.hasOwn(NAMES, v.name) && Array.isArray(v.args);
}

// Each action checks who is asking and what it was given, as it does when the page calls it.
async function call(edit: EditCall): Promise<{ ok: true; value?: unknown } | { ok: false; error: string }> {
  const plan = () => import("@/app/trips/[key]/actions");
  const blocks = () => import("@/app/trips/[key]/block-actions");
  const legs = () => import("@/app/trips/[key]/leg-actions");
  switch (edit.name) {
    case "deleteItem": return (await blocks()).deleteItemAction(...edit.args);
    case "addMeal": return (await blocks()).addMealAction(...edit.args);
    case "addBlock": return (await blocks()).addBlockAction(...edit.args);
    case "updateBlock": return (await blocks()).updateBlockAction(...edit.args);
    case "moveItem": return (await plan()).moveItemAction(...edit.args);
    case "addVisit": return (await plan()).addVisitAction(...edit.args);
    case "setVisitTimes": return (await plan()).setVisitTimesAction(...edit.args);
    case "setVisitProgramme": return (await plan()).setVisitProgrammeAction(...edit.args);
    case "setVisitStatus": return (await plan()).setVisitStatusAction(...edit.args);
    case "setOvernight": return (await plan()).setOvernightAction(...edit.args);
    case "setFarmNight": return (await plan()).setFarmNightAction(...edit.args);
    case "setMealPlace": return (await plan()).setMealPlaceAction(...edit.args);
    case "addLeg": return (await legs()).addLegAction(...edit.args);
    case "updateLeg": return (await legs()).updateLegAction(...edit.args);
    case "addEvent": return (await legs()).addEventAction(...edit.args);
    case "updateEvent": return (await legs()).updateEventAction(...edit.args);
    case "addStopBy": return (await legs()).addStopByAction(...edit.args);
    case "setArriveBy": return (await legs()).setArriveByAction(...edit.args);
  }
}

export async function runPlanEdit(edit: EditCall): Promise<EditResult> {
  const result = await call(edit);
  if (result.ok) return result as EditResult;
  if (result.error === ITEM_GONE) {
    // Deleted already, here or by someone else: what was asked for is done.
    if (edit.name === "deleteItem") return { ok: true };
    return { ...result, code: "GONE" };
  }
  return result.error === UNEXPECTED ? { ...result, code: "UNEXPECTED" } : result;
}
