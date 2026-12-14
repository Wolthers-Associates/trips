import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { NoteDoc } from "@/lib/notes/types";

// The editor's chunk arrives when the test says so, or not at all (no signal).
const chunk = { arrive: () => {}, ready: Promise.resolve(), fail: false };

function mockEditorChunk(fail: boolean) {
  chunk.fail = fail;
  chunk.ready = new Promise<void>((resolve) => (chunk.arrive = resolve));
  vi.doMock("./NoteEditor", async () => {
    await chunk.ready;
    if (chunk.fail) throw new TypeError("Failed to load chunk");
    const { createElement } = await import("react");
    return {
      default: (props: { editable: boolean }) =>
        createElement("div", { "data-testid": "editor", "data-editable": String(props.editable) }, "the editor"),
    };
  });
}

const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });
const p = (text: string): NoteDoc => ({ type: "paragraph", content: [{ type: "text", text }] });
const h2 = (text: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const NOTE = doc(h2("Quality"), p("Screen 17/18"), { type: "bulletList", content: [{ type: "listItem", content: [p("Low moisture")] }] });

// A fresh module each time, so each test loads the editor's chunk anew.
async function load(fail = false) {
  vi.resetModules();
  mockEditorChunk(fail);
  return (await import("./LazyNoteEditor")).default;
}

/** The module as loaded by load(), for preloadNoteEditor. */
const lazyModule = () => import("./LazyNoteEditor");

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("LazyNoteEditor", () => {
  it("shows a note's text at once, as plain text, and the editor once its chunk has come", async () => {
    const LazyNoteEditor = await load();
    render(<LazyNoteEditor value={NOTE} editable={false} surface="trip" />);
    const plain = screen.getByText(/Quality/);
    expect(plain.textContent).toBe("Quality\nScreen 17/18\n- Low moisture");
    expect(plain.className).toContain("whitespace-pre-wrap");
    expect(screen.queryByTestId("editor")).toBeNull();
    await act(async () => chunk.arrive());
    expect(await screen.findByTestId("editor")).toHaveAttribute("data-editable", "false");
    expect(screen.queryByText(/Quality/)).toBeNull();
  });

  it("shows the composer's text, and says the editor is on its way, until it can be typed in", async () => {
    const LazyNoteEditor = await load();
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="calendar" placeholder="Write your note…" />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading the editor…");
    expect(screen.queryByRole("textbox")).toBeNull();
    await act(async () => chunk.arrive());
    expect(await screen.findByTestId("editor")).toHaveAttribute("data-editable", "true");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the placeholder in an empty composer while the editor loads", async () => {
    const LazyNoteEditor = await load();
    render(<LazyNoteEditor value={doc({ type: "paragraph" })} onChange={vi.fn()} editable surface="trip" placeholder="Write your note…" />);
    expect(screen.getByText("Write your note…")).toBeInTheDocument();
  });

  it("with fill, the box shown while the editor loads grows to the bottom like the editor will", async () => {
    const LazyNoteEditor = await load();
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="calendar" fill />);
    const text = screen.getByText("Draft");
    expect(text.className).toMatch(/(^|\s)flex-1(\s|$)/);
    expect(text.className).not.toContain("min-h-[50dvh]");
    expect(text.parentElement?.className).toContain("flex min-h-[50dvh] flex-1 flex-col");
  });

  it("keeps showing a note's text when the editor can't load, with no error", async () => {
    const LazyNoteEditor = await load(true);
    const err = vi.spyOn(console, "error");
    render(<LazyNoteEditor value={NOTE} editable={false} surface="trip" />);
    await act(async () => chunk.arrive());
    await act(async () => {});
    expect(screen.getByText(/Quality/).textContent).toBe("Quality\nScreen 17/18\n- Low moisture");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(err).not.toHaveBeenCalled();
  });

  it("says to reload when the composer's editor can't load, and keeps the text in view", async () => {
    const LazyNoteEditor = await load(true);
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="trip" />);
    await act(async () => chunk.arrive());
    expect(await screen.findByRole("alert")).toHaveTextContent("The editor didn't load. No signal? Reload the page to write.");
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("preloadNoteEditor fetches the editor without showing one, and an editor opened after it is the editor at once", async () => {
    const LazyNoteEditor = await load();
    const { preloadNoteEditor } = await lazyModule();
    const preloaded = preloadNoteEditor();
    await act(async () => chunk.arrive());
    await preloaded;
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="calendar" />);
    expect(screen.getByTestId("editor")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a load that failed is tried again the next time an editor is opened", async () => {
    const LazyNoteEditor = await load(true);
    const first = render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="trip" />);
    await act(async () => chunk.arrive());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    first.unmount();
    // The signal is back.
    chunk.fail = false;
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="trip" />);
    expect(await screen.findByTestId("editor")).toHaveAttribute("data-editable", "true");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a failed preload is not an unhandled error, and is tried again by the editor", async () => {
    const LazyNoteEditor = await load(true);
    const { preloadNoteEditor } = await lazyModule();
    const preloaded = preloadNoteEditor().catch(() => "failed");
    await act(async () => chunk.arrive());
    expect(await preloaded).toBe("failed");
    chunk.fail = false;
    render(<LazyNoteEditor value={doc(p("Draft"))} onChange={vi.fn()} editable surface="trip" />);
    expect(await screen.findByTestId("editor")).toBeInTheDocument();
  });
});
