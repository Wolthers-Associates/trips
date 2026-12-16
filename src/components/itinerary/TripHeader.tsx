"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AccountMenu from "@/components/shell/AccountMenu";
import type { Audience } from "@/components/shell/menu";
import VisitorThemeSwitch from "@/components/shell/VisitorThemeSwitch";
import type { ThemePref } from "@/lib/prefs";

export type TripAccount = { name: string; audience: Audience; email?: string };

/** "13 Dec - 18 Dec | title" */
function DatesAndTitle({ dates, title, className }: { dates: string; title: string; className: string }) {
  return (
    <div className={className}>
      <p className="whitespace-nowrap text-sm text-it-sub-dim">{dates}</p>
      <div className="text-it-sub-sep">|</div>
      <h2 className="min-w-0 truncate text-sm font-semibold text-it-sub-ink md:text-base">{title}</h2>
    </div>
  );
}

function Logo({ linked, children }: { linked: boolean; children: React.ReactNode }) {
  const cls = "col-start-2 row-start-1 flex min-w-0 items-center md:col-auto md:mr-auto";
  return linked ? (
    <Link href="/" className={cls}>
      {children}
    </Link>
  ) : (
    <div className={cls}>{children}</div>
  );
}

/**
 * The trip page's header: the green bar (← All trips for anyone signed in, logo, "Trip Itinerary", then the account menu for anyone signed in or a
 * Light / Dark / Auto switch for a link visitor) over the dates and title. It scrolls away with the page; once it
 * has, a 44px bar with only the dates and title stays at the top, and the day headers stick right under it.
 */
export default function TripHeader({ dates, title, account, theme }: { dates: string; title: string; account: TripAccount | null; theme: ThemePref }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [slim, setSlim] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setSlim(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <header className="relative z-50">
        <div className="border-b border-it-head-line bg-it-head">
          {/* 56px tall on phones, 60px above: where the account panel expects the bar to end. */}
          <div className="relative mx-auto grid h-14 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-2 min-[601px]:h-[60px] md:flex md:justify-between md:px-4">
            {account && (
              <Link href="/" className="col-start-1 row-start-1 flex h-11 items-center justify-self-start whitespace-nowrap px-2 text-sm font-medium text-it-head-ink hover:underline md:col-auto md:mr-3 md:pl-0">
                ← All trips
              </Link>
            )}
            <Logo linked={account !== null}>
              <Image
                src="/images/logos/wolthers-logo-off-white.svg"
                alt="Wolthers & Associates"
                width={150}
                height={32}
                priority
                unoptimized
                className="h-[26px] w-auto max-w-full max-[389px]:h-5 md:h-[30px]"
              />
            </Logo>
            <p className="absolute left-1/2 hidden -translate-x-1/2 text-lg font-semibold uppercase tracking-wider text-it-head-ink md:block">
              Trip Itinerary
            </p>
            <div className="col-start-3 row-start-1 flex justify-self-end md:col-auto">
              {account ? (
                <AccountMenu current="trips" name={account.name} theme={theme} audience={account.audience} email={account.email} panelPosition="right-2 top-[58px] md:right-4" />
              ) : (
                <VisitorThemeSwitch initial={theme} />
              )}
            </div>
          </div>
        </div>
        <div className="border-b border-it-sub-line bg-it-sub shadow-lg">
          <DatesAndTitle dates={dates} title={title} className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-4 py-2" />
        </div>
      </header>
      <div ref={sentinel} aria-hidden className="h-px" />
      <div
        data-testid="slim-bar"
        aria-hidden={!slim}
        className={`fixed inset-x-0 top-0 z-40 h-11 border-b border-it-sub-line bg-it-sub shadow-lg ${slim ? "" : "invisible"}`}
      >
        <DatesAndTitle dates={dates} title={title} className="mx-auto flex h-full max-w-7xl items-center justify-center gap-3 px-4" />
      </div>
    </>
  );
}
