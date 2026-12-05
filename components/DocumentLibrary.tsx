"use client";

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import { FileText, LoaderCircle, Search, Trash2, UploadCloud } from "lucide-react";
import Link from "next/link";

type StoredDocument = { _id: string; file_name: string; file_type: string; status: string; chunk_count: number; size_bytes: number; created_at: string };
type SearchResult = { text: string; title?: string; page?: number; documentId?: string; score?: number };

export function DocumentLibrary() {
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const refresh = () => fetch("/api/documents").then((response) => response.ok ? response.json() : null).then((data) => setDocuments(data?.documents ?? [])).catch(() => {});
  useEffect(() => { void refresh(); }, []);

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setNotice("");
    const body = new FormData(); body.set("file", file);
    try {
      const response = await fetch("/api/documents", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed");
      setNotice(`Added “${data.document.name}” and indexed ${data.document.chunkCount} chunks.`);
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Upload failed"); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ""; }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files[0]);
  }
  async function search(event: ChangeEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const response = await fetch("/api/documents", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Search failed");
      setResults(data.documents);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Search failed"); }
  }
  async function remove(document: StoredDocument) {
    if (!window.confirm(`Delete “${document.file_name}” and its indexed chunks?`)) return;
    const response = await fetch(`/api/documents/${document._id}?confirm=DELETE`, { method: "DELETE" });
    if (response.ok) { setDocuments((items) => items.filter((item) => item._id !== document._id)); setNotice("Document deleted."); }
    else setNotice("Could not delete this document.");
  }

  return <div className="mx-auto max-w-5xl"><header className="mb-8"><div className="text-sm font-medium text-[var(--green)]">Your private library</div><h1 className="mt-2 text-3xl font-semibold tracking-tight">Documents</h1><p className="mt-2 muted">Upload source material to search it semantically and cite it in document or hybrid research.</p></header>
    <div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop} className={`surface rounded-2xl border-dashed p-8 text-center transition ${dragging ? "border-[#418563] bg-[var(--soft-green)]" : ""}`}>
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--soft-green)] text-[var(--green)]"><UploadCloud size={22} /></span><h2 className="mt-4 font-semibold">Drop a document here</h2><p className="mt-1 text-sm muted">PDF, DOCX, TXT, or Markdown · up to 10 MB</p>
      <input ref={inputRef} type="file" accept=".pdf,.docx,.txt,.md,.markdown" className="sr-only" onChange={(event) => void upload(event.target.files?.[0])} />
      <button onClick={() => inputRef.current?.click()} disabled={busy} className="primary-button mt-5">{busy ? <LoaderCircle className="animate-spin" size={16} /> : <UploadCloud size={16} />} Choose file</button>
    </div>
    {notice && <p role="status" className="mt-4 rounded-xl bg-[var(--soft-green)] p-3 text-sm text-[var(--green)]">{notice}</p>}
    <form onSubmit={(event) => void search(event)} className="surface mt-8 flex items-center gap-3 rounded-xl px-4"><Search size={18} className="muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your documents" className="min-w-0 flex-1 bg-transparent py-3 outline-none" /><button className="text-sm font-medium text-[var(--green)]">Search</button></form>
    {results.length > 0 && <section className="mt-5 space-y-3"><h2 className="text-sm font-semibold">Matching passages</h2>{results.map((result, index) => <article key={`${result.documentId}-${index}`} className="surface rounded-xl p-4"><div className="text-xs font-medium text-[var(--green)]">{result.title}{result.page ? ` · page ${result.page}` : ""}</div><p className="mt-2 text-sm leading-6">{result.text}</p></article>)}</section>}
    <section className="mt-8"><div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Library <span className="ml-1 text-sm font-normal muted">{documents.length}</span></h2><Link href="/research" className="text-sm text-[var(--green)]">Use in research →</Link></div>
      <div className="surface divide-y divide-[var(--line)] overflow-hidden rounded-2xl">{documents.length === 0 ? <div className="p-9 text-center"><FileText className="mx-auto muted" /><p className="mt-3 text-sm muted">Your uploaded documents will appear here.</p></div> : documents.map((document) => <article key={document._id} className="flex items-center gap-3 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--soft-green)] text-[var(--green)]"><FileText size={18} /></span><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-medium">{document.file_name}</h3><p className="mt-1 text-xs muted">{(document.size_bytes / 1024).toFixed(0)} KB · {document.chunk_count} chunks · {document.status}</p></div><span className="hidden text-xs muted sm:inline">{new Date(document.created_at).toLocaleDateString()}</span><button onClick={() => void remove(document)} aria-label={`Delete ${document.file_name}`} className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 size={16} /></button></article>)}</div>
    </section>
  </div>;
}
