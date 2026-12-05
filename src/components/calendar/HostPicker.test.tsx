// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HostPicker from "./HostPicker";

const groups = [
  { companyId: "g", label: "Cooxupé", visited: true, contacts: [{ id: "a", name: "Ana", role: "Quality" }] },
  { companyId: "s", label: "Santos", visited: false, contacts: [{ id: "b", name: "Beto", role: null }] },
];

afterEach(() => {
  cleanup();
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
});
