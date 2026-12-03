import Link from "next/link";

/** Phones only: New trip within thumb reach, so the trips can run the full width. */
export default function NewTripFab() {
  return (
    <Link
      href="/trips/new"
      aria-label="New trip"
      className="fixed bottom-[22px] right-[18px] z-[15] hidden h-[58px] w-[58px] place-items-center rounded-[18px] bg-brand text-white shadow-[0_12px_26px_-8px_rgb(0_0_0/.5)] max-[600px]:grid"
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 5v14M5 12h14" />
      </svg>
    </Link>
  );
}
