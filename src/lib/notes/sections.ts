// Client-safe: no server imports here. A note has no stored sections: they are worked out from its
// level-2 headings every time, so an older note (or one pasted in) is sectioned the same way as a new one.
// Nothing here changes its input; a result that differs is a new doc, one that doesn't is the same doc.
import { docText } from "./doc";
import type { NoteTemplate } from "./templates";
import type { NoteDoc } from "./types";

/** A section is a level-2 heading and the blocks after it, up to the next level-2 heading. */
export interface Section {
  title: string;
  /** Block indexes in doc.content; `to` is exclusive. */
  from: number;
  to: number;
}

const blocksOf = (doc: NoteDoc): NoteDoc[] => doc.content ?? [];
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const normal = (title: string): string => title.trim().toLowerCase();

function headingText(node: NoteDoc): string {
  return (node.content ?? []).map((c) => (c.type === "text" ? (c.text ?? "") : headingText(c))).join("").trim();
}

const isSectionHeading = (b: NoteDoc): boolean => b.type === "heading" && b.attrs?.level === 2;

/** Blocks before the first level-2 heading belong to no section and are not listed. */
export function sectionsOf(doc: NoteDoc): Section[] {
  const blocks = blocksOf(doc);
  const out: Section[] = [];
  blocks.forEach((b, i) => {
    if (isSectionHeading(b)) out.push({ title: headingText(b), from: i, to: blocks.length });
  });
  for (let i = 0; i < out.length - 1; i++) out[i].to = out[i + 1].from;
  return out;
}

/** Moves section `from` so it sits at position `to` among the sections. Out-of-range or equal indexes return the doc unchanged. */
export function moveSection(doc: NoteDoc, from: number, to: number): NoteDoc {
  const sections = sectionsOf(doc);
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < sections.length;
  if (!inRange(from) || !inRange(to) || from === to) return doc;
  const blocks = blocksOf(doc);
  const chunks = sections.map((s) => blocks.slice(s.from, s.to));
  const [moved] = chunks.splice(from, 1);
  chunks.splice(to, 0, moved);
  // The lead blocks (before the first heading) stay where they are.
  return { ...doc, content: [...blocks.slice(0, sections[0].from), ...chunks.flat()] };
}

/** Inserts blocks after section `after` (its last block), or at the end when null or out of range. */
export function insertAfterSection(doc: NoteDoc, blocks: NoteDoc[], after: number | null): NoteDoc {
  const sections = sectionsOf(doc);
  const current = blocksOf(doc);
  const at = after !== null && Number.isInteger(after) && after >= 0 && after < sections.length ? sections[after].to : current.length;
  return { ...doc, content: [...current.slice(0, at), ...blocks, ...current.slice(at)] };
}

/** The index of the section that holds block `blockIndex`, or null. */
export function sectionAt(doc: NoteDoc, blockIndex: number): number | null {
  const i = sectionsOf(doc).findIndex((s) => blockIndex >= s.from && blockIndex < s.to);
  return i === -1 ? null : i;
}

/** The template's sections whose title the doc doesn't have (trimmed, case-insensitive), each with its blocks. */
export function missingSections(doc: NoteDoc, template: NoteTemplate): NoteDoc[] {
  const have = new Set(sectionsOf(doc).map((s) => normal(s.title)));
  const templateBlocks = blocksOf(template.doc);
  return sectionsOf(template.doc)
    .filter((s) => !have.has(normal(s.title)))
    .flatMap((s) => clone(templateBlocks.slice(s.from, s.to)));
}

/** Empty doc (docText === "") → the template's doc. Otherwise the doc with the missing sections added at the end. Never removes or changes a block. */
export function applyType(doc: NoteDoc, template: NoteTemplate): NoteDoc {
  if (docText(doc) === "") return clone(template.doc);
  const missing = missingSections(doc, template);
  if (!missing.length) return doc;
  return { ...doc, content: [...blocksOf(doc), ...missing] };
}

const isEmptyParagraph = (b: NoteDoc): boolean => b.type === "paragraph" && docText({ type: "doc", content: [b] }) === "";
const itemEmpty = (item: NoteDoc): boolean => docText({ type: "doc", content: item.content ?? [] }) === "";
const itemOf = (listType: string, text: string): NoteDoc => ({
  type: listType === "taskList" ? "taskItem" : "listItem",
  ...(listType === "taskList" ? { attrs: { checked: false } } : {}),
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

/**
 * Adds lines of text at the end of the section titled `title` (trimmed, case-insensitive): into its list when the
 * section ends in a bullet or tick-box list (taking the place of empty items at the list's end), otherwise as a new
 * bullet list after its last written block, before any empty lines. A note without that section gets it at the end.
 * Nothing written is removed or changed.
 */
export function appendToSection(doc: NoteDoc, title: string, texts: string[]): NoteDoc {
  const lines = texts.map((t) => t.trim()).filter(Boolean);
  if (!lines.length || !title.trim()) return doc;
  const blocks = blocksOf(doc);
  const section = sectionsOf(doc).find((s) => normal(s.title) === normal(title));
  if (!section) {
    const heading: NoteDoc = { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: title.trim() }] };
    return { ...doc, content: [...blocks, heading, { type: "bulletList", content: lines.map((t) => itemOf("bulletList", t)) }] };
  }
  // The last written block of the section, past the heading; empty lines after it stay after what is added.
  let last = section.to - 1;
  while (last > section.from && isEmptyParagraph(blocks[last])) last--;
  const tail = blocks[last];
  if (last > section.from && (tail.type === "bulletList" || tail.type === "taskList")) {
    const items = [...(tail.content ?? [])];
    while (items.length && itemEmpty(items[items.length - 1])) items.pop();
    const list = { ...tail, content: [...items, ...lines.map((t) => itemOf(tail.type, t))] };
    return { ...doc, content: [...blocks.slice(0, last), list, ...blocks.slice(last + 1)] };
  }
  const list: NoteDoc = { type: "bulletList", content: lines.map((t) => itemOf("bulletList", t)) };
  return { ...doc, content: [...blocks.slice(0, last + 1), list, ...blocks.slice(last + 1)] };
}
