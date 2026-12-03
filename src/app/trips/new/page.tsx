import Link from "next/link";
import { redirect } from "next/navigation";
import CreateTripForm from "@/components/create/CreateTripForm";
import { getViewer } from "@/lib/auth/viewer";

export default async function NewTripPage() {
  const viewer = await getViewer();
  if (viewer.kind !== "staff") redirect("/login");

  // Keeps today's dark look whatever the theme, until step 2 converts this screen.
  return (
    <div className="min-h-screen bg-[#1a1a1a] text-[#f3f3f3] [color-scheme:light]">
      <main className="mx-auto max-w-2xl px-4 py-10">
        <Link href="/" className="text-sm text-white/60 hover:text-white">← Trips</Link>
        <h1 className="mt-4 text-2xl font-semibold">New trip</h1>
        <p className="mt-1 text-sm text-white/60">Visits, route, hotels, drivers and cars are planned on the trip itself.</p>
        <div className="mt-8">
          <CreateTripForm viewerId={viewer.profileId} />
        </div>
      </main>
    </div>
  );
}
