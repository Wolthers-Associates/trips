// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as format from "@/lib/notes/format";
import type { LiveLine } from "@/lib/notes/live-lines";
import type { LivePoint } from "@/lib/notes/live-store";
import type { LiveStatus, Source } from "@/lib/notes/live-text";
import { LIVE_COPY } from "@/lib/notes/use-live-transcript";
vi.mock("@/lib/notes/format", { spy: true });
import LivePanel, { groupPoints, liveFoldKey, PANEL_COPY } from "./LivePanel";

const AT = Date.parse("2027-07-09T13:00:00Z"); // 10:00 in São Paulo
const point = (id: string, section: string, text = id): LivePoint => ({ id, at: AT, section, text });
const line = (id: string, o: Partial<LiveLine> = {}): LiveLine => ({
  id, run: "r1", at: AT, lang: "pt", speaker: "1", text: id, pending: "", translation: "", pendingTranslation: "", into: "en", endMs: null, ...o,
});
const LINES = [
  line("l1", { text: "Choveu pouco.", translation: "It rained little." }),
  line("l2", { text: "Send us the numbers.", lang: "en", speaker: "2" }),
  line("l3", { text: "Sí.", lang: "es", speaker: "2", translation: "Yes." }),
  line("l4", { text: "Claro.", lang: "es", speaker: "2", translation: "Of course." }),
  line("l5", { text: "Certo.", at: AT + 60_000, translation: "Right." }),
];

/** Lines that can change under the panel, as the live text changes them. */
function changing(first: LiveLine[]) {
  let now = first;
  const listeners = new Set<() => void>();
  return {
    subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
    get: () => now,
    set: (next: LiveLine[]) => act(() => ((now = next), listeners.forEach((l) => l()))),
  };
}

function show(o: { points?: LivePoint[]; pointsFailed?: boolean; status?: LiveStatus; lines?: LiveLine[] | Source<LiveLine[]>; sheet?: boolean; into?: string } = {}) {
  const spies = { onAdd: vi.fn(), onDismiss: vi.fn(), onClose: vi.fn(), onInto: vi.fn() };
  const lines = o.lines ?? LINES;
  const view = render(
    <LivePanel
      lines={Array.isArray(lines) ? changing(lines) : lines}
      points={o.points ?? []}
      pointsFailed={o.pointsFailed ?? false}
      status={o.status ?? "listening"}
      into={o.into ?? "en"}
      sections={["Crop and volumes", "Quality"]}
      noteId="n1"
      surface="trip"
      timeZone="America/Sao_Paulo"
      sheet={o.sheet}
      {...spies}
    />,
  );
  return { ...spies, ...view };
}

describe("groupPoints", () => {
  it("puts the note's sections first in its order, then new titles as they came, matching case", () => {
    const groups = groupPoints([point("a", "Logistics"), point("b", "quality"), point("c", "Crop and volumes"), point("d", "Quality")], ["Crop and volumes", "Quality"]);
    expect(groups.map((g) => [g.section, g.points.map((p) => p.id)])).toEqual([
      ["Crop and volumes", ["c"]],
      ["Quality", ["b", "d"]],
      ["Logistics", ["a"]],
    ]);
  });
});

