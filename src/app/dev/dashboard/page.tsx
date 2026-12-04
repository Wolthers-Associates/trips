import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import Dashboard from "@/components/dashboard/Dashboard";
import AppBar from "@/components/shell/AppBar";
import { parseTheme, parseView, THEME_COOKIE, VIEW_COOKIE } from "@/lib/prefs";
import { splitCards } from "@/lib/trips/dashboard-model";
import { sampleCards } from "@/test/dashboard-fixture";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ view?: string; audience?: string }> };

// Development only: the main page with the mockup's sample trips, as of 3 Dec 2026,
// so it can be checked without signing in or a database. `?view=table` opens the table, `?audience=client` shows a client's version.
export default async function DevDashboardPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const [{ view, audience }, jar] = await Promise.all([searchParams, cookies()]);
  const { current, past } = splitCards(sampleCards(new Date("2026-12-03T12:00:00Z")));
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const initialView = parseView(view ?? jar.get(VIEW_COOKIE)?.value);
  if (audience === "client") {
    return (
      <>
        <AppBar current="trips" name="Thomas Johansson" email="thomas@johjoh.com" audience="client" theme={theme} />
        <Dashboard current={current} past={past} initialView={initialView} audience="client" />
      </>
    );
  }
  return (
    <>
      <AppBar current="trips" name="Daniel Wolthers" theme={theme} />
      <Dashboard current={current} past={past} initialView={initialView} />
    </>
  );
}
