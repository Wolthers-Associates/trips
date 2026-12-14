import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SaveState, { deviceName } from "./SaveState";
import type { SaveStatus } from "@/lib/notes/use-note-session";

const show = (status: SaveStatus, message: string | null = null, handlers = { onKeepMine: vi.fn(), onLoadTheirs: vi.fn() }) =>
  render(<SaveState status={status} message={message} surface="trip" {...handlers} />);

function device(userAgent: string, maxTouchPoints = 0) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  Object.defineProperty(navigator, "maxTouchPoints", { value: maxTouchPoints, configurable: true });
}
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "maxTouchPoints");
});

describe("SaveState", () => {
  it("says Saving… and Saved", () => {
    const { rerender, container } = show("saving");
    expect(container).toHaveTextContent("Saving…");
    rerender(<SaveState status="saved" message={null} surface="trip" onKeepMine={vi.fn()} onLoadTheirs={vi.fn()} />);
    expect(container).toHaveTextContent("Saved");
  });

  it("says where it is kept when only the device has it", () => {
    device("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", 5);
    const { container } = show("on-device");
    expect(container).toHaveTextContent("Saved on this iPhone · uploads when there's signal");
  });

  it("says Not saved yet when nothing keeps it", () => {
    const { container } = show("not-kept");
    expect(container).toHaveTextContent("Not saved yet · no signal");
  });

  it("shows nothing for idle and empty", () => {
    expect(show("idle").container).toBeEmptyDOMElement();
    expect(show("empty").container).toBeEmptyDOMElement();
  });

  it("shows the server's words as an alert when refused", () => {
    show("refused", "Keep a note under 20,000 characters.");
    expect(screen.getByRole("alert")).toHaveTextContent("Keep a note under 20,000 characters.");
  });

  it("offers both ways out of a conflict", () => {
    const handlers = { onKeepMine: vi.fn(), onLoadTheirs: vi.fn() };
    const { container } = show("conflict", null, handlers);
    expect(container).toHaveTextContent("This note was changed on another device.");
    fireEvent.click(screen.getByRole("button", { name: "Load that version" }));
    expect(handlers.onLoadTheirs).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(handlers.onKeepMine).toHaveBeenCalledTimes(1);
  });
});

describe("deviceName", () => {
  it("knows an iPhone, an iPad (also as a touch Mac), a phone, and a computer", () => {
    device("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", 5);
    expect(deviceName()).toBe("iPhone");
    device("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5);
    expect(deviceName()).toBe("iPad");
    device("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0);
    expect(deviceName()).toBe("computer");
    device("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36", 5);
    expect(deviceName()).toBe("phone");
    device("", 0);
    expect(deviceName()).toBe("computer");
  });
});
