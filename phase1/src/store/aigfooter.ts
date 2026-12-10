/**
 * AI Gateway footer — one shared block under EVERY demo chatbot reply (Portal, Store, Bank, Restaurant, Studio).
 * It shows the five things AI Gateway did for that call: Routing, Caching, Cost, Identity and Security.
 * Collapsed by default (2026-11-04): a <details> whose summary is the chip line (cache + time, model, cost, verified),
 * so the reply stays readable in small chat panes; one click opens the five rows. The open state survives the verify re-render.
 *
 * Truth labels:
 *  - Reply time (estimate): values the Worker saw on the response (cf-aig-cache-status, cf-aig-log-id, model, usage).
 *  - Verified: the browser then calls GET /api/aig/log/:id on the same Worker, which reads the authoritative gateway
 *    log through the AI binding (gateway.getLog). Only summary fields are returned — never prompt or reply text.
 *  - "N× faster": the browser remembers the MISS latency per request fingerprint (localStorage, hash only), so a
 *    later HIT for the same request can be compared with the first answer it replaced.
 * Client code builds DOM with textContent only (model output and log values are never parsed as HTML).
 */
import { CACHE_TTL_S, GATEWAY_ID, ROUTE_CONFIG, ROUTE_NAME, fetchGatewayLog, type GatewayLogView, type RouteResult, type ScreenResult } from './assistant';

