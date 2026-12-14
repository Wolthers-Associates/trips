import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TopBarSample from "@/components/notes/dev/TopBarSample";
import VisitNotes from "@/components/notes/VisitNotes";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** One second of silence as a WAV data URL, so the sample's uploaded part has a player. */
function silentWav(): string {
  const rate = 8000;
  const data = Buffer.alloc(rate, 128); // 8-bit PCM: 128 is silence
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28); // bytes per second
  head.writeUInt16LE(1, 32); // block align
  head.writeUInt16LE(8, 34); // bits per sample
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return `data:audio/wav;base64,${Buffer.concat([head, data]).toString("base64")}`;
}

const heading = (t: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: t }] });
const text = (t: string, marks?: string[]): NoteDoc => ({ type: "text", text: t, ...(marks ? { marks: marks.map((type) => ({ type })) } : {}) });
const para = (...c: NoteDoc[]): NoteDoc => ({ type: "paragraph", content: c });

// A few sections, an underlined phrase and a highlighted one, so both can be looked at on each surface.
const sampleDoc = (): NoteDoc => ({
  type: "doc",
  content: [
    para(text("Visit with the cooperative's technical team.")),
    heading("Crop"),
    para(text("Expect 2027 down about "), text("8% on the 2026 crop", ["highlight"]), text(" after the dry spell in September.")),
    heading("Quality"),
    para(text("Screen 17/18 is "), text("holding at about 70%", ["underline"]), text("; the lower plots were picked first.")),
    heading("Next steps"),
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [para(text("Send the 2027 offer sheet"))] }] },
  ],
});
const SAMPLE_TEXT =
  "Visit with the cooperative's technical team.\nCrop\nExpect 2027 down about 8% on the 2026 crop after the dry spell in September.\nQuality\nScreen 17/18 is holding at about 70%; the lower plots were picked first.\nNext steps\nSend the 2027 offer sheet";

const SAMPLE: VisitNote[] = [
  {
    id: "5b0c3f0e-9c1a-4d3e-8f7a-2a1b3c4d5e6f",
    kind: "visit",
    meeting: null,
    planItemId: "dev-item",
    companyId: "co-cooxupe",
    content: sampleDoc(),
    text: SAMPLE_TEXT,
    template: null,
    shareWithHost: false,
    authorName: "Daniel Wolthers",
    mine: true,
    canEdit: true,
    canDelete: true,
    createdAt: "2026-07-06T17:40:00.000Z",
    updatedAt: "2026-07-06T17:40:00.000Z",
    photos: [],
    recordings: [
      {
        id: "7d2e4f60-1b2c-4d5e-9f80-a1b2c3d4e5f6",
        takeId: "8e3f5a71-2c3d-4e6f-8a91-b2c3d4e5f6a7",
        part: 1,
        url: silentWav(),
        mimeType: "audio/mp4",
        durationMs: 300_000,
        recordedAt: "2026-07-06T17:02:00.000Z",
        transcript: "Speaker 1: Bom dia, obrigado por virem.\nSpeaker 2: Good morning. How did the harvest finish this year?",
        status: "done",
      },
      {
        id: "9f4a6b82-3d4e-4f70-9ba2-c3d4e5f6a7b8",
        takeId: "8e3f5a71-2c3d-4e6f-8a91-b2c3d4e5f6a7",
        part: 2,
        url: null,
        mimeType: "audio/mp4",
        durationMs: 140_000,
        recordedAt: "2026-07-06T17:07:00.000Z",
        transcript: null,
        status: "pending",
      },
    ],
    cropEstimate: null,
  },
];

// The same note for the trip page's section: its own id, and no recordings.
const TRIP_SAMPLE: VisitNote[] = SAMPLE.map((n) => ({ ...n, id: "6c1d4a1f-ad2b-4e4f-9a8b-3b2c4d5e6f70", planItemId: "dev-item-trip", recordings: [] }));

