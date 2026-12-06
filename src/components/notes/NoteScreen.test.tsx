import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import NoteScreen from "./NoteScreen";

type Props = Parameters<typeof NoteScreen>[0];

function Screen(props: Partial<Props>) {
  return (
    <NoteScreen
      label="Note on Cooxupé"
      title="Cooxupé"
      when="Tue 6 Jul · 14:00–16:30"
      surface="calendar"
      onClose={() => {}}
      actions={<button type="button">Save</button>}
      footer={<button type="button">Photo</button>}
      {...props}
    >
      <p>The note</p>
    </NoteScreen>
  );
}

afterEach(() => {
  Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
  document.body.style.overflow = "";
});

describe("NoteScreen", () => {
  it("renders a labelled modal dialog in document.body", () => {
    const { container } = render(
      <div className="popover">
        <Screen />
      </div>,
    );
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // On the page body, above every sheet and panel, so nothing the visit sits in can clip it.
    expect(dialog.parentElement).toBe(document.body);
    expect(container.querySelector(".popover")).toBeEmptyDOMElement();
    expect(dialog.className).toContain("fixed inset-0 z-[70] flex flex-col");
    expect(dialog.className).toContain("bg-cal-card");
    expect(within(dialog).getByText("Cooxupé")).toBeInTheDocument();
    expect(within(dialog).getByText("Tue 6 Jul · 14:00–16:30")).toBeInTheDocument();
    expect(within(dialog).getByText("The note")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Photo" })).toBeInTheDocument();
  });

  it("uses the trip page's colours on the trip surface", () => {
    render(<Screen surface="trip" />);
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    expect(dialog.className).toContain("bg-it-card");
    expect(dialog.outerHTML).not.toContain("cal-");
  });

  it("Escape calls onClose", () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Enter" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("Escape calls onClose even once focus has dropped to the page", () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape to a dialog opened over it (the photo viewer)", () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    const viewer = document.createElement("div");
    viewer.setAttribute("role", "dialog");
    viewer.setAttribute("aria-modal", "true");
    const close = document.createElement("button");
    viewer.append(close);
    document.body.append(viewer);
    try {
      close.focus();
      fireEvent.keyDown(close, { key: "Escape" });
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      viewer.remove();
    }
  });

  it("holds Close and Escape while closeDisabled", () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} closeDisabled />);
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("locks the page scroll and gives it back", () => {
    document.body.style.overflow = "scroll";
    const view = render(<Screen />);
    expect(document.body.style.overflow).toBe("hidden");
    view.unmount();
    expect(document.body.style.overflow).toBe("scroll");
  });

  it("focus goes in and comes back", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    try {
      opener.focus();
      const view = render(<Screen />);
      expect(screen.getByRole("dialog", { name: "Note on Cooxupé" })).toHaveFocus();
      view.unmount();
      expect(opener).toHaveFocus();
    } finally {
      opener.remove();
    }
  });

  it("the footer rides on the keyboard", () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    render(<Screen />);
    const footer = screen.getByRole("button", { name: "Photo" }).closest("[data-note-footer]") as HTMLElement;
    expect(footer).not.toBeNull();
    expect(footer.style.marginBottom).toBe("");
    act(() => {
      vv.height = window.innerHeight - 300;
      vv.dispatchEvent(new Event("resize"));
    });
    // The keyboard covers the bottom 300px: the footer's bottom sits on it.
    expect(footer.style.marginBottom).toBe("300px");
    // iOS scrolls the page up under the keyboard: the top bar comes down with it, so Close and Save stay in view.
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    expect(dialog.style.paddingTop).toBe("");
    act(() => {
      vv.offsetTop = 120;
      vv.dispatchEvent(new Event("scroll"));
    });
    expect(dialog.style.paddingTop).toBe("120px");
    expect(footer.style.marginBottom).toBe("180px");
  });
});
