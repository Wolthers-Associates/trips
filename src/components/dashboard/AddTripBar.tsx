import Link from "next/link";

// The narrow dashed "+" just outside the cards, as tall as what it sits beside
// (its parent must be `relative`). Steps inside at ≤1360px; phones use the floating "+".
export default function AddTripBar() {
  return (
    <Link
      href="/trips/new"
      aria-label="New trip"
      title="New trip"
      className="absolute inset-y-0 right-[calc(100%+20px)] grid w-[52px] place-items-center rounded-[14px] border-[1.5px] border-dashed border-line-strong bg-card text-ink-3 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:bg-brand-tint hover:text-accent max-[1360px]:right-[calc(100%+16px)] max-[1360px]:w-10 max-[600px]:hidden"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M12 5v14M5 12h14" />
      </svg>
    </Link>
  );
}
