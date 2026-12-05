"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, Copy, ExternalLink, FileText, Globe2, LoaderCircle, Paperclip, Search, Sparkles, Square, UploadCloud } from "lucide-react";

type Source = { citation: number; title: string; url: string; kind: string; page_number?: number; document_id?: string };
type Progress = { node: string; status: string };
type LibraryDocument = { _id: string; file_name: string; status: string };
const labels: Record<string, string> = {
  analyzeAndRouteQuery: "Analyzing your question", createResearchPlan: "Creating the research plan",
  generateQueries: "Breaking the plan into searches", retrieveDocuments: "Searching for evidence",
  conductResearch: "Collecting research", evaluateRelevance: "Checking source relevance", respond: "Writing the report",
};

export function ResearchWorkspace({ sessionId }: { sessionId?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("quick");
  const [status, setStatus] = useState("idle");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [error, setError] = useState("");
  const [currentId, setCurrentId] = useState(sessionId);
  const [loaded, setLoaded] = useState(!sessionId);
  const [followUp, setFollowUp] = useState("");
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [model, setModel] = useState("openrouter/openai/gpt-4o-mini");
  const [notice, setNotice] = useState("");
  const attachmentRef = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sessionId) {
      const draft = sessionStorage.getItem("researchiq-draft");
      const savedMode = sessionStorage.getItem("researchiq-mode");
      if (draft) setQuery(draft);
      if (savedMode) setMode(savedMode);
      sessionStorage.removeItem("researchiq-draft");
      sessionStorage.removeItem("researchiq-mode");
      void fetch("/api/documents").then((response) => response.ok ? response.json() : null).then((data) => setDocuments(data?.documents?.filter((document: LibraryDocument) => document.status === "ready") ?? []));
      void fetch("/api/settings").then((response) => response.ok ? response.json() : null).then((data) => { if (data?.preferences?.preferredModel) setModel(data.preferences.preferredModel); if (data?.preferences?.defaultMode) setMode(data.preferences.defaultMode); });
      return;
    }
    fetch(`/api/research/${sessionId}`).then(async (response) => {
      if (!response.ok) throw new Error("Research not found");
      return response.json();
    }).then((data) => {
      const research = data.research;
      setMode(research.mode);
      setAnswer(research.messages.filter((item: { role: string }) => item.role === "assistant").at(-1)?.content ?? "");
      setSources(research.sources ?? []);
      setStatus(research.status === "completed" ? "complete" : "idle");
      setLoaded(true);
    }).catch(() => { setError("This research could not be loaded."); setLoaded(true); });
  }, [sessionId]);

  const activeSteps = useMemo(() => progress.map((item) => labels[item.node] ?? item.node), [progress]);

  async function runResearch(event?: FormEvent, value = query, follow = false) {
    event?.preventDefault();
    if (!value.trim() || status === "running") return;
    setStatus("running"); setError(""); setProgress([]); setSources([]); setAnswer("");
    controller.current = new AbortController();
    try {
      const endpoint = follow && currentId ? `/api/research/${currentId}` : "/api/research";
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(follow ? { query: value } : { query: value, mode, model, documentIds }), signal: controller.current.signal });
      if (!response.ok || !response.body) { const body = await response.json().catch(() => null); throw new Error(body?.error || "Research could not start"); }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answerText = "";
      let streamDone = false;
      while (!streamDone) {
        const { value: bytes, done } = await reader.read();
        if (done) { streamDone = true; continue; }
        buffer += decoder.decode(bytes, { stream: true });
        let separator = buffer.indexOf("\n\n");
        while (separator >= 0) {
          const rawEvent = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          const lines = rawEvent.split("\n");
          const eventName = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
          const payloadText = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
          const payload = payloadText ? JSON.parse(payloadText) : {};
          if (eventName === "session" && !follow) setCurrentId(payload.id);
          if (eventName === "progress") setProgress((previous) => [...previous.filter((step) => step.node !== payload.node), payload]);
          if (eventName === "plan") setProgress((previous) => [...previous, { node: "plan_ready", status: "completed" }]);
          if (eventName === "token") { answerText += payload.text ?? ""; setAnswer(answerText); }
          if (eventName === "complete") {
            answerText = payload.answer ?? answerText;
            setAnswer(answerText);
            setSources(payload.sources ?? []);
            setStatus("complete");
            if (!follow) router.replace(`/research/${payload.id}`);
          }
          if (eventName === "error") throw new Error(payload.message || "Research failed");
          if (eventName === "cancelled") setStatus("cancelled");
          separator = buffer.indexOf("\n\n");
        }
      }
      setStatus((current) => current === "running" ? "complete" : current);
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") setStatus("cancelled");
      else { setError(cause instanceof Error ? cause.message : "Research failed"); setStatus("failed"); }
    }
  }

  async function attachDocument(file?: File) {
    if (!file) return;
    setNotice("Processing and indexing document…");
    const form = new FormData(); form.set("file", file);
    try {
      const response = await fetch("/api/documents", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed");
      setDocuments((current) => [...current, { _id: data.document.id, file_name: data.document.name, status: "ready" }]);
      setDocumentIds((current) => [...new Set([...current, data.document.id])]);
      setNotice(`Attached ${data.document.name} (${data.document.chunkCount} chunks).`);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Document upload failed"); }
    finally { if (attachmentRef.current) attachmentRef.current.value = ""; }
  }

  async function copyReport() {
    await navigator.clipboard.writeText(answer);
    setNotice("Report copied to clipboard.");
  }

  if (!loaded) return <div className="mx-auto max-w-4xl py-24 text-center muted"><LoaderCircle className="mx-auto animate-spin" />Loading research…</div>;
  return <div className="mx-auto max-w-5xl">
    {!sessionId && <header className="mb-10"><div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--green)]"><Sparkles size={16} /> Research workspace</div><h1 className="mt-3 text-3xl font-semibold tracking-tight">What would you like to understand?</h1><p className="mt-2 muted">Ask a focused question or explore a broad topic.</p></header>}
    {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {sessionId && <div className="mb-6 flex items-center justify-between"><Link href="/research" className="text-sm text-[var(--green)]">← New research</Link><a href={`/api/research/${sessionId}/pdf`} className="text-sm text-[var(--green)]">Download report PDF</a></div>}
    {notice && <p role="status" className="mb-4 text-sm text-[var(--green)]">{notice}</p>}
    {(!sessionId || !answer || status === "running") && <form onSubmit={(event) => void runResearch(event)} className="surface rounded-2xl p-3 shadow-sm">
      <label htmlFor="research-query" className="sr-only">Research question</label>
      <textarea id="research-query" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void runResearch(); } }} placeholder="Ask a research question. Shift + Enter for a new line." className="min-h-28 w-full resize-y bg-transparent px-3 py-2 outline-none placeholder:text-[var(--muted)]" required maxLength={4000} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] px-2 pt-3"><div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-sm muted"><Search size={16} /><span className="sr-only">Research mode</span><select value={mode} disabled={Boolean(sessionId)} onChange={(event) => setMode(event.target.value)} className="bg-transparent outline-none"><option value="quick">Quick search</option><option value="deep">Deep research</option><option value="document">Document research</option><option value="hybrid">Hybrid research</option></select></label>{!sessionId && <label className="text-sm muted"><span className="sr-only">Response model</span><select value={model} onChange={(event) => setModel(event.target.value)} className="max-w-48 bg-transparent outline-none"><option value="openrouter/openai/gpt-4o-mini">GPT-4o mini</option><option value="openrouter/anthropic/claude-3.5-sonnet">Claude 3.5 Sonnet</option><option value="openrouter/google/gemini-2.0-flash-001">Gemini 2.0 Flash</option></select></label>}</div><div className="flex items-center gap-2"><input ref={attachmentRef} type="file" accept=".pdf,.docx,.txt,.md,.markdown" className="hidden" onChange={(event) => void attachDocument(event.target.files?.[0])} /><button type="button" onClick={() => attachmentRef.current?.click()} aria-label="Attach PDF, DOCX, text, or Markdown" className="surface grid size-9 place-items-center rounded-xl muted"><UploadCloud size={16} /></button><Link href="/documents" aria-label="Open document library" className="surface grid size-9 place-items-center rounded-xl muted"><Paperclip size={16} /></Link><button disabled={status === "running"} className="primary-button px-4 py-2.5 text-sm disabled:opacity-50">{status === "running" ? <LoaderCircle className="animate-spin" size={16} /> : <ArrowUp size={16} />} {status === "running" ? "Researching" : "Research"}</button>{status === "running" && <button type="button" aria-label="Cancel research" onClick={() => controller.current?.abort()} className="surface grid size-9 place-items-center rounded-xl text-red-600"><Square size={14} /></button>}</div></div>
      {!sessionId && documents.length > 0 && (mode === "document" || mode === "hybrid") && <fieldset className="mt-3 border-t border-[var(--line)] px-2 pt-3"><legend className="px-1 text-xs muted">Choose documents to include</legend><div className="flex flex-wrap gap-2">{documents.map((document) => <label key={document._id} className="inline-flex items-center gap-2 rounded-lg bg-[var(--soft-green)] px-3 py-2 text-xs"><input type="checkbox" checked={documentIds.includes(document._id)} onChange={(event) => setDocumentIds((current) => event.target.checked ? [...current, document._id] : current.filter((id) => id !== document._id))} />{document.file_name}</label>)}</div></fieldset>}
    </form>}
    {status === "idle" && !sessionId && <div className="mt-6 grid gap-3 md:grid-cols-3">{["How are cities adapting to extreme heat?", "Compare current battery recycling methods", "What does the evidence say about sleep and memory?"].map((prompt) => <button key={prompt} onClick={() => setQuery(prompt)} className="surface rounded-xl p-4 text-left text-sm leading-6 muted hover:border-[#94b8a0]">{prompt}</button>)}</div>}
    {(status === "running" || progress.length > 0) && <section aria-live="polite" className="surface mt-7 rounded-2xl p-5"><h2 className="flex items-center gap-2 font-semibold"><LoaderCircle className="animate-spin text-[var(--green)]" size={17} /> Research activity</h2><div className="mt-4 flex flex-wrap gap-2">{activeSteps.map((step, index) => <span key={`${step}-${index}`} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--soft-green)] px-3 py-1.5 text-xs text-[var(--green)]">{progress[index]?.status === "completed" ? <Check size={13} /> : <LoaderCircle className="animate-spin" size={13} />}{step}</span>)}</div></section>}
    {answer && <section className="mt-9 grid gap-7 lg:grid-cols-[minmax(0,1fr)_290px]"><article className="surface min-w-0 rounded-2xl p-5 md:p-8"><div className="mb-6 flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-medium text-[var(--green)]"><Sparkles size={16} /> Research report</div><button onClick={() => void copyReport()} className="inline-flex items-center gap-1.5 text-xs muted"><Copy size={14} /> Copy</button></div><AnswerText answer={answer} sources={sources} /></article><aside className="space-y-3"><h2 className="flex items-center gap-2 text-sm font-semibold"><Globe2 size={16} /> Sources <span className="muted">({sources.length})</span></h2>{sources.map((source) => <SourceCard key={`${source.citation}-${source.url}`} source={source} />)}{!sources.length && <p className="text-sm muted">Sources will appear as they are saved.</p>}</aside></section>}
    {sessionId && status === "complete" && <form onSubmit={(event) => { const value = followUp; setFollowUp(""); void runResearch(event, value, true); }} className="surface mt-7 flex gap-2 rounded-2xl p-3"><input value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Ask a follow-up question" className="min-w-0 flex-1 bg-transparent px-3 outline-none" /><button className="primary-button px-4 py-2 text-sm"><ArrowUp size={16} /> Ask</button></form>}
  </div>;
}

function AnswerText({ answer, sources }: { answer: string; sources: Source[] }) {
  const paragraphs = answer.split(/\n+/).filter(Boolean);
  return <div className="space-y-4 text-[15px] leading-7">{paragraphs.map((paragraph, index) => <p key={index}>{paragraph.split(/(\[\d+\])/g).map((part, partIndex) => {
    const match = /^\[(\d+)\]$/.exec(part);
    if (!match) return <span key={partIndex}>{part.replace(/^[-*]\s+/, "• ")}</span>;
    const source = sources.find((item) => item.citation === Number(match[1]));
    return source?.url.startsWith("http") ? <a key={partIndex} href={source.url} target="_blank" rel="noreferrer" title={source.title} className="ml-0.5 rounded bg-[var(--soft-green)] px-1.5 py-0.5 text-xs font-semibold text-[var(--green)]">[{match[1]}]</a> : <sup key={partIndex} className="text-xs text-[var(--green)]">[{match[1]}]</sup>;
  })}</p>)}</div>;
}

function SourceCard({ source }: { source: Source }) {
  const isWeb = source.url.startsWith("http");
  return <article className="surface rounded-xl p-3"><div className="flex items-start gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--soft-green)] text-xs font-semibold text-[var(--green)]">{source.citation}</span><div className="min-w-0"><h3 className="text-sm font-medium leading-5">{source.title}</h3><p className="mt-1 text-xs muted">{source.kind === "document" ? `Uploaded document${source.page_number ? ` · page ${source.page_number}` : ""}` : new URL(source.url).hostname}</p>{isWeb && <a href={source.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--green)]">Open source <ExternalLink size={12} /></a>}{source.document_id && <Link href="/documents" className="mt-2 flex items-center gap-1 text-xs text-[var(--green)]"><FileText size={12} /> View document</Link>}</div></div></article>;
}
