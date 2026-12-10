// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ host: vi.fn(), status: vi.fn(), location: vi.fn(), add: vi.fn(), refresh: vi.fn() }));
const site = vi.hoisted(() => vi.fn());
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: site }));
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
vi.mock("./AddressDialog", () => ({
  default: ({ itemId, companyId, visitName, onClose }: { itemId: string; companyId: string; visitName: string; onClose: () => void }) => (
    <div role="dialog" aria-label={"Address of " + visitName} data-item={itemId} data-company={companyId}>
      <button onClick={onClose}>stub close</button>
    </div>
  ),
}));
import type { PlanItem } from "@/lib/trips/types";
import { resetSupplierStatsCache } from "./SupplierCard";
import VisitPopover from "./VisitPopover";

function visit(over: Record<string, unknown> = {}) {
  return { id: "v1", kind: "visit", companyId: "c1", title: "Cooxupé", status: "proposed", statusNote: null, hostContactId: null, hostName: null, hostRole: null, place: { town: "Guaxupé" }, locationPrecision: "city", ...over } as unknown as PlanItem;
}

beforeEach(() => {
  resetSupplierStatsCache();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.startsWith("/api/company-locations")) return { ok: true, status: 200, json: async () => ({ locations: [] }) };
    if (url.startsWith("/api/company-contacts")) return { ok: true, status: 200, json: async () => ({ groups: [] }) };
    if (url.startsWith("/api/visit-notes")) return { ok: true, status: 200, json: async () => ({ notes: [], canWrite: false, draftOwner: null }) };
    return { ok: false, status: 404, json: async () => ({}) };
  }));
});
afterEach(() => {
  cleanup();
  Object.values(h).forEach((m) => m.mockReset());
  vi.unstubAllGlobals();
});

describe("VisitPopover address link", () => {
  it("offers Add address on a visit at the town centre", async () => {
    render(<VisitPopover item={visit({ locationPrecision: "city" })} tripKey="K" onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Add address" })).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("offers Add address on a visit with no spot", async () => {
    render(<VisitPopover item={visit({ place: null, locationPrecision: null })} tripKey="K" onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Add address" })).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("offers Edit address on a visit with an exact address", async () => {
    render(<VisitPopover item={visit({ locationPrecision: "address" })} tripKey="K" onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Edit address" })).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("offers no address link on a visit without a company", async () => {
    render(<VisitPopover item={visit({ companyId: null })} tripKey="K" onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: /address/i })).toBeNull();
  });

  it("opens the address dialog for the visit's company, and closes it", async () => {
    render(<VisitPopover item={visit()} tripKey="K" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Add address" }));
    const dlg = screen.getByRole("dialog", { name: "Address of Cooxupé" });
    expect(dlg.getAttribute("data-item")).toBe("v1");
    expect(dlg.getAttribute("data-company")).toBe("c1");
    fireEvent.click(screen.getByRole("button", { name: "stub close" }));
    expect(screen.queryByRole("dialog", { name: "Address of Cooxupé" })).toBeNull();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });
});

describe("VisitPopover new site", () => {
  it("makes a new site of the company in sys and moves the visit there, even with no other sites", async () => {
    site.mockResolvedValue({ ok: true });
    render(<VisitPopover item={visit()} tripKey="K" onClose={() => {}} />);
    fireEvent.change(screen.getByDisplayValue("Visit another site…"), { target: { value: "__new-site" } });
    const dialog = screen.getByRole("dialog", { name: "New site of Cooxupé" });
    fireEvent.change(screen.getByLabelText("Site name, e.g. Fazenda Boa Vista"), { target: { value: "Fazenda Boa Vista" } });
    fireEvent.change(screen.getByLabelText("Town"), { target: { value: "Guaxupé" } });
    fireEvent.change(screen.getByLabelText(/Pin from Google Maps/), { target: { value: "-21.31, -46.73" } });
    fireEvent.submit(dialog);
    await waitFor(() => expect(site).toHaveBeenCalledWith("v1", expect.objectContaining({ name: "Fazenda Boa Vista", town: "Guaxupé", pin: "-21.31, -46.73" })));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New site of Cooxupé" })).toBeNull());
    expect(h.refresh).toHaveBeenCalled();
  });
});
