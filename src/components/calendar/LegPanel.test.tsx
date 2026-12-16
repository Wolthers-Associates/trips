import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const addLegAction = vi.fn();
const updateLegAction = vi.fn();
const addStopByAction = vi.fn();
const searchPlacesTextAction = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/leg-actions", () => ({
  addLegAction: (...a: unknown[]) => addLegAction(...a),
  updateLegAction: (...a: unknown[]) => updateLegAction(...a),
  addStopByAction: (...a: unknown[]) => addStopByAction(...a),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  searchPlacesTextAction: (...a: unknown[]) => searchPlacesTextAction(...a),
}));

import LegPanel from "./LegPanel";
import { item } from "@/test/trip-fixture";

const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
const THU = "2026-12-17";
const hit = (placeId: string, name: string, town: string) => ({ placeId, name, address: "", lat: 47, lng: 8, rating: null, ratingCount: 0, town, types: ["airport"] });
const ZRH = hit("zrh", "Zürich Airport", "Zürich");
const CPH = hit("cph", "Copenhagen Airport", "Copenhagen");
const place = (h: typeof ZRH) => ({ name: h.name, placeId: h.placeId, lat: h.lat, lng: h.lng, town: h.town, types: h.types });

type Props = Partial<React.ComponentProps<typeof LegPanel>>;
function setup(props: Props = {}) {
  const onDone = vi.fn();
  render(<LegPanel tripKey="K" days={days} day={THU} startMin={540} onDone={onDone} {...props} />);
  return { onDone };
}

async function pick(field: string, query: string, name: string) {
  fireEvent.change(screen.getByLabelText(field), { target: { value: query } });
  await act(async () => { vi.advanceTimersByTime(300); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: new RegExp(name) })); });
}

const button = (name: string) => screen.getByRole("button", { name });

