import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { VisitNote } from "@/lib/notes/types";

const h = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("@/app/trips/[key]/note-actions", () => ({ addCropEstimateAction: h.add }));

import CropEstimateBox from "./CropEstimateBox";

const note = (extra: Partial<VisitNote> = {}): VisitNote => ({
  id: "n1",
  kind: "visit",
  meeting: null,
  planItemId: "i1",
  companyId: "c1",
  content: { type: "doc", content: [{ type: "paragraph" }] },
  text: "",
  template: null,
  shareWithHost: false,
  authorName: "Daniel",
  mine: true,
  canEdit: true,
  canDelete: true,
  createdAt: "2026-12-14T13:00:00Z",
  updatedAt: "2026-12-14T13:00:00Z",
  photos: [],
  recordings: [],
  cropEstimate: null,
  ...extra,
});

const show = (n: VisitNote = note({ template: "crop-report" }), props: { onAdded?: () => void } = {}) =>
  render(<CropEstimateBox note={n} visitDay="2026-12-14" companyName="Cooxupé Santos" surface="trip" {...props} />);

const arabica = () => screen.getByLabelText("Arabica");
const conilon = () => screen.getByLabelText("Conilon");
const addButton = () => screen.getByRole("button", { name: "Add to crop estimates" });

beforeEach(() => {
  h.add.mockReset().mockResolvedValue({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
  // The visit (14 Dec) is today unless a test says otherwise.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});

afterEach(() => vi.useRealTimers());

describe("CropEstimateBox", () => {
  it("opens by itself on a Crop and harvest report note", () => {
    show();
    expect(screen.getByRole("region", { name: "Crop estimate from Cooxupé Santos" })).toBeInTheDocument();
    expect(arabica()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add crop estimate" })).toBeNull();
  });

  it("sits behind Add crop estimate on other notes", () => {
    show(note({ template: "minutes" }));
    expect(screen.queryByLabelText("Arabica")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add crop estimate" }));
    expect(arabica()).toBeInTheDocument();
  });

  it("is open at once when More opened it, on any note", () => {
    render(<CropEstimateBox note={note({ template: "minutes" })} visitDay="2026-12-14" companyName="Cooxupé Santos" surface="trip" startOpen />);
    expect(arabica()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add crop estimate" })).toBeNull();
  });

  it("isn't offered on a visit more than a day ahead, even on a Crop and harvest report", () => {
    vi.setSystemTime(new Date("2026-12-12T15:00:00Z"));
    const { container } = show(note({ template: "minutes" }));
    expect(container).toBeEmptyDOMElement();
    show();
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByLabelText("Arabica")).toBeNull();
  });

  it("is offered on tomorrow's visit", () => {
    vi.setSystemTime(new Date("2026-12-13T15:00:00Z"));
    show(note({ template: "minutes" }));
    expect(screen.getByRole("button", { name: "Add crop estimate" })).toBeInTheDocument();
  });

  it("offers the visit's crop, picked to start with, and the next one tap away", () => {
    show();
    const crops = screen.getByRole("group", { name: "Crop" });
    const pressed = () => Array.from(crops.querySelectorAll("button")).map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(pressed()).toEqual([
      ["26/27", "true"],
      ["27/28", "false"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "27/28" }));
    expect(pressed()).toEqual([
      ["26/27", "false"],
      ["27/28", "true"],
    ]);
  });

  it("sends the visit's crop when no other is picked", async () => {
    show();
    fireEvent.change(arabica(), { target: { value: "4.2" } });
    fireEvent.click(addButton());
    expect(await screen.findByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    expect(h.add).toHaveBeenCalledWith("n1", { crop: "26/27", arabica: 4.2, conilon: null });
  });

  it("asks for decimal figures and shows the total as they are typed, commas included", () => {
    show();
    expect(arabica()).toHaveAttribute("inputmode", "decimal");
    expect(conilon()).toHaveAttribute("inputmode", "decimal");
    expect(screen.getByText("Total —")).toBeInTheDocument();
    fireEvent.change(arabica(), { target: { value: "4,2" } });
    expect(screen.getByText("Total 4.2")).toBeInTheDocument();
    fireEvent.change(conilon(), { target: { value: "1.1" } });
    expect(screen.getByText("Total 5.3")).toBeInTheDocument();
    fireEvent.change(conilon(), { target: { value: "1.1x" } });
    expect(screen.getByText("Total —")).toBeInTheDocument();
  });

  it("sends the picked crop and figures, then shows it was added, with no inputs", async () => {
    const onAdded = vi.fn();
    show(undefined, { onAdded });
    fireEvent.click(screen.getByRole("button", { name: "27/28" }));
    fireEvent.change(arabica(), { target: { value: "4,2" } });
    fireEvent.click(addButton());
    expect(await screen.findByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    expect(h.add).toHaveBeenCalledWith("n1", { crop: "27/28", arabica: 4.2, conilon: null });
    expect(screen.getByText("27/28 · Arabica 4.2 · Conilon — · Total 4.2 million bags")).toBeInTheDocument();
    expect(screen.queryByLabelText("Arabica")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to crop estimates" })).toBeNull();
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it.each([
    [".5", 0.5],
    ["4.", 4],
    [",5", 0.5],
    ["4,", 4],
    [" 4,25 ", 4.25],
  ])("reads %j as %s million bags", async (typed, bags) => {
    show();
    fireEvent.change(arabica(), { target: { value: typed } });
    expect(screen.getByText(`Total ${bags}`)).toBeInTheDocument();
    fireEvent.click(addButton());
    await waitFor(() => expect(h.add).toHaveBeenCalledWith("n1", { crop: "26/27", arabica: bags, conilon: null }));
  });

  it.each([
    ["a figure it can't read", { arabica: "4.2.1" }, "Type arabica as a number, like 4.2."],
    ["a conilon it can't read", { arabica: "4", conilon: "1,5,0" }, "Type conilon as a number, like 1.5."],
    ["150", { arabica: "150" }, "Figures are million bags, between 0 and 150."],
    ["0", { conilon: "0" }, "Figures are million bags, between 0 and 150."],
    ["a figure that rounds to 0", { arabica: "0.0004" }, "Figures are million bags, between 0 and 150."],
    ["no figure", {}, "Give arabica, conilon or both."],
  ])("says what's wrong with %s itself, without asking the server", async (_, typed: { arabica?: string; conilon?: string }, message) => {
    show();
    if (typed.arabica) fireEvent.change(arabica(), { target: { value: typed.arabica } });
    if (typed.conilon) fireEvent.change(conilon(), { target: { value: typed.conilon } });
    fireEvent.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(h.add).not.toHaveBeenCalled();
    // The figures stay, to be corrected.
    if (typed.arabica) expect(arabica()).toHaveValue(typed.arabica);
  });

  it("shows a note that already sent its estimate as added, with what was sent", () => {
    show(note({ template: "crop-report", cropEstimate: { crop: "26/27", arabica: 4.2, conilon: 1.1, addedAt: "2026-12-14T17:00:00Z" } }));
    expect(screen.getByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("26/27 · Arabica 4.2 · Conilon 1.1 · Total 5.3 million bags")).toBeInTheDocument();
    expect(screen.queryByLabelText("Arabica")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add crop estimate" })).toBeNull();
  });

  it("dates the add on the trip's clock", () => {
    // 01:30 UTC on the 15th is still the 14th in São Paulo.
    show(note({ cropEstimate: { crop: "26/27", arabica: 4.2, conilon: null, addedAt: "2026-12-15T01:30:00Z" } }));
    expect(screen.getByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
  });

  it("shows why it wasn't added and keeps the figures", async () => {
    h.add.mockResolvedValue({ ok: false, error: "Cooxupé Santos isn't an estimate source in sys yet. The figures stay in this note." });
    show();
    fireEvent.click(screen.getByRole("button", { name: "26/27" }));
    fireEvent.change(arabica(), { target: { value: "4.2" } });
    fireEvent.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Cooxupé Santos isn't an estimate source in sys yet. The figures stay in this note.");
    expect(arabica()).toHaveValue("4.2");
    expect(screen.queryByText(/Added to crop estimates/)).toBeNull();
  });

  it("says there's no signal when the add can't reach the server", async () => {
    h.add.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    fireEvent.change(arabica(), { target: { value: "4.2" } });
    fireEvent.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("No signal? That didn't go through. Try again.");
  });

  it("holds the button while adding, so one tap sends one estimate", async () => {
    let finish: (v: unknown) => void = () => {};
    h.add.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    fireEvent.change(arabica(), { target: { value: "4.2" } });
    fireEvent.click(addButton());
    expect(screen.getByRole("button", { name: "Adding…" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Adding…" }));
    expect(h.add).toHaveBeenCalledTimes(1);
    finish({ ok: true, value: { addedAt: "2026-12-14T17:00:00Z" } });
    expect(await screen.findByText("Added to crop estimates · 14 Dec 2026")).toBeInTheDocument();
  });

  it("uses the calendar's colours on the calendar", () => {
    render(<CropEstimateBox note={note({ template: "crop-report" })} visitDay="2026-12-14" companyName="Cooxupé Santos" surface="calendar" />);
    expect(arabica().className).toContain("bg-cal-card");
    expect(arabica().className).not.toContain("it-");
  });
});
