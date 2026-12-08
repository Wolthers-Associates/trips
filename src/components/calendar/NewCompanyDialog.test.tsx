// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: h.create, createSiteAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import NewCompanyDialog from "./NewCompanyDialog";

afterEach(() => {
  cleanup();
  h.create.mockReset();
});

describe("NewCompanyDialog", () => {
  it("never submits the form it's opened from (New trip's own form)", async () => {
    h.create.mockResolvedValue({ ok: true, value: { existed: false, company: { id: "n" } } });
    const outer = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onCreated = vi.fn();
    render(
      <form onSubmit={outer}>
        <NewCompanyDialog kind="company" role="buyer" initialName="Joh Joh" onCreated={onCreated} onClose={() => {}} />
      </form>,
    );
    fireEvent.change(screen.getByLabelText("Town"), { target: { value: "Bremen" } });
    await act(async () => { fireEvent.submit(screen.getByRole("dialog", { name: "New buyer in sys" })); });
    expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ name: "Joh Joh", role: "buyer", town: "Bremen" }));
    expect(onCreated).toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it("can't be saved without a name and a town", () => {
    render(<NewCompanyDialog kind="company" role="supplier" onCreated={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Create in sys" })).toBeDisabled();
  });
});
