// Pure: what a meal is called by when it starts. Shared by the calendar (client) and the actions (server).

export type MealName = "Breakfast" | "Lunch" | "Dinner";

const LUNCH_FROM_MIN = 630; // 10:30
const DINNER_FROM_MIN = 1080; // 18:00 (Daniel, 2026-12-08)

export function mealName(startMin: number): MealName {
  if (startMin < LUNCH_FROM_MIN) return "Breakfast";
  if (startMin < DINNER_FROM_MIN) return "Lunch";
  return "Dinner";
}

// Only the titles the app gives: "Lunch", or "Lunch · <restaurant>".
const NAMED = /^(Breakfast|Lunch|Dinner)(?= · |$)/;

/** A meal's title at a new time: "Lunch · Fazenda" moved to 19:00 is "Dinner · Fazenda". Other titles stay. */
export function retitleMeal(title: string, startMin: number): string {
  return NAMED.test(title) ? title.replace(NAMED, mealName(startMin)) : title;
}
