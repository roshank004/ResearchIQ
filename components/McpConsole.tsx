"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, Play, RefreshCw, Wrench } from "lucide-react";

type Tool = { name: string; description?: string; inputSchema: { properties?: Record<string, { type?: string; description?: string; enum?: string[] }>; required?: string[] } };
export function McpConsole() {
  const [tools, setTools] = useState<Tool[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [argumentsByTool, setArgumentsByTool] = useState<Record<string, Record<string, string>>>({});
  const discover = async () => {
    setBusy("discover"); setMessage("");
    try { const response = await fetch("/api/mcp/tools"); const data = await response.json(); if (!response.ok) throw new Error(data.error); setTools(data.tools); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not connect to local MCP server"); }
    finally { setBusy(""); }
  };
  useEffect(() => { void discover(); }, []);
  async function run(tool: Tool) {
    setBusy(tool.name); setMessage("");
    const raw = argumentsByTool[tool.name] ?? {};
    const args = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, tool.inputSchema.properties?.[key]?.type === "array" ? value.split(",").map((item) => item.trim()) : value]).filter(([, value]) => value !== ""));
    try { const response = await fetch("/api/mcp/tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: tool.name, arguments: args }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setMessage(JSON.stringify(data.result, null, 2)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Tool execution failed"); }
    finally { setBusy(""); }
  }
  return <div className="mx-auto max-w-5xl"><header className="mb-8 flex items-end justify-between gap-4"><div><div className="text-sm font-medium text-[var(--green)]">Connected tools</div><h1 className="mt-2 text-3xl font-semibold tracking-tight">MCP tools</h1><p className="mt-2 muted">Discover available tools and execute read-only research actions in your account scope.</p></div><button onClick={() => void discover()} className="surface flex items-center gap-2 rounded-xl px-3 py-2 text-sm"><RefreshCw size={15} /> Refresh</button></header>
    {busy === "discover" && <p className="flex items-center gap-2 text-sm muted"><LoaderCircle className="animate-spin" size={16} /> Connecting to the ResearchIQ MCP server…</p>}
    {tools.length === 0 && busy !== "discover" && <div className="surface rounded-2xl p-8 text-center"><Wrench className="mx-auto text-[var(--green)]" /><p className="mt-3 text-sm muted">{message || "No tools discovered. Build the backend before starting the MCP server."}</p></div>}
    <div className="grid gap-4 md:grid-cols-2">{tools.map((tool) => <article key={tool.name} className="surface rounded-2xl p-5"><div className="flex items-start justify-between"><div><span className="rounded-md bg-[var(--soft-green)] px-2 py-1 font-mono text-xs text-[var(--green)]">{tool.name}</span><h2 className="mt-3 font-semibold">{tool.description || tool.name}</h2></div><Wrench className="muted" size={17} /></div><div className="mt-4 space-y-3">{Object.entries(tool.inputSchema.properties ?? {}).map(([name, property]) => <label key={name} className="block text-xs font-medium muted">{name}{tool.inputSchema.required?.includes(name) && <span className="text-red-500"> *</span>}<input value={argumentsByTool[tool.name]?.[name] ?? ""} onChange={(event) => setArgumentsByTool((current) => ({ ...current, [tool.name]: { ...current[tool.name], [name]: event.target.value } }))} placeholder={property.description || property.type || name} className="field mt-1.5 text-sm" /></label>)}</div><button onClick={() => void run(tool)} disabled={Boolean(busy)} className="primary-button mt-4 px-3 py-2 text-sm disabled:opacity-50"><Play size={14} /> {busy === tool.name ? "Running…" : "Run tool"}</button></article>)}</div>
    {message && tools.length > 0 && <pre role="status" className="surface mt-5 max-h-80 overflow-auto rounded-xl p-4 text-xs leading-5">{message}</pre>}
  </div>;
}
