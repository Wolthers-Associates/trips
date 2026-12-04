"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ThemePref } from "@/lib/prefs";
import { initials } from "@/lib/trips/dashboard-model";
import { menuFor, type Audience, type MenuId, MENU } from "./menu";
import UserPanel from "./UserPanel";

const separator = "h-[22px] w-[1.5px] flex-none rounded-[1px] bg-on-bar/45";

/** The green bar over the main page, for staff and signed-in clients alike: logo, menu, and the account panel behind the initials (☰ on phones). */
export default function AppBar({
  current,
  name,
  theme: initialTheme,
  audience = "staff",
  email,
}: {
  current: MenuId;
  name: string;
  theme: ThemePref;
  audience?: Audience;
  email?: string;
}) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const panel = useRef<HTMLDivElement>(null);
  const openers = useRef<HTMLDivElement>(null);
  const currentLabel = MENU.find((m) => m.id === current)?.label ?? "";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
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
    <nav aria-label="Main" className="sticky top-0 z-20 bg-bar text-on-bar">
      <div className="relative mx-auto flex h-[60px] max-w-[1240px] items-center gap-4 px-8 max-[600px]:h-14 max-[600px]:gap-3 max-[600px]:pl-4 max-[600px]:pr-1.5">
        <Link href="/" className="flex flex-none items-center">
          <Image
            src="/images/logos/wolthers-logo-off-white.svg"
            alt="Wolthers & Associates"
            width={140}
            height={30}
            priority
            unoptimized
            className="h-[30px] w-auto max-[600px]:h-[26px]"
          />
        </Link>
        <span aria-hidden className={separator} />
        <span className="hidden text-[17px] font-semibold tracking-[-0.01em] max-[600px]:block">{currentLabel}</span>

        <ul className="m-0 flex list-none gap-1 p-0 max-[600px]:hidden">
          {menuFor(audience).map((m) => {
            const on = m.id === current;
            const look = "inline-flex h-[60px] items-center px-2.5 text-[13.5px]";
            return (
              <li key={m.id}>
                {m.href ? (
                  <Link
                    href={m.href}
                    aria-current={on ? "page" : undefined}
                    className={`${look} ${on ? "font-semibold text-white shadow-[inset_0_-2px_0_var(--t-on-bar)]" : "font-medium text-on-bar/65 hover:text-white"}`}
                  >
                    {m.label}
                  </Link>
                ) : (
                  <span aria-disabled="true" title="Coming soon" className={`${look} cursor-default font-medium text-on-bar/35`}>
                    {m.label}
                  </span>
                )}
              </li>
            );
          })}
        </ul>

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

        {open && <UserPanel ref={panel} current={current} name={name} theme={theme} onTheme={setTheme} audience={audience} email={email} />}
      </div>
    </nav>
  );
}
