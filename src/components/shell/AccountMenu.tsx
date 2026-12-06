"use client";

import { useEffect, useRef, useState } from "react";
import type { ThemePref } from "@/lib/prefs";
import { initials } from "@/lib/trips/dashboard-model";
import type { Audience, MenuId } from "./menu";
import UserPanel from "./UserPanel";

/**
 * The initials button (a hamburger on phones) and the account panel behind it, closing on Escape or a click outside.
 * The panel is absolutely positioned: the nearest positioned ancestor should be the bar, 56px tall on phones and 60px above.
 */
export default function AccountMenu({
  current,
  name,
  theme: initialTheme,
  audience = "staff",
  email,
  panelPosition,
  pageActions,
  pageLabel,
}: {
  current: MenuId;
  name: string;
  theme: ThemePref;
  audience?: Audience;
  email?: string;
  /** Where the panel sits in the bar (Tailwind right/top classes); the default suits AppBar. */
  panelPosition?: string;
  /** The page's own actions, in the panel on phones (see UserPanel), under this label. */
  pageActions?: React.ReactNode;
  pageLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const panel = useRef<HTMLDivElement>(null);
  const openers = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // A dialog one of the page's actions opened (Delete trip's, portaled to <body>) is the panel's own:
      // closing the panel would close it too.
      if (target instanceof Element && target.closest('[aria-modal="true"]')) return;
      if (!panel.current?.contains(target) && !openers.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <>
      <div ref={openers} className="ml-auto flex items-center">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="account-panel"
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex items-center gap-[9px] py-1 text-[13px] font-medium hover:text-white max-[600px]:hidden ${open ? "text-white" : "text-on-bar/85"}`}
        >
          <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-on-bar text-[11px] font-semibold text-[#2D5A47]">
            {initials(name)}
          </span>
          {name.split(/\s+/)[0]}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Menu"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="account-panel"
          onClick={() => setOpen((o) => !o)}
          className="hidden h-11 w-11 place-items-center text-on-bar max-[600px]:grid"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>

      {open && <UserPanel ref={panel} current={current} name={name} theme={theme} onTheme={setTheme} audience={audience} email={email} position={panelPosition} pageActions={pageActions} pageLabel={pageLabel} />}
    </>
  );
}
