import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { Sidebar } from "../../components/Sidebar";
import { SettingsPanel } from "../../components/SettingsPanel";

export const dynamic = "force-dynamic";
export default async function SettingsPage() {
  if (!await getCurrentUser()) redirect("/login");
  return <Sidebar><SettingsPanel /></Sidebar>;
}
