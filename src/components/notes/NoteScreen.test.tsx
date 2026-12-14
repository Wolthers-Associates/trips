import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { SaveStatus } from "@/lib/notes/use-note-session";
import NoteScreen from "./NoteScreen";
import SaveState from "./SaveState";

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

  it("NoteScreen renders strip under the top bar and side beside the page at 900 px", () => {
    render(
      <Screen
        wide
        strip={
          <>
            <p>First thing</p>
            <p>Second thing</p>
          </>
        }
        side={<nav aria-label="Sections">Sections</nav>}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    const bar = within(dialog).getByRole("button", { name: "Close" }).closest("div.border-b") as HTMLElement;
    const strip = dialog.querySelector("[data-note-strip]") as HTMLElement;
    // The band follows the top bar, whatever its height: a block, not a row of fixed height.
    expect(bar.nextElementSibling).toBe(strip);
    expect(within(strip).getByText("First thing")).toBeInTheDocument();
    expect(within(strip).getByText("Second thing")).toBeInTheDocument();
    expect(strip.className).not.toMatch(/(^|\s)(h-\S+|flex)(\s|$)/);
    // The side column sits left of the page, 208 px, and only from 900 px.
    const side = dialog.querySelector("[data-note-side]") as HTMLElement;
    const page = within(dialog).getByText("The note").parentElement as HTMLElement;
    expect(side.nextElementSibling).toBe(page);
    expect(side.className).toContain("w-52");
    expect(side.className).toContain("hidden");
    expect(side.className).toContain("min-[900px]:block");
    expect(within(side).getByRole("navigation", { name: "Sections" })).toBeInTheDocument();
    // `wide` is an 860 px page, not max-w-3xl.
    expect(page.className).toContain("max-w-[860px]");
    expect(dialog.innerHTML).not.toContain("max-w-3xl");
  });

  it("has no strip or side unless it is given one, and keeps max-w-3xl unless wide", () => {
    render(<Screen />);
    const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
    expect(dialog.querySelector("[data-note-strip]")).toBeNull();
    expect(dialog.querySelector("[data-note-side]")).toBeNull();
    expect(dialog.innerHTML).toContain("max-w-3xl");
    expect(dialog.innerHTML).not.toContain("860px");
  });

  describe("the save line", () => {
    const LINES: [SaveStatus, string | RegExp][] = [
      ["saving", "Saving…"],
      ["saved", "Saved"],
      ["on-device", /uploads when there's signal/],
      ["not-kept", "Not saved yet · no signal"],
      ["refused", "Sign in to write notes."],
      ["conflict", "This note was changed on another device."],
    ];
    const line = (status: SaveStatus) => <SaveState status={status} message="Sign in to write notes." surface="calendar" onKeepMine={() => {}} onLoadTheirs={() => {}} />;

    it.each(LINES)("is in the document exactly once when %s", (status, text) => {
      render(<Screen status={line(status)} />);
      expect(screen.getAllByText(text)).toHaveLength(1);
    });

    it("sits on its own full-width row under the bar below 640 px and in the bar from 640 px up", () => {
      render(<Screen status={line("saving")} />);
      const dialog = screen.getByRole("dialog", { name: "Note on Cooxupé" });
      const holder = dialog.querySelector("[data-note-status]") as HTMLElement;
      const bar = holder.parentElement as HTMLElement;
      expect(bar).toContainElement(screen.getByRole("button", { name: "Close" }));
      // The bar wraps on a phone, so the line, last in order and as wide as the bar, drops to a second row.
      expect(bar.className).toContain("flex-wrap");
      expect(bar.className).toContain("sm:flex-nowrap");
      for (const c of ["order-last", "basis-full", "sm:order-none", "sm:basis-auto"]) expect(holder.className.split(" ")).toContain(c);
      // In the bar it comes before the actions, as it always did.
      expect(holder.nextElementSibling).toContainElement(screen.getByRole("button", { name: "Save" }));
    });

    it("adds nothing to the screen while the note is idle", () => {
      render(<Screen status={line("idle")} />);
      const holder = screen.getByRole("dialog", { name: "Note on Cooxupé" }).querySelector("[data-note-status]") as HTMLElement;
      expect(holder).toBeEmptyDOMElement();
      expect(holder.className.split(" ")).toContain("empty:hidden");
    });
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

  it("fill: the page column is as tall as the body and lays its children in a column; not without it", () => {
    const { unmount } = render(<Screen wide />);
    let page = screen.getByText("The note").parentElement as HTMLElement;
    expect(page.className).not.toContain("flex-col");
    expect((page.parentElement as HTMLElement).className).not.toContain("min-h-full");
    unmount();
    render(<Screen wide fill />);
    page = screen.getByText("The note").parentElement as HTMLElement;
    expect(page.className).toContain("flex flex-col");
    expect(page.className).toContain("space-y-3");
    expect((page.parentElement as HTMLElement).className).toContain("min-h-full");
  });
});

type Stub = { request: ReturnType<typeof vi.fn>; exit: ReturnType<typeof vi.fn>; restore: () => void };

/** The Fullscreen API, as Chrome has it, or with Safari's old webkit names; `refuse` makes the request fail. */
function stubFullscreen({ webkit = false, refuse = false } = {}): Stub {
  let element: Element | null = null;
  const root = document.documentElement;
  const name = (plain: string, prefixed: string) => (webkit ? prefixed : plain);
  const change = () => document.dispatchEvent(new Event(name("fullscreenchange", "webkitfullscreenchange")));
  const request = vi.fn(() => {
    if (refuse) return Promise.reject(new TypeError("Permissions check failed"));
    element = root;
    change();
    return Promise.resolve();
  });
  const exit = vi.fn(() => {
    element = null;
    change();
    return Promise.resolve();
  });
  const set: [object, string][] = [
    [document, name("fullscreenEnabled", "webkitFullscreenEnabled")],
    [document, name("fullscreenElement", "webkitFullscreenElement")],
    [document, name("exitFullscreen", "webkitExitFullscreen")],
    [root, name("requestFullscreen", "webkitRequestFullscreen")],
  ];
  Object.defineProperty(document, set[0][1], { value: true, configurable: true });
  Object.defineProperty(document, set[1][1], { get: () => element, configurable: true });
  Object.defineProperty(document, set[2][1], { value: exit, configurable: true });
  Object.defineProperty(root, set[3][1], { value: request, configurable: true });
  return {
    request,
    exit,
    restore: () => {
      for (const [target, key] of set) delete (target as Record<string, unknown>)[key];
    },
  };
}

describe("NoteScreen full screen", () => {
  let stub: Stub | null = null;
  afterEach(() => {
    stub?.restore();
    stub = null;
  });

  it("shows no Full screen button where the browser can't (iPhone Safari)", () => {
    render(<Screen />);
    expect(screen.queryByRole("button", { name: "Full screen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("puts the whole page in full screen and back, from a button in the top bar before the actions", async () => {
    stub = stubFullscreen();
    render(<Screen />);
    const go = screen.getByRole("button", { name: "Full screen" });
    expect(go).toHaveAttribute("aria-pressed", "false");
    expect(go.className).toContain("[@media(hover:none)]:min-h-11");
    // In the top bar, just before Save: the writer's and the reader's screens both get it.
    expect(go.nextElementSibling).toBe(screen.getByRole("button", { name: "Save" }));
    await act(async () => fireEvent.click(go));
    // The page, not the dialog: menus and the photo viewer are portaled onto the body and must still show.
    expect(stub.request).toHaveBeenCalledTimes(1);
    expect(stub.request.mock.contexts[0]).toBe(document.documentElement);
    const leave = screen.getByRole("button", { name: "Leave full screen" });
    expect(leave).toHaveAttribute("aria-pressed", "true");
    await act(async () => fireEvent.click(leave));
    expect(stub.exit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Full screen" })).toHaveAttribute("aria-pressed", "false");
  });

  it("follows the browser: Escape out of full screen sets the button back", async () => {
    stub = stubFullscreen();
    render(<Screen />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Full screen" })));
    expect(screen.getByRole("button", { name: "Leave full screen" })).toBeInTheDocument();
    // The browser leaves full screen itself (its own Escape); the note stays open.
    await act(async () => void (document.exitFullscreen as () => Promise<void>)());
    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Note on Cooxupé" })).toBeInTheDocument();
  });

  it("leaves full screen when the note closes, if the note put the page there", async () => {
    stub = stubFullscreen();
    const { unmount } = render(<Screen />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Full screen" })));
    stub.exit.mockClear();
    unmount();
    expect(stub.exit).toHaveBeenCalledTimes(1);
  });

  it("leaves alone a full screen the note didn't start", async () => {
    stub = stubFullscreen();
    await act(async () => void (document.documentElement.requestFullscreen as () => Promise<void>)());
    const { unmount } = render(<Screen />);
    expect(screen.getByRole("button", { name: "Leave full screen" })).toBeInTheDocument();
    unmount();
    expect(stub.exit).not.toHaveBeenCalled();
  });

  it("stays as it was, with no error, when the browser refuses", async () => {
    stub = stubFullscreen({ refuse: true });
    const { unmount } = render(<Screen />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Full screen" })));
    expect(stub.request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Full screen" })).toHaveAttribute("aria-pressed", "false");
    unmount();
    expect(stub.exit).not.toHaveBeenCalled();
  });

  it("works with Safari's webkit names", async () => {
    stub = stubFullscreen({ webkit: true });
    render(<Screen />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Full screen" })));
    expect(stub.request).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave full screen" })));
    expect(stub.exit).toHaveBeenCalledTimes(1);
  });
});
