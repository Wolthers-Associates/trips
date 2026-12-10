import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/people-actions", () => ({
  addTripPersonAction: vi.fn(),
  updateTripPersonAction: vi.fn(),
  removeTripPersonAction: vi.fn(),
}));

import { addTripPersonAction, removeTripPersonAction, updateTripPersonAction } from "@/app/trips/[key]/people-actions";
import type { TripPerson } from "@/lib/trips/types";
import PeopleDialog from "./PeopleDialog";

const person = (p: Partial<TripPerson>): TripPerson => ({ id: "x", name: "", email: null, companyName: null, contactId: null, fromSys: false, ...p });
const travellers = [
  person({ id: "p1", name: "Anna Schmidt", email: "anna@client.com", contactId: "ct1", fromSys: true }),
  person({ id: "p2", name: "Guest Gil", email: null }),
];
const copied = [person({ id: "p3", name: "Carla", email: "carla@client.com" })];

function open() {
  return render(<PeopleDialog tripKey="K" travellers={travellers} copied={copied} clientIds={["c1"]} onClose={vi.fn()} />);
}

describe("PeopleDialog", () => {
  beforeEach(() => {
    vi.mocked(addTripPersonAction).mockReset().mockResolvedValue({ ok: true });
    vi.mocked(updateTripPersonAction).mockReset().mockResolvedValue({ ok: true });
    vi.mocked(removeTripPersonAction).mockReset().mockResolvedValue({ ok: true });
    refresh.mockReset();
    global.fetch = vi.fn().mockResolvedValue({
      json: async () => ({
        contacts: [
          { id: "ct1", name: "Anna Schmidt", email: "anna@client.com" },
          { id: "ct2", name: "Bo Berg", email: "bo@client.com" },
          { id: "ct3", name: "No Mail", email: null },
        ],
      }),
    }) as unknown as typeof fetch;
  });

  it("lists who travels and who is copied, and only lets typed-in people be edited", () => {
    open();
    expect(screen.getByText("Anna Schmidt")).toBeInTheDocument();
    expect(screen.getByText("Carla")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(2);
    expect(screen.getByText("in sys")).toBeInTheDocument();
  });

  it("offers the client's contacts not already on the trip, and adds one", async () => {
    open();
    const bo = await screen.findByRole("button", { name: "+ Bo Berg" });
    expect(screen.queryByRole("button", { name: "+ Anna Schmidt" })).not.toBeInTheDocument();
    fireEvent.click(bo);
    await waitFor(() => expect(addTripPersonAction).toHaveBeenCalledWith("K", { role: "traveller", contactId: "ct2" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("adds someone typed in as copied, and won't copy a contact with no email", async () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Copied" }));
    expect(await screen.findByRole("button", { name: "+ No Mail" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "New person's name" }), { target: { value: "Dora" } });
    fireEvent.change(screen.getByRole("textbox", { name: "New person's email" }), { target: { value: "dora@client.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(addTripPersonAction).toHaveBeenCalledWith("K", { role: "copied", name: "Dora", email: "dora@client.com" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "New person's name" })).toHaveValue(""));
  });

  it("moves, edits and removes people", async () => {
    open();
    const gil = screen.getByText("Guest Gil").closest("li")!;
    fireEvent.click(within(gil).getByRole("button", { name: "Copy only" }));
    await waitFor(() => expect(updateTripPersonAction).toHaveBeenCalledWith("K", "p2", { role: "copied" }));
    await waitFor(() => expect(within(gil).getByRole("button", { name: "Edit" })).toBeEnabled());

    fireEvent.click(within(gil).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "gil@client.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateTripPersonAction).toHaveBeenCalledWith("K", "p2", { name: "Guest Gil", email: "gil@client.com" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove Carla" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Remove Carla" }));
    await waitFor(() => expect(removeTripPersonAction).toHaveBeenCalledWith("K", "p3"));
  });

  it("shows why a change was refused", async () => {
    vi.mocked(updateTripPersonAction).mockResolvedValue({ ok: false, error: "Someone copied needs an email address, or there's nothing to send them." });
    open();
    const gil = screen.getByText("Guest Gil").closest("li")!;
    fireEvent.click(within(gil).getByRole("button", { name: "Copy only" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone copied needs an email address");
    expect(refresh).not.toHaveBeenCalled();
  });
});
