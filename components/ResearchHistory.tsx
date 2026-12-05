"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock3, Search } from "lucide-react";

type HistoryItem = { id: string; title: string; mode: string; status: string; updatedAt: string };
export function ResearchHistory() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => { fetch("/api/research?limit=100").then((response) => response.ok ? response.json() : null).then((data) => setItems(data?.research ?? [])).finally(() => setLoading(false)); }, []);
  const filtered = items.filter((item) => item.title.toLowerCase().includes(query.toLowerCase()));
  return <div className="mx-auto max-w-5xl"><header className="mb-8"><div className="text-sm font-medium text-[var(--green)]">Your workspace</div><h1 className="mt-2 text-3xl font-semibold tracking-tight">Research history</h1><p className="mt-2 muted">Return to your saved questions, plans, reports, and sources.</p></header><label className="surface flex items-center gap-3 rounded-xl px-4"><Search size={17} className="muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter research history" className="min-w-0 flex-1 bg-transparent py-3 outline-none" /></label><section className="surface mt-5 divide-y divide-[var(--line)] overflow-hidden rounded-2xl">{loading ? <p className="p-8 text-center text-sm muted">Loading research history…</p> : filtered.length ? filtered.map((item) => <Link key={item.id} href={`/research/${item.id}`} className="flex items-center gap-4 p-4 hover:bg-black/[.025] dark:hover:bg-white/[.025]"><span className="grid size-10 place-items-center rounded-xl bg-[var(--soft-green)] text-[var(--green)]"><Clock3 size={17} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.title}</span><span className="mt-1 block text-xs muted">{item.mode} · {item.status} · {new Date(item.updatedAt).toLocaleString()}</span></span></Link>) : <p className="p-8 text-center text-sm muted">{items.length ? "No research matches that search." : "Your completed research will appear here."}</p>}</section></div>;
}
