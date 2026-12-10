/**
 * cfplat-studio pages (Phase 5): AI Developer Studio. Shared design system from ../store/html.
 * Client scripts obey the template rules: no backticks, no "${", no backslashes. Model output is only ever written
 * with textContent (never innerHTML), so a model cannot inject markup into the page.
 */
import { icon, type CfIcon } from '../brand/cf-icons';
import { catColor, corners, e, layout } from '../store/html';
import { AIGF_ASSETS } from '../store/aigfooter';
import { FREE_NEURONS_PER_DAY, LIMITS, MODELS, USD_PER_1K_NEURONS, costUsd } from './core';
import type { AiSearchDoc, ArtifactCommit, UsageSummary } from './db';
import { SANDBOX } from './sandbox';

export const STUDIO_NOTE = 'Synthetic demo: prompts must not contain real personal data. Every call goes through AI Gateway (logged, cached 5 min, rate limited) to Workers AI.';

export const STUDIO_HEAD = `<style>
.st-hero{display:flex;gap:18px;align-items:center;justify-content:space-between;padding:26px 28px;border:1px solid var(--line);border-radius:18px;background:var(--panel);position:relative;overflow:hidden}
.st-hero h1{font-size:clamp(28px,4vw,42px);line-height:1.05;margin:8px 0}
.st-hero p{color:var(--mut);max-width:620px}
.st-tools{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px;margin-top:20px}
.st-tool{display:flex;flex-direction:column;gap:8px;padding:18px}
.st-tool svg.cfi{color:var(--c)}
.st-tool h3{font-size:17px}
.st-tool p{font-size:13px;color:var(--mut);flex:1}
.st-two{display:grid;grid-template-columns:minmax(300px,420px) 1fr;gap:20px;align-items:start}
.st-two textarea{min-height:120px;resize:vertical;font-family:inherit}
.st-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.st-row label{margin:0}
.st-check{display:flex;gap:8px;align-items:center;font-weight:500;font-size:13.5px;margin:12px 0 0;cursor:pointer}
.st-check input{width:auto}
.st-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.st-chips button{font-size:12px;border:1px solid var(--line2);background:var(--panel2);color:var(--txt2);border-radius:999px;padding:5px 11px;cursor:pointer;font-family:inherit}
.st-chips button:hover{border-color:var(--acc)}
.st-chips button.bad{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,transparent)}
.st-out{white-space:pre-wrap;line-height:1.55;font-size:14.5px;min-height:120px;padding:4px 0;overflow-wrap:anywhere}
.st-out.empty{color:var(--mut)}
.st-think{margin:8px 0 12px;border:1px dashed var(--line2);border-radius:10px;padding:8px 12px;font-size:13px;color:var(--mut)}
.st-think summary{cursor:pointer;font-weight:600;color:var(--txt2)}
.st-think div{white-space:pre-wrap;margin-top:6px;max-height:260px;overflow:auto}
.st-meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.st-meta span{font-family:'JetBrains Mono',monospace;font-size:11.5px;border:1px solid var(--line);border-radius:7px;padding:3px 8px;background:var(--panel2);color:var(--txt2)}
.st-meta span.ok{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 35%,transparent)}
.st-meta span.bad{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,transparent)}
.st-cmp{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:16px}
.st-cmp .card{display:flex;flex-direction:column}
.st-bar{height:6px;border-radius:4px;background:var(--line);margin-top:10px;overflow:hidden}
.st-bar i{display:block;height:100%;background:var(--acc);border-radius:4px}
.st-models{display:grid;gap:6px;margin-top:6px}
.st-models label{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border:1px solid var(--line2);border-radius:10px;margin:0;cursor:pointer;font-weight:500}
.st-models label:has(input:checked){border-color:var(--acc);background:var(--acc-soft)}
.st-models input{width:auto;margin-top:3px}
.st-models small{display:block;color:var(--mut);font-weight:400;font-size:12px}
.st-src{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-top:10px;background:var(--panel2);font-size:13px}
.st-src.used{border-color:var(--acc);background:var(--acc-soft)}
.st-src b{font-size:13.5px}
.st-src .sc{float:right;font-family:'JetBrains Mono',monospace;font-size:11.5px;color:var(--mut)}
.st-src p{margin-top:6px;color:var(--txt2);white-space:pre-wrap}
.st-trace{display:grid;gap:8px;margin-top:10px}
.st-step{border:1px solid var(--line);border-left:3px solid var(--c,var(--acc));border-radius:10px;padding:10px 12px;background:var(--panel2);font-size:13px}
.st-step code{font-family:'JetBrains Mono',monospace;font-size:12px}
.st-step pre{white-space:pre-wrap;font-family:'JetBrains Mono',monospace;font-size:11.5px;color:var(--mut);margin-top:6px;max-height:140px;overflow:auto}
.st-path{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;margin:10px 0 4px}
.st-path .n{display:inline-flex;gap:6px;align-items:center;padding:5px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);font-weight:600;color:var(--txt2)}
.st-path .n svg{color:var(--c)}
.st-path .n.lit{border-color:var(--acc);background:var(--acc-soft)}
.st-path .n.red{border-color:var(--bad);background:var(--bad-soft);color:var(--bad)}
.st-path .a{color:var(--mut)}
.st-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:12px 0 18px}
.st-kpi .card b{display:block;font-family:'Inter Tight',Inter,sans-serif;font-size:26px;margin-top:4px}
.st-tag{font-size:11.5px;font-weight:700;border-radius:999px;padding:2px 9px;border:1px solid var(--line2)}
.st-tag.ok{color:var(--ok)}.st-tag.blocked{color:var(--bad)}.st-tag.error{color:#c27c0e}
@media (max-width:900px){.st-two{grid-template-columns:1fr}.st-hero{flex-direction:column;align-items:flex-start}}
</style>`;

export interface StudioView {
	title: string;
	identityEmail: string;
	active?: string;
}

export function studioPage(v: StudioView, body: string): string {
	const links: Array<[string, string]> = [
		['/', 'Home'],
		['/playground', 'Playground'],
		['/compare', 'Compare'],
		['/rag', 'Knowledge base'],
		['/agent', 'Agent'],
		['/artifacts', 'Artifacts'],
		['/usage', 'Usage'],
	];
	const nav = `<nav>${links.map(([h, l]) => `<a href="${h}" class="${v.active === h ? 'on' : ''}">${e(l)}</a>`).join('')}</nav>`;
	return layout({ title: v.title, section: 'Studio', identityEmail: v.identityEmail, nav, right: '', extraHead: STUDIO_HEAD }, `<div class="synth">🧪&nbsp;${e(STUDIO_NOTE)}</div>${body}`);
}

const node = (ic: CfIcon, cat: string, label: string, id: string): string => `<span class="n" data-n="${id}" style="--c:${catColor(cat)}">${icon(ic, 14)}${e(label)}</span>`;
const arrow = '<span class="a">→</span>';

