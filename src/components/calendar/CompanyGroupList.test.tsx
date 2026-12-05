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
    expect(screen.getByText(/Franca, SP/)).toBeInTheDocument();
    expect(screen.queryByText(/location/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Sol/ }));
    expect(onPick).toHaveBeenCalledWith(one.offices[0]);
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
