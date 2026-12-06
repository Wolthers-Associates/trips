"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { initials } from "@/lib/trips/dashboard-model";
import type { ThemePref } from "@/lib/prefs";
import { MENU_ROW, menuFor, PROFILE_URL, type Audience, type MenuId } from "./menu";
import SignOutForm from "./SignOutForm";
import ThemeSwitch from "./ThemeSwitch";

const ICON = { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

type Props = {
  current: MenuId;
  name: string;
  theme: ThemePref;
  onTheme: (theme: ThemePref) => void;
  audience?: Audience;
  email?: string;
  position?: string;
  /** The page's own actions, under the menu on phones, where the page has no room for them (a trip's Rename key and Delete trip). */
  pageActions?: React.ReactNode;
  pageLabel?: string;
};

// The account panel under the bar. On phones it also carries the menu, since the bar has room only for the current section.
const UserPanel = forwardRef<HTMLDivElement, Props>(function UserPanel(
  { current, name, theme, onTheme, audience = "staff", email, position = "right-6 top-[58px]", pageActions, pageLabel },
  ref,
) {
  return (
    <div
      ref={ref}
      id="account-panel"
      role="dialog"
      aria-label="Account"
      className={`absolute ${position} w-[270px] rounded-[14px] border border-line bg-card p-1.5 text-ink shadow-[0_22px_44px_-18px_rgb(0_0_0/.4)] max-[600px]:inset-x-0 max-[600px]:top-14 max-[600px]:max-h-[calc(100vh-56px)] max-[600px]:w-auto max-[600px]:overflow-auto max-[600px]:rounded-none max-[600px]:rounded-b-2xl max-[600px]:border-x-0 max-[600px]:border-t-0 max-[600px]:p-2`}
    >
      <div className="mb-1 hidden flex-wrap gap-x-[22px] gap-y-1 border-b border-line px-2.5 pb-1.5 pt-0.5 max-[600px]:flex">
        {menuFor(audience).map((m) =>
          m.href ? (
            <Link
              key={m.id}
              href={m.href}
              aria-current={m.id === current ? "page" : undefined}
              className={`px-px py-2.5 text-[15px] ${
                m.id === current ? "font-semibold text-ink shadow-[inset_0_-2px_0_var(--t-accent)]" : "text-ink-2 hover:text-ink"
              }`}
            >
              {m.label}
            </Link>
          ) : (
            <span key={m.id} aria-disabled="true" title="Coming soon" className="px-px py-2.5 text-[15px] text-ink-3 opacity-60">
              {m.label}
            </span>
          ),
        )}
      </div>

      {pageActions && (
        <div role="group" aria-label={pageLabel} className="mb-1 hidden border-b border-line pb-1.5 max-[600px]:grid">
          {pageLabel && <div className="px-2.5 pb-0.5 pt-1.5 text-xs font-medium text-ink-3">{pageLabel}</div>}
          {pageActions}
        </div>
      )}

      <div className="flex items-center gap-[11px] p-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-xs font-semibold text-white">{initials(name)}</span>
        <div>
          <b className="block text-sm font-semibold">{name}</b>
          <span className="text-xs text-ink-3">{audience === "client" ? email : "Wolthers staff"}</span>
        </div>
      </div>

      <div className="grid gap-2 border-t border-line p-2.5">
        <div className="text-xs font-medium text-ink-3">Appearance</div>
        <ThemeSwitch value={theme} onChange={onTheme} />
      </div>

      <div className="grid border-t border-line pt-1.5">
        {audience === "staff" && (
          <a href={PROFILE_URL} className={MENU_ROW}>
            <svg {...ICON} aria-hidden>
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            Profile
          </a>
        )}
        <SignOutForm>
          <button type="submit" className={MENU_ROW}>
            <svg {...ICON} aria-hidden>
              <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
            </svg>
            Sign out
          </button>
        </SignOutForm>
      </div>
    </div>
  );
});

export default UserPanel;