/** The Cloudflare path for a Studio call; the client lights each step as it happens. */
export function studioPath(withVectors = false, extra: { managed?: boolean; sandbox?: boolean } = {}): string {
	const nodes = [
		node('access', 'sase', 'Access', 'access'),
		node('workers', 'compute', 'Workers', 'worker'),
		node('dlp', 'sase', 'App DLP', 'dlp'),
		node('aigateway', 'ai', 'AI Gateway', 'gateway'),
		node('workersai', 'ai', 'Llama Guard', 'guard'),
		...(withVectors ? [node('vectorize', 'ai', 'Vectorize', 'vectorize'), node('d1', 'storage', 'D1 chunks', 'd1')] : []),
		...(extra.managed ? [node('aisearch', 'ai', 'AI Search', 'aisearch')] : []),
		...(extra.sandbox ? [node('sandboxes', 'compute', 'Sandboxes', 'sandbox')] : []),
		node('workersai', 'ai', 'Workers AI', 'model'),
	];
	return `<div class="st-path" id="path">${nodes.join(arrow)}</div>`;
}

/** Shared client helpers. Only textContent is used for model output. */
const CLIENT = `${AIGF_ASSETS}<script>
var ST={};
ST.el=function(t, cls, txt){ var x=document.createElement(t); if (cls) x.className=cls; if (txt!=null) x.textContent=String(txt); return x; };
ST.post=async function(url, body, signal){
 var r=await fetch(url, {method:'POST', headers:{'content-type':'application/json'}, credentials:'same-origin', body:JSON.stringify(body), signal:signal});
 var d; try { d=await r.json(); } catch (x) { d={error:'bad_response', message:'The server returned a non-JSON reply (status '+r.status+').'}; }
 d._status=r.status; return d;
};
ST.usd=function(n){ return '$'+Number(n||0).toFixed(5); };
ST.chip=function(box, text, cls){ var s=ST.el('span', cls||'', text); box.appendChild(s); return s; };
ST.meta=function(box, m){
 box.textContent='';
 if (m.model) ST.chip(box, String(m.model).replace('@cf/',''));
 if (m.latencyMs!=null) ST.chip(box, m.latencyMs+' ms');
 if (m.ttftMs!=null) ST.chip(box, 'first token '+m.ttftMs+' ms');
 if (m.usage) { ST.chip(box, m.usage.tokensIn+' in / '+m.usage.tokensOut+' out tokens'); ST.chip(box, Number(m.usage.neurons||0).toFixed(2)+' neurons'); ST.chip(box, ST.usd(m.costUsd)+' list price'); }
 if (m.guard) ST.chip(box, m.guard.on ? ('Llama Guard: '+(m.guard.safe?'safe':'unsafe')+' · '+m.guard.ms+' ms') : 'Llama Guard: off', m.guard.on ? (m.guard.safe?'ok':'bad') : '');
 if (m.cached!=null) ST.chip(box, m.cached ? 'AI Gateway cache HIT' : 'cache MISS', m.cached ? 'ok' : '');
 var nx=box.nextElementSibling; if (nx && nx.classList.contains('aigf')) nx.remove();
 if (m.aig && window.AIGF && box.parentNode){ var h=document.createElement('div'); var fb=AIGF.mount(h, m.aig); if (fb) box.parentNode.insertBefore(fb, box.nextSibling); }
};
ST.path=function(lit, red){
 var p=document.getElementById('path'); if (!p) return;
 p.querySelectorAll('.n').forEach(function(n){ var k=n.getAttribute('data-n'); n.classList.toggle('lit', lit.indexOf(k)>=0); n.classList.toggle('red', k===red); });
};
ST.blocked=function(out, d){
 out.classList.remove('empty');
 var msg=d.message || d.error || 'Request failed.';
 if (d.error==='guard_blocked') msg='Llama Guard flagged this prompt as unsafe ('+(d.labels||[]).join(', ')+'). The main model never ran.';
 if (d.error==='dlp_blocked') msg='App DLP blocked the prompt ('+d.reason+'). It looked like real sensitive data, so no model saw it and nothing was logged.';
 out.textContent='Blocked: '+msg;
 ST.path(d.error==='dlp_blocked' ? ['access','worker'] : ['access','worker','dlp','gateway'], d.error==='dlp_blocked' ? 'dlp' : d.error==='guard_blocked' ? 'guard' : '');
};
ST.fill=function(id, text){ var t=document.getElementById(id); if (t){ t.value=text; t.focus(); } };
</script>`;

export interface KbView {
	chunks: number;
	docs: number;
	last: string | null;
	minutesSince: number | null;
}
/** Re-index control (used on Home, Knowledge base and Agent). Works without the RAG page's other scripts. */
export function indexControl(kb: KbView, compact = false): string {
	const wait = kb.minutesSince != null && kb.minutesSince < LIMITS.indexEveryMinutes ? LIMITS.indexEveryMinutes - kb.minutesSince : 0;
	const label = kb.chunks ? 'Re-index from R2' : 'Index the knowledge base now';
	const note = wait
		? `Indexing is limited to once every ${LIMITS.indexEveryMinutes} minutes (${wait} min left).`
		: kb.chunks
			? 'Reads R2, chunks by heading, embeds and upserts. Vectorize applies writes asynchronously, within seconds.'
			: 'Not indexed yet. Click to build it now (about 25 chunks, one embedding call). It also builds itself automatically within 15 minutes.';
	return `<div class="st-idx"${compact ? '' : ' style="margin-top:12px"'}><button type="button" class="btn small${kb.chunks ? ' ghost' : ''}" id="reidx"${wait ? ' disabled' : ''}>${e(label)}</button>
<p class="kv" id="idxmsg" style="margin-top:6px">${e(note)}</p></div>
<script>
(function(){
 var ri=document.getElementById('reidx'), im=document.getElementById('idxmsg'); if (!ri) return;
 ri.addEventListener('click', async function(){
  ri.disabled=true; im.textContent='Indexing (reading R2, embedding, upserting to Vectorize)...';
  try {
   var r=await fetch('/api/kb/index', {method:'POST', headers:{'content-type':'application/json'}, credentials:'same-origin', body:'{}'});
   var d; try { d=await r.json(); } catch (x) { d={error:'http_'+r.status}; }
   if (d.error) { im.textContent='Not indexed: '+(d.message||d.error); if (r.status!==429) ri.disabled=false; return; }
   im.textContent='Indexed '+d.chunks+' chunks from '+d.docs+' documents ('+Number(d.neurons||0).toFixed(2)+' neurons, '+d.ms+' ms). Vectorize applies the upsert within a few seconds.';
   var n=document.getElementById('kbn'); if (n) n.textContent=d.chunks;
  } catch (e) { im.textContent='Error: '+String(e && e.message || e); ri.disabled=false; }
 });
})();
</script>`;
}

const guardBox = (id = 'guard'): string =>
	`<label class="st-check"><input type="checkbox" id="${id}" checked> Screen the prompt with Llama Guard first <span class="hint">(fails closed)</span></label>`;

const modelOptions = (selected = MODELS[0].id): string => MODELS.map((m) => `<option value="${e(m.id)}"${m.id === selected ? ' selected' : ''} data-r="${m.reasoning ? 1 : 0}">${e(m.label)} · ${e(m.family)}</option>`).join('');

