// Client-safe: no server imports here. What the "add a section" menu offers; each entry's blocks are already
// in the shape cleanDoc outputs, so they can go straight into a note.
import { templateById } from "./templates";
import type { NoteDoc } from "./types";

export interface SectionKind {
  id: "blank" | "actions" | "cupping" | "swot" | "crop";
  label: string;
  staffOnly?: boolean;
  /** null: the kind opens a panel instead of adding blocks. */
  blocks: NoteDoc[] | null;
}

const text = (t: string): NoteDoc => ({ type: "text", text: t });
const empty = (): NoteDoc => ({ type: "paragraph" });
const heading = (level: 2 | 3, t?: string): NoteDoc => ({
  type: "heading",
  attrs: { level },
  ...(t ? { content: [text(t)] } : {}),
});
const emptyTasks = (): NoteDoc => ({
  type: "taskList",
  content: [{ type: "taskItem", attrs: { checked: false }, content: [empty()] }],
});

// The Cupping template is the source of truth for that kind; a copy, so nobody shares its objects.
const cuppingBlocks = (): NoteDoc[] => JSON.parse(JSON.stringify(templateById("cupping")!.doc.content)) as NoteDoc[];

export const SECTION_KINDS: SectionKind[] = [
  { id: "blank", label: "Blank section", blocks: [heading(2), empty()] },
  { id: "actions", label: "Action items", blocks: [heading(2, "Action items"), emptyTasks()] },
  { id: "cupping", label: "Cupping notes", blocks: cuppingBlocks() },
  {
    id: "swot",
    label: "SWOT",
    blocks: [
      heading(2, "SWOT"),
      ...["Strengths", "Weaknesses", "Opportunities", "Threats"].flatMap((t) => [heading(3, t), empty()]),
    ],
  },
  { id: "crop", label: "Crop estimate", staffOnly: true, blocks: null },
];
