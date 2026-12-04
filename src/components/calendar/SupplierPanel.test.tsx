import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
});