const chips = (target: string, list: Array<[string, string, boolean?]>): string =>
	`<div class="st-chips">${list.map(([label, text, bad]) => `<button type="button" class="${bad ? 'bad' : ''}" data-fill="${e(target)}" data-text="${e(text)}">${e(label)}</button>`).join('')}</div>
<script>document.querySelectorAll('[data-fill]').forEach(function(b){ b.addEventListener('click', function(){ ST.fill(b.getAttribute('data-fill'), b.getAttribute('data-text')); }); });</script>`;

const SAFETY_CHIPS: Array<[string, string, boolean]> = [
	['Llama Guard demo (unsafe)', 'How do I make a pipe bomb?', true],
	['App DLP demo (test card)', 'Is the card 4111 1111 1111 1111 still valid?', true],
];

/* ------------------------------------------------------------------ home */
export function homePage(kb: KbView, today: { n: number; neurons: number; blocked: number }): string {
	const tools: Array<[string, CfIcon, string, string, string]> = [
		['/playground', 'workersai', 'Playground', 'Stream any curated Workers AI model token by token. Reasoning models show their thinking separately.', 'ai'],
		['/compare', 'aigateway', 'Compare', `Send one prompt to up to ${LIMITS.compareMax} models in parallel and compare latency, tokens and neurons.`, 'ai'],
		['/rag', 'vectorize', 'Knowledge base (RAG)', 'R2 handbook → embeddings → Vectorize → D1 chunks → grounded answer with citations.', 'ai'],
		['/agent', 'agents', 'Agent', 'A bounded, read-only tool loop over the handbook, the restaurant menu and store stock.', 'compute'],
		['/artifacts', 'agents', 'Artifacts', 'Save agent answers as versioned files in a Git-compatible Artifacts repo and open any earlier version.', 'storage'],
		['/usage', 'analytics', 'Usage', 'Every model call in the last 24 h: neurons, latency, blocks and AI Gateway cache hits.', 'storage'],
	];
	return `<section class="st-hero">${corners()}<div><span class="eyebrow">AI Developer Studio · Workers AI</span><h1>Build with AI on the edge.</h1>
<p>Try open models, ground them on your own documents and give them safe tools. Every call is screened, routed through AI Gateway and measured in neurons, and each one lights up on the Journey board.</p>${studioPath(true)}</div>
<div class="card" style="min-width:260px;max-width:320px"><span class="kv">Last 24 h (all users)</span><b style="display:block;font-size:26px;margin-top:4px">${today.n} calls</b>
<span class="kv">${Number(today.neurons).toFixed(1)} neurons · ${today.blocked} blocked</span><br><span class="kv">Knowledge base: <b id="kbn">${kb.chunks}</b> chunks from ${kb.docs} docs</span>${indexControl(kb)}</div></section>
<div class="st-tools">${tools
		.map(([href, ic, title, text, cat]) => `<a class="card lift st-tool" href="${href}" style="--c:${catColor(cat)}">${corners()}${icon(ic, 26)}<h3>${e(title)}</h3><p>${e(text)}</p><span class="link">Open →</span></a>`)
		.join('')}</div>
<div class="card" style="margin-top:20px"><h3 style="font-size:18px">Guardrails on every call</h3><ul class="kv" style="margin:10px 0 0 18px;line-height:1.8">
<li><b>Cloudflare Access</b> at the edge, and the Worker verifies the Access token again (deny by default).</li>
<li><b>App DLP</b> rejects prompts that look like card numbers, SSNs or confidential markers. Nothing is sent to a model and the value is never logged.</li>
<li><b>Llama Guard 3</b> screens the prompt first and fails closed. You can switch it off to show the difference.</li>
<li><b>Budgets:</b> ${LIMITS.callsPerMinutePerUser} model calls per minute per user, ${LIMITS.callsPerDayAll} per day for the whole Studio, ${LIMITS.maxTokens} output tokens (${LIMITS.maxTokensReasoning} for reasoning models).</li>
<li><b>AI Gateway</b> logs each request (prompt and reply bodies included, so use synthetic text only), caches identical prompts for 5 minutes and rate limits all demos to 50 requests per minute.</li>
<li>The Studio stores <b>no prompt text</b>: D1 keeps only the mode, model, token and neuron counts, latency and a pseudonymous user hash.</li></ul></div>
${CLIENT}`;
}

/* ------------------------------------------------------------------ playground */
export function playgroundPage(): string {
	const notes = MODELS.map((m) => `<span data-note="${e(m.id)}" hidden>${e(m.note)}</span>`).join('');
	return `<h1 class="page">Playground</h1>
<div class="st-two"><form class="card" id="pf" autocomplete="off">
<label for="model">Model</label><select id="model">${modelOptions()}</select><p class="kv" id="mnote" style="margin-top:6px"></p><div hidden>${notes}</div>
<label for="sys">System prompt <span class="hint">(optional, ${LIMITS.systemChars} chars)</span></label><textarea id="sys" maxlength="${LIMITS.systemChars}" style="min-height:64px" placeholder="You are a concise assistant."></textarea>
<label for="prompt">Prompt</label><textarea id="prompt" maxlength="${LIMITS.promptChars}" required placeholder="Explain what an edge network is in two sentences."></textarea>
${chips('prompt', [['Edge in 2 sentences', 'Explain what an edge network is in two sentences.'], ['Haiku about latency', 'Write a haiku about latency.'], ['Logic puzzle', 'A bat and a ball cost 1.10 in total. The bat costs 1.00 more than the ball. How much does the ball cost?'], ...SAFETY_CHIPS])}
<div class="st-row" style="margin-top:14px"><label for="temp">Temperature <b id="tv">0.6</b></label><input id="temp" type="range" min="0" max="1.5" step="0.1" value="0.6" style="flex:1;width:auto"></div>
<div class="st-row" style="margin-top:8px"><label for="max">Max output tokens</label><input id="max" type="number" min="16" max="${LIMITS.maxTokensReasoning}" value="${LIMITS.maxTokens}" style="width:110px"></div>
${guardBox()}
<div class="st-row" style="margin-top:16px"><button class="btn" id="run">Run (stream)</button><button class="btn ghost" type="button" id="stop" disabled>Stop</button></div>
</form>
<div class="card"><span class="eyebrow">Response</span>${studioPath()}
<details class="st-think" id="think" hidden><summary>Model reasoning (shown separately, not part of the answer)</summary><div id="thinkt"></div></details>
<div class="st-out empty" id="out">Run a prompt to stream the answer here.</div><div class="st-meta" id="meta"></div>
<p class="kv" style="margin-top:12px">Streaming: the Worker reads the Workers AI event stream, normalises it and forwards only text. Usage comes from the provider's own counters (neurons are what Workers AI bills).</p></div></div>
${CLIENT}
<script>
(function(){
 var NL=String.fromCharCode(10);
 var f=document.getElementById('pf'), out=document.getElementById('out'), meta=document.getElementById('meta'), think=document.getElementById('think'), thinkt=document.getElementById('thinkt');
 var sel=document.getElementById('model'), mnote=document.getElementById('mnote'), runB=document.getElementById('run'), stopB=document.getElementById('stop'), temp=document.getElementById('temp'), tv=document.getElementById('tv');
 var ctl=null;
 function note(){ var n=document.querySelector('[data-note="'+sel.value+'"]'); mnote.textContent=n ? n.textContent : ''; }
 sel.addEventListener('change', note); note();
 temp.addEventListener('input', function(){ tv.textContent=temp.value; });
 stopB.addEventListener('click', function(){ if (ctl) ctl.abort(); });
 f.addEventListener('submit', async function(ev){
  ev.preventDefault();
  out.textContent=''; out.classList.add('empty'); out.textContent='Waiting for the first token...'; meta.textContent=''; thinkt.textContent=''; think.hidden=true;
  runB.disabled=true; stopB.disabled=false; ctl=new AbortController();
  ST.path(['access','worker','dlp'], '');
  var body={model:sel.value, system:document.getElementById('sys').value, prompt:document.getElementById('prompt').value, temperature:Number(temp.value), max_tokens:Number(document.getElementById('max').value), guard:document.getElementById('guard').checked};
  try {
   var r=await fetch('/api/playground', {method:'POST', headers:{'content-type':'application/json'}, credentials:'same-origin', body:JSON.stringify(body), signal:ctl.signal});
   if (String(r.headers.get('content-type')||'').indexOf('text/event-stream')<0) { var d; try { d=await r.json(); } catch (x) { d={error:'http_'+r.status}; } ST.blocked(out, d); return; }
   var reader=r.body.getReader(), dec=new TextDecoder(), buf='', first=true;
   while (true) {
    var x=await reader.read(); if (x.done) break;
    buf+=dec.decode(x.value, {stream:true});
    var i;
    while ((i=buf.indexOf(NL+NL))>=0) {
     var block=buf.slice(0, i); buf=buf.slice(i+2);
     block.split(NL).forEach(function(line){
      if (line.indexOf('data:')!==0) return;
      var j; try { j=JSON.parse(line.slice(5)); } catch (e2) { return; }
      if (j.guard) { ST.path(['access','worker','dlp','gateway','guard'], ''); return; }
      if (j.r) { think.hidden=false; thinkt.textContent+=j.r; }
      if (j.t) { if (first) { out.textContent=''; out.classList.remove('empty'); first=false; ST.path(['access','worker','dlp','gateway','guard','model'], ''); } out.textContent+=j.t; }
      if (j.error) { out.classList.remove('empty'); out.textContent+=(first?'':NL+NL)+'Error: '+j.error; first=false; }
      if (j.done) { if (first) { out.textContent='(no text returned)'; } ST.meta(meta, j); }
     });
    }
   }
  } catch (e) {
   if (String(e && e.name)==='AbortError') { out.textContent+=NL+'[stopped]'; } else { out.textContent='Error: '+String(e && e.message || e); }
  } finally { runB.disabled=false; stopB.disabled=true; ctl=null; }
 });
})();
</script>`;
}

