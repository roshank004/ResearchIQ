import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { Sidebar } from "../../components/Sidebar";
import { McpConsole } from "../../components/McpConsole";

export const dynamic = "force-dynamic";
export default async function McpPage() {
  if (!await getCurrentUser()) redirect("/login");
  return <Sidebar><McpConsole /></Sidebar>;
}
