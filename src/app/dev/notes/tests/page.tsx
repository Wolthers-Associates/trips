import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CameraTest from "@/components/notes/dev/CameraTest";
import DragTest from "@/components/notes/dev/DragTest";
import PencilTest from "@/components/notes/dev/PencilTest";
import { TONES } from "@/components/notes/tone";

export const metadata: Metadata = { robots: { index: false, follow: false } };
// Read at request time, so a preview and production build each see their own environment.
export const dynamic = "force-dynamic";

const TESTS = [
  { key: "pencil", label: "Pen" },
  { key: "camera", label: "Camera" },
  { key: "drag", label: "Drag" },
] as const;

/** Three throwaway pages to try by hand on an iPad and an iPhone. They read and write no trip data. */
export default async function DeviceTests({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  // Open on a Vercel preview and in next dev; shut on production (a self-hosted build has no VERCEL_ENV).
  const env = process.env.VERCEL_ENV;
  if (env === "production" || (process.env.NODE_ENV === "production" && !env)) notFound();

  const tone = TONES.calendar;
  const { test } = await searchParams;
  const active = TESTS.find((t) => t.key === test)?.key ?? "pencil";

  return (
    <main className={`mx-auto max-w-2xl p-4 ${tone.ink}`}>
      <h1 className="text-lg font-semibold">Device tests</h1>
      <nav className="my-3 flex gap-2" aria-label="Tests">
        {TESTS.map((t) => (
          <Link
            key={t.key}
            href={`?test=${t.key}`}
            aria-current={t.key === active ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-lg px-4 text-sm ${t.key === active ? tone.primary : tone.secondary}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {active === "pencil" && <PencilTest />}
      {active === "camera" && <CameraTest />}
      {active === "drag" && <DragTest />}
    </main>
  );
}
