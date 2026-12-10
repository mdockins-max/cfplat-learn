/**
 * cfplat-restaurant pages: mobile ordering (menu → cart → simulated payment → live tracking).
 * Shared design system from ../store/html. Client scripts obey the template rules: no backticks, no "${", no backslashes.
 * Wording rule: payment is SIMULATED with labelled test methods; there is no card field anywhere.
 */
import { icon, type CfIcon } from '../brand/cf-icons';
import { catColor, corners, e, layout } from '../store/html';
import { AIGF_ASSETS } from '../store/aigfooter';
import { PAYMENT_METHODS, STAGE_LABEL, STAGE_MS, timeline, usd, type Line, type MenuItem } from './core';
import type { Guest, OrderRow } from './db';
import type { PullResult, ReaderView } from './k2';

export const SYNTH_BANNER = 'Synthetic demo restaurant: the menu, orders and payments are simulated test data. No food is cooked and nothing is charged.';

export const REST_HEAD = `<style>
.rs-hero{display:flex;gap:18px;align-items:center;justify-content:space-between;padding:26px 28px;border:1px solid var(--line);border-radius:18px;background:var(--panel);position:relative;overflow:hidden}
.rs-hero h1{font-size:clamp(28px,4vw,42px);line-height:1.05;margin:8px 0}
.rs-hero p{color:var(--mut);max-width:560px}
.rs-cats{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 14px}
.rs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}
.rs-item{display:flex;flex-direction:column;gap:10px;padding:16px}
.rs-item .art{width:100%;aspect-ratio:4/3;border-radius:12px;background:var(--bg2);display:flex;align-items:center;justify-content:center;overflow:hidden}
.rs-item .art svg{width:62%;height:auto}
.rs-item h3{font-size:17px}
.rs-item p{font-size:13px;color:var(--mut);min-height:38px}
.rs-item .foot{display:flex;justify-content:space-between;align-items:center;margin-top:auto}
.rs-price{font-family:'Inter Tight',Inter,sans-serif;font-weight:700;font-size:18px}
.rs-two{display:grid;grid-template-columns:1.3fr 1fr;gap:20px;align-items:start}
.rs-line{display:grid;grid-template-columns:54px 1fr auto;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.rs-line:last-child{border-bottom:0}
.rs-line .th{width:54px;height:54px;border-radius:10px;background:var(--bg2);display:flex;align-items:center;justify-content:center}
.rs-line .th svg{width:44px}
.rs-qty{display:inline-flex;gap:6px;align-items:center;margin-top:6px}
.rs-qty button{width:30px;height:30px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);cursor:pointer;font-weight:700;color:var(--txt)}
.rs-sum .ln{display:flex;justify-content:space-between;font-size:14px;padding:5px 0;color:var(--txt2)}
.rs-sum .ln.tot{font-weight:700;font-size:17px;border-top:1px solid var(--line);margin-top:6px;padding-top:10px;color:var(--txt)}
.rs-pay{display:grid;gap:8px;margin:10px 0}
.rs-pay label{display:flex;gap:10px;align-items:center;padding:12px 14px;border:1px solid var(--line2);border-radius:12px;cursor:pointer;font-weight:600;font-size:14px}
.rs-pay input{width:auto}
.rs-pay label:has(input:checked){border-color:var(--acc);background:var(--acc-soft)}
.rs-trk{display:grid;gap:10px;margin-top:14px}
.rs-st{display:flex;gap:14px;align-items:flex-start;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:var(--panel2);transition:border-color .3s,background .3s}
.rs-st .dot{width:30px;height:30px;border-radius:50%;border:2px solid var(--line2);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex:0 0 auto;color:var(--mut)}
.rs-st.done .dot{background:var(--ok);border-color:var(--ok);color:#fff}
.rs-st.now{border-color:var(--acc);background:var(--acc-soft)}
.rs-st.now .dot{border-color:var(--acc);color:var(--acc-ink);animation:rspulse 1.4s ease-in-out infinite}
@keyframes rspulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--acc) 45%,transparent)}50%{box-shadow:0 0 0 7px transparent}}
.rs-st b{display:block;font-size:15px}
.rs-st span{font-size:12.5px;color:var(--mut)}
.rs-st .t{margin-left:auto;font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--mut);white-space:nowrap}
.rs-eta{font-family:'JetBrains Mono',monospace;font-size:13px;color:var(--acc-ink);margin-top:10px;min-height:18px}
.rs-path{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;margin:10px 0 4px}
.rs-path .n{display:inline-flex;gap:6px;align-items:center;padding:5px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);font-weight:600;color:var(--txt2)}
.rs-path .n svg{color:var(--c)}
.rs-path .a{color:var(--mut)}
.rs-tag{font-size:11.5px;font-weight:700;border-radius:999px;padding:3px 10px;border:1px solid var(--line2);white-space:nowrap}
.rs-tag.delivered{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 35%,transparent);background:var(--ok-soft)}
.rs-tag.preparing,.rs-tag.ready_for_pickup{color:var(--acc-ink);border-color:color-mix(in srgb,var(--acc) 35%,transparent);background:var(--acc-soft)}
.rs-tag.placed,.rs-tag.paid{color:var(--info);border-color:color-mix(in srgb,var(--info) 35%,transparent)}
@media (max-width:900px){.rs-two{grid-template-columns:1fr}.rs-hero{flex-direction:column;align-items:flex-start}}
</style>`;

