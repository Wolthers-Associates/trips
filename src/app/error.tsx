"use client";

// Shown when the main page can't read the trips, rather than an empty list.
export default function TripsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6 text-center text-ink">
      <div>
        <p className="text-lg font-medium">Trips couldn&apos;t be loaded.</p>
        <p className="mt-1 text-sm text-ink-3">Check your connection and try again.</p>
        <button onClick={reset} className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-deep">
          Try again
        </button>
      </div>
    </main>
  );
}