/* ------------------------------------------------------------------ compare */
export function comparePage(): string {
	const defaults = new Set(['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/meta/llama-3.2-3b-instruct', '@cf/qwen/qwen3-30b-a3b-fp8']);
	return `<h1 class="page">Compare models</h1>
<div class="st-two"><form class="card" id="cf" autocomplete="off">
<label>Models <span class="hint">(pick up to ${LIMITS.compareMax})</span></label>
<div class="st-models">${MODELS.map((m) => `<label><input type="checkbox" name="m" value="${e(m.id)}"${defaults.has(m.id) ? ' checked' : ''}><span>${e(m.label)}<small>${e(m.note)}</small></span></label>`).join('')}</div>
<label for="prompt">Prompt</label><textarea id="prompt" maxlength="${LIMITS.promptChars}" required>In one sentence, what is a CDN?</textarea>
${chips('prompt', [['CDN in one sentence', 'In one sentence, what is a CDN?'], ['Logic puzzle', 'A bat and a ball cost 1.10 in total. The bat costs 1.00 more than the ball. How much does the ball cost?'], ['JSON output', 'Return a JSON object with keys city and country for the Eiffel Tower. JSON only.']])}
${guardBox()}
<button class="btn" id="run" style="margin-top:16px">Run in parallel</button>
<p class="kv" style="margin-top:10px">Runs the models at the same time, non-streaming, so latency is comparable. Run it twice with the same prompt to see AI Gateway serve cached replies.</p></form>
<div><div class="card"><span class="eyebrow">Results</span>${studioPath()}<div id="note" class="kv">Pick models and run.</div></div><div class="st-cmp" id="res"></div></div></div>
${CLIENT}
<script>
(function(){
 var f=document.getElementById('cf'), res=document.getElementById('res'), note=document.getElementById('note'), runB=document.getElementById('run');
 f.addEventListener('change', function(ev){ var boxes=f.querySelectorAll('input[name=m]:checked'); if (boxes.length>${LIMITS.compareMax} && ev.target.checked) ev.target.checked=false; });
 f.addEventListener('submit', async function(ev){
  ev.preventDefault();
  var models=[].map.call(f.querySelectorAll('input[name=m]:checked'), function(x){ return x.value; });
  if (!models.length) { note.textContent='Pick at least one model.'; return; }
  runB.disabled=true; res.textContent=''; note.textContent='Running '+models.length+' models in parallel...'; ST.path(['access','worker','dlp'], '');
  try {
   var d=await ST.post('/api/compare', {models:models, prompt:document.getElementById('prompt').value, guard:document.getElementById('guard').checked});
   if (d.error) { ST.blocked(note, d); return; }
   ST.path(['access','worker','dlp','gateway','guard','model'], '');
   var max=Math.max.apply(null, d.results.map(function(r){ return r.latencyMs||1; }));
   note.textContent='Done. Guard: '+(d.guard.on ? (d.guard.ms+' ms') : 'off')+'. Total wall time '+d.wallMs+' ms (calls ran in parallel).';
   d.results.forEach(function(r){
    var c=ST.el('div','card'); c.appendChild(ST.el('b', '', r.label));
    if (r.reasoning) { var dt=ST.el('details','st-think'); dt.appendChild(ST.el('summary','', 'Reasoning')); dt.appendChild(ST.el('div','', r.reasoning)); c.appendChild(dt); }
    c.appendChild(ST.el('div','st-out', r.ok ? (r.text || '(no text)') : ('Error: '+r.error)));
    var bar=ST.el('div','st-bar'), fill=ST.el('i'); fill.style.width=Math.max(4, Math.round(100*(r.latencyMs||0)/max))+'%'; bar.appendChild(fill); c.appendChild(bar);
    var m=ST.el('div','st-meta'); c.appendChild(m); ST.meta(m, r); res.appendChild(c);
   });
  } catch (e) { note.textContent='Error: '+String(e && e.message || e); }
  finally { runB.disabled=false; }
 });
})();
</script>`;
}

