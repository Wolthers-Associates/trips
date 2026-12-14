// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LivePoint } from "@/lib/notes/live-store";
import { LIVE_COPY, type LiveStatus } from "@/lib/notes/use-live-transcript";
import LivePanel, { groupPoints, liveFoldKey, PANEL_COPY } from "./LivePanel";

const AT = Date.parse("2027-07-09T13:00:00Z"); // 10:00 in São Paulo
const point = (id: string, section: string, text = id): LivePoint => ({ id, at: AT, section, text });
const LINES = [
  { id: "l1", at: AT, lang: "pt", text: "Choveu pouco.", english: "It rained little." },
  { id: "l2", at: AT, lang: "en", text: "Send us the numbers.", english: null },
  { id: "l3", at: AT + 15_000, lang: "es", text: "Sí.", english: "Yes." },
  { id: "l4", at: AT + 60_000, lang: "pt", text: "Certo.", english: "Right." },
];

function show(o: { points?: LivePoint[]; status?: LiveStatus; lines?: typeof LINES; sheet?: boolean } = {}) {
  const spies = { onAdd: vi.fn(), onDismiss: vi.fn(), onClose: vi.fn() };
  render(
    <LivePanel
      lines={o.lines ?? LINES}
      points={o.points ?? []}
      status={o.status ?? "listening"}
      sections={["Crop and volumes", "Quality"]}
      noteId="n1"
      surface="trip"
      timeZone="America/Sao_Paulo"
      sheet={o.sheet}
      {...spies}
    />,
  );
  return spies;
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

  it("opens on the transcript: each line as said, English under the ones that weren't, the time when the minute changes", () => {
    show();
    expect(screen.getByRole("tab", { name: "Transcript" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Choveu pouco.")).toHaveAttribute("lang", "pt");
    expect(screen.getByText("It rained little.")).toBeInTheDocument();
    expect(screen.getByText("Send us the numbers.")).toBeInTheDocument();
    expect(screen.getAllByText("10:00")).toHaveLength(1);
    expect(screen.getByText("10:01")).toBeInTheDocument();
    expect(screen.getAllByText("EN")).toHaveLength(3);
  });

  it("says where it stands", () => {
    const cases: [LiveStatus, string][] = [["listening", LIVE_COPY.listening], ["typing", LIVE_COPY.typing], ["offline", LIVE_COPY.offline], ["failed", LIVE_COPY.failed]];
    for (const [status, copy] of cases) {
      const { unmount } = render(
        <LivePanel lines={[]} points={[]} status={status} sections={[]} noteId="n1" surface="calendar" timeZone="UTC" onAdd={vi.fn()} onDismiss={vi.fn()} onClose={vi.fn()} />,
      );
      expect(screen.getByRole("status")).toHaveTextContent(copy);
      unmount();
    }
  });

  it("has a word for an empty transcript and no suggestions yet", () => {
    show({ lines: [], status: "idle" });
    expect(screen.getByText(PANEL_COPY.noLines)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
    expect(screen.getByText(PANEL_COPY.noPoints)).toBeInTheDocument();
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
