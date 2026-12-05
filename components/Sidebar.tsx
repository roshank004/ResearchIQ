"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FileText, History, LogOut, Search, Settings2, Sparkles, Wrench } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

const links = [
  { href: "/research", label: "Research", icon: Search },
  { href: "/history", label: "History", icon: History },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/mcp", label: "MCP tools", icon: Wrench },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

export function Sidebar({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/"); };
  return <div className="min-h-screen md:flex">
    <aside className="surface flex w-full shrink-0 flex-col border-x-0 border-t-0 p-4 md:fixed md:inset-y-0 md:w-64 md:border-y-0 md:border-l-0 md:border-r">
      <Link href="/research" className="mb-8 flex items-center gap-3 px-2 pt-1"><span className="grid size-9 place-items-center rounded-xl bg-[#eaf3ed] text-[#246b4e]"><Sparkles size={19} /></span><span className="font-semibold tracking-tight">ResearchIQ</span></Link>
      <Link href="/research" className="primary-button mb-6"><span>＋</span> New research</Link>
      <nav className="space-y-1" aria-label="Main navigation">{links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${pathname.startsWith(href) ? "bg-[var(--soft-green)] font-semibold text-[var(--green)]" : "muted hover:bg-black/5 dark:hover:bg-white/5"}`}><Icon size={17} />{label}</Link>)}</nav>
      <div className="mt-8 border-t border-[var(--line)] pt-5"><div className="muted mb-2 flex items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wider"><History size={14} /> Recent research</div><RecentHistory /></div>
      <div className="mt-auto flex items-center justify-between border-t border-[var(--line)] pt-4"><button onClick={() => void logout()} className="muted flex items-center gap-2 px-2 py-2 text-sm"><LogOut size={16} /> Sign out</button><ThemeToggle /></div>
    </aside>
    <main className="min-w-0 flex-1 p-4 md:ml-64 md:p-8">{children}</main>
  </div>;
}

function RecentHistory() {
  const [items, setItems] = useState<Array<{ id: string; title: string }>>([]);
  useEffect(() => { fetch("/api/research?limit=8").then((res) => res.ok ? res.json() : null).then((data) => setItems(data?.research ?? [])).catch(() => {}); }, []);
  return <div className="max-h-56 space-y-1 overflow-auto">{items.map((item) => <Link key={item.id} href={`/research/${item.id}`} className="block truncate rounded-lg px-3 py-2 text-sm muted hover:bg-black/5 dark:hover:bg-white/5">{item.title}</Link>)}</div>;
}