export interface RestView {
	title: string;
	identityEmail: string;
	guest: Guest | null;
	cartCount: number;
	isEmployee: boolean;
	active?: string;
}

const BAG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>';

export function restPage(v: RestView, body: string): string {
	const links: Array<[string, string, boolean]> = [
		['/', 'Menu', true],
		['/orders', 'My orders', true],
		['/concierge', 'Concierge', true],
		['/kitchen', 'Kitchen', v.isEmployee],
		['/stream', 'Stream', v.isEmployee],
	];
	const nav = `<nav>${links
		.filter((l) => l[2])
		.map(([h, l]) => `<a href="${h}" class="${v.active === h ? 'on' : ''}">${e(l)}</a>`)
		.join('')}</nav>`;
	const right = `${v.guest ? `<span class="kv" style="white-space:nowrap">${e(v.guest.display_name)}</span>` : ''}<a class="iconbtn" href="/cart" aria-label="Cart">${BAG}<span>Cart</span>${v.cartCount ? `<span class="count">${v.cartCount}</span>` : ''}</a>`;
	return layout({ title: v.title, section: 'Restaurant', identityEmail: v.identityEmail, nav, right, extraHead: REST_HEAD }, `<div class="synth">🧪&nbsp;${e(SYNTH_BANNER)}</div>${body}`);
}

const CATS: Array<[string, string]> = [
	['all', 'All'],
	['mains', 'Mains'],
	['sides', 'Sides'],
	['sweets', 'Sweets'],
	['drinks', 'Drinks'],
];

const node = (ic: CfIcon, cat: string, label: string): string => `<span class="n" style="--c:${catColor(cat)}">${icon(ic, 14)}${e(label)}</span>`;
const arrow = '<span class="a">→</span>';

/** The Cloudflare path an order takes, shown on the menu and tracking pages (matches the Journey board). */
export function orderPath(): string {
	return `<div class="rs-path">${[
		node('access', 'sase', 'Access'),
		node('workers', 'compute', 'Workers'),
		node('kv', 'storage', 'KV menu'),
		node('r2', 'storage', 'R2 art'),
		node('d1', 'storage', 'D1 order'),
		node('turnstile', 'security', 'Turnstile'),
		node('queues', 'storage', 'Queues'),
		node('workflows', 'compute', 'Workflows'),
		node('logs', 'storage', 'K2 events'),
	].join(arrow)}</div>`;
}

