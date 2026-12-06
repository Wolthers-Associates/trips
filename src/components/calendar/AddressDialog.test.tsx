import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const saveVisitAddressAction = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ saveVisitAddressAction: (...a: unknown[]) => saveVisitAddressAction(...a) }));

import AddressDialog from "./AddressDialog";

const address = { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" };
const answer = { ok: true, json: async () => ({ name: "Cooxupe Ltda", address }) };
const fetchMock = vi.fn();

async function setup(onClose = vi.fn()) {
  const view = render(<AddressDialog itemId="v1" companyId="co1" visitName="COOXUPE" onClose={onClose} />);
  await screen.findByLabelText("Street");
  return { onClose, ...view };
}
const save = () => screen.getByRole("button", { name: /Save and move|Saving…/ });

describe("AddressDialog", () => {
  beforeEach(() => {
    fetchMock.mockResolvedValue(answer);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

  it("loads the company's address from sys into the fields", async () => {
    render(<AddressDialog itemId="v1" companyId="co1" visitName="COOXUPE" onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Address of COOXUPE" })).toBeTruthy();
    expect(screen.getByText("Loading address…")).toBeTruthy();
    expect(await screen.findByLabelText("Street")).toHaveValue("Rod. BR 146");
    expect(screen.getByLabelText("No.")).toHaveValue("100");
    expect(screen.getByLabelText("Area")).toHaveValue("Japy");
    expect(screen.getByLabelText("Town")).toHaveValue("Guaxupe");
    expect(screen.getByLabelText("State")).toHaveValue("MG");
    expect(screen.getByText("From sys. Contracts print this address too.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/company-address?companyId=co1");
  });

  it("sits above everything, outside the visit panel", async () => {
    const { container } = await setup();
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    expect(backdrop.parentElement).toBe(document.body);
    expect(container.contains(backdrop)).toBe(false);
    expect(backdrop.className).toContain("z-[60]");
  });

  it("saves, refreshes and closes when the visit moved to the exact spot", async () => {
    saveVisitAddressAction.mockResolvedValue({ ok: true, value: "address" });
    const { onClose } = await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(saveVisitAddressAction).toHaveBeenCalledWith("v1", address);
    expect(refresh).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open and says the visit is at the town centre", async () => {
    saveVisitAddressAction.mockResolvedValue({ ok: true, value: "town" });
    const { onClose } = await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(screen.getByRole("status").textContent).toBe("Saved to sys. Google couldn't find the exact spot, so the visit is at the centre of Guaxupe.");
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("stays open and says the visit hasn't moved", async () => {
    saveVisitAddressAction.mockResolvedValue({ ok: true, value: "unchanged" });
    const { onClose } = await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(screen.getByRole("status").textContent).toBe("Saved to sys. Google couldn't find this address or town, so the visit hasn't moved.");
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the server's message and stays open", async () => {
    saveVisitAddressAction.mockResolvedValue({ ok: false, error: "Give at least the town." });
    const { onClose } = await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(screen.getByText("Give at least the town.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says so when the server can't be reached", async () => {
    saveVisitAddressAction.mockRejectedValue(new Error("offline"));
    const { onClose } = await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(screen.getByText("Couldn't reach the server. Try again.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can't be saved without a town", async () => {
    await setup();
    fireEvent.change(screen.getByLabelText("Town"), { target: { value: "   " } });
    expect(save()).toBeDisabled();
  });

  it("saves once when Save is pressed twice", async () => {
    saveVisitAddressAction.mockReturnValue(new Promise(() => {}));
    await setup();
    await act(async () => { fireEvent.click(save()); });
    await act(async () => { fireEvent.click(save()); });
    expect(saveVisitAddressAction).toHaveBeenCalledTimes(1);
    expect(save().textContent).toBe("Saving…");
    expect(save()).toBeDisabled();
  });

  it("closes on Escape and Cancel, not on a click on the dimmed page", async () => {
    const { onClose } = await setup();
    fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText("Town"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes on Escape even when focus has dropped to the page", async () => {
    const { onClose } = await setup();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("can be saved again after a town-centre save once the street is changed", async () => {
    saveVisitAddressAction.mockResolvedValue({ ok: true, value: "town" });
    await setup();
    await act(async () => { fireEvent.click(save()); });
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Street"), { target: { value: "Rod. BR 146 km 3" } });
    await waitFor(() => expect(save().textContent).toBe("Save and move"));
    expect(save()).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => { fireEvent.click(save()); });
    expect(saveVisitAddressAction).toHaveBeenCalledTimes(2);
  });

  it("keeps the panel inside a phone screen", async () => {
    await setup();
    expect(screen.getByRole("dialog").className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(screen.getByRole("dialog").className).toContain("overflow-y-auto");
  });

  it("offers to try again when the address can't be loaded", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    render(<AddressDialog itemId="v1" companyId="co1" visitName="COOXUPE" onClose={vi.fn()} />);
    expect(await screen.findByText("Couldn't load the address.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("Street")).toHaveValue("Rod. BR 146");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
