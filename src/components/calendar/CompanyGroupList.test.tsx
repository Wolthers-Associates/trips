// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CompanyGroupList from "./CompanyGroupList";
import type { CompanyHit } from "@/lib/companies/search";
import type { CompanyGroup } from "@/lib/companies/same-company";

const hit = (o: Partial<CompanyHit>): CompanyHit => ({ id: "a", name: "Cooxupé", fantasyName: null, city: null, state: null, country: "Brazil", address: null, lat: null, lng: null, individual: false, ...o });
const offices = [
  hit({ id: "a", name: "Cooxupé", city: "Guaxupé", state: "MG", address: "Av. Dr. Lúcio, 1" }),
  hit({ id: "b", name: "Cooxupé Armazém", fantasyName: "COOXUPE ARMAZEM", city: "Santos", state: "SP", address: "Rua Brasil, 100" }),
  hit({ id: "c", name: "Cooxupé", city: "Varginha", state: "MG", address: "Rua Dois, 2" }),
];
const group: CompanyGroup = { key: "cooxupe", label: "Cooxupé", offices };

describe("CompanyGroupList", () => {
  it("shows one row per company, locations only after a click", () => {
    render(<CompanyGroupList groups={[group]} onPick={vi.fn()} />);
    const row = screen.getByRole("button", { name: /Cooxupé/ });
    expect(screen.getByText("3 locations")).toBeInTheDocument();
    expect(screen.queryByText("Rua Brasil, 100")).toBeNull();
    expect(row.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Rua Brasil, 100")).toBeInTheDocument();
    expect(screen.getByText("Santos, SP")).toBeInTheDocument();
    expect(screen.getByText("COOXUPE ARMAZEM")).toBeInTheDocument();
    expect(screen.getAllByText("Cooxupé")).toHaveLength(1);
  });

  it("calls onPick with the office clicked", () => {
    const onPick = vi.fn();
    render(<CompanyGroupList groups={[group]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /Cooxupé/ }));
    fireEvent.click(screen.getByText("Rua Brasil, 100"));
    expect(onPick).toHaveBeenCalledWith(offices[1]);
  });

  it("a one-office group shows its town and picks on the first click", () => {
    const onPick = vi.fn();
    const one: CompanyGroup = { key: "id:x", label: "Sol", offices: [hit({ id: "x", name: "Sol Ltda", fantasyName: "Sol", city: "Franca", state: "SP" })] };
    render(<CompanyGroupList groups={[one]} onPick={onPick} />);
    expect(screen.getByText("Franca, SP")).toBeInTheDocument();
    expect(screen.queryByText(/location/)).toBeNull();
    // The trade name only, never the legal name, not even in the tooltip.
    expect(screen.queryByText(/Ltda/)).toBeNull();
    expect(screen.getByRole("button", { name: /Sol/ }).getAttribute("title")).not.toMatch(/Ltda/);
    fireEvent.click(screen.getByRole("button", { name: /Sol/ }));
    expect(onPick).toHaveBeenCalledWith(one.offices[0]);
  });

  it("an office with no other name, address or town still shows a readable row", () => {
    const bare: CompanyGroup = {
      key: "minasul",
      label: "Minasul",
      offices: [hit({ id: "m1", name: "Minasul", city: "Varginha", state: "MG" }), hit({ id: "m2", name: "Minasul", country: null })],
    };
    const onPick = vi.fn();
    render(<CompanyGroupList groups={[bare]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /Minasul/ }));
    const rows = screen.getAllByRole("button").slice(1);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.textContent?.trim()).not.toBe("");
    expect(rows[1]).toHaveTextContent("No address or town in sys");
    fireEvent.click(rows[1]);
    expect(onPick).toHaveBeenCalledWith(bare.offices[1]);
  });

  it("shows the country when an office has no address or town", () => {
    const abroad: CompanyGroup = { key: "x", label: "Sol", offices: [hit({ id: "s1", name: "Sol", city: "Franca", state: "SP" }), hit({ id: "s2", name: "Sol", country: "Colombia" })] };
    render(<CompanyGroupList groups={[abroad]} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Sol/ }));
    expect(screen.getByText("Colombia")).toBeInTheDocument();
  });

  it("marks listed offices", () => {
    render(<CompanyGroupList groups={[group]} onPick={vi.fn()} listedIds={["c"]} />);
    fireEvent.click(screen.getByRole("button", { name: /Cooxupé/ }));
    expect(screen.getAllByText("in the list ↑")).toHaveLength(1);
  });

  it("closes what was open when the results change", () => {
    const { rerender } = render(<CompanyGroupList groups={[group]} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Cooxupé/ }));
    rerender(<CompanyGroupList groups={[{ ...group, offices: [...offices] }]} onPick={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Cooxupé/ }).getAttribute("aria-expanded")).toBe("false");
  });
});
