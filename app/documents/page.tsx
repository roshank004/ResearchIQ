import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { Sidebar } from "../../components/Sidebar";
import { DocumentLibrary } from "../../components/DocumentLibrary";

export const dynamic = "force-dynamic";
export default async function DocumentsPage() {
  if (!await getCurrentUser()) redirect("/login");
  return <Sidebar><DocumentLibrary /></Sidebar>;
}
