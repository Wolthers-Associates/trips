import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/viewer";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.kind !== "staff") redirect("/login");
  return <main className="p-8">Signed in as {viewer.name}</main>;
}