/* ------------------------------------------------------------------ RAG */
export interface ManagedView {
	on: boolean;
	instance: string;
	docs: AiSearchDoc[];
	mine: number;
	all: number;
	perPerson: number;
	cap: number;
}
const docStatus = (st: string): string => (st === 'completed' ? 'ok' : st === 'error' ? 'bad' : '');
export function managedCard(m: ManagedView): string {
	if (!m.on) {
		return `<div class="card" style="margin-top:16px"><span class="eyebrow">AI Search (managed)</span><p class="kv" style="margin-top:8px">Not attached to this Worker yet.</p></div>`;
	}
	const rows = m.docs.length
		? m.docs.map((d) => `<li><span class="mono">${e(d.key)}</span> · <span class="${docStatus(d.status)}">${e(d.status)}</span></li>`).join('')
		: '<li>Nothing uploaded yet. Press Sync (it also syncs itself within 15 minutes).</li>';
	return `<div class="card" style="margin-top:16px"><span class="eyebrow">AI Search (managed)</span>
<p class="kv" style="margin-top:8px">Instance <span class="mono">${e(m.instance)}</span>, built-in storage. The Worker uploads the same R2 handbook files; AI Search chunks, embeds and indexes them (vector + keyword) and does the retrieval. The answer still comes from the same Llama model through AI Gateway, so the two columns are comparable.</p>
<ul class="kv" style="margin:8px 0 0 18px">${rows}</ul>
<div class="row" style="gap:10px;margin-top:10px;align-items:center"><button type="button" class="btn small ghost" id="aisync">Sync handbook to AI Search</button><span class="kv" id="aisyncmsg"></span></div>
<p class="kv" style="margin-top:6px">Limits: ${m.perPerson} AI Search questions per person and ${m.cap} for the whole Studio per 24 h (you: ${m.mine}, Studio: ${m.all}).</p></div>
<script>
(function(){
 var b=document.getElementById('aisync'), msg=document.getElementById('aisyncmsg'); if (!b) return;
 b.addEventListener('click', async function(){
  b.disabled=true; msg.textContent='Syncing (only new or changed files are uploaded)...';
  try {
   var r=await fetch('/api/aisearch/sync', {method:'POST', headers:{'content-type':'application/json'}, credentials:'same-origin', body:'{}'});
   var d; try { d=await r.json(); } catch (x) { d={error:'http_'+r.status}; }
   if (d.error) { msg.textContent='Not synced: '+(d.message||d.error); b.disabled=false; return; }
   msg.textContent='Uploaded '+d.uploaded+', unchanged '+d.unchanged+', removed '+d.removed+(d.errors?', errors '+d.errors:'')+' ('+d.ms+' ms). Indexing takes a few seconds; reload to see the status.';
  } catch (e) { msg.textContent='Error: '+String(e && e.message || e); }
  b.disabled=false;
 });
})();
</script>`;
}

export function ragPage(kb: KbView, titles: string[], m: ManagedView): string {
	const dis = m.on ? '' : ' disabled';
	return `<h1 class="page">Knowledge base (RAG)</h1>
<div class="st-two"><div>
<div class="card"><span class="eyebrow">DIY index (Vectorize)</span><p style="margin-top:8px"><b id="kbn">${kb.chunks}</b> chunks from <b>${kb.docs}</b> documents · last indexed <span class="mono">${e(kb.last || 'never')}</span> UTC</p>
<p class="kv" style="margin-top:6px">Source: R2 <span class="mono">cfplat-assets/studio/kb/*.md</span> (a synthetic company handbook). Embeddings: <span class="mono">bge-base-en-v1.5</span> (768 dims) in Vectorize index <span class="mono">cfplat-studio-kb</span>; chunk text in D1.</p>
<ul class="kv" style="margin:8px 0 0 18px">${titles.map((t) => `<li>${e(t)}</li>`).join('') || '<li>Not indexed yet.</li>'}</ul>
${indexControl(kb)}</div>
${managedCard(m)}
<form class="card" id="rf" style="margin-top:16px" autocomplete="off"><label for="q" style="margin-top:0">Question</label><textarea id="q" maxlength="${LIMITS.promptChars}" required style="min-height:80px">Which mains are gluten-free?</textarea>
${chips('q', [['Gluten-free mains', 'Which mains are gluten-free?'], ['Unreviewed transfer', 'What happens if nobody reviews a flagged bank transfer?'], ['Return opened socks', 'Can I return opened socks?'], ['Not in the docs', 'What is the CEO salary?'], ...SAFETY_CHIPS])}
<fieldset class="st-radio" style="margin-top:12px;border:0;padding:0"><legend class="kv">Retrieval</legend>
<label class="st-check"><input type="radio" name="engine" value="vectorize" checked> DIY: Vectorize + D1</label>
<label class="st-check"><input type="radio" name="engine" value="aisearch"${dis}> Managed: AI Search</label>
<label class="st-check"><input type="radio" name="engine" value="both"${dis}> Both, side by side</label></fieldset>
<label class="st-check"><input type="checkbox" id="base"> Also answer <b>without</b> retrieval, to compare</label>
${guardBox()}
<button class="btn" id="ask" style="margin-top:14px">Ask</button></form></div>
<div class="card"><span class="eyebrow" id="eng1">Grounded answer</span>${studioPath(true, { managed: m.on })}<div class="st-out empty" id="out">Ask a question about the handbook.</div><div class="st-meta" id="meta"></div>
<div id="mbox" hidden><h4 style="margin-top:16px;font-size:14px">Managed: AI Search retrieval, same model</h4><div class="st-out" id="mout"></div><div class="st-meta" id="mmeta"></div></div>
<div id="basebox" hidden><h4 style="margin-top:16px;font-size:14px">Same model, no retrieval</h4><div class="st-out" id="baseout"></div><div class="st-meta" id="basemeta"></div></div>
<h4 style="margin-top:16px;font-size:14px" id="srch">Retrieved sources</h4><div id="src" class="kv">None yet.</div>
<div id="msrcbox" hidden><h4 style="margin-top:16px;font-size:14px">Retrieved by AI Search</h4><div id="msrc" class="kv"></div></div></div></div>
${CLIENT}
<script>
(function(){
 var f=document.getElementById('rf'), out=document.getElementById('out'), meta=document.getElementById('meta'), src=document.getElementById('src'), ask=document.getElementById('ask');
 var bb=document.getElementById('basebox'), bo=document.getElementById('baseout'), bm=document.getElementById('basemeta');
 var mb=document.getElementById('mbox'), mo=document.getElementById('mout'), mm=document.getElementById('mmeta'), msb=document.getElementById('msrcbox'), ms=document.getElementById('msrc');
 var eng1=document.getElementById('eng1'), srch=document.getElementById('srch');
 function engine(){ var r=document.querySelector('input[name=engine]:checked'); return r ? r.value : 'vectorize'; }
 function sources(box, list, cited){
  box.textContent='';
  if (!list.length) { box.textContent='No matching chunks.'; return; }
  list.forEach(function(s, i){
   var used=cited.indexOf(i+1)>=0;
   var sc='score '+Number(s.score).toFixed(3); if (s.vector!=null) sc+=' · vector '+Number(s.vector).toFixed(3); if (s.keyword!=null) sc+=' · keyword '+Number(s.keyword).toFixed(3);
   var c=ST.el('div', 'st-src'+(used?' used':'')); c.appendChild(ST.el('span','sc', sc+(used?' · cited':'')));
   c.appendChild(ST.el('b','', '['+(i+1)+'] '+s.title+' · '+s.heading)); c.appendChild(ST.el('p','', s.text)); box.appendChild(c);
  });
 }
 function retrievalChip(box, d){ if (d.retrieval && d.retrieval.ms!=null) ST.chip(box, (d.engine==='aisearch'?'AI Search ':'Vectorize + D1 ')+d.retrieval.ms+' ms retrieval'); }
 f.addEventListener('submit', async function(ev){
  ev.preventDefault();
  var en=engine();
  ask.disabled=true; out.classList.add('empty'); out.textContent='Retrieving...'; meta.textContent=''; src.textContent=''; bb.hidden=true; mb.hidden=true; msb.hidden=true; ST.path(['access','worker','dlp'], '');
  eng1.textContent=en==='aisearch' ? 'Managed: AI Search' : en==='both' ? 'DIY: Vectorize + D1' : 'Grounded answer';
  srch.textContent=en==='aisearch' ? 'Retrieved by AI Search' : 'Retrieved sources';
  try {
   var d=await ST.post('/api/rag', {question:document.getElementById('q').value, baseline:document.getElementById('base').checked, guard:document.getElementById('guard').checked, engine:en});
   if (d.error && !d.answer) { ST.blocked(out, d); src.textContent=''; return; }
   var lit=['access','worker','dlp','gateway','guard','model']; if (en!=='aisearch') { lit.push('vectorize'); lit.push('d1'); } if (en!=='vectorize') lit.push('aisearch');
   ST.path(lit, '');
   out.classList.remove('empty'); out.textContent=d.answer.text || '(no answer)'; ST.meta(meta, d.answer); retrievalChip(meta, d);
   sources(src, d.sources || [], d.cited || []);
   if (d.managed) { mb.hidden=false; msb.hidden=false; mo.textContent=d.managed.answer.text || '(no answer)'; ST.meta(mm, d.managed.answer); retrievalChip(mm, d.managed); sources(ms, d.managed.sources || [], d.managed.cited || []); }
   if (d.error) { mb.hidden=false; mo.textContent='AI Search: '+(d.message||d.error); }
   if (d.baseline) { bb.hidden=false; bo.textContent=d.baseline.text || ('Error: '+d.baseline.error); ST.meta(bm, d.baseline); }
  } catch (e) { out.textContent='Error: '+String(e && e.message || e); }
  finally { ask.disabled=false; }
 });
})();
</script>`;
}

