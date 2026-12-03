import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Dashboard from "@/components/dashboard/Dashboard";
import AppBar from "@/components/shell/AppBar";
import { getViewer } from "@/lib/auth/viewer";
import { parseTheme, parseView, THEME_COOKIE, VIEW_COOKIE } from "@/lib/prefs";
import { loadDashboard } from "@/lib/trips/dashboard";
import { splitCards, toTripCard } from "@/lib/trips/dashboard-model";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.kind !== "staff") redirect("/login");

  const [trips, jar] = await Promise.all([loadDashboard(), cookies()]);
  const now = new Date();
  const { current, past } = splitCards(trips.map((t) => toTripCard(t, now)));

  return (
    <>
      <AppBar current="trips" name={viewer.name} theme={parseTheme(jar.get(THEME_COOKIE)?.value)} />
      <Dashboard current={current} past={past} initialView={parseView(jar.get(VIEW_COOKIE)?.value)} />
    </>
  );
}
