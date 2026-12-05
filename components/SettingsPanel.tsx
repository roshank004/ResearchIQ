"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";

type Settings = { preferredModel: string; defaultMode: string; theme: string };
const defaultSettings: Settings = { preferredModel: "openrouter/openai/gpt-4o-mini", defaultMode: "quick", theme: "system" };
export function SettingsPanel() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/settings").then((res) => res.json()).then((data) => setSettings({ ...defaultSettings, ...data.preferences })).catch(() => setMessage("Settings could not be loaded.")); }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try { const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }); const data = await response.json(); if (!response.ok) throw new Error(data.error); setMessage("Settings saved."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save settings."); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-3xl"><header className="mb-8"><div className="text-sm font-medium text-[var(--green)]">Your workspace</div><h1 className="mt-2 text-3xl font-semibold tracking-tight">Settings</h1><p className="mt-2 muted">Choose defaults for new research sessions.</p></header><form onSubmit={(event) => void save(event)} className="surface space-y-6 rounded-2xl p-6"><label className="block text-sm font-medium">Preferred OpenRouter model<input value={settings.preferredModel} onChange={(event) => setSettings({ ...settings, preferredModel: event.target.value })} className="field mt-2" /><span className="mt-1 block text-xs muted">Use a model slug prefixed with <code>openrouter/</code>.</span></label><label className="block text-sm font-medium">Default research mode<select value={settings.defaultMode} onChange={(event) => setSettings({ ...settings, defaultMode: event.target.value })} className="field mt-2"><option value="quick">Quick search</option><option value="deep">Deep research</option><option value="document">Document research</option><option value="hybrid">Hybrid research</option></select></label><label className="block text-sm font-medium">Theme preference<select value={settings.theme} onChange={(event) => setSettings({ ...settings, theme: event.target.value })} className="field mt-2"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label><div className="flex items-center justify-between"><p role="status" className="text-sm muted">{message}</p><button disabled={busy} className="primary-button"><Save size={15} /> {busy ? "Saving…" : "Save settings"}</button></div></form></div>;
}