describe("LegPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    searchPlacesTextAction.mockImplementation(async (_k: string, q: string) => ({ ok: true, value: q.startsWith("zur") ? [ZRH] : [CPH] }));
    addLegAction.mockResolvedValue({ ok: true, value: { id: "l1" } });
    updateLegAction.mockResolvedValue({ ok: true });
    addStopByAction.mockResolvedValue({ ok: true, value: { id: "s1", title: "Zürich Airport" } });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("starts on Flight, with the four kinds as pressed buttons", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Add a leg" })).toBeTruthy();
    for (const k of ["Drive", "Train", "Walk"]) expect(button(k).getAttribute("aria-pressed")).toBe("false");
    expect(button("Flight").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("The drives to the airport and from it are added for you, like any drive today. A train or flight keeps the times you enter.")).toBeTruthy();
    expect(screen.getByLabelText("Flight number, booking code (optional)")).toBeTruthy();
  });

  it("adds a flight with the times typed in", async () => {
    const { onDone } = setup();
    await pick("From", "zurich", "Zürich Airport");
    expect(searchPlacesTextAction).toHaveBeenCalledWith("K", "zurich", { lodging: false, day: THU, afterItemId: undefined, kind: "airport" });
    await pick("To", "copenhagen", "Copenhagen Airport");
    fireEvent.change(screen.getByLabelText("Leaves time"), { target: { value: "09:10" } });
    fireEvent.change(screen.getByLabelText("Lands time"), { target: { value: "11:05" } });
    await act(async () => { fireEvent.click(button("Add flight")); });
    await vi.waitFor(() => expect(addLegAction).toHaveBeenCalledWith("K", {
      kind: "flight",
      from: place(ZRH),
      to: place(CPH),
      leaves: { day: THU, min: 550 },
      lands: { day: THU, min: 665 },
      bookingRef: null,
    }, expect.any(String)));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("labels the times with each place's clock", async () => {
    setup();
    expect(screen.getByText("Leaves")).toBeTruthy();
    expect(screen.getByText("Lands")).toBeTruthy();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "copenhagen", "Copenhagen Airport");
    expect(screen.getByText("Leaves (Zürich time)")).toBeTruthy();
    expect(screen.getByText("Lands (Copenhagen time)")).toBeTruthy();
  });

  it("labels the times by the zone's city when the search knows it", async () => {
    searchPlacesTextAction.mockImplementation(async (_k: string, q: string) => ({
      ok: true,
      value: q.startsWith("zur") ? [{ ...hit("zrh", "Zürich Airport", "Kloten"), zone: "Europe/Zurich" }] : [{ ...hit("gru", "Guarulhos Airport", "Guarulhos"), zone: "America/Sao_Paulo" }],
    }));
    setup();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "guarulhos", "Guarulhos Airport");
    expect(screen.getByText("Leaves (Zürich time)")).toBeTruthy();
    expect(screen.getByText("Lands (São Paulo time)")).toBeTruthy();
  });

  it("forgets a picked place once its name is typed over", async () => {
    setup();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "copenhagen", "Copenhagen Airport");
    fireEvent.change(screen.getByLabelText("Leaves time"), { target: { value: "09:10" } });
    fireEvent.change(screen.getByLabelText("Lands time"), { target: { value: "11:05" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "Zürich Airpor" } });
    expect(screen.getByText("Leaves")).toBeTruthy();
    await act(async () => { fireEvent.click(button("Add flight")); });
    expect(screen.getByText("Pick where it leaves from and where it lands.")).toBeTruthy();
    expect(addLegAction).not.toHaveBeenCalled();
  });

  it("lands on a later day when one is picked, and sends the booking code", async () => {
    setup();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "copenhagen", "Copenhagen Airport");
    fireEvent.change(screen.getByLabelText("Leaves time"), { target: { value: "21:40" } });
    fireEvent.change(screen.getByLabelText("Lands day"), { target: { value: "2026-12-18" } });
    fireEvent.change(screen.getByLabelText("Lands time"), { target: { value: "07:05" } });
    fireEvent.change(screen.getByLabelText("Flight number, booking code (optional)"), { target: { value: " LX 1268 " } });
    await act(async () => { fireEvent.click(button("Add flight")); });
    expect(addLegAction.mock.calls[0][1]).toMatchObject({ leaves: { day: THU, min: 1300 }, lands: { day: "2026-12-18", min: 425 }, bookingRef: "LX 1268" });
  });

  it("searches stations for a train", async () => {
    setup();
    fireEvent.click(button("Train"));
    expect(button("Train").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Train number, booking code (optional)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "zurich hb" } });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(searchPlacesTextAction.mock.calls[0][2]).toMatchObject({ kind: "station" });
    expect(button("Add train")).toBeTruthy();
  });

  it("asks for both places and both times before it sends", async () => {
    setup();
    await act(async () => { fireEvent.click(button("Add flight")); });
    expect(screen.getByText("Pick where it leaves from and where it lands.")).toBeTruthy();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "copenhagen", "Copenhagen Airport");
    await act(async () => { fireEvent.click(button("Add flight")); });
    expect(screen.getByText("Fill in both times.")).toBeTruthy();
    expect(addLegAction).not.toHaveBeenCalled();
  });

  it("shows the server's message", async () => {
    addLegAction.mockResolvedValue({ ok: false, error: "Lands before it leaves: check the days and times." });
    const { onDone } = setup();
    await pick("From", "zurich", "Zürich Airport");
    await pick("To", "copenhagen", "Copenhagen Airport");
    fireEvent.change(screen.getByLabelText("Leaves time"), { target: { value: "11:00" } });
    fireEvent.change(screen.getByLabelText("Lands time"), { target: { value: "09:00" } });
    await act(async () => { fireEvent.click(button("Add flight")); });
    expect(screen.getByText("Lands before it leaves: check the days and times.")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("keeps the button outside the scrolling body", () => {
    setup();
    const add = button("Add flight");
    const scroller = screen.getByLabelText("From").closest(".overflow-y-auto")!;
    expect(scroller).not.toContainElement(add);
    expect(add.closest("[data-panel-actions]")).toBeTruthy();
  });

  it("Walk adds a stop reached on foot", async () => {
    const { onDone } = setup({ afterItemId: "h1", afterTitle: "the hotel in Zürich" });
    expect(screen.getByText("Thu 17 Dec · after the hotel in Zürich")).toBeTruthy();
    fireEvent.click(button("Walk"));
    expect(screen.queryByLabelText("From")).toBeNull();
    await pick("To", "zurich", "Zürich Airport");
    expect(searchPlacesTextAction).toHaveBeenCalledWith("K", "zurich", { lodging: false, day: THU, afterItemId: "h1", kind: undefined });
    await act(async () => { fireEvent.click(button("Add stop")); });
    await vi.waitFor(() => expect(addStopByAction).toHaveBeenCalledWith("K", place(ZRH), { afterItemId: "h1" }, "walk", expect.any(String)));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("Drive from an empty slot adds the stop at that time", async () => {
    setup();
    fireEvent.click(button("Drive"));
    await pick("To", "zurich", "Zürich Airport");
    await act(async () => { fireEvent.click(button("Add stop")); });
    await vi.waitFor(() => expect(addStopByAction).toHaveBeenCalledWith("K", place(ZRH), { day: THU, startMin: 540 }, "drive", expect.any(String)));
  });

  it("edits a flight: filled in, no Drive or Walk, and Save", async () => {
    const flight = item({
      id: "f1", kind: "flight", day: "2026-12-16", endDay: "2026-12-17", startMin: 1300, endMin: 425, title: "Flight GRU → ZRH", bookingRef: "LX 93",
      place: { label: "Guarulhos Airport", lat: -23.4, lng: -46.5, town: "Guarulhos", placeId: "gru" },
      toPlace: { label: "Zürich Airport", lat: 47.4, lng: 8.5, town: "Kloten", placeId: "zrh" },
      zone: "America/Sao_Paulo", toZone: "Europe/Zurich",
    });
    setup({ item: flight, day: flight.day });
    expect(screen.getByRole("dialog", { name: "Edit flight" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Drive" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Walk" })).toBeNull();
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe("Guarulhos Airport");
    expect((screen.getByLabelText("Leaves time") as HTMLInputElement).value).toBe("21:40");
    expect((screen.getByLabelText("Lands day") as HTMLSelectElement).value).toBe("2026-12-17");
    expect(screen.getByText("Leaves (São Paulo time)")).toBeTruthy();
    expect(screen.getByText("Lands (Zürich time)")).toBeTruthy();
    await act(async () => { fireEvent.click(button("Save")); });
    expect(updateLegAction).toHaveBeenCalledWith("f1", {
      kind: "flight",
      from: { name: "Guarulhos Airport", placeId: "gru", lat: -23.4, lng: -46.5, town: "Guarulhos" },
      to: { name: "Zürich Airport", placeId: "zrh", lat: 47.4, lng: 8.5, town: "Kloten" },
      leaves: { day: "2026-12-16", min: 1300 },
      lands: { day: "2026-12-17", min: 425 },
      bookingRef: "LX 93",
    });
  });

  it("offers every trip day in the day lists", () => {
    setup();
    const options = within(screen.getByLabelText("Leaves day")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Mon 14 Dec", "Tue 15 Dec", "Wed 16 Dec", "Thu 17 Dec", "Fri 18 Dec"]);
  });
});
