"use client";

import Image from "next/image";
import Link from "next/link";
import type { ThemePref } from "@/lib/prefs";
import { menuFor, type Audience, type MenuId, MENU } from "./menu";
import AccountMenu from "./AccountMenu";
import PlanSync from "./PlanSync";

const separator = "h-[22px] w-[1.5px] flex-none rounded-[1px] bg-on-bar/45";

/** The green bar over the main page, for staff and signed-in clients alike: logo, menu, and the account panel behind the initials (☰ on phones). */
export default function AppBar({
  current,
  name,
  theme,
  audience = "staff",
  email,
  pageActions,
  pageLabel,
}: {
  current: MenuId;
  name: string;
  theme: ThemePref;
  audience?: Audience;
  email?: string;
  /** The page's own actions, in the ☰ menu on phones, under `pageLabel`; the page shows them itself on wider screens. */
  pageActions?: React.ReactNode;
  pageLabel?: string;
}) {
  const currentLabel = MENU.find((m) => m.id === current)?.label ?? "";

  return (
    <>
    <nav aria-label="Main" className="sticky top-0 z-20 bg-bar text-on-bar">
      <div className="relative mx-auto flex h-[60px] max-w-[1240px] items-center gap-4 px-8 max-[600px]:h-14 max-[600px]:gap-3 max-[600px]:pl-4 max-[600px]:pr-1.5">
        {/* On a phone the logo and the section's name sit in the middle of the bar, ☰ at the right. */}
        <div
          data-bar-brand=""
          className="flex flex-none items-center gap-4 max-[600px]:absolute max-[600px]:left-1/2 max-[600px]:top-1/2 max-[600px]:-translate-x-1/2 max-[600px]:-translate-y-1/2 max-[600px]:gap-3"
        >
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
          <span className="hidden whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em] max-[600px]:block">{currentLabel}</span>
        </div>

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

        <AccountMenu current={current} name={name} theme={theme} audience={audience} email={email} pageActions={pageActions} pageLabel={pageLabel} />
      </div>
    </nav>
    {/* Staff: plan edits still on this device are sent from any page. */}
    {audience === "staff" && <PlanSync />}
    </>
  );
}
