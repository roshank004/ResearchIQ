"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch(`/api/auth/${mode === "signup" ? "register" : "login"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Authentication failed");
      router.push("/research");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to continue");
    } finally { setBusy(false); }
  }
  return <main className="grid min-h-screen lg:grid-cols-[1.05fr_.95fr]">
    <section className="relative hidden flex-col justify-between bg-[#183b2d] p-12 text-white lg:flex"><Link href="/" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-white/10"><Sparkles size={19} /></span><span className="font-semibold">ResearchIQ</span></Link><div className="max-w-lg"><p className="text-sm text-emerald-100/70">A quieter space for good questions</p><h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">Follow the evidence. Keep the context.</h1><p className="mt-5 text-lg leading-8 text-emerald-50/75">Research across the open web and your own documents, with sources connected to every answer.</p></div><div className="text-sm text-emerald-100/65">Your research, organized in one place.</div></section>
    <section className="flex items-center justify-center px-5 py-12"><div className="w-full max-w-md"><Link href="/" className="inline-flex items-center gap-2 text-sm muted"><ArrowLeft size={16} /> Back to ResearchIQ</Link><div className="mt-12"><h2 className="text-3xl font-semibold tracking-tight">{mode === "signup" ? "Create your account" : "Welcome back"}</h2><p className="mt-2 muted">{mode === "signup" ? "Start building a research trail you can return to." : "Pick up where your research left off."}</p></div>
      <form onSubmit={(event) => void submit(event)} className="mt-8 space-y-4">{mode === "signup" && <label className="block text-sm font-medium">Name<input name="name" autoComplete="name" required maxLength={80} className="field mt-2" /></label>}<label className="block text-sm font-medium">Email<input name="email" type="email" autoComplete="email" required maxLength={254} className="field mt-2" /></label><label className="block text-sm font-medium">Password<input name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={mode === "signup" ? 12 : 1} maxLength={128} className="field mt-2" />{mode === "signup" && <span className="mt-1 block text-xs muted">Use at least 12 characters.</span>}</label>{error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button disabled={busy} className="primary-button w-full disabled:opacity-60">{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}</button></form>
      <p className="mt-6 text-center text-sm muted">{mode === "signup" ? "Already have an account?" : "New to ResearchIQ?"} <Link className="font-medium text-[var(--green)]" href={mode === "signup" ? "/login" : "/signup"}>{mode === "signup" ? "Log in" : "Create an account"}</Link></p>
    </div></section>
  </main>;
}
