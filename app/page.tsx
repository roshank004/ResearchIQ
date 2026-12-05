"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpenText, Globe2, Layers3, ShieldCheck, Sparkles, Waypoints } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ThemeToggle } from "../components/ThemeToggle";

const examples = ["How are cities adapting to extreme heat?", "Compare current battery recycling methods", "What does the evidence say about sleep and memory?"];

export default function HomePage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("deep");
  const start = (value = query) => {
    if (!value.trim()) return;
    sessionStorage.setItem("researchiq-draft", value.trim());
    sessionStorage.setItem("researchiq-mode", mode);
    router.push("/signup?next=research");
  };
  return <main className="min-h-screen overflow-hidden bg-[var(--paper)]">
    <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-10">
      <Link href="/" className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#eaf3ed] text-[#246b4e]"><Sparkles size={19} /></span><span className="font-semibold tracking-tight">ResearchIQ</span></Link>
      <nav className="flex items-center gap-2"><a href="#how-it-works" className="hidden px-3 py-2 text-sm muted md:inline">How it works</a><Link href="/login" className="px-3 py-2 text-sm">Log in</Link><Link href="/signup" className="primary-button px-4 py-2.5 text-sm">Get started <ArrowRight size={15} /></Link><ThemeToggle /></nav>
    </header>

    <section className="relative mx-auto max-w-7xl px-5 pb-20 pt-14 md:px-10 md:pb-28 md:pt-24">
      <div className="pointer-events-none absolute -right-24 top-10 h-[30rem] w-[30rem] rounded-full bg-[#dcebe0] opacity-70 blur-[100px] dark:opacity-15" />
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }} className="relative max-w-4xl">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-xs font-medium muted"><span className="size-1.5 rounded-full bg-[#3e9c68]" /> Research grounded in sources you can inspect</div>
        <h1 className="max-w-4xl text-5xl font-semibold leading-[1.04] tracking-[-.055em] md:text-7xl">Good research starts<br className="hidden md:block" /> with a better question.</h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 muted">ResearchIQ searches the web and your own documents, connects the evidence, and gives every answer a trail you can follow.</p>
        <div className="surface mt-10 max-w-3xl rounded-2xl p-3 shadow-[0_20px_80px_-42px_rgba(32,71,49,.35)]">
          <label htmlFor="hero-query" className="sr-only">What do you want to research?</label>
          <textarea id="hero-query" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); start(); } }} placeholder="What do you want to understand?" className="min-h-24 w-full resize-y border-0 bg-transparent px-3 py-2 text-base outline-none placeholder:text-[var(--muted)]" />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] px-2 pt-3">
            <label className="muted flex items-center gap-2 text-sm"><Layers3 size={16} /><span className="sr-only">Research mode</span><select value={mode} onChange={(event) => setMode(event.target.value)} className="bg-transparent outline-none"><option value="quick">Quick search</option><option value="deep">Deep research</option><option value="document">Document research</option><option value="hybrid">Hybrid research</option></select></label>
            <button onClick={() => start()} className="primary-button px-4 py-2.5 text-sm">Start researching <ArrowRight size={15} /></button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{examples.map((example) => <button key={example} onClick={() => { setQuery(example); }} className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs muted hover:border-[#9ab9a5] hover:text-[var(--ink)]">{example}</button>)}</div>
      </motion.div>
      <div className="relative mt-16 grid max-w-5xl gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)] md:grid-cols-3">
        {[{ label: "Research paths", value: "Planned, then explored" }, { label: "Every answer", value: "Connected to sources" }, { label: "Your work", value: "Private by account" }].map((item) => <div key={item.label} className="bg-[var(--panel)] px-5 py-5"><div className="text-xs muted">{item.label}</div><div className="mt-2 text-sm font-medium">{item.value}</div></div>)}
      </div>
    </section>

    <section id="how-it-works" className="border-y border-[var(--line)] bg-[var(--panel)] px-5 py-20 md:px-10 md:py-24">
      <div className="mx-auto max-w-7xl"><div className="max-w-2xl"><p className="text-sm font-semibold text-[var(--green)]">A clearer way to explore</p><h2 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">From open-ended question<br className="hidden md:block" /> to grounded understanding.</h2></div>
        <div className="mt-12 grid gap-4 md:grid-cols-3">{[
          { icon: Waypoints, title: "A plan that adapts", text: "Break a broad topic into focused questions, then follow the evidence as it develops." },
          { icon: Globe2, title: "Web and document search", text: "Bring current web sources together with the material you have uploaded." },
          { icon: BookOpenText, title: "Citations you can trace", text: "Inspect source links and document pages next to the claims they support." },
        ].map(({ icon: Icon, title, text }, index) => <motion.article key={title} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * .08 }} className="rounded-2xl border border-[var(--line)] p-6"><span className="grid size-10 place-items-center rounded-xl bg-[var(--soft-green)] text-[var(--green)]"><Icon size={19} /></span><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 leading-7 muted">{text}</p></motion.article>)}</div>
      </div>
    </section>

    <section className="mx-auto grid max-w-7xl gap-12 px-5 py-20 md:grid-cols-2 md:px-10 md:py-24"><div><p className="text-sm font-semibold text-[var(--green)]">Designed for careful thinking</p><h2 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Useful answers.<br />Visible evidence.</h2><p className="mt-5 max-w-lg leading-7 muted">Explore quickly or go deeper. ResearchIQ keeps the plan, findings, and references together, so you can return to the work and keep asking better questions.</p><Link href="/signup" className="primary-button mt-7">Create your workspace <ArrowUpRight size={16} /></Link></div><div className="surface rounded-2xl p-6 md:p-8"><div className="flex items-center gap-2 text-xs font-medium muted"><ShieldCheck size={16} className="text-[var(--green)]" /> Sources remain inspectable</div><div className="mt-7 rounded-xl bg-[var(--soft-green)] p-5"><div className="text-xs font-semibold uppercase tracking-wider text-[var(--green)]">Research note</div><p className="mt-3 text-lg leading-7">“The most useful answer is one that shows how it got there.”</p><div className="mt-4 flex items-center gap-2 text-sm muted"><span className="size-1.5 rounded-full bg-[var(--green)]" /> Claims link back to source material</div></div><div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-5 text-sm"><span className="muted">Built for your questions</span><ArrowDown size={16} className="muted" /></div></div></section>

    <footer className="border-t border-[var(--line)] px-5 py-7 md:px-10"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-sm muted"><span>© 2026 ResearchIQ</span><span>Research with a trail.</span><Link href="/signup" className="inline-flex items-center gap-1 text-[var(--green)]">Start exploring <ArrowRight size={14} /></Link></div></footer>
  </main>;
}
