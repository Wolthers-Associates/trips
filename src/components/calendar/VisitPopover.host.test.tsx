// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ host: vi.fn(), status: vi.fn(), location: vi.fn(), add: vi.fn(), refresh: vi.fn() }));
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
  it("has no host dropdown on a screen that can hover", async () => {
    hover(true);
    render(<VisitPopover item={item} tripKey="K" onClose={() => {}} />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("combobox", { name: "Hosted by" })).toBeNull();
  });

  it("Save status saves status and note only", async () => {
    hover(true);
    h.status.mockResolvedValue({ ok: true });
    const onClose = vi.fn();
    render(<VisitPopover item={item} tripKey="K" onClose={onClose} />);
    fireEvent.click(screen.getByRole("radio", { name: "Confirmed" }));
    fireEvent.change(screen.getByPlaceholderText(/Note, e.g./), { target: { value: "by phone" } });
    fireEvent.click(screen.getByRole("button", { name: "Save status" }));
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
});
