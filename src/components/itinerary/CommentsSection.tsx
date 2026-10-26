"use client";

import { useState, useTransition } from "react";
import { addCommentAction } from "@/app/trips/[key]/actions";
import type { TripComment } from "@/lib/trips/comments";

function Stars({ value, onChange, size = "text-xl" }: { value: number; onChange?: (n: number) => void; size?: string }) {
  return (
    <div className="flex gap-1" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          className={`${size} leading-none ${n <= Math.round(value) ? "text-amber-400" : "text-gray-600"} disabled:cursor-default`}
          aria-label={onChange ? `${n} stars` : undefined}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export default function CommentsSection({ tripKey, comments, staffName }: { tripKey: string; comments: TripComment[]; staffName: string | null }) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [rating, setRating] = useState(0);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rated = comments.filter((c) => c.rating);
  const average = rated.length ? rated.reduce((s, c) => s + (c.rating ?? 0), 0) / rated.length : 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addCommentAction(tripKey, { name: staffName ?? name, body, rating: rating || undefined, website });
      if (!result.ok) return setError(result.error ?? "Could not post.");
      setError(null);
      setBody("");
      setRating(0);
    });
  }

  return (
    <section className="mx-4 rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] p-4 md:mx-0 md:p-6">
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-white">Comments &amp; Reviews</h2>
        {rated.length > 0 && (
          <div className="flex items-center gap-2">
            <Stars value={average} size="text-lg" />
            <span className="text-sm text-gray-400">({average.toFixed(1)})</span>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="space-y-4 rounded-lg border border-emerald-900/50 bg-[#0f1f19] p-4">
        <h3 className="text-lg font-semibold text-amber-400">Leave a Review</h3>
        {!staffName && (
          <label className="block text-sm text-gray-300">
            Your name *
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 w-full rounded-lg border border-[#2a2a2a] bg-[#111] px-3 py-2 text-white" />
          </label>
        )}
        <div className="text-sm text-gray-300">
          Rating
          <Stars value={rating} onChange={setRating} size="text-2xl" />
        </div>
        <label className="block text-sm text-gray-300">
          Comment *
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Share your thoughts about this trip..."
            className="mt-1 w-full rounded-lg border border-[#2a2a2a] bg-[#111] px-3 py-2 text-white placeholder:text-gray-500"
          />
        </label>
        <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={pending} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
          {pending ? "Posting…" : "Post"}
        </button>
      </form>

      <ul className="mt-6 space-y-4">
        {comments.map((c, i) => (
          <li key={i} className="border-b border-[#2a2a2a] pb-4 last:border-0">
            <div className="flex items-center gap-3">
              <span className="font-medium text-white">{c.name}</span>
              {c.isStaff && <span className="rounded bg-emerald-900/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">Wolthers</span>}
              {c.rating && <Stars value={c.rating} size="text-sm" />}
              <span className="ml-auto text-xs text-gray-500">{c.createdAt.slice(0, 10)}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-300">{c.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
