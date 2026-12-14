// Client-safe: no server imports here. The editor and the server both use this.
import type { NoteDoc } from "./types";

export const EMPTY_DOC: NoteDoc = { type: "doc", content: [{ type: "paragraph" }] };

const MARKS = ["bold", "italic", "underline", "highlight"] as const;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function kids(node: Record<string, unknown>): unknown[] | null {
  return Array.isArray(node.content) ? node.content : null;
}

function cleanMarks(raw: unknown): { type: string }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const types = new Set(raw.map((m) => (isObj(m) ? m.type : null)));
  const out = MARKS.filter((m) => types.has(m)).map((type) => ({ type }));
  return out.length ? out : undefined;
}

function cleanText(node: Record<string, unknown>): NoteDoc | null {
  if (typeof node.text !== "string" || node.text === "") return null;
  const marks = cleanMarks(node.marks);
  return { type: "text", text: node.text, ...(marks ? { marks } : {}) };
}

/** Every text node under a node, however deep, cleaned. */
function descendantText(node: unknown, out: NoteDoc[] = []): NoteDoc[] {
  if (!isObj(node)) return out;
  if (node.type === "text") {
    const t = cleanText(node);
    if (t) out.push(t);
    return out;
  }
  for (const c of kids(node) ?? []) descendantText(c, out);
  return out;
}

function cleanInline(children: unknown[] | null): NoteDoc[] {
  const out: NoteDoc[] = [];
  for (const c of children ?? []) {
    if (!isObj(c)) continue;
    if (c.type === "text") {
      const t = cleanText(c);
      if (t) out.push(t);
    } else if (c.type === "hardBreak") {
      out.push({ type: "hardBreak" });
    } else {
      descendantText(c, out);
    }
  }
  return out;
}

function paragraph(content: NoteDoc[]): NoteDoc {
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
}

function clampLevel(v: unknown): 2 | 3 {
  if (typeof v !== "number" || !Number.isFinite(v)) return 2;
  return v >= 3 ? 3 : 2;
}

function cleanItem(node: Record<string, unknown>, type: "listItem" | "taskItem"): NoteDoc {
  const content = cleanBlocks(kids(node));
  const item: NoteDoc = { type, content: content.length ? content : [{ type: "paragraph" }] };
  if (type === "taskItem") item.attrs = { checked: node.attrs != null && isObj(node.attrs) && node.attrs.checked === true };
  return item;
}

function cleanBlocks(children: unknown[] | null): NoteDoc[] {
  const out: NoteDoc[] = [];
  for (const c of children ?? []) {
    if (!isObj(c)) continue;
    switch (c.type) {
      case "paragraph":
        out.push(paragraph(cleanInline(kids(c))));
        break;
      case "heading": {
        const level = clampLevel(isObj(c.attrs) ? c.attrs.level : undefined);
        const content = cleanInline(kids(c));
        out.push({ type: "heading", attrs: { level }, ...(content.length ? { content } : {}) });
        break;
      }
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const itemType = c.type === "taskList" ? "taskItem" : "listItem";
        const items = (kids(c) ?? [])
          .filter((i): i is Record<string, unknown> => isObj(i) && i.type === itemType)
          .map((i) => cleanItem(i, itemType));
        if (items.length) out.push({ type: c.type, content: items });
        break;
      }
      default: {
        // Unknown block: keep its text as a paragraph; with no content (image, rule) drop it.
        if (!kids(c)) break;
        const text = descendantText(c);
        if (text.length) out.push(paragraph(text));
      }
    }
  }
  return out;
}

/** What the server stores: only the allowed nodes, attrs and marks survive. */
export function cleanDoc(input: unknown): NoteDoc | null {
  if (!isObj(input) || input.type !== "doc") return null;
  const content = cleanBlocks(kids(input));
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/**
 * Whether two documents are the same by value. Key order doesn't count (a jsonb column gives keys back in its own
 * order), nor does a key set to undefined (JSON drops it).
 */
export function sameDoc(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameDoc(x, b[i]));
  }
  if (!isObj(a) || !isObj(b)) return false;
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined);
  const ka = keys(a);
  return ka.length === keys(b).length && ka.every((k) => b[k] !== undefined && sameDoc(a[k], b[k]));
}

function inlineText(node: NoteDoc): string {
  return (node.content ?? [])
    .map((c) => (c.type === "hardBreak" ? "\n" : c.type === "text" ? (c.text ?? "") : inlineText(c)))
    .join("");
}

function blockLines(node: NoteDoc, indent: string): string[] {
  switch (node.type) {
    case "paragraph":
    case "heading": {
      const text = inlineText(node);
      if (!text.trim()) return [];
      return text.split("\n").map((l) => indent + l);
    }
    case "bulletList":
    case "orderedList":
    case "taskList":
      return (node.content ?? []).flatMap((item) => itemLines(item, node.type, indent));
    default:
      return (node.content ?? []).flatMap((c) => blockLines(c, indent));
  }
}

function itemLines(item: NoteDoc, listType: string, indent: string): string[] {
  const prefix =
    listType === "taskList" ? (item.attrs?.checked === true ? "[x] " : "[ ] ") : "- ";
  const inner = (item.content ?? []).flatMap((b) => blockLines(b, indent + "  "));
  if (!inner.length) return [];
  // The first line takes the marker in place of its two-space indent.
  return [indent + prefix + inner[0].slice(indent.length + 2), ...inner.slice(1)];
}

/** Plain text of a note: blocks on their own lines, list items marked, trimmed. */
export function docText(doc: NoteDoc): string {
  return (doc.content ?? []).flatMap((b) => blockLines(b, "")).join("\n").trim();
}
