import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { Sidebar } from "../../components/Sidebar";
import { ResearchWorkspace } from "../../components/ResearchWorkspace";

export const dynamic = "force-dynamic";
export default async function ResearchPage() {
  if (!await getCurrentUser()) redirect("/login");
  return <Sidebar><ResearchWorkspace /></Sidebar>;
}
