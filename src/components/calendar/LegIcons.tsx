const base = { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, className: "mr-1 inline-block shrink-0 align-[-1px]" } as const;

export function PlaneIcon() {
  return (
    <svg {...base}>
      <path d="M2 16l20-6-20-6 4 6-4 6z" />
    </svg>
  );
}

export function TrainIcon() {
  return (
    <svg {...base}>
      <rect x="5" y="3" width="14" height="14" rx="3" />
      <path d="M8 21l2-4M16 21l-2-4M5 11h14" />
    </svg>
  );
}

export function WalkIcon() {
  return (
    <svg {...base}>
      <circle cx="13" cy="4.5" r="1.5" />
      <path d="M12 8l-3 4 3 3-1 6M12 8l3 3 3 1M9 12l-2 3M12 15l3 2 1 4" />
    </svg>
  );
}
