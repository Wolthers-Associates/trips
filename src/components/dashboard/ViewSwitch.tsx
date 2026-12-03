"use client";

import type { ViewPref } from "@/lib/prefs";

const ICON = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const OPTIONS: { value: ViewPref; label: string; icon: React.ReactNode }[] = [
  {
    value: "cards",
    label: "Cards",
    icon: (
      <svg {...ICON} aria-hidden>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    value: "table",
    label: "Table",
    icon: (
      <svg {...ICON} aria-hidden>
        <path d="M8 6h13M8 12h13M8 18h13" />
        <circle cx="4" cy="6" r="1" />
        <circle cx="4" cy="12" r="1" />
        <circle cx="4" cy="18" r="1" />
      </svg>
    ),
  },
];

/** Two bare icons; the chosen one is green and underlined. No pills. */
export default function ViewSwitch({ view, onChange }: { view: ViewPref; onChange: (view: ViewPref) => void }) {
  return (
    <div className="inline-flex gap-1">
      {OPTIONS.map((o) => {
        const on = o.value === view;
        return (
          <button
            key={o.value}
            type="button"
            aria-label={o.label}
            title={o.label}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`grid h-[34px] w-[30px] place-items-center ${
              on ? "text-accent shadow-[inset_0_-2px_0_var(--t-accent)]" : "text-ink-3 opacity-70 hover:text-ink hover:opacity-100"
            }`}
          >
            {o.icon}
          </button>
        );
      })}
    </div>
  );
}
