import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { SYS_COMPANIES_URL } from "@/components/shell/menu";
import { DndContext } from "@dnd-kit/core";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ planTripAction: vi.fn() }));

import SupplierPanel from "./SupplierPanel";

describe("SupplierPanel", () => {
  it("starts with suppliers already in the plan ticked, including ones added by hand", () => {
    render(
      <DndContext>
        <SupplierPanel
          tripKey="JOH-JUL27"
          suggestions={[
            { companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: "Guaxupé, MG", bags: 8200, contracts: 3, lastVisit: null },
            { companyId: "b", name: "Coop", legalName: "Coop", town: null, bags: 100, contracts: 1, lastVisit: null },
          ]}
          planned={[{ companyId: "a", name: "Cooxupé" }, { companyId: "z", name: "Introduced Farm" }]}
        />
      </DndContext>,
    );
    expect(screen.getByLabelText("Include Cooxupé")).toBeChecked();
    expect(screen.getByLabelText("Include Coop")).not.toBeChecked();
    expect(screen.getByLabelText("Include Introduced Farm")).toBeChecked();
    expect(screen.getByRole("button", { name: /Plan route with 2 suppliers/ })).toBeInTheDocument();
  });

  describe("search", () => {
    const sug = [{ companyId: "a", name: "CARPEC", legalName: "Cooperativa Agropecuária X", town: null, bags: 10, contracts: 1, lastVisit: null }];
    let fetchMock: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      vi.useFakeTimers();
      fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      Element.prototype.scrollIntoView = vi.fn();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    async function search(companies: unknown[], q: string) {
      fetchMock.mockResolvedValue({ json: async () => ({ companies }) });
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      fireEvent.change(screen.getByPlaceholderText("+ Add a supplier"), { target: { value: q } });
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    }
    const hit = (o: object) => ({ id: "a", name: "Cooperativa Agropecuária X", fantasyName: "CARPEC", city: null, state: null, country: null, address: null, lat: null, lng: null, ...o });

    it("shows a match that is already in the list, and takes you to it", async () => {
      await search([hit({})], "carp");
      expect(screen.getByText("in the list ↑")).toBeInTheDocument();
      fireEvent.click(screen.getByText("in the list ↑"));
      expect(screen.getAllByLabelText("Include CARPEC")).toHaveLength(1);
      const el = document.getElementById("supplier-row-a")!;
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
    });
    it("searches every sys company", async () => {
      await search([], "carp");
      expect(fetchMock.mock.calls[0][0]).not.toContain("role=host");
    });
    it("shows the legal name under a different display name", async () => {
      await search([hit({ id: "x", name: "Exportadora X Ltda", fantasyName: "XPORT" })], "xp");
      expect(screen.getByText("XPORT")).toBeInTheDocument();
      expect(screen.getByText(/Exportadora X Ltda/)).toBeInTheDocument();
    });
    it("offers a new company in sys, also when nothing matches", async () => {
      await search([], "zzz");
      const link = screen.getByRole("link", { name: "+ New company in sys ↗" });
      expect(link).toHaveAttribute("href", SYS_COMPANIES_URL);
      expect(link).toHaveAttribute("target", "_blank");
    });
  });
});
