"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TAP, TONES, type NotesSurface } from "./tone";
import { useFullscreen } from "./useFullscreen";

/**
 * Where the on-screen keyboard leaves the page: how far iOS has scrolled the page up under it (top), and how much
 * of the bottom it covers (inset, as PhoneSheet measures it). iOS lays the keyboard over the page without shrinking
 * it. Both 0 without a keyboard, and where visualViewport doesn't exist.
 */
function useKeyboard(): { top: number; inset: number } {
  const [box, setBox] = useState({ top: 0, inset: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const measure = () => {
      const top = Math.max(0, Math.round(vv.offsetTop));
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setBox((b) => (b.top === top && b.inset === inset ? b : { top, inset }));
    };
    measure();
    vv.addEventListener("resize", measure);
    vv.addEventListener("scroll", measure);
    return () => {
      vv.removeEventListener("resize", measure);
      vv.removeEventListener("scroll", measure);
    };
  }, []);
  return box;
}

/** Four corners pointing out (go full screen), or in (leave it). */
function FullscreenIcon({ on }: { on: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      {on ? <path d="M7 3v4H3M13 3v4h4M7 17v-4H3M13 17v-4h4" /> : <path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" />}
    </svg>
  );
}

// A note being written or read, over the whole screen on every device: a top bar (Close, the visit, full screen where
// the browser allows it and remembered on the device, the writer's actions), an optional band under it, a body that
// scrolls with one centred column (and, from 900 px, a side column left of it), and a bottom bar that sits on the
// keyboard when it is up. On the page body, above every sheet and panel. The page behind doesn't scroll; focus comes in
// and goes back to the opener.
export default function NoteScreen({
  label,
  title,
  when,
  by,
  surface,
  onClose,
  closeDisabled = false,
  actions,
  footer,
  status,
  notice,
  strip,
  side,
  aside,
  overlay,
  wide = false,
  fill = false,
  children,
}: {
  label: string;
  /** The company, as the visit shows it. */
  title: string;
  /** The visit's day and time. */
  when: string;
  /** Who wrote the note, under the company (the reader's top bar); the writer's own. */
  by?: string;
  surface: NotesSurface;
  /** Close, and Escape. */
  onClose: () => void;
  /** Close and Escape wait (photos uploading). */
  closeDisabled?: boolean;
  /** The top bar's right end: where the note stands, and Done. */
  actions: ReactNode;
  /** The bottom bar; none while it is empty (the reader's shows only an error). */
  footer: ReactNode;
  /**
   * Where the note stands (the save line). Rendered once: in the bar, before the actions, from 640 px; below that on
   * its own row under the bar, full width, wrapping. It takes no room while it renders nothing.
   */
  status?: ReactNode;
  /**
   * What needs the writer's answer or a full read (a conflict and its choices, a refusal's reason): a row of its own
   * in the top bar, under its first row, full width at every width, where it can wrap. None when not given.
   */
  notice?: ReactNode;
  /** A full-width band under the top bar; any height, as later tasks stack more than one thing in it. */
  strip?: ReactNode;
  /** A 208 px column left of the page, shown at 900 px and wider. */
  side?: ReactNode;
  /** A 320 px column at the right edge, between the bars, with its own scroll; shown at 900 px and wider. */
  aside?: ReactNode;
  /** Over the body (a sheet); rendered last, inside the dialog. */
  overlay?: ReactNode;
  /** The page column is up to 860 px (not max-w-3xl), and the body is laid out for `side`. */
  wide?: boolean;
  /** The page column is at least as tall as the body and lays its children in a column, so one with flex-1 (the writing box) reaches the bottom. */
  fill?: boolean;
  children: ReactNode;
}) {
  const tone = TONES[surface];
  const dialog = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboard();
  const full = useFullscreen(dialog);
  // The bars and the body share one width, so the page lines up under the top bar.
  const span = wide ? "max-w-[1092px]" : "max-w-3xl";
  const close = useRef({ onClose, closeDisabled });
  useEffect(() => {
    close.current = { onClose, closeDisabled };
  });

  // Escape closes from anywhere, even after focus has dropped to the page; not while a dialog opened over this one
  // (the photo viewer, portaled after it) is up: that one takes its own Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || close.current.closeDisabled) return;
      const modals = document.querySelectorAll('[aria-modal="true"]');
      if (modals[modals.length - 1] !== dialog.current) return;
      close.current.onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.focus();
    return () => opener?.focus();
  }, []);

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      style={{ paddingTop: keyboard.top || undefined }}
      className={`fixed inset-0 z-[70] flex flex-col outline-none ${tone.card} ${tone.ink}`}
    >
      <div className={`flex-none border-b pt-[env(safe-area-inset-top)] ${tone.line}`}>
        <div className={`mx-auto flex w-full ${span} flex-wrap items-center gap-x-2 px-2 py-1.5 sm:flex-nowrap sm:px-4`}>
          <button
            type="button"
            disabled={closeDisabled}
            onClick={onClose}
            className={`flex-none rounded-md px-2.5 py-1.5 text-sm font-medium disabled:opacity-50 ${tone.ink2} ${TAP}`}
          >
            Close
          </button>
          {/* From 640 px it keeps room for the visit's day and time: the save line beside it gives way first. */}
          <div className="min-w-0 flex-1 sm:min-w-36">
            <p className={`truncate text-sm font-semibold ${tone.ink}`}>{title}</p>
            {by && <p className={`truncate text-xs ${tone.ink2}`}>by {by}</p>}
            {when && <p className={`truncate text-xs ${tone.dim}`}>{when}</p>}
          </div>
          {status !== undefined && (
            // In the bar it may shrink (its short line cuts off) before Done and More would leave the screen.
            <div data-note-status="" className="order-last min-w-0 basis-full pb-0.5 pt-1 text-xs empty:hidden sm:order-none sm:flex-initial sm:basis-auto sm:p-0">
              {status}
            </div>
          )}
          <div className="flex flex-none items-center gap-2">
            {full.supported && (
              <button
                type="button"
                aria-label={full.on ? "Leave full screen" : "Full screen"}
                aria-pressed={full.on}
                data-fullscreen-toggle=""
                title={full.on ? "Leave full screen" : "Full screen"}
                onClick={full.toggle}
                className={`inline-flex items-center justify-center rounded-md px-2 py-1.5 ${tone.ink2} ${TAP} [@media(hover:none)]:min-w-11`}
              >
                <FullscreenIcon on={full.on} />
              </button>
            )}
            {actions}
          </div>
        </div>
        {notice && (
          <div data-note-notice="" className={`mx-auto w-full ${span} px-2 pb-1.5 text-xs sm:px-4`}>
            {notice}
          </div>
        )}
      </div>
      {strip && (
        <div data-note-strip="" className={`flex-none border-b ${tone.line}`}>
          <div className={`mx-auto block w-full ${span} px-2 sm:px-4`}>{strip}</div>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className={`mx-auto flex w-full ${span} justify-center gap-6 px-4 py-3 ${fill ? "min-h-full" : ""}`}>
            {side && (
              <aside data-note-side="" className="hidden w-52 flex-none min-[900px]:block">
                {side}
              </aside>
            )}
            <div className={`min-w-0 space-y-3 ${wide ? "w-full max-w-[860px]" : "w-full"} ${fill ? "flex flex-col" : ""}`}>{children}</div>
          </div>
        </div>
        {aside && (
          <div data-note-aside="" className="hidden min-h-0 w-80 flex-none min-[900px]:block">
            {aside}
          </div>
        )}
      </div>
      {footer && (
        <div
          data-note-footer=""
          style={{ marginBottom: keyboard.inset || undefined }}
          className={`flex-none border-t ${tone.line} ${keyboard.inset ? "" : "pb-[env(safe-area-inset-bottom)]"}`}
        >
          <div className={`mx-auto w-full ${span} px-4 py-2`}>{footer}</div>
        </div>
      )}
      {overlay}
    </div>,
    document.body,
  );
}
