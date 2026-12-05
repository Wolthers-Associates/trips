// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({ add: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({ addVisitHostAction: h.add }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
import HostPicker from "./HostPicker";

const groups = [
  { companyId: "g", label: "Cooxupé", visited: true, contacts: [{ id: "a", name: "Ana", role: "Quality" }] },
  { companyId: "s", label: "Santos", visited: false, contacts: [{ id: "b", name: "Beto", role: null }] },
];

afterEach(() => {
  cleanup();
  h.add.mockReset();
  h.refresh.mockReset();
  vi.unstubAllGlobals();
});

describe("HostPicker", () => {
  it("lists the visited office's people, then other offices under their town", async () => {
    const fetchMock = vi.fn(async () => ({ json: async () => ({ groups }) }));
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    const { container } = render(<HostPicker itemId="i1" companyId="g" value="" onChange={onChange} />);
    await waitFor(() => expect(screen.getByRole("option", { name: "Ana (Quality)" })).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/company-contacts?companyId=g");
    const select = screen.getByLabelText("Hosted by");
    expect(screen.getByRole("option", { name: "No host yet" })).toBeInTheDocument();
    expect(select.querySelector(":scope > option[value='a']")).not.toBeNull();
    const optgroup = container.querySelector("optgroup[label='Santos']");
    expect(optgroup?.querySelector("option[value='b']")).not.toBeNull();
    fireEvent.change(select, { target: { value: "b" } });
    expect(onChange).toHaveBeenCalledWith("b");
  });

  async function openForm(fetchMock = vi.fn(async () => ({ json: async () => ({ groups }) }))) {
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(<HostPicker itemId="i1" companyId="g" value="" onChange={onChange} />);
    await waitFor(() => expect(screen.getByRole("option", { name: "Ana (Quality)" })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Hosted by"), { target: { value: "__add__" } });
    expect(onChange).not.toHaveBeenCalled();
    return { onChange, fetchMock };
  }

  it("opens an add form from '+ Add someone' and saves trimmed values", async () => {
    const { onChange, fetchMock } = await openForm();
    h.add.mockResolvedValue({ ok: true, value: { contactId: "new", existing: false } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Dana " } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: " Buyer " } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " d@x.com " } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: " 123 " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("new"));
    expect(h.add).toHaveBeenCalledWith("i1", { name: "Dana", role: "Buyer", email: "d@x.com", phone: "123" });
    expect(h.refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Saved to Cooxupé in sys.")).toBeInTheDocument();
  });

  it("uses phone-friendly inputs", async () => {
    await openForm();
    expect(screen.getByLabelText("Name").getAttribute("autocomplete")).toBe("name");
    const email = screen.getByLabelText("Email");
    expect([email.getAttribute("type"), email.getAttribute("inputmode"), email.getAttribute("autocomplete")]).toEqual(["email", "email", "email"]);
    const phone = screen.getByLabelText("Phone");
    expect([phone.getAttribute("type"), phone.getAttribute("inputmode"), phone.getAttribute("autocomplete")]).toEqual(["tel", "tel", "tel"]);
  });

  it("says who the person already in sys is", async () => {
    const { onChange } = await openForm();
    h.add.mockResolvedValue({ ok: true, value: { contactId: "a", existing: true } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ana S." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Already in sys as Ana — picked them.")).toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("says the person was already in sys when they aren't in the list", async () => {
    await openForm();
    h.add.mockResolvedValue({ ok: true, value: { contactId: "zz", existing: true } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Already in sys — picked them.")).toBeInTheDocument();
  });

  it("re-enables Save and says so when the server can't be reached", async () => {
    const { onChange } = await openForm();
    h.add.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't reach the server. Try again.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("refetches the list after an add error, so a saved person can be picked", async () => {
    const dana = { companyId: "g", label: "Cooxupé", visited: true, contacts: [{ id: "a", name: "Ana", role: "Quality" }, { id: "d", name: "Dana", role: null }] };
    const fetchMock = vi.fn().mockResolvedValueOnce({ json: async () => ({ groups }) }).mockResolvedValue({ json: async () => ({ groups: [dana, groups[1]] }) });
    await openForm(fetchMock);
    h.add.mockResolvedValue({ ok: false, error: "Saved to sys, but couldn't make them host. Pick them from the list." });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved to sys, but couldn't make them host. Pick them from the list.")).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: "Dana" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the old options when a refetch fails", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ json: async () => ({ groups }) }).mockRejectedValue(new TypeError("Failed to fetch"));
    await openForm(fetchMock);
    h.add.mockResolvedValue({ ok: false, error: "Give the host a name." });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Give the host a name.")).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    h.add.mockResolvedValue({ ok: true, value: { contactId: "new", existing: false } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("Saved to Cooxupé in sys.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Ana (Quality)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Beto" })).toBeInTheDocument();
  });

  it("keeps the old options when the server answers a refetch with an error", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ json: async () => ({ groups }) }).mockResolvedValue({ json: async () => ({ error: "Could not load contacts" }) });
    await openForm(fetchMock);
    h.add.mockResolvedValue({ ok: true, value: { contactId: "new", existing: false } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Dana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved to Cooxupé in sys.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Ana (Quality)" })).toBeInTheDocument();
  });

  it("shows an error result and keeps the form", async () => {
    const { onChange } = await openForm();
    h.add.mockResolvedValue({ ok: false, error: "Give the host a name." });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Give the host a name.")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
});
