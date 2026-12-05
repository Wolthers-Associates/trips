import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TripView } from "@/lib/trips/types";
import { tripWeather } from "@/lib/weather/trip-weather";
import { renderOverviewEmail } from "./overview";

export function overviewUrls(trip: TripView) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trips.wolthers.com").replace(/\/$/, "");
  return {
    onlineUrl: `${site}/trips/${encodeURIComponent(trip.key)}`,
    mapUrl: `${site}/trips/${encodeURIComponent(trip.key)}/map.png?v=${Date.now()}`,
  };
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
  const { subject, html, text } = renderOverviewEmail(trip, { intro, ...overviewUrls(trip), weather: await tripWeather(trip) });

  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM ?? "Wolthers Trips <trips@wolthers.com>",
    to,
    replyTo: sender.email,
    subject,
    html,
    text,
  });
  if (error) throw new Error(`Email not sent: ${error.message}`);

  const update: Record<string, string> = { last_sent_at: new Date().toISOString() };
  if (trip.stage === "draft") update.stage = "sent";
  await createAdminClient().from("trips").update(update).eq("id", trip.id);
}
