"use client";

import { useEffect, type RefObject } from "react";

/** This far up brings the bar back, this far down puts it away: a resting finger does neither. */
const UP = 24;
const DOWN = 12;

/**
 * The phone calendar's header buttons, like Safari's own bar: gone while the page scrolls down, back under the
 * trip's name on the way up. The bar is sticky at --pin-bar, off the screen until then, so showing it moves nothing
 * in the page; the rows pinned below it make room (--pin-strip, --pin-days). Only its last row, `[data-trip-controls]`,
 * comes back: the rest stays tucked under the title.
 */
export function useRevealBar(bar: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = bar.current;
    const page = el?.closest<HTMLElement>("[data-pins]");
    if (!el || !page) return;
    let shown = false;
    let byHand = false;
    const spot = () => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight)); // Not Safari's bounce.
    let turn = spot();
    let last = turn;

    const show = (on: boolean) => {
      if (on === shown) return;
      shown = on;
      if (on) {
        const controls = el.querySelector<HTMLElement>("[data-trip-controls]");
        const gap = 9;
        const tucked = controls ? Math.max(0, controls.getBoundingClientRect().top - el.getBoundingClientRect().top - gap) : 0;
        page.style.setProperty("--bar-tucked", `${tucked}px`);
        page.style.setProperty("--bar-room", `${el.offsetHeight - tucked}px`);
      }
      page.toggleAttribute("data-bar", on);
    };
    const onScroll = () => {
      const y = spot();
      // The calendar also scrolls itself (opening at now, a tapped day): that isn't asking for the bar.
      if (!byHand) {
        turn = last = y;
        return;
      }
      if (shown ? y < last : y > last) turn = y;
      last = y;
      if (!shown && turn - y > UP) show(true);
      else if (shown && y - turn > DOWN) show(false);
      else return;
      turn = y;
    };
    const tap = () => {
      byHand = false;
    };
    // A move that is already taken is an event being dragged.
    const move = (e: Event) => {
      byHand = !e.defaultPrevented;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchstart", tap, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("wheel", move, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchstart", tap);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("wheel", move);
      page.removeAttribute("data-bar");
    };
  }, [bar]);
}
