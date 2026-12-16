import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const addEventAction = vi.fn();
const updateEventAction = vi.fn();
const searchPlacesTextAction = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/leg-actions", () => ({
  addEventAction: (...a: unknown[]) => addEventAction(...a),
  updateEventAction: (...a: unknown[]) => updateEventAction(...a),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  searchPlacesTextAction: (...a: unknown[]) => searchPlacesTextAction(...a),
}));

import EventPanel from "./EventPanel";
import { item } from "@/test/trip-fixture";

const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
const messe = { placeId: "m1", name: "Messe Basel", address: "Messeplatz", lat: 47.56, lng: 7.6, rating: null, ratingCount: 0, town: "Basel", types: ["convention_center"] };

type Props = Partial<React.ComponentProps<typeof EventPanel>>;
function setup(props: Props = {}) {
  const onDone = vi.fn();
  render(<EventPanel tripKey="K" days={days} day="2026-12-15" startMin={540} onDone={onDone} {...props} />);
  return { onDone };
}
const button = (name: string) => screen.getByRole("button", { name });
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

describe("EventPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    searchPlacesTextAction.mockResolvedValue({ ok: true, value: [messe] });
    addEventAction.mockResolvedValue({ ok: true, value: { id: "e1" } });
    updateEventAction.mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("starts on the day and time it was opened at, the last day following the first", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Add an event" })).toBeTruthy();
    expect(value("First day")).toBe("2026-12-15");
    expect(value("Last day")).toBe("2026-12-15");
    expect(value("From")).toBe("09:00");
    expect(value("To")).toBe("");
    fireEvent.change(screen.getByLabelText("First day"), { target: { value: "2026-12-16" } });
    expect(value("Last day")).toBe("2026-12-16");
  });

  it("adds an event with its venue, days and hours", async () => {
    const { onDone } = setup();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " World of Coffee " } });
    fireEvent.change(screen.getByLabelText("Organiser (optional)"), { target: { value: "SCA" } });
    fireEvent.change(screen.getByLabelText("Venue (optional)"), { target: { value: "messe basel" } });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(searchPlacesTextAction).toHaveBeenCalledWith("K", "messe basel", { lodging: false, day: "2026-12-15", afterItemId: undefined, kind: undefined });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Messe Basel/ })); });
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2026-12-17" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "18:00" } });
    await act(async () => { fireEvent.click(button("Add event")); });
    await vi.waitFor(() => expect(addEventAction).toHaveBeenCalledWith("K", {
      title: "World of Coffee",
      organiser: "SCA",
      venue: { name: "Messe Basel", placeId: "m1", lat: 47.56, lng: 7.6, town: "Basel", types: ["convention_center"] },
      firstDay: "2026-12-15",
      lastDay: "2026-12-17",
      fromMin: 540,
      toMin: 1080,
    }, expect.any(String)));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("needs a name and both hours", async () => {
    setup();
    await act(async () => { fireEvent.click(button("Add event")); });
    expect(screen.getByText("Give the event a name.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cupping day" } });
    await act(async () => { fireEvent.click(button("Add event")); });
    expect(screen.getByText("Fill in both times.")).toBeTruthy();
    expect(addEventAction).not.toHaveBeenCalled();
  });

  it("shows the server's message and stays open", async () => {
    addEventAction.mockResolvedValue({ ok: false, error: "Ends before it starts." });
    const { onDone } = setup();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Cupping day" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "08:00" } });
    await act(async () => { fireEvent.click(button("Add event")); });
    expect(screen.getByText("Ends before it starts.")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("edits an event, filled in, with Save pinned under the fields", async () => {
    const event = item({
      id: "e1", kind: "event", day: "2026-12-14", endDay: "2026-12-16", startMin: 600, endMin: 1020, title: "World of Coffee", subtitle: "SCA",
      place: { label: "Messe Basel", lat: 47.56, lng: 7.6, town: "Basel", placeId: "m1" },
    });
    setup({ item: event, day: event.day, startMin: 600 });
    expect(screen.getByRole("dialog", { name: "Edit event" })).toBeTruthy();
    expect(value("Name")).toBe("World of Coffee");
    expect(value("Organiser (optional)")).toBe("SCA");
    expect(value("Venue (optional)")).toBe("Messe Basel");
    expect(value("Last day")).toBe("2026-12-16");
    expect(value("To")).toBe("17:00");
    const save = button("Save");
    expect(save.closest("[data-panel-actions]")).toBeTruthy();
    await act(async () => { fireEvent.click(save); });
    expect(updateEventAction).toHaveBeenCalledWith("e1", {
      title: "World of Coffee",
      organiser: "SCA",
      venue: { name: "Messe Basel", placeId: "m1", lat: 47.56, lng: 7.6, town: "Basel" },
      firstDay: "2026-12-14",
      lastDay: "2026-12-16",
      fromMin: 600,
      toMin: 1020,
    });
  });
});
