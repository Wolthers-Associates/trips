import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TripView } from "@/lib/trips/types";
import { tripWeather } from "@/lib/weather/trip-weather";
import { renderOverviewEmail } from "./overview";
import { renderOverviewPdf } from "./overview-pdf";
import { buildStaticMapUrl } from "./static-map";

export function overviewUrls(trip: TripView) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trips.wolthers.com").replace(/\/$/, "");
  return {
    onlineUrl: `${site}/trips/${encodeURIComponent(trip.key)}`,
    mapUrl: `${site}/trips/${encodeURIComponent(trip.key)}/map.png?v=${Date.now()}`,
    // A PNG of the SVG, transparent for dark mode (mail apps don't show SVGs). Raise v when it changes: they cache it.
    logoUrl: `${site}/images/logos/wolthers-logo-green.png?v=2`,
  };
}

/** The route map's PNG for the PDF, or null when Google doesn't give one (the PDF goes without). */
async function routeMap(trip: TripView): Promise<Buffer | null> {
  try {
    const res = await fetch(buildStaticMapUrl(trip, process.env.GOOGLE_MAPS_SERVER_KEY ?? ""));
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The itinerary PDF: what's attached to the email, and what the dialog's preview link opens. */
export async function overviewPdf(trip: TripView, intro: string): Promise<Buffer> {
  const [weather, map] = await Promise.all([tripWeather(trip), routeMap(trip)]);
  return renderOverviewPdf(trip, { intro, onlineUrl: overviewUrls(trip).onlineUrl, weather, map });
}

/** "RIC-DEC26 Goodme Brazil Dec 2027.pdf", without what a file name can't hold. */
export const pdfFileName = (trip: TripView) => `${trip.key} ${trip.title}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + ".pdf";

/** Gets a copy of every overview sent. */
const TRADING = "trading@wolthers.com";

/** Trading and the sender (it isn't in their own Sent folder), without whoever the email already goes to. */
function blindCopies(to: string[], senderEmail: string): string[] {
  const seen = new Set(["", ...to.map((t) => t.toLowerCase())]);
  return [TRADING, senderEmail].filter((email) => {
    const key = email.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Sends from the shared Wolthers address; replies go to whoever sent it.
// The first send moves a draft to "sent"; later stages are kept.
export async function sendOverview(args: {
  trip: TripView;
  to: string[];
  intro: string;
  sender: { name: string; email: string };
}): Promise<void> {
  const { trip, to, intro, sender } = args;
  const weather = await tripWeather(trip);
  const { subject, html, text } = renderOverviewEmail(trip, { intro, ...overviewUrls(trip), weather, pdfAttached: true });
  const pdf = await overviewPdf(trip, intro);

  const bcc = blindCopies(to, sender.email);

  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM ?? "Wolthers Trips <trips@wolthers.com>",
    to,
    ...(bcc.length > 0 ? { bcc } : {}),
    replyTo: sender.email,
    subject,
    html,
    text,
    attachments: [{ filename: pdfFileName(trip), content: pdf }],
  });
  if (error) throw new Error(`Email not sent: ${error.message}`);

  const update: Record<string, string> = { last_sent_at: new Date().toISOString() };
  if (trip.stage === "draft") update.stage = "sent";
  await createAdminClient().from("trips").update(update).eq("id", trip.id);
}
