import type { Piece } from "./segments";
import type { ProgrammePart } from "./programme";

export type TripStage = "draft" | "sent" | "approved" | "confirmed";
export type PlanItemKind = "visit" | "drive" | "meal" | "overnight" | "other" | "start" | "finish" | "stop" | "flight" | "train" | "event";
export const LEG_KINDS = ["flight", "train"] as const;
export type LegKind = (typeof LEG_KINDS)[number];
export function isLegKind(kind: string): kind is LegKind {
  return (LEG_KINDS as readonly string[]).includes(kind);
}
export const PLACE_KINDS = ["start", "stop", "finish"] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
export function isPlaceKind(kind: string): kind is PlaceKind {
  return (PLACE_KINDS as readonly string[]).includes(kind);
}
export type VisitStatus = "proposed" | "confirmed" | "declined";
export type LocationPrecision = "address" | "city" | "pin" | "place";

export interface Place {
  label: string;
  lat: number;
  lng: number;
  town?: string | null;
  placeId?: string | null;
}

export interface PlanItem {
  id: string;
  groupId: string;
  day: string;
  kind: PlanItemKind;
  startMin: number | null;
  endMin: number | null;
  title: string;
  subtitle: string | null;
  companyId: string | null;
  place: Place | null;
  locationPrecision: LocationPrecision | null;
  status: VisitStatus | null;
  /** A visit to one of our own (Wolthers) offices: always confirmed, and no supplier figures. */
  ours?: boolean;
  /** Staff only: null for public viewers. */
  statusNote: string | null;
  /** Staff only: null for public viewers. */
  notes: string | null;
  distanceM: number | null;
  durationS: number | null;
  roadNames: string[];
  polyline: string | null;
  isEstimate: boolean;
  sort: number;
  /** Staff only: null for everyone else. */
  hostContactId: string | null;
  /** Shown to everyone. */
  hostName: string | null;
  /** Staff only: null for everyone else. */
  hostRole: string | null;
  /** Flights and trains: where it lands. */
  toPlace?: Place | null;
  /** Flights, trains and events that end on a later day. */
  endDay?: string | null;
  /** Flight or train number, or booking code. Null for public viewers. */
  bookingRef?: string | null;
  /** A drive into this block done on foot. */
  arriveBy?: "walk" | null;
  /** IANA zone of `place` and `toPlace`, worked out on the server. */
  zone?: string | null;
  toZone?: string | null;
  /** Visits: suggested times inside the visit, seen by everyone who can see the trip. */
  programme?: ProgrammePart[];
  /** Only on the per-day copies of a multi-day row: which part of it this is. */
  piece?: Piece;
}

export interface TripView {
  id: string;
  key: string;
  title: string;
  description: string | null;
  tripType: string;
  startDate: string;
  endDate: string;
  stage: TripStage;
  changedSinceSent: boolean;
  startPlace: Place | null;
  endPlace: Place | null;
  clients: { id: string; name: string }[];
  staff: { id: string; name: string; email: string | null }[];
  travellers: TripPerson[];
  /** Get the trip's emails but don't travel. */
  copied: TripPerson[];
  groups: { id: string; name: string }[];
  items: PlanItem[];
}

/** A traveller, or someone copied on the trip's emails. */
export interface TripPerson {
  id: string;
  name: string;
  /** Staff only: null for everyone else. */
  email: string | null;
  companyName: string | null;
  /** The sys contact this person is, if any. */
  contactId: string | null;
  /** Name and email come from sys (a contact or a user), so they are changed there, not on the trip. */
  fromSys: boolean;
}
