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
  url: string | null;
  width: number | null;
  height: number | null;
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
  cropEstimate: { crop: string; arabica: number | null; conilon: number | null; addedAt: string } | null;
}