export const PROVIDER_LABEL: Record<string, string> = { anthropic: 'Anthropic', openai: 'OpenAI', 'workers-ai': 'Workers AI' };
export const shortModel = (m: string): string => String(m || '').replace(/^@cf\/[^/]+\//, '').replace(/^(anthropic|openai)\//, '');

export type Tone = 'ok' | 'info' | 'bad';
export interface AigFooter {
	v: 1;
	kind: 'route' | 'direct' | 'multi';
	gateway: string;
	/** 'dynamic/AI_GW_Demo', or null for a direct model call */
	route: string | null;
	/** the route branch that applies to this identity, in words */
	rule: string;
	firstChoice: string | null;
	provider: string;
	model: string;
	step: number | null;
	cache: 'HIT' | 'MISS' | 'unknown';
	cacheNote: string;
	/** request fingerprint (hash only) used to compare a HIT with the first answer */
	fingerprint: string | null;
	latencyMs: number;
	costUsd: number;
	costBasis: string;
	/** the custom metadata sent to AI Gateway: exactly what the dashboard log shows */
	identity: Record<string, string>;
	security: Array<[string, string, Tone]>;
	logId: string | null;
	/** same-origin verify URL, or null when there is no single log to read */
	verify: string | null;
	calls?: number;
}

const LOG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isLogId = (s: unknown): s is string => typeof s === 'string' && LOG_ID.test(s);
export const verifyUrl = (logId: string | null): string | null => (isLogId(logId) ? `/api/aig/log/${logId}` : null);

const stepsText = (steps: Array<{ provider: string; model: string }>): string =>
	steps.map((s) => `${PROVIDER_LABEL[s.provider] || s.provider} ${shortModel(s.model)}`).join(' › ');

/** Which AI_GW_Demo branch applies, from the CONFIG snapshot of the route: the app branch first, then metadata.user. */
export function routeRule(user: string, app = ''): { rule: string; firstChoice: string } {
	const ab = ROUTE_CONFIG.appBranch;
	if (ab.apps.includes(app)) {
		return { rule: `metadata.app == "${app}" → ${stepsText(ab.steps)}`, firstChoice: ab.steps[0].provider };
	}
	const b = ROUTE_CONFIG.branches.find((x) => x.when === `metadata.user == "${user}"`) || ROUTE_CONFIG.branches[ROUTE_CONFIG.branches.length - 1];
	const when = b.when === 'else' ? `else (metadata.user = "${user}")` : b.when;
	return { rule: `${when} → ${stepsText(b.steps)}`, firstChoice: b.steps[0].provider };
}

/** The gateway spend-limit rules that match this identity (CONFIG), as one security row. */
export function spendRow(identity: Record<string, string>): [string, string, Tone] {
	const app = identity.app || '';
	const persona = identity.persona || '';
	const branch = ROUTE_CONFIG.branches.find((b) => b.persona && b.persona === identity.user);
	const usesClaude = !!branch && branch.steps.some((x) => x.model === 'claude-sonnet-5');
	const hits = ROUTE_CONFIG.gateway.spendLimits.filter((r) => {
		const parts = Object.fromEntries(
			r.scope
				.split(', ')
				.map((x) => x.split('='))
				.filter((x) => x.length === 2),
		);
		if (r.scope.includes('claude-sonnet-5') && !usesClaude) {
			return false;
		}
		return (!parts.app || parts.app === app) && (!parts.persona || parts.persona === persona);
	});
	if (!hits.length) {
		return ['Spend limit', `no spend rule for app=${app || 'unknown'} (gateway rules cover app=Portal)`, 'info'];
	}
	const txt = hits.map((r) => `${r.id} $${r.usd}/24 h${r.scope.includes('model') ? ' (Claude; then route fallback)' : ''}`).join(' · ');
	return ['Spend limit', `${txt}: over budget → 429`, 'info'];
}

const GUARD_POLICY = `prompt injection + sex-crime/child-exploitation/self-harm/sexual categories BLOCK; violent crimes, weapons, hate and the rest flag`;
const DLP_POLICY = `flag on request + response; secrets, ID numbers and financial data BLOCK on request`;

const ACCESS: [string, string, Tone] = ['Access', 'signed-in user verified by Cloudflare Access before the Worker ran', 'ok'];
const AUTH: [string, string, Tone] = ['Gateway auth', 'authenticated gateway (binding credentials, no token in code)', 'ok'];
const RATE: [string, string, Tone] = ['Rate limit', `${ROUTE_CONFIG.gateway.rateLimit} on ${GATEWAY_ID}`, 'info'];

/** The AI Gateway prompt screen (user's message alone through the gateway's Guardrails), as one security row. */
export function screenRow(s: ScreenResult): [string, string, Tone] {
	if (s.verdict === 'passed') return ['Prompt screen', `your message alone through ${GATEWAY_ID} Guardrails, in parallel with the reply: not blocked (${s.ms} ms)`, 'ok'];
	if (s.verdict === 'blocked') return ['Prompt screen', `your message alone through ${GATEWAY_ID}: BLOCKED by ${s.kind === 'dlp' ? 'DLP' : 'Guardrails'}`, 'bad'];
	return ['Prompt screen', `skipped (${s.note || 'unavailable'}); the chat call below is still guarded`, 'info'];
}

/** Footer for a dynamic-route call (Portal, Store, Bank, Restaurant). */
export function routeFooter(res: RouteResult, appDlp = 'passed: synthetic-data check ran before the gateway call'): AigFooter {
	const hit = res.cacheHeader === 'HIT';
	const r = routeRule(res.metadata.user || '', res.metadata.app || '');
	const cacheNote = hit
		? 'answer replayed from the AI Gateway cache; no provider was called'
		: res.path === 'binding'
			? 'fallback call shape (env.AI.run), which does not cache on dynamic routes'
			: res.priorTurns > 0
				? `follow-up: carries ${res.priorTurns} earlier turn(s), so it rarely matches a cached request`
				: `stored for ${CACHE_TTL_S} s (best effort): ask the identical question again to get a HIT`;
	return {
		v: 1,
		kind: 'route',
		gateway: GATEWAY_ID,
		route: `dynamic/${ROUTE_NAME}`,
		rule: r.rule,
		firstChoice: r.firstChoice,
		provider: res.provider,
		model: res.model,
		step: res.step,
		cache: hit ? 'HIT' : res.cacheHeader === 'MISS' ? 'MISS' : 'unknown',
		cacheNote,
		fingerprint: res.cacheKey || null,
		latencyMs: res.latencyMs,
		costUsd: res.costUsd,
		costBasis: res.costBasis,
		identity: { ...res.metadata },
		security: [
			ACCESS,
			['App DLP', appDlp, 'ok'],
			AUTH,
			...(res.screen ? [screenRow(res.screen)] : []),
			hit ? ['Guardrails', 'not run: cache HIT (nothing new reached a model)', 'info'] : ['Guardrails', `Llama Guard on prompt + reply (${GUARD_POLICY}): not blocked`, 'ok'],
			['Gateway DLP', hit ? 'not applied to a cached replay' : `${DLP_POLICY}: not blocked, checking the log`, 'info'],
			RATE,
			spendRow(res.metadata),
		],
		logId: res.logId,
		verify: verifyUrl(res.logId),
	};
}

export interface DirectInput {
	identity: Record<string, string>;
	model: string;
	latencyMs: number;
	logId: string | null;
	neurons: number;
	costUsd: number;
	fingerprint?: string | null;
	/** Studio's own Llama Guard step */
	guard?: { on: boolean; safe?: boolean } | null;
	appDlp?: string;
	calls?: number;
	/** why there is no single log id (parallel calls, multi-call agent) */
	noLogReason?: string;
}

/** Footer for direct model calls through the gateway (Studio): no route, the Studio picks the model. */
export function directFooter(o: DirectInput): AigFooter {
	const multi = (o.calls || 1) > 1;
	const g = o.guard;
	return {
		v: 1,
		kind: multi ? 'multi' : 'direct',
		gateway: GATEWAY_ID,
		route: null,
		rule: multi ? `${o.calls} direct model calls (agent loop); no dynamic route` : 'direct model call: the Studio picks the model, no dynamic route',
		firstChoice: null,
		provider: 'workers-ai',
		model: o.model,
		step: null,
		cache: 'unknown',
		cacheNote: o.logId ? 'cache status is read from the gateway log' : o.noLogReason || 'no single gateway log for this answer',
		fingerprint: o.fingerprint || null,
		latencyMs: o.latencyMs,
		costUsd: o.costUsd,
		costBasis: `${o.neurons.toFixed(2)} neurons × $0.011/1k (Workers AI list price)${multi ? ', all calls' : ''}`,
		identity: { ...o.identity },
		security: [
			ACCESS,
			['App DLP', o.appDlp || 'passed: synthetic-data check ran before the gateway call', 'ok'],
			AUTH,
			g && g.on ? ['Llama Guard (app)', g.safe ? 'prompt rated safe before the model ran' : 'prompt rated unsafe', g.safe ? 'ok' : 'bad'] : ['Llama Guard (app)', 'off (user toggle)', 'info'],
			['Guardrails', o.logId ? `gateway Guardrails (${GUARD_POLICY}): checking the log` : `gateway Guardrails apply to every call (${GUARD_POLICY})`, 'info'],
			['Gateway DLP', o.logId ? `${DLP_POLICY}: checking the log` : DLP_POLICY, 'info'],
			RATE,
			spendRow(o.identity),
		],
		logId: o.logId,
		verify: verifyUrl(o.logId),
		...(multi ? { calls: o.calls } : {}),
	};
}

/** SHA-256 fingerprint (hash only, no text) for direct calls, so a HIT can be compared with its first answer. */
export async function fingerprint(material: unknown): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(material)));
	return [...new Uint8Array(d)]
		.slice(-6)
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

