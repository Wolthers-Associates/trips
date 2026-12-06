// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ set: vi.fn(), add: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({ setVisitHostAction: h.set, addVisitHostAction: h.add }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
import type { PlanItem } from "@/lib/trips/types";
import VisitHostPicker from "./VisitHostPicker";
import { useCanHover } from "./useCanHover";

const groups = [
  { companyId: "c1", label: "Guaxupé", visited: true, contacts: [{ id: "p1", name: "Paulo", role: null }, { id: "p2", name: "Rita", role: null }] },
];
const item = { id: "i1", companyId: "c1", hostContactId: "p1" } as PlanItem;

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ groups }) })));
});
afterEach(() => {
  cleanup();
  h.set.mockReset();
  h.add.mockReset();
  h.refresh.mockReset();
  vi.unstubAllGlobals();
});

async function setup() {
  render(<VisitHostPicker item={item} />);
  await waitFor(() => expect(screen.getByRole("option", { name: "Rita" })).toBeInTheDocument());
  return screen.getByRole("combobox", { name: "Hosted by" }) as HTMLSelectElement;
}

describe("VisitHostPicker", () => {
  it("saves the picked host at once and refreshes", async () => {
    h.set.mockResolvedValue({ ok: true });
    const select = await setup();
    fireEvent.change(select, { target: { value: "p2" } });
    expect(h.set).toHaveBeenCalledWith("i1", "p2");
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1));
    expect(select.value).toBe("p2");
  });

  it("'No host yet' saves no host", async () => {
    h.set.mockResolvedValue({ ok: true });
    const select = await setup();
    fireEvent.change(select, { target: { value: "" } });
    expect(h.set).toHaveBeenCalledWith("i1", null);
    await waitFor(() => expect(h.refresh).toHaveBeenCalled());
  });

  it("says Saving… while the save runs", async () => {
    h.set.mockReturnValue(new Promise(() => {}));
    const select = await setup();
    fireEvent.change(select, { target: { value: "p2" } });
    expect(await screen.findByText("Saving…")).toBeInTheDocument();
  });

  it("a failed save goes back to the saved host and shows why", async () => {
    h.set.mockResolvedValue({ ok: false, error: "Could not set host: x" });
    const select = await setup();
    fireEvent.change(select, { target: { value: "p2" } });
    expect(await screen.findByText("Could not set host: x")).toBeInTheDocument();
    expect(select.value).toBe("p1");
    expect(h.refresh).not.toHaveBeenCalled();
  });

  it("a network failure goes back too", async () => {
    h.set.mockRejectedValue(new Error("offline"));
    const select = await setup();
    fireEvent.change(select, { target: { value: "p2" } });
    expect(await screen.findByText("Couldn't reach the server. Try again.")).toBeInTheDocument();
    expect(select.value).toBe("p1");
  });

  it("picking the saved host again does nothing", async () => {
    const select = await setup();
    fireEvent.change(select, { target: { value: "p1" } });
    expect(h.set).not.toHaveBeenCalled();
  });

  it("takes no new pick while a save runs, and the first save's result stands", async () => {
    let finish: (r: { ok: true }) => void = () => {};
    h.set.mockReturnValue(new Promise((r) => { finish = r; }));
    const select = await setup();
    fireEvent.change(select, { target: { value: "p2" } });
    await waitFor(() => expect(select.disabled).toBe(true));
    fireEvent.change(select, { target: { value: "p1" } });
    expect(h.set).toHaveBeenCalledTimes(1);
    finish({ ok: true });
    await waitFor(() => expect(select.disabled).toBe(false));
    expect(select.value).toBe("p2");
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });

  it("renders nothing without a company", () => {
    const { container } = render(<VisitHostPicker item={{ ...item, companyId: null }} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("useCanHover", () => {
  it("is true where matchMedia doesn't exist", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(renderHook(() => useCanHover()).result.current).toBe(true);
  });

  it("follows the (hover: hover) media query", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    expect(renderHook(() => useCanHover()).result.current).toBe(false);
  });
});
