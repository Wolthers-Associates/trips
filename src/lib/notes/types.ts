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

export interface VisitNote {
  id: string;
  planItemId: string | null;
  companyId: string;
  content: NoteDoc;
  text: string;
  template: string | null;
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
