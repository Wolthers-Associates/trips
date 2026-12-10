import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { DndContext } from "@dnd-kit/core";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ planTripAction: vi.fn(), addNextVisitAction: vi.fn() }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));

import { addNextVisitAction, planTripAction } from "@/app/trips/[key]/actions";
import { createCompanyAction } from "@/app/trips/[key]/company-actions";
import SupplierPanel from "./SupplierPanel";

const twoSuppliers = [
  { companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: "Guaxupé", state: "MG", bags: 8200, contracts: 3, lastVisit: null },
  { companyId: "b", name: "Carpec", legalName: "Carpec", town: "Carmo do Paranaíba", state: "MG", bags: 640, contracts: 1, lastVisit: null },
  { companyId: "c", name: "Veloso", legalName: "Veloso", town: "Carmo do Paranaíba", state: "MG", bags: 3520, contracts: 1, lastVisit: null },
];

describe("SupplierPanel: a tick adds the next visit", () => {
  afterEach(() => vi.mocked(addNextVisitAction).mockReset());

  it("adds a ticked supplier after the last stop, one at a time, once the plan has blocks", async () => {
    const calls: string[] = [];
    let release: () => void = () => {};
    vi.mocked(addNextVisitAction).mockImplementation(async (_k, id) => {
      calls.push(`start ${id}`);
      if (id === "b") await new Promise<void>((r) => (release = r));
      calls.push(`end ${id}`);
      return { ok: true };
    });
    render(<DndContext><SupplierPanel tripKey="K" suggestions={twoSuppliers} planned={[{ companyId: "a", name: "Cooxupé" }]} chaining /></DndContext>);
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Include Carpec"));
      fireEvent.click(screen.getByLabelText("Include Veloso"));
    });
    expect(screen.getByText("Adding Carpec, Veloso after the last stop…")).toBeInTheDocument();
    // Veloso waits for Carpec, so it goes after it.
    expect(calls).toEqual(["start b"]);
    await act(async () => release());
    expect(calls).toEqual(["start b", "end b", "start c", "end c"]);
    expect(addNextVisitAction).toHaveBeenCalledWith("K", "c");
    expect(screen.queryByText(/after the last stop/)).toBeNull();
  });

  it("unticks and says why when it can't be added", async () => {
    vi.mocked(addNextVisitAction).mockResolvedValue({ ok: false, error: "No day left in the trip for Carpec. Drag it into a day instead." });
    render(<DndContext><SupplierPanel tripKey="K" suggestions={twoSuppliers} planned={[{ companyId: "a", name: "Cooxupé" }]} chaining /></DndContext>);
    await act(async () => fireEvent.click(screen.getByLabelText("Include Carpec")));
    expect(screen.getByText("No day left in the trip for Carpec. Drag it into a day instead.")).toBeInTheDocument();
    expect(screen.getByLabelText("Include Carpec")).not.toBeChecked();
  });

  it("only ticks for Plan route while nothing is planned", async () => {
    render(<DndContext><SupplierPanel tripKey="K" suggestions={twoSuppliers} /></DndContext>);
    await act(async () => fireEvent.click(screen.getByLabelText("Include Carpec")));
    expect(addNextVisitAction).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Include Carpec")).toBeChecked();
  });
});

