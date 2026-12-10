// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ host: vi.fn(), status: vi.fn(), location: vi.fn(), add: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  setVisitHostAction: h.host,
  setVisitStatusAction: h.status,
  setVisitLocationAction: h.location,
  addVisitHostAction: h.add,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
  addCropEstimateAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: vi.fn() }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: vi.fn() }));
import type { PlanItem } from "@/lib/trips/types";
import { resetSupplierStatsCache } from "./SupplierCard";
import VisitPopover from "./VisitPopover";

const groups = [
  { companyId: "c1", label: "Guaxupé", visited: true, contacts: [{ id: "p1", name: "Paulo", role: null }] },
];
const item = { id: "i1", companyId: "c1", title: "Cooxupé", status: "proposed", statusNote: null, hostContactId: "p1", hostName: "Paulo", hostRole: null, place: null } as unknown as PlanItem;

function hover(can: boolean) {
  vi.stubGlobal("matchMedia", () => ({ matches: can, addEventListener() {}, removeEventListener() {} }));
}

beforeEach(() => {
  resetSupplierStatsCache();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.startsWith("/api/company-locations")) return { ok: true, status: 200, json: async () => ({ locations: [] }) };
    if (url.startsWith("/api/company-contacts")) return { ok: true, status: 200, json: async () => ({ groups }) };
    if (url.startsWith("/api/visit-notes")) return { ok: true, status: 200, json: async () => ({ notes: [], canWrite: false, draftOwner: null }) };
    return { ok: false, status: 404, json: async () => ({}) };
  }));
});
afterEach(() => {
  cleanup();
  Object.values(h).forEach((m) => m.mockReset());
  vi.unstubAllGlobals();
});

describe("VisitPopover", () => {
  it("has the host dropdown and the supplier's numbers on a screen that can hover too", async () => {
    hover(true);
    render(<VisitPopover item={item} tripKey="K" onClose={() => {}} />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(await screen.findByRole("combobox", { name: "Hosted by" })).toBeInTheDocument();
  });

  it("Save changes saves status and note only", async () => {
    hover(true);
    h.status.mockResolvedValue({ ok: true });
    const onClose = vi.fn();
    render(<VisitPopover item={item} tripKey="K" onClose={onClose} />);
    fireEvent.click(screen.getByRole("radio", { name: "Confirmed" }));
    fireEvent.change(screen.getByPlaceholderText(/Note, e.g./), { target: { value: "by phone" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(h.status).toHaveBeenCalledWith("i1", "confirmed", "by phone"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.host).not.toHaveBeenCalled();
  });

  it("on a touch screen the card in the panel holds the host picker", async () => {
    hover(false);
    render(<VisitPopover item={item} tripKey="K" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByRole("option", { name: "Paulo" })).toBeInTheDocument());
    expect(screen.getAllByRole("combobox", { name: "Hosted by" })).toHaveLength(1);
  });

  it("heads the panel with the visit's name, its day and hours, and Close, above the supplier card", async () => {
    hover(false);
    const onClose = vi.fn();
    const timed = { ...item, day: "2026-12-14", startMin: 540, endMin: 660, place: { town: "Guaxupé" }, locationPrecision: "city" } as unknown as PlanItem;
    render(<VisitPopover item={timed} tripKey="K" onClose={onClose} />);
    expect(screen.getByText("Mon, 14 Dec · 09:00–11:00")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("option", { name: "Paulo" })).toBeInTheDocument());
    const text = screen.getByRole("dialog").textContent ?? "";
    const order = ["Cooxupé", "Mon, 14 Dec · 09:00–11:00", "Guaxupé (town centre", "Close", "Hosted by", "Proposed"].map((t) => text.indexOf(t));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("on a touch screen the card in the panel doesn't repeat the name the heading gives", async () => {
    hover(false);
    const stats = { name: "Cooxupé", town: "Guaxupé", state: "MG", bagsYearAll: 1, contractsYearAll: 1, bagsYearClients: 0, contractsYearClients: 0, bags3yClients: 0, lastVisit: null };
    const base = fetch as unknown as (url: string) => Promise<unknown>;
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.startsWith("/api/suppliers/") ? { ok: true, status: 200, json: async () => ({ stats }) } : base(url),
    ));
    render(<VisitPopover item={item} tripKey="K" onClose={() => {}} />);
    await screen.findByText("3 years");
    expect(screen.getAllByText("Cooxupé")).toHaveLength(1);
    expect(screen.queryByText("Guaxupé, MG")).toBeNull();
  });

  it("a keyed popover shows the next visit's own host, not the previous pick", async () => {
    hover(false);
    h.host.mockResolvedValue({ ok: true });
    const other = { ...item, id: "i2" } as PlanItem;
    const ui = (it: PlanItem) => <VisitPopover key={it.id} item={it} tripKey="K" onClose={() => {}} />;
    const { rerender } = render(ui(item));
    await waitFor(() => expect(screen.getByRole("option", { name: "Paulo" })).toBeInTheDocument());
    const sel = () => screen.getByRole("combobox", { name: "Hosted by" }) as HTMLSelectElement;
    fireEvent.change(sel(), { target: { value: "" } });
    await waitFor(() => expect(h.refresh).toHaveBeenCalled());
    rerender(ui(other));
    await waitFor(() => expect(screen.getByRole("option", { name: "Paulo" })).toBeInTheDocument());
    expect(sel().value).toBe("p1");
  });

  it("our own office keeps its host, but has no bags, last visit or status to set, and saves as confirmed", async () => {
    hover(false);
    h.status.mockResolvedValue({ ok: true });
    const stats = { name: "Wolthers", town: "Santos", state: "SP", bagsYearAll: 0, contractsYearAll: 0, bagsYearClients: 0, contractsYearClients: 0, bags3yClients: 0, lastVisit: null };
    const base = fetch as unknown as (url: string) => Promise<unknown>;
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.startsWith("/api/suppliers/") ? { ok: true, status: 200, json: async () => ({ stats }) } : base(url),
    ));
    const ours = { ...item, title: "Wolthers", status: "confirmed", ours: true } as PlanItem;
    render(<VisitPopover item={ours} tripKey="K" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByRole("option", { name: "Paulo" })).toBeInTheDocument());
    expect(screen.queryByText("3 years")).toBeNull();
    expect(screen.queryByText(/Last visit/)).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Supplier status" })).toBeNull();
    expect(screen.queryByPlaceholderText(/Note, e.g./)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(h.status).toHaveBeenCalledWith("i1", "confirmed", ""));
  });
});