export function menuPage(items: Array<MenuItem & { svg: string }>, cat: string, notice?: string | null): string {
	const shown = cat === 'all' ? items : items.filter((i) => i.cat === cat);
	return `${notice ? `<div class="notice">${e(notice)}</div>` : ''}
<section class="rs-hero">${corners()}<div><span class="eyebrow">Mobile ordering · Pickup &amp; delivery</span><h1>Order ahead. Track it live.</h1>
<p>Add dishes to your cart, pay with a test method and watch your order go from the kitchen to your door. Every step runs on Cloudflare and lights up on the Journey board.</p>${orderPath()}</div>
<a class="btn" href="/cart">${BAG} View cart</a></section>
<div class="rs-cats">${CATS.map(([k, l]) => `<a class="pill ${cat === k ? 'acc' : ''}" href="/?cat=${k}">${e(l)}</a>`).join('')}</div>
<div class="rs-grid">${shown
		.map(
			(i) => `<div class="card rs-item">${corners()}<div class="art">${i.svg}</div><h3>${e(i.name)}</h3><p>${e(i.description)}</p>
<div class="foot"><span class="rs-price">${usd(i.price_cents)}</span><form method="post" action="/cart/add"><input type="hidden" name="item_id" value="${e(i.id)}"><button class="btn small">Add</button></form></div></div>`,
		)
		.join('')}</div>`;
}

export interface CartView {
	lines: Array<Line & { svg: string }>;
	t: { subtotal: number; tax: number; fee: number; total: number };
	pickupName: string;
	sitekey: string | null;
	turnstileOn: boolean;
	error?: string | null;
}

export function cartPage(v: CartView): string {
	if (!v.lines.length) {
		return `<h1 class="page">Your cart</h1><div class="card" style="padding:56px;text-align:center"><h3 style="font-size:22px">Your cart is empty</h3>
<p class="kv" style="margin-top:6px">Pick something from the menu.</p><p style="margin-top:20px"><a class="btn" href="/">Browse the menu</a></p></div>`;
	}
	const rows = v.lines
		.map(
			(l) => `<div class="rs-line"><span class="th">${l.svg}</span><div><b>${e(l.name)}</b><div class="kv">${usd(l.price_cents)} each</div>
<form method="post" action="/cart/update" class="rs-qty"><input type="hidden" name="item_id" value="${e(l.item_id)}">
<button name="qty" value="${l.qty - 1}" aria-label="One less">−</button><b style="min-width:20px;text-align:center">${l.qty}</b><button name="qty" value="${Math.min(10, l.qty + 1)}" aria-label="One more">+</button>
<button name="qty" value="0" class="btn small ghost" style="width:auto;height:auto;color:var(--bad);margin-left:6px">Remove</button></form></div>
<div class="rs-price" style="font-size:15px">${usd(l.price_cents * l.qty)}</div></div>`,
		)
		.join('');
	const pay = Object.entries(PAYMENT_METHODS)
		.map(([k, label], i) => `<label><input type="radio" name="payment" value="${e(k)}"${i === 0 ? ' checked' : ''}> ${e(label)}</label>`)
		.join('');
	return `<h1 class="page">Your cart</h1>
${v.error ? `<div class="warn"><b>Blocked.</b>&nbsp;${e(v.error)}</div>` : ''}
<div class="rs-two"><div class="card" style="padding:8px 20px">${rows}</div>
<form class="card rs-sum" method="post" action="/checkout">
<h3 style="font-size:19px">Checkout</h3>
<div style="margin-top:10px"><div class="ln"><span>Subtotal</span><span>${usd(v.t.subtotal)}</span></div><div class="ln"><span>Tax (8.75%, demo)</span><span>${usd(v.t.tax)}</span></div>
<div class="ln"><span>Service fee (demo)</span><span>${usd(v.t.fee)}</span></div><div class="ln tot"><span>Total</span><span>${usd(v.t.total)}</span></div></div>
<label style="margin-top:14px;display:block">Name for the order <span class="hint">(synthetic only)</span></label>
<input name="pickup_name" value="${e(v.pickupName)}" maxlength="40" required>
<p class="kv" style="margin-top:4px">App-level DLP rejects card numbers, SSNs and confidential markers here.</p>
<label style="margin-top:12px;display:block">Payment <span class="hint">(simulated · nothing is charged)</span></label>
<div class="rs-pay">${pay}</div>
${v.turnstileOn && v.sitekey ? `<div style="margin:12px 0 4px" class="cf-turnstile" data-sitekey="${e(v.sitekey)}" data-theme="auto"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : `<div class="synth">${icon('turnstile', 16)} Turnstile is pending activation (the owner sets the widget secret). Checkout works without it until then.</div>`}
<button class="btn block" style="margin-top:12px;width:100%">Pay ${usd(v.t.total)} (test) and place order</button>
<p class="kv" style="margin-top:10px;text-align:center">Prices are computed on the server. The browser only sends item IDs and quantities.</p>
</form></div>`;
}

const fmtTime = (ms: number | null): string => (ms ? new Date(ms).toISOString().slice(11, 19) + ' UTC' : '');

export function trackPage(o: OrderRow, items: Line[], justPlaced: boolean): string {
	const tl = timeline(o);
	const stages = tl.stages
		.map((s, i) => `<div class="rs-st ${s.state}" data-k="${s.key}"><span class="dot">${s.state === 'done' ? '✓' : i + 1}</span><div><b>${e(s.title)}</b><span>${e(s.sub)}</span></div><span class="t">${e(fmtTime(s.at))}</span></div>`)
		.join('');
	const its = items.map((l) => `<div class="ln"><span>${l.qty} × ${e(l.name)}</span><span>${usd(l.qty * l.price_cents)}</span></div>`).join('');
	return `${justPlaced ? `<div class="notice">✅&nbsp;Order <b>${e(o.order_no)}</b> placed and paid (simulated). It was handed to Queues, which started a Workflow.</div>` : ''}
