import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { useState } from "react";
import ContextMenu from "./ContextMenu";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(x = 10, y = 10) {
  const onClose = vi.fn();
  const a = vi.fn();
  const b = vi.fn();
  const c = vi.fn();
  render(
    <ContextMenu
      x={x}
      y={y}
      label="Slot menu"
      onClose={onClose}
      entries={[
        { label: "One", onSelect: a },
        { label: "Two", onSelect: b },
        { label: "Three", onSelect: c },
      ]}
    />,
  );
  return { onClose, a, b, c };
}

describe("ContextMenu", () => {
  it("moves through entries with the arrow keys and picks with Enter", () => {
    const { onClose, b } = setup();
    const items = screen.getAllByRole("menuitem");
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: "ArrowDown" });
    fireEvent.keyDown(items[2], { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(items[2], { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: "End" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(items[2], { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.click(items[1]); // Enter on a button fires click
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and returns focus", () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>opener</button>
          {open && <ContextMenu x={0} y={0} label="m" entries={[{ label: "One", onSelect: () => {} }]} onClose={() => setOpen(false)} />}
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByText("opener");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menuitem"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("closes on a click outside and on scroll", () => {
    const first = setup();
    fireEvent.pointerDown(document.body);
    expect(first.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const second = setup();
    fireEvent.scroll(window);
    expect(second.onClose).toHaveBeenCalledTimes(1);
  });

  it("stays inside the window", () => {
    window.innerWidth = 800;
    window.innerHeight = 600;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100);
    setup(750, 580);
    const menu = screen.getByRole("menu") as HTMLElement;
    expect(menu.style.left).toBe("592px");
    expect(menu.style.top).toBe("492px");
  });
});