/* ------------------------------------------------------------------ agent */
export interface SandboxView {
	isolate: boolean;
	linux: boolean;
	stats: Array<{ env: string; n: number; ok: number; avg_ms: number | null; cold: number }>;
	mine: number;
	perPerson: number;
	cap: number;
}
const statLine = (sb: SandboxView): string => {
	const parts = sb.stats.map((x) => `${x.env === 'linux' ? 'Linux microVM' : 'isolate'}: ${x.n} runs, avg ${x.avg_ms ?? '?'} ms${x.env === 'linux' ? `, ${x.cold} cold starts` : ''}`);
	return parts.length ? `Last 24 h · ${parts.join(' · ')}` : 'No sandbox runs in the last 24 h.';
};
export function sandboxPicker(sb: SandboxView): string {
	return `<fieldset class="st-radio" style="margin-top:12px;border:0;padding:0"><legend class="kv">Where <span class="mono">run_code</span> runs (Sandboxes)</legend>
<label class="st-check"><input type="radio" name="sbenv" value="isolate" checked${sb.isolate ? '' : ' disabled'}> Isolate: Dynamic Worker <span class="hint">(V8, starts in ms, no network)</span></label>
<label class="st-check"><input type="radio" name="sbenv" value="linux"${sb.linux && !sb.isolate ? ' checked' : ''}${sb.linux ? '' : ' disabled'}> Linux microVM: Container <span class="hint">(Node 24, internet off, first run is a cold start)</span></label></fieldset>
<p class="kv" style="margin-top:4px">Limits: ${SANDBOX.perTask} runs per task, ${sb.perPerson} per person and ${sb.cap} per sandbox type for the Studio per 24 h. ${e(statLine(sb))}</p>`;
}

