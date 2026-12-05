import { redirect } from "next/navigation";
import { getCurrentUser } from "../../../lib/auth";
import { Sidebar } from "../../../components/Sidebar";
import { ResearchWorkspace } from "../../../components/ResearchWorkspace";

export const dynamic = "force-dynamic";
export default async function ResearchResultPage({ params }: { params: Promise<{ id: string }> }) {
  if (!await getCurrentUser()) redirect("/login");
  const { id } = await params;
  return <Sidebar><ResearchWorkspace sessionId={id} /></Sidebar>;
}
