"use client";

import { prefCookie, THEME_COOKIE, type ThemePref } from "@/lib/prefs";

/** Switches the page at once (the class on <html>) and remembers the choice; Auto forgets it. */
export function applyTheme(theme: ThemePref): void {
  const html = document.documentElement;
  html.classList.remove("light", "dark");
  if (theme !== "auto") html.classList.add(theme);
  document.cookie = prefCookie(THEME_COOKIE, theme === "auto" ? null : theme);
}

const ICON = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const THEME_OPTIONS: { value: ThemePref; label: string; title?: string; icon: React.ReactNode }[] = [
  {
    value: "light",
    label: "Light",
    icon: (
      <svg {...ICON} aria-hidden>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    ),
  },
  {
    value: "dark",
    label: "Dark",
    icon: (
      <svg {...ICON} aria-hidden>
        <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
      </svg>
    ),
  },
  {
    value: "auto",
    label: "Auto",
    title: "Follow this device's setting",
    icon: (
      <svg {...ICON} aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
    ),
  },
];

// No pills: the chosen one is full-strength, bolder and underlined.
export default function ThemeSwitch({ value, onChange }: { value: ThemePref; onChange: (theme: ThemePref) => void }) {
  return (
    <div className="flex gap-[18px]">
      {THEME_OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            title={o.title}
            aria-pressed={on}
            onClick={() => {
              applyTheme(o.value);
              onChange(o.value);
            }}
            className={`inline-flex h-[30px] items-center gap-1.5 px-px text-[13px] ${
              on ? "font-semibold text-ink shadow-[inset_0_-2px_0_var(--t-accent)]" : "font-medium text-ink-3 hover:text-ink"
            }`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