<div class="rs-two"><div class="card" id="trk" data-id="${e(o.id)}" data-status="${e(o.status)}" data-eta="${tl.etaMs ?? ''}">
<span class="eyebrow">Order ${e(o.order_no)} · for ${e(o.pickup_name)}</span><h1 class="page" style="margin-bottom:4px">${e(STAGE_LABEL[o.status]?.title || o.status)}</h1>
<div class="rs-eta" id="eta"></div>
<div class="rs-trk">${stages}</div>
<p class="kv" style="margin-top:12px">The Workflow sleeps ${STAGE_MS / 1000} s in the kitchen and ${STAGE_MS / 1000} s with the courier (step.sleep). This page polls quietly every 4 s and never animates a full walk on the Journey board; the Workflow's own steps do.</p></div>
<div class="card rs-sum"><h3 style="font-size:18px">Receipt</h3><div style="margin-top:8px">${its}
<div class="ln"><span>Tax</span><span>${usd(o.tax_cents)}</span></div><div class="ln"><span>Service fee</span><span>${usd(o.fee_cents)}</span></div>
<div class="ln tot"><span>Total (simulated)</span><span>${usd(o.total_cents)}</span></div></div>
<p class="kv" style="margin-top:10px">Paid with: ${e(PAYMENT_METHODS[o.payment_method as keyof typeof PAYMENT_METHODS] || 'test method')}</p>
<h4 style="margin-top:16px;font-size:14px">How this order runs on Cloudflare</h4>${orderPath()}
<p style="margin-top:14px"><a class="btn small ghost" href="/orders">All my orders</a> <a class="btn small" href="/">Order again</a></p></div></div>
<script>
(function(){
 var box=document.getElementById('trk'), id=box.getAttribute('data-id'), last=box.getAttribute('data-status');
 var etaEl=document.getElementById('eta'), raw=box.getAttribute('data-eta'), deadline=raw ? Date.now()+Number(raw) : 0;
 var LABEL={placed:'Order placed',paid:'Payment confirmed',preparing:'Being prepared',ready_for_pickup:'Ready for pickup',delivered:'Delivered',cancelled:'Cancelled'};
 function tick(){ if (!deadline){ etaEl.textContent=(last==='delivered')?'Order complete.':''; return; } var s=Math.max(0, Math.round((deadline-Date.now())/1000)); etaEl.textContent=s>0 ? ('Next update in about '+s+' s') : 'Any moment now...'; }
 function paint(d){
  (d.stages||[]).forEach(function(s, i){ var el=box.querySelector('[data-k="'+s.key+'"]'); if (!el) return; el.className='rs-st '+s.state; el.querySelector('.dot').textContent=s.state==='done' ? '✓' : String(i+1); if (s.at) el.querySelector('.t').textContent=new Date(s.at).toISOString().slice(11,19)+' UTC'; });
  var h=box.querySelector('h1'); if (h && LABEL[d.status]) h.textContent=LABEL[d.status];
 }
 async function poll(){
  try { var r=await fetch('/api/orders/'+encodeURIComponent(id), {cache:'no-store', credentials:'same-origin'}); if (!r.ok) return; var d=await r.json();
   last=d.status; deadline=(d.etaMs!=null) ? Date.now()+d.etaMs : 0; paint(d); } catch (x) {}
 }
 setInterval(tick, 1000); tick();
 var iv=setInterval(function(){ if (last==='delivered' || last==='cancelled'){ clearInterval(iv); tick(); return; } poll(); }, 4000);
})();
</script>`;
}

const tag = (s: string): string => `<span class="rs-tag ${e(s)}">${e(STAGE_LABEL[s]?.title || s)}</span>`;

export function ordersPage(rows: OrderRow[]): string {
	if (!rows.length) {
		return `<h1 class="page">My orders</h1><div class="card" style="padding:48px;text-align:center"><p class="kv">No orders yet in this browser session.</p><p style="margin-top:16px"><a class="btn" href="/">Browse the menu</a></p></div>`;
	}
	return `<h1 class="page">My orders</h1><div class="card" style="padding:6px 18px"><table><thead><tr><th>Order</th><th>Placed (UTC)</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>
