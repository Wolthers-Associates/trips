"use client";

export default function TripError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main data-pinned className="flex min-h-screen items-center justify-center bg-[#212121] p-6 text-center text-white">
      <div>
        <p className="text-lg font-medium">This trip couldn&apos;t be loaded.</p>
        <p className="mt-1 text-sm text-gray-400">Check your connection and try again.</p>
        <button onClick={reset} className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium hover:bg-emerald-700">
          Try again
        </button>
      </div>
    </main>
  );
}