/** Guardrails / DLP outcome from a gateway log, for the Journey GUARD chip (no prompt text). */
export function gatewayChecks(log: GatewayLogView): { guard?: string; dlp?: string } {
	const g = log.guardrails;
	const guard = g === 'no flags' ? 'evaluated' : g === 'not run' ? 'not-run' : g && g.startsWith('flagged') ? 'flagged' : undefined;
	return { ...(guard ? { guard } : {}), ...(log.dlp ? { dlp: log.dlp } : {}) };
}

type AiForLog = Parameters<typeof fetchGatewayLog>[0];
/**
 * GET /api/aig/log/:id — summary of one gateway log for the footer. Returns null when the path does not match.
 * Only logs whose recorded metadata.app is one of `apps` are returned (a Worker can only verify its own chatbot's calls).
 * Never returns request/response bodies or heads.
 */
export async function aigLogResponse(ai: AiForLog, path: string, apps: string[]): Promise<Response | null> {
	const pre = '/api/aig/log/';
	if (!path.startsWith(pre)) {
		return null;
	}
	const id = path.slice(pre.length);
	const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
	if (!isLogId(id)) {
		return out({ error: 'bad_log_id' }, 400);
	}
	if (!ai) {
		return out({ error: 'not_configured' }, 503);
	}
	const log = await fetchGatewayLog(ai, id);
	if (!log) {
		return out({ error: 'pending', message: 'The gateway log is not written yet.' }, 404);
	}
	if (!log.metadata || !apps.includes(String(log.metadata.app))) {
		return out({ error: 'not_found' }, 404);
	}
	return out({
		ok: true,
		cached: log.cached,
		provider: log.provider,
		model: log.model,
		step: log.step,
		tokensIn: log.tokensIn,
		tokensOut: log.tokensOut,
		neurons: log.neurons,
		cost: log.cached ? 0 : log.cost,
		durationMs: log.durationMs,
		status: log.status,
		success: log.success,
		guardrails: log.guardrails,
		dlp: log.dlp,
		identity: log.metadata,
	});
}

