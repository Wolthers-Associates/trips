// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderToReadableStream } from "react-dom/server.edge";
import type { NoteDoc } from "@/lib/notes/types";
import LazyNoteEditor from "./LazyNoteEditor";

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });

async function serverHtml(element: React.ReactElement): Promise<string> {
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(element, { onError: (e) => void errors.push(e) });
  await stream.allReady;
  const html = await new Response(stream).text();
  // The only error is next/dynamic's own: the editor is left to the browser.
  expect(errors.map((e) => (e as { digest?: string }).digest)).toEqual(["BAILOUT_TO_CLIENT_SIDE_RENDERING"]);
  return html;
}

describe("LazyNoteEditor on the server", () => {
  it("puts the note's text in the page's HTML, and none of the editor", async () => {
    const html = await serverHtml(<LazyNoteEditor value={doc(p("Bought 300 bags"), p("at 1,450"))} editable={false} surface="trip" />);
    expect(html).toContain("Bought 300 bags\nat 1,450");
    expect(html).toContain("whitespace-pre-wrap");
    expect(html).not.toContain("contenteditable");
  });
});