describe("LivePanel", () => {
  beforeEach(() => localStorage.clear());

  it("opens on the transcript: each line as said with its translation under it, and who, when and in what language where one changes", () => {
    const { container } = show();
    expect(screen.getByRole("tab", { name: "Transcript" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Choveu pouco.")).toHaveAttribute("lang", "pt");
    expect(screen.getByText("It rained little.")).toHaveAttribute("lang", "en");
    const rows = [...container.querySelectorAll("li")].map((li) => [...li.querySelectorAll("p")].map((p) => p.textContent));
    expect(rows).toEqual([
      ["10:00 · Speaker 1 · Portuguese", "Choveu pouco.", "enIt rained little."],
      ["10:00 · Speaker 2 · English", "Send us the numbers."],
      ["10:00 · Speaker 2 · Spanish", "Sí.", "enYes."],
      ["Claro.", "enOf course."],
      ["10:01 · Speaker 1 · Portuguese", "Certo.", "enRight."],
    ]);
  });

  it("writes the words as they come, the ones that may still change lighter", () => {
    const lines = changing([line("l1", { text: "Choveu", pending: " pouco" })]);
    show({ lines });
    expect(screen.getByText("pouco")).toHaveClass("text-it-dim");
    lines.set([line("l1", { text: "Choveu pouco.", pendingTranslation: " It rained" })]);
    expect(screen.getByText("Choveu pouco.")).toBeInTheDocument();
    expect(screen.getByText("It rained")).toHaveClass("text-it-dim");
    lines.set([line("l1", { text: "Choveu pouco.", translation: " It rained little." })]);
    expect(screen.getByText("It rained little.")).not.toHaveClass("text-it-dim");
  });

  it("marks where a new stream begins: its speakers count from 1 again", () => {
    const { container } = show({ lines: [line("a"), line("b"), line("c", { run: "r2" })] });
    const rows = [...container.querySelectorAll("li")];
    expect(rows.map((li) => li.className.includes("border-t"))).toEqual([false, false, true]);
    expect(rows[2]).toHaveTextContent("10:00 · Speaker 1 · Portuguese");
  });

  it("with hours of text, a new word touches only its own line", () => {
    const many = Array.from({ length: 500 }, (_, i) => line(`l${i}`, { speaker: String(i % 2) }));
    const lines = changing(many);
    const { container } = show({ lines });
    expect([...container.querySelectorAll("li")].map((li) => li.querySelectorAll("p")[1]?.textContent)).toEqual(many.map((l) => l.text));
    vi.mocked(format.formatNoteTime).mockClear();
    lines.set([...many.slice(0, -1), { ...many[499], pending: " more" }]);
    expect(container.querySelectorAll("li")[499]).toHaveTextContent("l499 more");
    expect(vi.mocked(format.formatNoteTime).mock.calls.length).toBeLessThan(5);
  });

  it("goes on from one block of lines to the next as if there were none", () => {
    const { container } = show({ lines: Array.from({ length: 90 }, (_, i) => line(`l${i}`, { run: i < 40 ? "r1" : "r2" })) });
    const rows = [...container.querySelectorAll("li")];
    expect(rows.flatMap((li, i) => (li.querySelectorAll("p").length > 1 ? [i] : []))).toEqual([0, 40]);
    expect(rows.flatMap((li, i) => (li.className.includes("border-t") ? [i] : []))).toEqual([40]);
  });

  it("says nothing of a speaker or a language it doesn't know", () => {
    show({ lines: [line("a", { speaker: null, lang: "und" })] });
    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText("a")).not.toHaveAttribute("lang");
  });

  it("follows the newest words, unless the reader scrolled up to read back", () => {
    const lines = changing([line("a")]);
    show({ lines });
    const box = screen.getByRole("tabpanel");
    Object.defineProperties(box, { scrollHeight: { value: 1000, configurable: true }, clientHeight: { value: 200 } });
    lines.set([line("a", { pending: " more" })]);
    expect(box.scrollTop).toBe(1000);
    box.scrollTop = 100;
    fireEvent.scroll(box);
    lines.set([line("a", { pending: " more still" })]);
    expect(box.scrollTop).toBe(100);
    box.scrollTop = 790;
    fireEvent.scroll(box);
    lines.set([line("a", { text: "a more still." })]);
    expect(box.scrollTop).toBe(1000);
  });

  it("opens Suggestions at their top, and the transcript at its newest words", () => {
    show({ points: [point("q1", "Quality", "Clean cups.")] });
    const box = screen.getByRole("tabpanel");
    Object.defineProperties(box, { scrollHeight: { value: 1000, configurable: true }, clientHeight: { value: 200 } });
    box.scrollTop = 300;
    fireEvent.scroll(box);
    fireEvent.click(screen.getByRole("tab", { name: /Suggestions/ }));
    expect(box.scrollTop).toBe(0);
    fireEvent.scroll(box);
    fireEvent.click(screen.getByRole("tab", { name: "Transcript" }));
    expect(box.scrollTop).toBe(1000);
  });

  it("Translate into picks the language, the ones our meetings are held in first", () => {
    const spies = show({ into: "pt" });
    const select = screen.getByRole("combobox", { name: "Translate into" });
    expect(select).toHaveValue("pt");
    expect([...select.querySelectorAll("option")].slice(0, 5).map((o) => o.textContent)).toEqual(["English", "Portuguese", "Spanish", "Chinese", "Afrikaans"]);
    fireEvent.change(select, { target: { value: "zh" } });
    expect(spies.onInto).toHaveBeenCalledWith("zh");
    fireEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("says where it stands", () => {
    for (const status of Object.keys(LIVE_COPY) as (keyof typeof LIVE_COPY)[]) {
      const { unmount } = show({ lines: [], status });
      expect(screen.getByRole("status")).toHaveTextContent(LIVE_COPY[status]);
      unmount();
    }
    show({ lines: [], status: "idle" });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("has a word for an empty transcript and no suggestions yet", () => {
    show({ lines: [], status: "idle" });
    expect(screen.getByText(PANEL_COPY.noLines)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
    expect(screen.getByText(PANEL_COPY.noPoints)).toBeInTheDocument();
    expect(screen.queryByText(PANEL_COPY.noLook)).toBeNull();
  });

  it("says so when it couldn't look for points, above the ones it has", () => {
    show({ points: [point("q1", "Quality", "Clean cups.")], pointsFailed: true });
    fireEvent.click(screen.getByRole("tab", { name: /Suggestions/ }));
    expect(screen.getByText(PANEL_COPY.noLook)).toBeInTheDocument();
    expect(screen.getByText("Clean cups.")).toBeInTheDocument();
  });

  it("lists suggestions by section with Add, ×, and Add all where there are several", () => {
    const spies = show({ points: [point("q1", "Quality", "Clean cups."), point("q2", "Quality", "Big beans."), point("c1", "Crop and volumes", "Late harvest.")] });
    fireEvent.click(screen.getByRole("tab", { name: "Suggestions · 3" }));
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Crop and volumes", "Quality"]);
    expect(screen.getAllByRole("button", { name: "Add all" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Add all" }));
    expect(spies.onAdd).toHaveBeenLastCalledWith(["q1", "q2"]);
    fireEvent.click(within(screen.getByText("Late harvest.").closest("li")!).getByRole("button", { name: "Add" }));
    expect(spies.onAdd).toHaveBeenLastCalledWith(["c1"]);
    fireEvent.click(screen.getByRole("button", { name: "Drop: Big beans." }));
    expect(spies.onDismiss).toHaveBeenCalledWith(["q2"]);
  });

  it("Hide beside the page, Close as a sheet", () => {
    const beside = show();
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(beside.onClose).toHaveBeenCalled();
  });

  it("as a sheet its button is Close", () => {
    const sheet = show({ sheet: true });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(sheet.onClose).toHaveBeenCalled();
  });

  it("folds a section of suggestions by its heading, and remembers it on the device for the note", () => {
    const points = [point("q1", "Quality", "Clean cups."), point("q2", "Quality", "Big beans."), point("c1", "Crop and volumes", "Late harvest.")];
    show({ points });
    fireEvent.click(screen.getByRole("tab", { name: /Suggestions/ }));
    const quality = screen.getByRole("button", { name: /^Quality/ });
    expect(quality).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(quality);
    expect(quality).toHaveAttribute("aria-expanded", "false");
    expect(quality).toHaveTextContent("Quality· 2");
    expect(screen.queryByText("Clean cups.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add all" })).toBeNull();
    expect(screen.getByText("Late harvest.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(liveFoldKey("n1"))!)).toEqual(["quality"]);
  });

  it("opens folded what was folded before, and unfolds with a second click", () => {
    localStorage.setItem(liveFoldKey("n1"), JSON.stringify(["quality"]));
    show({ points: [point("q1", "Quality", "Clean cups.")] });
    fireEvent.click(screen.getByRole("tab", { name: /Suggestions/ }));
    expect(screen.queryByText("Clean cups.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Quality/ }));
    expect(screen.getByText("Clean cups.")).toBeInTheDocument();
    expect(localStorage.getItem(liveFoldKey("n1"))).toBeNull();
  });
});
