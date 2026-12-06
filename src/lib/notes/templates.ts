// Client-safe: no server imports here. Each doc is already in the shape cleanDoc outputs.
import type { NoteDoc } from "./types";

export interface NoteTemplate {
  id: string;
  name: string;
  doc: NoteDoc;
}

const text = (t: string): NoteDoc => ({ type: "text", text: t });
const empty = (): NoteDoc => ({ type: "paragraph" });
const para = (t: string): NoteDoc => ({ type: "paragraph", content: [text(t)] });
const heading = (t: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [text(t)] });
const sections = (names: string[]): NoteDoc[] => names.flatMap((n) => [heading(n), empty()]);
const taskList = (item?: string): NoteDoc => ({
  type: "taskList",
  content: [{ type: "taskItem", attrs: { checked: false }, content: [item ? para(item) : empty()] }],
});
const bullets = (items: string[]): NoteDoc => ({
  type: "bulletList",
  content: items.map((i) => ({ type: "listItem", content: [para(i)] })),
});
const doc = (content: NoteDoc[]): NoteDoc => ({ type: "doc", content });

export const TEMPLATES: NoteTemplate[] = [
  {
    id: "supplier-visit",
    name: "Supplier visit",
    doc: doc([
      ...sections([
        "Attendees", "The company", "Crop and volumes", "Quality", "Prices and offers",
        "Logistics and certifications",
      ]),
      heading("Next steps"),
      taskList(),
    ]),
  },
  {
    id: "minutes",
    name: "Meeting minutes",
    doc: doc([
      ...sections(["Attendees", "Agenda", "Discussion", "Decisions"]),
      heading("Action items"),
      taskList("Who · what · by when"),
    ]),
  },
  { id: "swot", name: "SWOT", doc: doc(sections(["Strengths", "Weaknesses", "Opportunities", "Threats"])) },
  {
    id: "crop-report",
    name: "Crop and harvest report",
    doc: doc(sections(["Region", "Crop estimate", "Harvest progress", "Weather", "Quality", "Market and prices"])),
  },
  {
    id: "cupping",
    name: "Cupping notes",
    doc: doc([
      heading("Lot / sample"),
      bullets([
        "Screen size", "Moisture", "Defects", "Fragrance", "Aroma", "Body", "Acidity",
        "Sweetness", "Balance", "Finish", "Cup quality", "Score", "Notes",
      ]),
    ]),
  },
  {
    id: "eudr",
    name: "Sustainability and EUDR check",
    doc: doc(sections(["Certifications", "Traceability", "Deforestation-free evidence", "Labour", "Gaps"])),
  },
  {
    id: "5w2h",
    name: "Action plan (5W2H)",
    doc: doc(sections(["What", "Why", "Where", "When", "Who", "How", "How much"])),
  },
];

export function templateById(id: string): NoteTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