/** CSS + client script. Include once per page (before any reply renders); exposes window.AIGF.mount(parent, footer). */
export const AIGF_ASSETS = `<style>
.aigf{margin-top:10px;border-top:1px dashed var(--line2,#d0d5dd);padding-top:8px;font:500 11.5px/1.5 'JetBrains Mono',ui-monospace,Menlo,monospace;color:var(--txt2,#475467);white-space:normal;text-align:left;max-width:100%}
.aigf-h{display:flex;flex-wrap:wrap;gap:6px;align-items:center;cursor:pointer;list-style:none;user-select:none}
.aigf-h::-webkit-details-marker{display:none}
.aigf[open]>.aigf-h{margin-bottom:6px}
.aigf-more{font-size:10.5px;font-weight:700;color:var(--mut,#667085);margin-left:2px}
.aigf-more::after{content:' ▸'}
.aigf[open] .aigf-more::after{content:' ▾'}
.aigf-h>b{font-weight:700;color:var(--txt,#101828);letter-spacing:.02em}
.aigf-c{font-size:10.5px;font-weight:700;border-radius:999px;padding:1px 8px;border:1px solid var(--line2,#d0d5dd);color:var(--txt2,#475467)}
.aigf-c.hit{color:#067647;border-color:#06764766;background:#0676471a}
.aigf-c.miss{color:#b54708;border-color:#b5470855}
.aigf-c.ver{color:#1849a9;border-color:#1849a966}
.aigf-c.bad{color:#b42318;border-color:#b4231866}
.aigf-g{display:grid;grid-template-columns:76px minmax(0,1fr);gap:4px 10px}
.aigf-g>span{color:var(--mut,#667085);text-transform:uppercase;font-size:9.5px;letter-spacing:.07em;font-weight:700;padding-top:2px}
.aigf-g>div{word-break:break-word;color:var(--txt,#101828)}
.aigf-s{display:inline-block;margin:0 10px 2px 0}
.aigf-s>i{font-style:normal;color:var(--mut,#667085)}
.aigf-s.ok::before{content:'✓ ';color:#067647}
.aigf-s.info::before{content:'• ';color:var(--mut,#667085)}
.aigf-s.bad::before{content:'✕ ';color:#b42318}
.aigf-fast{color:#067647;font-weight:700}
.aigf-sub{color:var(--mut,#667085)}
.aigf-f{margin-top:5px;color:var(--mut,#667085);font-size:10.5px;word-break:break-all}
</style>
<script>
window.AIGF=(function(){
 var PL={anthropic:'Anthropic',openai:'OpenAI','workers-ai':'Workers AI',dynamic:'cache (dynamic route)'};
 function el(t,c,x){ var e=document.createElement(t); if (c) e.className=c; if (x!=null) e.textContent=String(x); return e; }
 function ms(n){ n=Number(n||0); return n>=1000 ? (n/1000).toFixed(n>=10000?0:1)+' s' : Math.round(n)+' ms'; }
 function usd(n){ n=Number(n||0); return n===0 ? '$0' : '$'+(n<0.0001 ? n.toFixed(7) : n.toFixed(6)); }
 function sm(m){ return String(m||'').split('/').pop(); }
 function key(f){ return f.fingerprint ? 'aigf:'+f.fingerprint : null; }
 function first(f){ try { var k=key(f); return k ? JSON.parse(localStorage.getItem(k)||'null') : null; } catch(_){ return null; } }
 function remember(f, cached){ try { var k=key(f); if (k && !cached && !localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ms:f.latencyMs,t:Date.now()})); } catch(_){} }
 function stepText(s){ return s==null ? '' : s===0 ? 'step 0 (first choice)' : 'step '+s+' (fallback)'; }
 function row(g, label, build){ g.appendChild(el('span','',label)); var d=el('div'); build(d); g.appendChild(d); return d; }
 function render(f, v, open){
  var cached = v ? !!v.cached : f.cache==='HIT';
  var cacheKnown = v ? true : f.cache!=='unknown';
  var b = cached ? first(f) : null, x = b && b.ms>f.latencyMs ? Math.max(2, Math.round(b.ms/Math.max(1,f.latencyMs))) : 0;
  var box=el('details','aigf'); box.setAttribute('data-aigf', f.logId||''); if (open) box.open=true;
  var h=el('summary','aigf-h'); h.appendChild(el('b','','AI GATEWAY · '+f.gateway));
  if (cached) h.appendChild(el('span','aigf-c hit','⚡ cache HIT · '+ms(f.latencyMs)+(x?' · '+x+'× faster':'')));
  else if (cacheKnown) h.appendChild(el('span','aigf-c miss','cache MISS · '+ms(f.latencyMs)));
  else h.appendChild(el('span','aigf-c',ms(f.latencyMs)));
  var prov = v && v.provider && v.provider!=='dynamic' ? v.provider : f.provider;
  h.appendChild(el('span','aigf-c',(PL[prov]||prov||'?')+' · '+sm(v&&v.model||f.model)));
  var cost = v ? (cached ? 0 : (v.cost!=null ? v.cost : f.costUsd)) : (cached ? 0 : f.costUsd);
  h.appendChild(el('span','aigf-c',usd(cost)));
  h.appendChild(el('span','aigf-c '+(v?'ver':''), v ? '✓ verified from gateway log' : (f.verify ? 'reply-time values · verifying…' : 'reply-time values')));
  if (v && v.guardrails && v.guardrails.indexOf('flagged')===0) h.appendChild(el('span','aigf-c bad','Guardrails flagged'));
  h.appendChild(el('span','aigf-more','details'));
  box.appendChild(h);
  var g=el('div','aigf-g'); box.appendChild(g);
  row(g,'Routing',function(d){
   d.appendChild(el('span','', (f.route ? f.route+' · ' : '')+f.rule));
   var served = cached ? 'served from cache (first answered by '+(PL[f.provider]||f.provider)+' '+sm(f.model)+')'
    : 'served by '+(PL[prov]||prov)+' '+sm(v&&v.model||f.model);
   var st = cached ? '' : v ? stepText(v.step) : stepText(f.step);
   if (!cached && f.firstChoice && prov && prov!==f.firstChoice) st = (st?st+' · ':'')+'fallback: first choice was '+(PL[f.firstChoice]||f.firstChoice);
   d.appendChild(el('div','aigf-sub', served+(st?' · '+st:'')));
  });
  row(g,'Caching',function(d){
   if (cached){ var s=el('span','aigf-fast','HIT in '+ms(f.latencyMs)+(x?' · '+x+'× faster than the first answer ('+ms(b.ms)+')':'')); d.appendChild(s);
    d.appendChild(el('div','aigf-sub', (x?'':'(no first-answer timing in this browser to compare) · ')+'answer replayed from the AI Gateway cache; no provider called, no guardrail run, $0'+(v&&v.durationMs!=null?' · gateway time '+ms(v.durationMs):''))); }
   else { d.appendChild(el('span','', (cacheKnown?'MISS':'status pending')+' · '+ms(f.latencyMs)+' end to end · cache TTL 300 s')); d.appendChild(el('div','aigf-sub', f.cacheNote+(f.fingerprint?' · fingerprint …'+f.fingerprint:''))); }
  });
  row(g,'Cost',function(d){
   d.appendChild(el('span','', usd(cost)+(v ? (cached ? ' · cache HIT' : v.cost!=null ? ' · gateway log' : ' · estimate (log had no cost)') : ' · estimate')));
   var basis = cached ? 'cache HIT: the provider was not called, so no tokens or neurons were billed' : f.costBasis;
   if (v && !cached) basis += ' · '+(v.tokensIn||0)+' in / '+(v.tokensOut||0)+' out tokens'+(v.neurons!=null?' · '+Number(v.neurons).toFixed(2)+' neurons':'');
   if (!cached && f.kind==='route') basis += ' · gateway Guardrails add 2 Llama Guard calls (own log entries, Workers AI neurons)';
   d.appendChild(el('div','aigf-sub', basis));
  });
  row(g,'Identity',function(d){
   var ks=Object.keys(f.identity||{}); var t=ks.map(function(k){ return k+'='+f.identity[k]; }).join(' · ');
   d.appendChild(el('span','', t||'none'));
   var ok = v && v.identity && ks.every(function(k){ return String(v.identity[k])===String(f.identity[k]); });
   d.appendChild(el('div','aigf-sub', v ? (ok ? '✓ recorded as custom metadata on this gateway log (filter the dashboard by app / assistant / persona)' : 'gateway log metadata differs: '+JSON.stringify(v.identity||{})) : 'sent as cf-aig-metadata (custom metadata, 5 keys)'));
  });
  row(g,'Security',function(d){
   (f.security||[]).forEach(function(s){
    var label=s[0], val=s[1], tone=s[2];
    if (v && label==='Guardrails'){ if (v.guardrails==='not run'){ val='not run'+(cached?': cache HIT':''); tone='info'; } else if (v.guardrails==='no flags'){ val='Llama Guard on prompt + reply: no flags'; tone='ok'; } else if (v.guardrails){ val=v.guardrails; tone='bad'; } }
    if (v && label==='Gateway DLP'){ if (cached){ val='not applied to a cached replay'; tone='info'; } else if (v.dlp==='none'){ val='request + response scanned (flag + block policies): no match'; tone='ok'; } else if (v.dlp){ val='action '+v.dlp+' (see the log)'; tone='bad'; } }
    var sp=el('span','aigf-s '+tone); sp.appendChild(el('b','',label+' ')); sp.appendChild(el('i','',val)); d.appendChild(sp);
   });
  });
  box.appendChild(el('div','aigf-f', f.logId ? 'cf-aig-log-id '+f.logId : 'no single cf-aig-log-id for this answer'));
  return box;
 }
 async function verify(box, f){
  for (var i=0;i<4;i++){
   await new Promise(function(r){ setTimeout(r, i===0?1800:2500); });
   try { var r=await fetch(f.verify,{credentials:'same-origin'}); if (r.status===400) return; if (!r.ok) continue; var v=await r.json(); if (!v.ok) continue;
    if (!v.cached) remember(f, false);
    var nb=render(f, v, !!box.open); box.replaceWith(nb); return;
   } catch(_){}
  }
 }
 function mount(parent, f){ if (!f || !parent) return null; var box=render(f, null); parent.appendChild(box); if (f.cache==='MISS') remember(f, false); if (f.verify) verify(box, f); return box; }
 return { mount: mount, render: render };
})();
</script>`;
