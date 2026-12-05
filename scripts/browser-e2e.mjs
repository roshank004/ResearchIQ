import 'dotenv/config';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import PDFDocument from 'pdfkit';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';

const origin = 'http://127.0.0.1:' + (process.env.RESEARCHIQ_E2E_PORT || '3000');
const emails = [];
const browserPath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const profile = resolve(process.env.TEMP || '.', `researchiq-e2e-${randomUUID()}`);
const port = 9238;
const child = spawn(browserPath, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const users = [];
const documents = [];
const sessions = [];
let mongo;
let ws;
const pending = new Map();
let messageId = 0;
const result = { checks: [] };
function assert(ok, label) { if (!ok) throw new Error(`E2E failed: ${label}`); result.checks.push(label); }
async function cdp(method, params = {}) {
  const id = ++messageId;
  const promise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 180_000);
    pending.set(id, { resolve: (value) => { clearTimeout(timeout); resolve(value); }, reject });
  });
  ws.send(JSON.stringify({ id, method, params }));
  return promise;
}
async function evaluate(expression) {
  const response = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text || 'Browser evaluation failed');
  return response.result?.value;
}
async function waitFor(expression, timeout = 30_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { try { if (await evaluate(expression)) return true; } catch {} await delay(250); }
  throw new Error(`Browser condition timed out: ${expression}`);
}
async function browserFetch(path, options = {}) {
  const payload = JSON.stringify({ path, options });
  return evaluate(`(async()=>{const {path,options}=JSON.parse(${JSON.stringify(payload)});const r=await fetch(path,options);const ct=r.headers.get('content-type')||'';if(ct.includes('application/pdf')){const b=new Uint8Array(await r.arrayBuffer());return {status:r.status,contentType:ct,bytes:b.length,signature:Array.from(b.slice(0,4))}}const text=await r.text();return {status:r.status,contentType:ct,text}})()`);
}
async function signup(tag) {
  const email = `researchiq-e2e-${tag}-${randomUUID()}@example.test`;
  emails.push(email);
  const password = `ResearchIQ-E2E-${randomUUID()}!`;
  const name = `ResearchIQ E2E ${tag}`;
  await cdp('Page.navigate', { url: `${origin}/signup` });
  await waitFor(`location.pathname==='/signup' && !!document.querySelector('form') && Object.keys(document.querySelector('form')).some(key=>key.startsWith('__reactProps'))`);
  await evaluate(`(()=>{const put=(selector,value)=>{const e=document.querySelector(selector);const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};put('input[name="name"]',${JSON.stringify(name)});put('input[name="email"]',${JSON.stringify(email)});put('input[name="password"]',${JSON.stringify(password)});document.querySelector('form').requestSubmit()})()`);
  await waitFor(`location.pathname==='/research' || !!document.querySelector('[role="alert"]')`, 45_000);
  const me = await browserFetch('/api/auth/me');
  const user = JSON.parse(me.text).user;
  if (user?.id && !users.includes(user.id)) users.push(user.id);
  assert(me.status === 200 && user?.email === email, `signup form created browser session (${tag})`);
  return { ...user, password };
}
async function makePdf(text) {
  const pdf = new PDFDocument(); const chunks = [];
  const done = new Promise((resolve, reject) => { pdf.on('data', (chunk) => chunks.push(chunk)); pdf.on('end', () => resolve(Buffer.concat(chunks))); pdf.on('error', reject); });
  pdf.fontSize(14).text(text); pdf.end(); return done;
}
async function researchFromWorkspace(query, mode) {
  await cdp('Page.navigate', { url: `${origin}/research` });
  await waitFor(`!!document.querySelector('#research-query') && Object.keys(document.querySelector('form')).some(key=>key.startsWith('__reactProps'))`);
  await evaluate(`(()=>{const q=document.querySelector('#research-query');const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;setter.call(q,${JSON.stringify(query)});q.dispatchEvent(new Event('input',{bubbles:true}));const m=document.querySelector('select[aria-label="Research mode"]')||document.querySelectorAll('select')[0];m.value=${JSON.stringify(mode)};m.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#research-query').closest('form').requestSubmit()})()`);
  await waitFor(`location.pathname.match(/^\\/research\\/[0-9a-f-]{36}$/i)`, 60_000);
  await waitFor(`document.body.innerText.includes('Research report') && document.body.innerText.includes('Sources')`, 120_000);
  const id = await evaluate(`location.pathname.split('/')[2]`);
  sessions.push(id);
  const stored = await browserFetch(`/api/research/${id}`);
  assert(stored.status === 200 && JSON.parse(stored.text).research.status === 'completed', 'workspace UI streamed a completed research conversation');
  return { id, complete: JSON.parse(stored.text).research };
}
async function research(query, mode, documentIds = []) {
  const response = await browserFetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, mode, documentIds }) });
  assert(response.status === 200 && response.contentType.includes('text/event-stream'), `${mode} research opened SSE stream`);
  const events = [...response.text.matchAll(/event: ([^\r\n]+)\r?\ndata: ([^\r\n]+)/g)].map((match) => [match[1], JSON.parse(match[2])]);
  const complete = events.find(([name]) => name === 'complete')?.[1];
  const failure = events.find(([name]) => name === 'error')?.[1]?.message || '';
  assert(Boolean(complete?.answer), `${mode} research completed with a report${failure ? ` (stream error: ${failure})` : ` (events: ${events.map(([name]) => name).join(',')})`}`);
  const id = complete.id;
  sessions.push(id);
  assert(Array.isArray(complete.sources), `${mode} research persisted citation sources`);
  return { id, complete };
}
try {
  const until = Date.now() + 30_000;
  let debug;
  while (Date.now() < until) { try { debug = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await delay(250); } }
  if (!debug) throw new Error('Edge DevTools did not start');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === 'page');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  ws.addEventListener('message', (event) => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { const handler = pending.get(message.id); pending.delete(message.id); message.error ? handler.reject(new Error(message.error.message)) : handler.resolve(message.result); } });
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: origin });
  await waitFor(`document.querySelector('h1')?.textContent.includes('Good research starts')`);
  assert(true, 'public homepage hero renders in a real browser');
  const first = await signup('one');
  const text = `ResearchIQ synthetic source ${randomUUID()}. The verification phrase is silver birch. The sample instrument has 23 calibrated sensors.`;
  const uploaded = await evaluate(`(async()=>{const f=new FormData();f.set('file',new File([${JSON.stringify(text)}],'researchiq-e2e.txt',{type:'text/plain'}));const r=await fetch('/api/documents',{method:'POST',body:f});return {status:r.status,body:await r.json()}})()`);
  assert(uploaded.status === 201 && uploaded.body.document.chunkCount > 0, 'TXT upload extracted, embedded, and indexed in Atlas');
  documents.push(uploaded.body.document.id);
  let semantic;
  let semanticResult = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    semantic = await browserFetch('/api/documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'What is the verification phrase in my synthetic source?', documentIds: [uploaded.body.document.id] }) });
    semanticResult = semantic.status === 200 ? JSON.parse(semantic.text).documents : [];
    if (semanticResult.length) break;
    await delay(2000);
  }
  assert(semantic.status === 200 && semanticResult.some((entry) => entry.documentId === uploaded.body.document.id), 'Atlas retrieved the selected TXT document');
  const quick = process.env.E2E_ONLY_DOC === 'true' ? null : await researchFromWorkspace('What is 2 plus 2? Give a brief answer with citations.', 'quick');
  const deep = process.env.E2E_ONLY_DOC === 'true' ? null : await research('When did Tokyo become the capital of Japan? Give a short evidence report.', 'deep');
  const doc = await research('What verification phrase appears in my uploaded test source?', 'document', [uploaded.body.document.id]);
  const pdfBytes = await makePdf(`ResearchIQ PDF upload verification. The archive label is amber compass. ${randomUUID()}.`);
  const pdfUpload = await evaluate(`(async()=>{const bytes=Uint8Array.from(atob(${JSON.stringify(pdfBytes.toString('base64'))}),c=>c.charCodeAt(0));const f=new FormData();f.set('file',new File([bytes],'researchiq-e2e.pdf',{type:'application/pdf'}));const r=await fetch('/api/documents',{method:'POST',body:f});return {status:r.status,body:await r.json()}})()`);
  assert(pdfUpload.status === 201 && pdfUpload.body.document.chunkCount > 0, 'PDF upload parsed page text and indexed embeddings');
  documents.push(pdfUpload.body.document.id);
  let pdfReady = false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await browserFetch('/api/documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'What is the archive label?', documentIds: [pdfUpload.body.document.id] }) });
    pdfReady = response.status === 200 && JSON.parse(response.text).documents.some((entry) => entry.page === 1 && entry.text.includes('amber compass'));
    if (pdfReady) break;
    await delay(2000);
  }
  assert(pdfReady, 'Atlas retrieved the uploaded PDF passage with page metadata');
  const pdfResearch = await research('What is the archive label in the selected PDF? Cite the page.', 'document', [pdfUpload.body.document.id]);
  assert(/amber compass/i.test(pdfResearch.complete.answer) && pdfResearch.complete.sources.some((source) => source.document_id === pdfUpload.body.document.id && source.page_number === 1), 'PDF grounded answer cites page one');
  const hybrid = process.env.E2E_ONLY_DOC === 'true' ? null : await research('Combine the synthetic source details with any relevant public context.', 'hybrid', [uploaded.body.document.id]);
  const follow = quick ? await browserFetch(`/api/research/${quick.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'Can you restate that in one sentence?' }) }) : null;
  if (follow) assert(follow.status === 200 && follow.text.includes('event: complete'), 'follow-up question completed in the existing conversation');
  const history = await browserFetch('/api/research?limit=100');
  assert(JSON.parse(history.text).research.length > 0 && (!quick || JSON.parse(history.text).research.some((item) => item.id === quick.id)), 'research history survives a new API read');
  const pdf = deep ? await browserFetch(`/api/research/${deep.id}/pdf`) : null;
  if (pdf) assert(pdf.status === 200 && pdf.signature.join(',') === '37,80,68,70' && pdf.bytes > 500, 'report export downloads a valid PDF');
  const discovered = await browserFetch('/api/mcp/tools');
  const tools = JSON.parse(discovered.text).tools;
  assert(discovered.status === 200 && tools.some((tool) => tool.name === 'list_documents'), 'MCP SDK dynamically discovers read-only tools');
  const invoked = await browserFetch('/api/mcp/tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'list_documents', arguments: { limit: 5 } }) });
  assert(invoked.status === 200 && JSON.stringify(invoked).includes(uploaded.body.document.id), 'MCP list_documents tool executes in the signed-in user scope');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const reportId = (deep ?? doc).id;
  await cdp('Page.navigate', { url: `${origin}/research/${reportId}` });
  await waitFor(`document.body.innerText.includes('Research report')`, 45_000);
  const mobile = await evaluate(`({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.classList.contains('dark')})`);
  assert(mobile.width === 390 && mobile.scroll <= 390, 'research conversation fits a mobile viewport');
  await evaluate(`document.querySelector('button[aria-label^="Switch to"]')?.click()`);
  const dark = await evaluate(`document.documentElement.classList.contains('dark')`);
  assert(dark, 'theme toggle switches to dark mode');
  const logout = await browserFetch('/api/auth/logout', { method: 'POST' });
  assert(logout.status === 200, 'logout revokes the browser session');
  await cdp('Page.navigate', { url: `${origin}/research` });
  await waitFor(`location.pathname==='/login'`);
  assert(true, 'logout denies access to protected research route');
  await waitFor(`!!document.querySelector('form') && Object.keys(document.querySelector('form')).some(key=>key.startsWith('__reactProps'))`);
  await evaluate(`(()=>{const form=document.querySelector('form');form.elements.email.value=${JSON.stringify(first.email)};form.elements.password.value=${JSON.stringify(first.password)};form.requestSubmit()})()`);
  await waitFor(`location.pathname==='/research'`, 45_000);
  const loggedIn = await browserFetch('/api/auth/me');
  assert(loggedIn.status === 200 && JSON.parse(loggedIn.text).user?.id === first.id, 'login form restores the existing account session');
  await browserFetch('/api/auth/logout', { method: 'POST' });
  const second = await signup('two');
  assert(second.id !== first.id, 'second synthetic account is isolated');
  const secondDocs = await browserFetch('/api/documents');
  const secondHistory = await browserFetch('/api/research?limit=100');
  assert(JSON.parse(secondDocs.text).documents.length === 0 && JSON.parse(secondHistory.text).research.length === 0, 'second user cannot see first user documents or history');
  const foreignDocument = await browserFetch(`/api/documents/${uploaded.body.document.id}`);
  const foreignResearch = await browserFetch(`/api/research/${reportId}`);
  const foreignSearch = await browserFetch('/api/documents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'silver birch', documentIds: [uploaded.body.document.id] }) });
  assert(foreignDocument.status === 404 && foreignResearch.status === 404 && foreignSearch.status === 200 && JSON.parse(foreignSearch.text).documents.length === 0, 'foreign document and conversation IDs cannot bypass ownership checks');
  result.ok = true;
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  let pageDiagnostic = '';
  try { pageDiagnostic = await evaluate(`JSON.stringify({path:location.pathname,alert:document.querySelector('[role="alert"]')?.textContent,body:document.body.innerText.slice(0,500)})`); } catch {}
  console.error(JSON.stringify({ ok: false, checks: result.checks, error: error instanceof Error ? error.message : 'browser test failed', pageDiagnostic }, null, 2));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { child.kill(); } catch {}
  if (process.env.MONGODB_URI) {
    try {
      mongo = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
      await mongo.connect();
      const dbName = process.env.MONGODB_DATABASE || process.env.MONGODB_NAMESPACE?.split('.')[0] || 'researchiq';
      const db = mongo.db(dbName);
      const taggedUsers = await db.collection('users').find({ email: { $in: emails } }, { projection: { _id: 1 } }).toArray();
      for (const user of taggedUsers) if (!users.includes(String(user._id))) users.push(String(user._id));
      const userFilter = { user_id: { $in: users } };
      const sessionRows = await db.collection('research_sessions').find(userFilter, { projection: { _id: 1 } }).toArray();
      const sessionIds = [...new Set([...sessions, ...sessionRows.map((row) => String(row._id))])];
      await Promise.all([
        db.collection('users').deleteMany({ _id: { $in: users } }),
        db.collection('sessions').deleteMany(userFilter),
        db.collection('user_preferences').deleteMany(userFilter),
        db.collection('research_sessions').deleteMany(userFilter),
        db.collection('messages').deleteMany(userFilter),
        db.collection('sources').deleteMany(userFilter),
        db.collection('document_records').deleteMany(userFilter),
        db.collection('documents').deleteMany({ $or: [userFilter, ...(documents.length ? [{ document_id: { $in: documents } }] : [])] }),
        db.collection('mcp_execution_logs').deleteMany(userFilter),
      ]);
      if (sessionIds.length) { await db.collection('messages').deleteMany({ session_id: { $in: sessionIds } }); await db.collection('sources').deleteMany({ session_id: { $in: sessionIds } }); }
    } catch { console.error('Synthetic test cleanup failed; remove records with the printed ResearchIQ E2E user IDs manually.'); process.exitCode = 1; }
    finally { await mongo?.close(); }
  }
}