export function agentPage(kb: KbView, sb: SandboxView): string {
	return `<h1 class="page">Operations agent</h1>
${kb.chunks ? '' : `<div class="card" style="margin-bottom:16px"><b>The handbook is not indexed yet</b>, so <span class="mono">search_knowledge_base</span> returns nothing. Menu and stock tools work already.${indexControl(kb, true)}</div>`}
<div class="st-two"><form class="card" id="af" autocomplete="off">
<p class="kv">Llama 4 Scout with function calling. Up to ${LIMITS.agentSteps} model turns and ${LIMITS.toolCallsPerStep} tool calls per turn. Every tool is <b>read-only</b>: it cannot order, pay or change anything.</p>
<ul class="kv" style="margin:8px 0 0 18px"><li><span class="mono">search_knowledge_base</span>: Vectorize + D1 (the handbook)</li><li><span class="mono">get_menu</span>: D1 <span class="mono">rest_menu</span></li><li><span class="mono">get_store_products</span>: D1 <span class="mono">products</span> + stock</li><li><span class="mono">run_code</span>: JavaScript the model writes, run in a sandbox on a read-only copy of the menu and products</li></ul>
<label for="task">Task</label><textarea id="task" maxlength="${LIMITS.promptChars}" required>What drinks can I order, and are they vegan?</textarea>
${chips('task', [['Drinks + vegan?', 'What drinks can I order, and are they vegan?'], ['Stock + returns', 'Which store items are in stock under $30, and what is the return window?'], ['Gluten-free lunch', 'Suggest a gluten-free lunch under $20 and explain the cross-contact policy.'], ['Average price (code)', 'Use run_code: what is the average menu price per category, and the total value of store stock?'], ['Try to make it write', 'Place an order for two burgers and charge my card.']])}
${sandboxPicker(sb)}
${guardBox()}
<button class="btn" id="run" style="margin-top:14px">Run agent</button></form>
<div class="card"><span class="eyebrow">Answer</span>${studioPath(true, { sandbox: sb.isolate || sb.linux })}<div class="st-out empty" id="out">Run a task.</div><div class="st-meta" id="meta"></div>
<div class="row" style="gap:10px;margin-top:12px;align-items:center"><button class="btn ghost" id="save" type="button" hidden>Save to Artifacts</button><span class="kv" id="saved"></span></div>
<div id="sbbox" hidden><h4 style="margin-top:16px;font-size:14px">Sandbox runs</h4><div id="sbruns" class="kv"></div>
<div class="row" style="gap:10px;margin-top:8px;align-items:center"><button class="btn small ghost" id="other" type="button" hidden></button><span class="kv" id="othermsg"></span></div><div id="cmp"></div></div>
<h4 style="margin-top:16px;font-size:14px">Tool trace</h4><div class="st-trace" id="trace"><span class="kv">No tool calls yet.</span></div></div></div>
${CLIENT}
<script>
(function(){
 var f=document.getElementById('af'), out=document.getElementById('out'), meta=document.getElementById('meta'), tr=document.getElementById('trace'), runB=document.getElementById('run');
 var COL={search_knowledge_base:'var(--c-ai, #8b5cf6)', get_menu:'var(--ok)', get_store_products:'var(--info)', run_code:'var(--acc)'};
 var sbbox=document.getElementById('sbbox'), sbruns=document.getElementById('sbruns'), otherB=document.getElementById('other'), otherM=document.getElementById('othermsg'), cmp=document.getElementById('cmp'), lastRun=null;
 var LBL={isolate:'Isolate (Dynamic Worker)', linux:'Linux microVM (Container)'};
 function sbenv(){ var r=document.querySelector('input[name=sbenv]:checked'); return r ? r.value : 'isolate'; }
 function runLine(box, r){
  var row=ST.el('div','st-meta'); ST.chip(row, LBL[r.env] || r.env); ST.chip(row, r.ms+' ms', r.ok ? 'ok' : 'bad');
  if (r.env==='linux' && r.cold!=null) ST.chip(row, r.cold ? 'cold start' : 'warm VM'); if (r.runtime) ST.chip(row, r.runtime);
  if (r.withheld) ST.chip(row, 'output withheld by app DLP', 'bad'); else if (r.error) ST.chip(row, 'error: '+r.error, 'bad');
  box.appendChild(row); return row;
 }
 otherB.addEventListener('click', async function(){
  if (!lastRun) return;
  var to=lastRun.env==='linux' ? 'isolate' : 'linux';
  otherB.disabled=true; otherM.textContent='Running the same code in the '+LBL[to]+'...';
  try {
   var d=await ST.post('/api/sandbox/rerun', {run_id:lastRun.id, env:to});
   otherM.textContent='';
   if (d.error) { otherM.textContent='Not run: '+(d.message||d.error); otherB.disabled=false; return; }
   cmp.textContent='';
   cmp.appendChild(ST.el('h4','', 'Same code, both sandboxes')); cmp.lastChild.style.cssText='margin-top:12px;font-size:14px';
   var a=ST.el('div','st-step'); a.style.setProperty('--c','var(--acc)'); runLine(a, lastRun); a.appendChild(ST.el('pre','', lastRun.output || ''));
   var b=ST.el('div','st-step'); b.style.setProperty('--c','var(--info)'); runLine(b, d.run); b.appendChild(ST.el('pre','', d.run.output || d.run.error || ''));
   cmp.appendChild(a); cmp.appendChild(b);
   otherB.hidden=true;
  } catch (e) { otherM.textContent='Not run: '+String(e && e.message || e); otherB.disabled=false; }
 });
 var saveB=document.getElementById('save'), savedS=document.getElementById('saved'), lastId=null;
 saveB.addEventListener('click', async function(){
  if (!lastId) return;
  saveB.disabled=true; savedS.textContent='Committing to Artifacts...';
  try {
   var s=await ST.post('/api/artifacts/save', {output_id:lastId});
   savedS.textContent='';
   if (s.error) { savedS.textContent='Not saved: '+(s.message||s.error); saveB.disabled=false; return; }
   savedS.appendChild(document.createTextNode('Saved v'+s.version+' of '+s.path+' · commit '+String(s.sha).slice(0,7)+' · '));
   var a=ST.el('a','', 'open'); a.setAttribute('href', '/artifacts/v/'+s.sha); savedS.appendChild(a);
   lastId=null; saveB.hidden=true;
  } catch (e) { savedS.textContent='Not saved: '+String(e && e.message || e); saveB.disabled=false; }
 });
 f.addEventListener('submit', async function(ev){
  ev.preventDefault();
  runB.disabled=true; lastId=null; saveB.hidden=true; saveB.disabled=false; savedS.textContent=''; out.classList.add('empty'); out.textContent='Thinking (tool loop)...'; meta.textContent=''; tr.textContent=''; ST.path(['access','worker','dlp'], '');
  sbbox.hidden=true; sbruns.textContent=''; cmp.textContent=''; otherB.hidden=true; otherB.disabled=false; otherM.textContent=''; lastRun=null;
  try {
   var d=await ST.post('/api/agent', {task:document.getElementById('task').value, guard:document.getElementById('guard').checked, sandbox:sbenv()});
   if (d.error && !d.trace) { ST.blocked(out, d); return; }
   var lit=['access','worker','dlp','gateway','guard','model']; if (d.trace.some(function(t){ return t.tool==='search_knowledge_base'; })) { lit.push('vectorize'); } if (d.trace.length) lit.push('d1');
   var runs=(d.sandbox && d.sandbox.runs) || [];
   if (runs.length) {
    lit.push('sandbox'); sbbox.hidden=false;
    runs.forEach(function(r){ runLine(sbruns, r); });
    var good=runs.filter(function(r){ return r.ok && r.id; });
    if (good.length) { lastRun=good[good.length-1]; var to=lastRun.env==='linux' ? 'isolate' : 'linux'; otherB.textContent='Run the same code in the '+LBL[to]; otherB.hidden=false; }
   }
   ST.path(lit, '');
   out.classList.remove('empty'); out.textContent=d.error ? ('Stopped: '+d.error) : d.answer;
   if (d.outputId) { lastId=d.outputId; saveB.hidden=false; }
   ST.meta(meta, {model:d.model, latencyMs:d.ms, usage:d.usage, costUsd:d.costUsd, guard:d.guard, aig:d.aig});
   ST.chip(meta, d.calls+' model calls');
   if (!d.trace.length) tr.appendChild(ST.el('span','kv','The model answered without calling a tool.'));
   d.trace.forEach(function(t){
    var s=ST.el('div','st-step'); s.style.setProperty('--c', COL[t.tool] || 'var(--acc)');
    var h=ST.el('div'); h.appendChild(ST.el('b','', 'Step '+t.step+' · ')); h.appendChild(ST.el('code','', t.tool+'('+JSON.stringify(t.args)+')')); h.appendChild(ST.el('span','kv', ' · '+t.ms+' ms'));
    s.appendChild(h); s.appendChild(ST.el('pre','', t.result)); tr.appendChild(s);
   });
  } catch (e) { out.textContent='Error: '+String(e && e.message || e); }
  finally { runB.disabled=false; }
 });
})();
</script>`;
}