describe("SupplierPanel", () => {
  it("pins Plan route outside the scrolling list", () => {
    const { container } = render(<DndContext><SupplierPanel tripKey="K" suggestions={[]} /></DndContext>);
    const button = screen.getByRole("button", { name: /Plan route/ });
    expect(button.closest("[data-scroll]")).toBeNull();
    expect(container.querySelector("[data-scroll]")).not.toBeNull();
  });

  it("starts with suppliers already in the plan ticked, including ones added by hand", () => {
    render(
      <DndContext>
        <SupplierPanel
          tripKey="JOH-JUL27"
          suggestions={[
            { companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: "Guaxupé", state: "MG", bags: 8200, contracts: 3, lastVisit: null },
            { companyId: "b", name: "Coop", legalName: "Coop", town: null, state: null, bags: 100, contracts: 1, lastVisit: null },
          ]}
          planned={[{ companyId: "a", name: "Cooxupé" }, { companyId: "z", name: "Introduced Farm" }]}
        />
      </DndContext>,
    );
    expect(screen.getByLabelText("Include Cooxupé")).toBeChecked();
    expect(screen.getByLabelText("Include Coop")).not.toBeChecked();
    expect(screen.getByText(/Guaxupé, MG/)).toBeInTheDocument();
    expect(screen.getByLabelText("Include Introduced Farm")).toBeChecked();
    expect(screen.getByRole("button", { name: /Plan route with 2 suppliers/ })).toBeInTheDocument();
  });

  it("shows the other suppliers greyed under the ranked ones, as usual once ticked", () => {
    render(
      <DndContext>
        <SupplierPanel
          tripKey="K"
          suggestions={[
            { companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: "Guaxupé", state: "MG", bags: 8200, contracts: 3, lastVisit: null },
            { companyId: "o", name: "DaTerra", legalName: "DaTerra Coffee", town: "Patrocínio", state: "MG", bags: 0, contracts: 0, lastVisit: null, other: { bagsYear: 12800, visits: 2 } },
          ]}
        />
      </DndContext>,
    );
    const heading = screen.getByText(/Not selling to this client yet/);
    const name = screen.getByText("DaTerra");
    // After the ranked rows, under its own line.
    expect(screen.getByText("Cooxupé").compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Patrocínio, MG · 12,800 bags in 12 months · visited 2×")).toBeInTheDocument();
    expect(name).toHaveClass("text-cal-ink-3");
    expect(screen.getByText("Cooxupé")).not.toHaveClass("text-cal-ink-3");
    fireEvent.click(screen.getByLabelText("Include DaTerra"));
    expect(name).not.toHaveClass("text-cal-ink-3");
    expect(screen.getByRole("button", { name: /Plan route with 1 supplier/ })).toBeInTheDocument();
  });

  it("the search sits on top of the greyed ones and narrows them as you type; a tick adds the visit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ groups: [] }) }));
    vi.mocked(addNextVisitAction).mockResolvedValue({ ok: true });
    render(
      <DndContext>
        <SupplierPanel
          tripKey="K"
          chaining
          planned={[{ companyId: "a", name: "Cooxupé" }]}
          suggestions={[
            { companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: "Guaxupé", state: "MG", bags: 8200, contracts: 3, lastVisit: null },
            { companyId: "o", name: "DaTerra", legalName: "DaTerra Coffee", town: "Patrocínio", state: "MG", bags: 0, contracts: 0, lastVisit: null, other: { bagsYear: 12800, visits: 2 } },
            { companyId: "p", name: "Prospera", legalName: "Prospera", town: "Carmo do Paranaíba", state: "MG", bags: 0, contracts: 0, lastVisit: null, other: { bagsYear: 88540, visits: 0 } },
          ]}
        />
      </DndContext>,
    );
    const box = screen.getByRole("searchbox", { name: "Search suppliers" });
    expect(screen.getByText(/Not selling to this client yet/).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition(screen.getByText("DaTerra")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Accents don't matter; the town counts too. The ranked ones stay.
    fireEvent.change(box, { target: { value: "paranaiba" } });
    expect(screen.queryByText("DaTerra")).toBeNull();
    expect(screen.getByText("Prospera")).toBeInTheDocument();
    expect(screen.getByText("Cooxupé")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByLabelText("Include Prospera")); });
    expect(addNextVisitAction).toHaveBeenCalledWith("K", "p");
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("None of the suggested ones match.")).toBeInTheDocument();
    vi.unstubAllGlobals();
    vi.mocked(addNextVisitAction).mockReset();
  });

  it("has no line for others when there are none", () => {
    render(<DndContext><SupplierPanel tripKey="K" suggestions={[{ companyId: "a", name: "Cooxupé", legalName: "Cooxupé", town: null, state: null, bags: 1, contracts: 1, lastVisit: null }]} /></DndContext>);
    expect(screen.queryByText(/Not selling to this client yet/)).toBeNull();
  });

  describe("on a phone", () => {
    const sug = [{ companyId: "a", name: "Grano", legalName: "Grano Ltda", town: "Patos de Minas", state: "MG", bags: 10, contracts: 1, lastVisit: null }];
    const screenWidth = (phone: boolean) => {
      window.matchMedia = ((q: string) => ({ matches: phone && q === "(max-width: 600px)", addEventListener() {}, removeEventListener() {} })) as never;
    };
    afterEach(() => {
      delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it("ticks a supplier with a tap anywhere on its row, and tells how many are ticked", () => {
      screenWidth(true);
      const onTicked = vi.fn();
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} onTicked={onTicked} /></DndContext>);
      expect(onTicked).toHaveBeenLastCalledWith(0);
      fireEvent.click(screen.getByText("Grano"));
      expect(screen.getByRole("checkbox", { name: "Include Grano" })).toBeChecked();
      expect(onTicked).toHaveBeenLastCalledWith(1);
    });

    it("at the sheet's peek shows Plan route only, the list and the search hidden", () => {
      const { container, rerender } = render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} peek /></DndContext>);
      const list = container.querySelector<HTMLElement>("[data-scroll]")!;
      expect(list).toHaveClass("max-[600px]:hidden");
      expect(list).toContainElement(screen.getByPlaceholderText("Search or add a supplier"));
      expect(list).not.toContainElement(screen.getByRole("button", { name: /^Plan route/ }));
      rerender(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      expect(list).not.toHaveClass("max-[600px]:hidden");
      // The sheet names the list on a phone.
      expect(screen.getByRole("heading", { name: "Suggested suppliers" })).toHaveClass("max-[600px]:hidden");
    });

    it("hides Plan route while the ticked ones are just the plan, and brings it back on a change", () => {
      render(<DndContext><SupplierPanel tripKey="K" suggestions={[...sug, { ...sug[0], companyId: "b", name: "Coop" }]} planned={[{ companyId: "a", name: "Grano" }]} /></DndContext>);
      const plan = () => screen.getByRole("button", { name: /^Plan route/ });
      expect(plan()).toHaveClass("max-[600px]:hidden");
      fireEvent.click(screen.getByLabelText("Include Coop"));
      expect(plan()).not.toHaveClass("max-[600px]:hidden");
      fireEvent.click(screen.getByLabelText("Include Coop"));
      fireEvent.click(screen.getByLabelText("Include Grano"));
      // Nothing ticked: nothing to plan either.
      expect(plan()).toHaveClass("max-[600px]:hidden");
    });

    it("says when a route was planned, so the sheet can drop to its peek and show it", async () => {
      vi.mocked(planTripAction).mockResolvedValue({ ok: true, value: { status: "planned", unlocated: [], unscheduled: [], skippedDays: [] } } as never);
      const onPlanned = vi.fn();
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} planned={[{ companyId: "a", name: "Grano" }]} onPlanned={onPlanned} /></DndContext>);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Plan route/ })));
      expect(onPlanned).toHaveBeenCalledTimes(1);
    });

    it("leaves a click on the name alone on a wider screen, where the name is for dragging", () => {
      screenWidth(false);
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      fireEvent.click(screen.getByText("Grano"));
      expect(screen.getByRole("checkbox", { name: "Include Grano" })).not.toBeChecked();
    });
  });

  describe("search", () => {
    const sug = [{ companyId: "a", name: "CARPEC", legalName: "Cooperativa Agropecuária X", town: null, state: null, bags: 10, contracts: 1, lastVisit: null }];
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
      fetchMock.mockResolvedValue({ json: async () => ({ companies, groups: (companies as { id: string }[]).map((c) => ({ key: `id:${c.id}`, label: "", offices: [c] })) }) });
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      fireEvent.change(screen.getByPlaceholderText("Search or add a supplier"), { target: { value: q } });
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    }
    const hit = (o: object) => ({ id: "a", name: "Cooperativa Agropecuária X", fantasyName: "CARPEC", city: null, state: null, country: null, address: null, lat: null, lng: null, individual: false, ...o });

    it("shows a match that is already in the list, and takes you to it", async () => {
      await search([hit({})], "carp");
      expect(screen.getByText("in the list ↑")).toBeInTheDocument();
      fireEvent.click(screen.getByText("in the list ↑"));
      expect(screen.getAllByLabelText("Include CARPEC")).toHaveLength(1);
      const el = document.getElementById("supplier-row-a")!;
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });
    });
    it("searches every sys company, grouped", async () => {
      await search([], "carp");
      expect(fetchMock.mock.calls[0][0]).toContain("grouped=1");
      expect(fetchMock.mock.calls[0][0]).not.toContain("role=host");
    });
    it("shows the trade name only, never the legal name", async () => {
      await search([hit({ id: "x", name: "Exportadora X Ltda", fantasyName: "XPORT" })], "xp");
      expect(screen.getByText("XPORT")).toBeInTheDocument();
      expect(screen.queryByText(/Exportadora X Ltda/)).toBeNull();
      expect(screen.getByText("XPORT").closest("button")!.title).not.toContain("Exportadora");
    });
    it("tells branches apart: town and state first, address and country on hover", async () => {
      await search([hit({ id: "s", name: "COOP. REG. DOS CAFEIC. EM GUAXUPE LTDA", fantasyName: "COOXUPE", city: "Santos", state: "SP", country: "Brazil", address: "Rua XV de Novembro, 95" })], "guaxupe");
      const row = screen.getByText("COOXUPE").closest("button")!;
      expect(screen.getByText("Santos, SP")).toBeInTheDocument();
      expect(row.title).toContain("Rua XV de Novembro, 95");
      expect(row.title).toContain("Santos, SP, Brazil");
      expect(row.title.split("\n")[0]).toBe("COOXUPE");
    });
    it("leaves the popup on suggestion rows to the hover card", () => {
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      expect(document.getElementById("supplier-row-a")!.hasAttribute("title")).toBe(false);
    });
    it("uses the place for a supplier added from search", async () => {
      await search([hit({ id: "s", name: "COOP LTDA", fantasyName: "COOXUPE", city: "Santos", state: "SP" })], "coo");
      fireEvent.click(screen.getByText("COOXUPE"));
      expect(screen.getByText("Santos, SP · to introduce")).toBeInTheDocument();
    });
    it("one row per company; picking an office adds that office", async () => {
      const offices = [hit({ id: "o1", name: "COOXUPE", fantasyName: null, city: "Guaxupé", state: "MG", address: "Av. Um, 1" }), hit({ id: "o2", name: "COOXUPE", fantasyName: null, city: "Santos", state: "SP", address: "Rua Brasil, 100" })];
      fetchMock.mockResolvedValue({ json: async () => ({ companies: offices, groups: [{ key: "cooxupe", label: "COOXUPE", offices }] }) });
      render(<DndContext><SupplierPanel tripKey="K" suggestions={sug} /></DndContext>);
      fireEvent.change(screen.getByPlaceholderText("Search or add a supplier"), { target: { value: "coox" } });
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
      expect(screen.getByText("2 locations")).toBeInTheDocument();
      fireEvent.click(screen.getByText("COOXUPE"));
      fireEvent.click(screen.getByText("Rua Brasil, 100"));
      expect(screen.getByText("Santos, SP · to introduce")).toBeInTheDocument();
      expect(screen.getByLabelText("Include COOXUPE")).toBeChecked();
    });
    it("makes a new supplier here, also when nothing matches, and ticks it", async () => {
      vi.mocked(createCompanyAction).mockResolvedValue({
        ok: true,
        value: { existed: false, company: hit({ id: "new", name: "Sítio Novo Ltda", fantasyName: "Sítio Novo", city: "Cabo Verde", state: "MG" }) },
      });
      await search([], "Sitio Novo");
      fireEvent.click(screen.getByRole("button", { name: "+ New supplier" }));
      const dialog = screen.getByRole("dialog", { name: "New supplier in sys" });
      expect(screen.getByLabelText("Name (legal name)")).toHaveValue("Sitio Novo");
      fireEvent.change(screen.getByLabelText("Town"), { target: { value: "Cabo Verde" } });
      await act(async () => { fireEvent.submit(dialog); });
      expect(createCompanyAction).toHaveBeenCalledWith(expect.objectContaining({ name: "Sitio Novo", town: "Cabo Verde", role: "supplier" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByLabelText("Include Sítio Novo")).toBeChecked();
      expect(screen.getByText("Cabo Verde, MG · to introduce")).toBeInTheDocument();
    });
  });
});
