"use client";

import { useState } from "react";
import type { ThemePref } from "@/lib/prefs";
import { applyTheme, THEME_OPTIONS } from "./ThemeSwitch";

/** Light / Dark / Auto for someone without an account: three 44px icon buttons on the green bar. */
export default function VisitorThemeSwitch({ initial }: { initial: ThemePref }) {
  const [theme, setTheme] = useState(initial);
  return (
    <div role="group" aria-label="Theme" className="flex rounded-full bg-black/[0.18] p-0.5">
      {THEME_OPTIONS.map((o) => {
        const on = o.value === theme;
        return (
          <button
            key={o.value}
            type="button"
            aria-label={o.label}
            title={o.title ?? o.label}
            aria-pressed={on}
            onClick={() => {
              applyTheme(o.value);
              setTheme(o.value);
            }}
            className={`grid h-11 w-11 place-items-center rounded-full text-on-bar max-[420px]:w-10 [&>svg]:h-[17px] [&>svg]:w-[17px] ${
              on ? "bg-on-bar/20" : "hover:bg-on-bar/10"
            }`}
          >
            {o.icon}
          </button>
        );
      })}
    </div>
  );
}