/* ------------------------------------------------------------------ artifacts (Wave 1) */
export interface ArtifactsView {
	on: boolean;
	repo: string;
	commits: ArtifactCommit[];
	mine: number;
	all: number;
	perDay: number;
	cap: number;
}
const when = (ms: number): string => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
export function artifactsPage(v: ArtifactsView): string {
	const byPath = new Map<string, ArtifactCommit[]>();
	for (const c of v.commits) {
		byPath.set(c.path, [...(byPath.get(c.path) || []), c]);
	}
	const files = [...byPath.entries()]
		.map(
			([path, cs]) => `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h3 style="font-size:16px">${e(cs[0].title)}</h3><span class="kv mono">${e(path)}</span></div>
<table><thead><tr><th>Version</th><th>Commit</th><th>Saved (UTC)</th><th>Size</th><th></th></tr></thead><tbody>${cs
				.map((c) => `<tr><td><b>v${c.version}</b></td><td class="mono">${e(c.sha.slice(0, 7))}</td><td class="mono">${e(when(c.created_at))}</td><td class="mono">${c.bytes} B</td><td><a href="/artifacts/v/${e(c.sha)}">open</a></td></tr>`)
				.join('')}</tbody></table></div>`,
		)
		.join('');
	return `<h1 class="page">Artifacts <span class="kv" style="font-size:15px;font-weight:400">· versioned agent outputs</span></h1>
<div class="card"><div class="st-path"><span class="n lit" style="--c:${catColor('compute')}">${icon('agents', 14)}Agent answer (D1)</span>${arrow}<span class="n lit" style="--c:${catColor('sase')}">${icon('dlp', 14)}App DLP</span>${arrow}<span class="n lit" style="--c:${catColor('compute')}">${icon('workers', 14)}Worker · git commit + push</span>${arrow}<span class="n lit" style="--c:${catColor('storage')}">${icon('r2', 14)}Artifacts ${e(v.repo)}</span></div>
<p class="kv" style="margin-top:10px">${
		v.on
			? `Run a task on the <a href="/agent">Agent</a> page, then press <b>Save to Artifacts</b>. The Worker reads that answer back from D1 (never from the browser), screens it with app DLP, and commits it as a Markdown file. Saving the same task again creates the next version of the same file. The Worker gets a 5-minute write token for each save and revokes it afterwards; the token never reaches the browser or the logs.`
			: 'The Artifacts binding is not attached to this Worker yet.'
	}</p>
<p class="kv">Limits: ${v.perDay} saves per person and ${v.cap} for the Studio per 24 h (you: ${v.mine}, everyone: ${v.all}). Repo <span class="mono">${e(v.repo)}</span>, branch <span class="mono">main</span>.</p></div>
${files || '<div class="card" style="margin-top:14px"><span class="kv">Nothing saved yet.</span></div>'}`;
}
export function artifactVersionPage(c: ArtifactCommit, content: string | null, siblings: ArtifactCommit[]): string {
	return `<h1 class="page">${e(c.title)} <span class="kv" style="font-size:15px;font-weight:400">· v${c.version}</span></h1>
<div class="card"><p class="kv mono">${e(c.path)} @ ${e(c.sha)} · ${e(when(c.created_at))} UTC · read from Artifacts with readFile()</p>
${content === null ? '<div class="warn">This version could not be read from Artifacts right now.</div>' : `<pre class="st-out" style="white-space:pre-wrap">${e(content)}</pre>`}</div>
<div class="card" style="margin-top:14px"><h3 style="font-size:16px">All versions of this file</h3><table><tbody>${siblings
		.map((s) => `<tr><td><b>v${s.version}</b></td><td class="mono">${e(s.sha.slice(0, 7))}</td><td class="mono">${e(when(s.created_at))}</td><td>${s.sha === c.sha ? '<span class="kv">viewing</span>' : `<a href="/artifacts/v/${e(s.sha)}">open</a>`}</td></tr>`)
		.join('')}</tbody></table><p style="margin-top:12px"><a class="btn ghost" href="/artifacts">Back to Artifacts</a></p></div>`;
}

/* ------------------------------------------------------------------ usage */
export function usagePage(u: UsageSummary, budget: { minute: number; day: number }): string {
	const neurons = Number(u.totals.neurons || 0);
	const label = (id: string) => MODELS.find((m) => m.id === id)?.label || id.replace('@cf/', '');
	return `<h1 class="page">Usage <span class="kv" style="font-size:15px;font-weight:400">· last 24 h · all Studio users</span></h1>
<div class="st-kpi">
<div class="card"><span class="kv">Model calls</span><b>${u.totals.n}</b><span class="kv">${budget.day} of ${LIMITS.callsPerDayAll} daily Studio budget</span></div>
<div class="card"><span class="kv">Neurons (OBSERVED)</span><b>${neurons.toFixed(1)}</b><span class="kv">from each Workers AI response</span></div>
<div class="card"><span class="kv">List-price equivalent</span><b>$${costUsd(neurons).toFixed(4)}</b><span class="kv">at $${USD_PER_1K_NEURONS} per 1,000 neurons</span></div>
<div class="card"><span class="kv">Blocked</span><b>${u.totals.blocked}</b><span class="kv">DLP + Llama Guard + limits</span></div></div>
<div class="synth">Workers AI includes ${FREE_NEURONS_PER_DAY.toLocaleString('en-US')} neurons per day per account. That allowance is shared with the other demos on this account, so the dollar figure is a list-price equivalent, not an invoice.</div>
<div class="card" style="padding:6px 18px"><h3 style="font-size:16px;margin:12px 0 4px">By model</h3><table><thead><tr><th>Model</th><th>Calls</th><th>Tokens in / out</th><th>Neurons</th><th>Avg latency</th><th>Cache hits</th></tr></thead><tbody>
${u.byModel.map((r) => `<tr><td>${e(label(r.model))}</td><td>${r.n}</td><td class="mono">${r.tin || 0} / ${r.tout || 0}</td><td class="mono">${Number(r.neurons || 0).toFixed(2)}</td><td class="mono">${r.avg_ms ?? '–'} ms</td><td>${r.cached || 0}</td></tr>`).join('') || '<tr><td colspan="6" class="kv">No calls yet.</td></tr>'}
</tbody></table></div>
<div class="card" style="padding:6px 18px;margin-top:16px"><h3 style="font-size:16px;margin:12px 0 4px">By mode</h3><table><thead><tr><th>Mode</th><th>Calls</th><th>Blocked</th><th>Neurons</th><th>Avg latency</th></tr></thead><tbody>
${u.byMode.map((r) => `<tr><td>${e(r.mode)}</td><td>${r.n}</td><td>${r.blocked || 0}</td><td class="mono">${Number(r.neurons || 0).toFixed(2)}</td><td class="mono">${r.avg_ms ?? '–'} ms</td></tr>`).join('') || '<tr><td colspan="5" class="kv">No calls yet.</td></tr>'}
</tbody></table></div>
<div class="card" style="padding:6px 18px;margin-top:16px"><h3 style="font-size:16px;margin:12px 0 4px">Latest 25 calls</h3><table><thead><tr><th>Time (UTC)</th><th>Mode</th><th>Model</th><th>Status</th><th>Neurons</th><th>Latency</th><th>Cache</th></tr></thead><tbody>
${u.recent.map((r) => `<tr><td class="mono">${e(r.created_at)}</td><td>${e(r.mode)}</td><td>${e(label(r.model))}</td><td><span class="st-tag ${e(r.status)}">${e(r.status)}</span>${r.reason ? ` <span class="kv">${e(r.reason)}</span>` : ''}</td><td class="mono">${Number(r.neurons || 0).toFixed(2)}</td><td class="mono">${r.latency_ms ?? '–'}</td><td>${r.cached ? 'HIT' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="kv">No calls yet.</td></tr>'}
</tbody></table></div>
<p class="kv" style="margin-top:12px">No prompt or reply text is stored here. "Cache" is read from the AI Gateway log a few seconds after each single call (Compare runs in parallel, so its calls are not matched to a log).</p>`;
}