${rows.map((o) => `<tr><td class="mono">${e(o.order_no)}</td><td class="mono">${e(o.created_at)}</td><td>${usd(o.total_cents)}</td><td>${tag(o.status)}</td><td><a class="link" href="/orders/${e(o.id)}">Track →</a></td></tr>`).join('')}
</tbody></table></div>`;
}

export function kitchenPage(rows: OrderRow[]): string {
	return `<h1 class="page">Kitchen board <span class="kv" style="font-size:15px;font-weight:400">· employees only · last 6 h</span></h1>
<p class="kv">Read-only view of the Workflow's progress. The Worker re-checks the employee identity server-side, even behind Access. Stages advance only inside the Workflow.</p>
<div class="card" style="padding:6px 18px;margin-top:12px"><table><thead><tr><th>Order</th><th>Name</th><th>Placed (UTC)</th><th>Total</th><th>Status</th></tr></thead><tbody>
${rows.map((o) => `<tr><td class="mono">${e(o.order_no)}</td><td>${e(o.pickup_name)}</td><td class="mono">${e(o.created_at)}</td><td>${usd(o.total_cents)}</td><td>${tag(o.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="kv">No orders in the last 6 hours.</td></tr>'}
</tbody></table></div>`;
}

/* ---------------- concierge (Agents SDK) ---------------- */
export function conciergePage(v: { hasGuest: boolean; enabled: boolean }): string {
	const head = `<h1 class="page">Concierge <span class="kv" style="font-size:15px;font-weight:400">· an Agents SDK agent, one per guest</span></h1>
<p class="kv">Ask about the menu or your orders, or let it watch your latest order and tell you when it moves. It runs as a Durable Object
with its own SQLite state, talks to this page over a hibernating WebSocket, and schedules its own re-checks. Read-only: it cannot place,
change or cancel orders. Questions pass the app DLP check, then AI Gateway (route AI_GW_Demo, Workers AI). 8 questions per 10 minutes.</p>`;
	if (!v.enabled) {
		return `${head}<div class="warn" style="margin-top:12px">The concierge agent is not deployed on this version.</div>`;
	}
	if (!v.hasGuest) {
		return `${head}<form class="card" method="post" action="/concierge/start" style="margin-top:14px;padding:28px;text-align:center">
<p class="kv">The concierge is tied to your guest session (a hashed cookie). Start one to chat.</p>
<button class="btn" style="margin-top:12px">Start my concierge</button></form>`;
	}
	return `${head}
<div class="rs-two" style="margin-top:14px"><div class="card" style="padding:16px 18px">
<div id="cc-log" style="min-height:260px;max-height:420px;overflow:auto;display:grid;gap:8px;align-content:start" aria-live="polite"></div>
<form id="cc-form" style="display:flex;gap:8px;margin-top:12px"><input id="cc-q" maxlength="300" placeholder="e.g. What is vegetarian? Where is my order?" autocomplete="off" style="flex:1">
<button class="btn" id="cc-send">Ask</button></form>
<p class="kv" id="cc-state" style="margin-top:8px">Connecting...</p></div>
<div class="card rs-sum"><h3 style="font-size:18px">Watch my order</h3>
<p class="kv" style="margin-top:6px">The agent checks D1 every 15 s with <span class="mono">this.schedule()</span> (a Durable Object alarm) and pushes each change here, even while it hibernates in between.</p>
<button class="btn ghost" id="cc-watch" style="margin-top:10px">Watch my latest order</button>
<div id="cc-watching" class="rs-eta"></div>
<h4 style="margin-top:16px;font-size:14px">How it runs</h4>
<div class="rs-path">${[node('access', 'sase', 'Access'), node('workers', 'compute', 'Worker picks instance'), node('agents', 'compute', 'Agent (DO)'), node('dlp', 'sase', 'App DLP'), node('aigateway', 'ai', 'AI Gateway'), node('workersai', 'ai', 'Workers AI')].join(arrow)}</div>
</div></div>
${AIGF_ASSETS}
<script>
(function(){
 var log=document.getElementById('cc-log'), st=document.getElementById('cc-state'), form=document.getElementById('cc-form'), q=document.getElementById('cc-q');
 var watchBtn=document.getElementById('cc-watch'), watching=document.getElementById('cc-watching'), ws=null, tries=0, thinking=null;
 function line(who, text, tone){ var d=document.createElement('div'); d.style.padding='9px 12px'; d.style.borderRadius='12px'; d.style.fontSize='14px';
  d.style.background=who==='you' ? 'var(--acc-soft)' : (tone==='bad' ? 'var(--bad-soft, var(--panel2))' : 'var(--panel2)'); d.style.justifySelf=who==='you' ? 'end' : 'start'; d.style.maxWidth='88%';
  var b=document.createElement('b'); b.textContent=who==='you' ? 'You' : 'Concierge'; b.style.display='block'; b.style.fontSize='11px'; b.style.color='var(--mut)';
  var t=document.createElement('span'); t.textContent=text; d.appendChild(b); d.appendChild(t); log.appendChild(d); log.scrollTop=log.scrollHeight; return d; }
 function connect(){
  var proto=location.protocol==='https:' ? 'wss://' : 'ws://';
  ws=new WebSocket(proto+location.host+'/agent/concierge');
  ws.onopen=function(){ tries=0; st.textContent='Connected to your agent (WebSocket).'; };
  ws.onclose=function(){ st.textContent='Disconnected. Reconnecting...'; if (tries<5){ tries++; setTimeout(connect, 1500*tries); } else { st.textContent='Disconnected. Reload the page to retry.'; } };
  ws.onmessage=function(ev){ var m; try { m=JSON.parse(ev.data); } catch (x) { return; }
   if (thinking && (m.type==='reply' || m.type==='error')){ thinking.remove(); thinking=null; }
   if (m.type==='hello'){ if (m.watching) watching.textContent='Watching '+m.watching.order_no+' ('+m.watching.status+')'; if (!log.children.length) line('agent', 'Hi! Ask me about the menu or your orders.'); }
   else if (m.type==='thinking'){ thinking=line('agent', 'Thinking...'); }
   else if (m.type==='reply'){ var rl=line('agent', String(m.text||'')); if (m.meta && m.meta.aig && window.AIGF) AIGF.mount(rl, m.meta.aig); if (m.meta) st.textContent='Answered by '+m.meta.model+' via AI Gateway ('+m.meta.latencyMs+' ms).'; }
   else if (m.type==='error'){ line('agent', String(m.text||'error'), 'bad'); }
   else if (m.type==='status'){ watching.textContent=(m.watching ? 'Watching ' : 'Finished watching ')+m.order_no+': '+m.label; line('agent', 'Order '+m.order_no+' is now: '+m.label+'.'); }
  };
 }
 form.addEventListener('submit', function(e){ e.preventDefault(); var t=q.value.trim(); if (!t || !ws || ws.readyState!==1) return; line('you', t); ws.send(JSON.stringify({type:'ask', text:t})); q.value=''; });
 watchBtn.addEventListener('click', function(){ if (ws && ws.readyState===1) ws.send(JSON.stringify({type:'watch'})); });
 connect();
})();
</script>`;
}

/* ---------------- K2 stream readers (employees only) ---------------- */
const ago = (ms: number | null): string => (ms ? new Date(ms).toISOString().slice(11, 19) + ' UTC' : 'never');

export function streamPage(v: ReaderView, s: { producing: boolean; consuming: boolean; pulled: PullResult | null }): string {
	const pulled = s.pulled
		? `<div class="notice">Pulled once: ${s.pulled.readers.map((r) => `${e(r.subscriber)} ${r.error ? `error (${e(r.error)})` : `${r.records} records, ${r.saved} new`}`).join(' · ') || 'not configured'}</div>`
		: '';
	const status = `<div class="synth">${icon('logs', 16)} Producer: ${s.producing ? 'ON (Workers binding ORDER_EVENTS)' : 'off'} · Consumers: ${s.consuming ? 'ON (HTTP subscriptions, cron every minute)' : 'awaiting token (owner sets CFPLAT_K2_TOKEN with K2 Consume)'}</div>`;
	const kitchen = v.kitchen.map((k) => `<tr><td class="mono">${e(k.order_no)}</td><td>${e(k.event_type)}</td><td class="mono">${e(ago(k.consumed_ms))}</td></tr>`).join('') || '<tr><td colspan="3" class="kv">No open tickets read yet.</td></tr>';
	const analytics = v.analytics.map((a) => `<div class="ln"><span>${e(a.event_type)}</span><span>${Number(a.n)}</span></div>`).join('') || '<p class="kv">No events read yet.</p>';
	return `<h1 class="page">Order event stream <span class="kv" style="font-size:15px;font-weight:400">· K2 · employees only</span></h1>
<p class="kv">Every lifecycle change (placed, paid, preparing, ready, delivered) is appended once to the K2 stream <span class="mono">cfplat_restaurant_events</span>.
Three subscriptions read the SAME log independently, each at its own position, and can replay within 24 h of retention. A queue hands each
message to one consumer; a stream lets every reader see every record. Records carry only the event type, order number, total and time.</p>
${status}${pulled}
<form method="post" action="/stream/pull" style="margin:10px 0"><button class="btn small">Pull now (all subscriptions)</button></form>
<div class="rs-two"><div class="card" style="padding:6px 18px"><h3 style="font-size:16px;margin:12px 0 4px">kitchen-display · open tickets <span class="kv">(last read ${e(ago(v.last['kitchen-display']))})</span></h3>
<table><thead><tr><th>Order</th><th>Latest event</th><th>Read at</th></tr></thead><tbody>${kitchen}</tbody></table></div>
<div class="card rs-sum"><h3 style="font-size:16px">loyalty <span class="kv">(last read ${e(ago(v.last.loyalty))})</span></h3>
<div class="ln"><span>Delivered orders</span><span>${v.loyalty.orders}</span></div><div class="ln"><span>Points issued (1 per $)</span><span>${v.loyalty.points}</span></div>
<h3 style="font-size:16px;margin-top:16px">analytics <span class="kv">(last read ${e(ago(v.last.analytics))})</span></h3>${analytics}</div></div>`;
}