// A day's meeting notes on the trip page: one everyone on the trip reads, with a company, and one Wolthers only.
const MEETING_ANCHOR = "meeting:0d9c8b7a-6f5e-4d3c-9b2a-1f0e9d8c7b6a:2026-07-06";
const MEETINGS: VisitNote[] = [
  {
    ...TRIP_SAMPLE[0],
    id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
    kind: "meeting",
    planItemId: null,
    companyId: "co-nordic",
    meeting: { title: "Dinner with the buyers", companyId: "co-nordic", companyName: "Nordic Roasters" },
    content: { type: "doc", content: [para(text("They want the 17/18 screen held for the spring lots."))] },
    text: "They want the 17/18 screen held for the spring lots.",
    shareWithHost: true,
    createdAt: "2026-07-06T23:10:00.000Z",
    updatedAt: "2026-07-06T23:10:00.000Z",
  },
  {
    ...TRIP_SAMPLE[0],
    id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
    kind: "meeting",
    planItemId: null,
    companyId: null,
    meeting: { title: "Car to Varginha", companyId: null, companyName: null },
    content: { type: "doc", content: [para(text("Price strategy for Thursday: start at 1,480, hold above 1,450."))] },
    text: "Price strategy for Thursday: start at 1,480, hold above 1,450.",
    shareWithHost: false,
    createdAt: "2026-07-06T20:30:00.000Z",
    updatedAt: "2026-07-06T20:30:00.000Z",
  },
];

// Development only: one visit's Notes section with sample data, to look at the note screen and Record without
// signing in or a database. Saving and uploading fail here (no session); recordings then wait on this browser.
// ?bar=conflict (or ?bar=on-device) shows the writer's top bar in that state instead, over the whole page.
export default async function DevNotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { bar } = await searchParams;
  if (bar === "conflict" || bar === "on-device") return <TopBarSample status={bar} />;
  return (
    <main className="min-h-dvh bg-cal-page p-4 text-cal-ink">
      <div className="mx-auto max-w-md rounded-xl border border-cal-border bg-cal-card p-4">
        <h2 className="text-lg font-semibold">Cooxupé</h2>
        <p className="mb-3 text-sm text-cal-ink-3">Tue 6 Jul · 14:00–16:30</p>
        <VisitNotes
          itemId="dev-item"
          tripKey="JOH-JUL27"
          initial={SAMPLE}
          canWrite
          surface="calendar"
          timeZone="America/Sao_Paulo"
          draftOwner="dev-owner"
          // Staff data, so the Crop estimate item and panel can be looked at (today: a visit too far ahead offers none).
          crop={{ visitDay: new Date().toISOString().slice(0, 10), companyName: "Cooxupé" }}
          visit={{ title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" }}
        />
      </div>
      {/* The trip page's own colours (it-*), in the page's light or dark appearance. */}
      <div className="mx-auto mt-6 max-w-md rounded-xl border border-it-line bg-it-card p-4 text-it-ink">
        <h2 className="text-lg font-semibold">Cooxupé</h2>
        <p className="mb-3 text-sm text-it-dim">Tue 6 Jul · 14:00–16:30</p>
        <VisitNotes
          itemId="dev-item-trip"
          tripKey="JOH-JUL27"
          initial={TRIP_SAMPLE}
          canWrite
          surface="trip"
          timeZone="America/Sao_Paulo"
          draftOwner="dev-owner"
          visit={{ title: "Cooxupé", when: "Tue 6 Jul · 14:00–16:30" }}
        />
      </div>
      {/* A day's meeting notes, as at the foot of a day card on the trip page. */}
      <div className="mx-auto mt-6 max-w-md rounded-xl border border-it-line bg-it-card p-4 text-it-ink">
        <VisitNotes
          itemId={MEETING_ANCHOR}
          tripKey="JOH-JUL27"
          initial={MEETINGS}
          canWrite
          surface="trip"
          timeZone="America/Sao_Paulo"
          draftOwner="dev-owner"
          headingLevel={4}
          visit={{ title: "Meeting", when: "Tuesday, July 6" }}
        />
      </div>
    </main>
  );
}
