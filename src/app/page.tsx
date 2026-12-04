import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Dashboard from "@/components/dashboard/Dashboard";
import NoTrips from "@/components/dashboard/NoTrips";
import AppBar from "@/components/shell/AppBar";
import { clientAccess } from "@/lib/auth/client-access";
import { getViewer } from "@/lib/auth/viewer";
import { parseTheme, parseView, THEME_COOKIE, VIEW_COOKIE } from "@/lib/prefs";
import { loadDashboard } from "@/lib/trips/dashboard";
import { splitCards, toTripCard } from "@/lib/trips/dashboard-model";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.kind === "public") redirect("/login");

  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);

  if (viewer.kind === "client") {
    const access = await clientAccess(viewer.email);
    if (!access) {
      return (
        <>
          <AppBar current="trips" name={viewer.email} email={viewer.email} audience="client" theme={theme} />
          <NoTrips />
        </>
      );
    }
    const trips = await loadDashboard(access.tripIds);
    const { current, past } = splitCards(trips.map((t) => toTripCard(t, new Date())));
    return (
      <>
        <AppBar current="trips" name={access.name} email={viewer.email} audience="client" theme={theme} />
        <Dashboard current={current} past={past} initialView={parseView(jar.get(VIEW_COOKIE)?.value)} audience="client" />
      </>
    );
  }

  const trips = await loadDashboard();
  const { current, past } = splitCards(trips.map((t) => toTripCard(t, new Date())));
  return (
    <>
      <AppBar current="trips" name={viewer.name} theme={theme} />
      <Dashboard current={current} past={past} initialView={parseView(jar.get(VIEW_COOKIE)?.value)} />
    </>
  );
}
