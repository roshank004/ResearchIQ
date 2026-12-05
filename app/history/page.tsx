import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { Sidebar } from "../../components/Sidebar";
import { ResearchHistory } from "../../components/ResearchHistory";

export const dynamic = "force-dynamic";
export default async function HistoryPage() {
  if (!await getCurrentUser()) redirect("/login");
  return <Sidebar><ResearchHistory /></Sidebar>;
}
