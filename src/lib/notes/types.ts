// Client-safe: no server imports here.
export type TranscriptStatus = "pending" | "done" | "failed" | "empty";

export interface NoteDoc {
  type: string;
  attrs?: Record<string, unknown>;
  content?: NoteDoc[];
  text?: string;
  marks?: { type: string }[];
}

export interface NotePhoto {
  id: string;
  /** The photo itself (up to 2,000 px), for the larger view; a signed link that expires after an hour. */
  url: string | null;
  /** The 320 px copy the cards show; null if none is stored, and the card shows `url`. */
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  transcript: string | null;
  status: TranscriptStatus;
}

export interface NoteRecording {
  id: string;
  /** One press of Record up to Stop; a take is cut into parts. */
  takeId: string;
  part: number;
  /** A signed link that expires after an hour; null while the file isn't in Storage yet. */
  url: string | null;
  mimeType: string;
  durationMs: number | null;
  recordedAt: string;
  transcript: string | null;
  status: TranscriptStatus;
}

/** What a meeting note says about itself; a visit note has none (its visit says it). */
export interface MeetingInfo {
  /** What the meeting was ("Dinner with the buyers"); empty for none, shown as "Meeting". */
  title: string;
  /** Who it was with: a company in sys, or none (a talk between ourselves). */
  companyId: string | null;
  /** The company's name as the planner shows it; null with no company. */
  companyName: string | null;
}

export interface VisitNote {
  id: string;
  /** A note on a company visit, or a meeting note on a trip's day (meeting-notes-on-trips design). */
  kind: "visit" | "meeting";
  planItemId: string | null;
  /** The visited company; a meeting note's company, or null. */
  companyId: string | null;
  /** A meeting note's title and company; null on a visit note. */
  meeting: MeetingInfo | null;
  content: NoteDoc;
  text: string;
  template: string | null;
  /** A visit note: shared with the host. A meeting note: open to everyone on the trip (off: Wolthers only). */
  shareWithHost: boolean;
  authorName: string;
  mine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
  photos: NotePhoto[];
  recordings: NoteRecording[];
  cropEstimate: { crop: string; arabica: number | null; conilon: number | null; addedAt: string } | null;
}
