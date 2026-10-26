import type { Place } from "@/lib/trips/types";

export const TRIP_KEY_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,19}$/;

export interface TravellerInput {
  contactId?: string;
  name?: string;
  email?: string;
  companyId?: string;
}

export interface CreateTripInput {
  title: string;
  clientIds: string[];
  staffIds: string[];
  travellers: TravellerInput[];
  startDate: string;
  endDate: string;
  startPlace: Place;
  endPlace: Place | null;
  key?: string;
}

export type Validation = { ok: true; value: CreateTripInput } | { ok: false; errors: Record<string, string> };

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

// Only what a trip can't exist without. Staff, travellers, hosts, drivers
// and the schedule are all filled in later and never block saving.
export function validateCreateTrip(input: CreateTripInput): Validation {
  const errors: Record<string, string> = {};
  const title = (input.title ?? "").trim();
  const key = input.key?.trim().toUpperCase() || undefined;

  if (!title) errors.title = "Give the trip a title.";
  if (!input.clientIds?.length) errors.clientIds = "Pick the client who is coming.";
  if (!isDate(input.startDate)) errors.startDate = "Pick a start date.";
  if (!isDate(input.endDate)) errors.endDate = "Pick an end date.";
  else if (isDate(input.startDate) && input.endDate < input.startDate) errors.endDate = "The trip ends before it starts.";
  if (!input.startPlace || typeof input.startPlace.lat !== "number") errors.startPlace = "Pick where the trip starts.";
  if (key && !TRIP_KEY_PATTERN.test(key)) errors.key = "Use 2–20 letters, numbers, dashes or underscores.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { ...input, title, key } };
}
