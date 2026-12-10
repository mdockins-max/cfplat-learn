/**
 * cfplat-bank pages. Shared design system from ../store/html (layout, tokens, cards, tables).
 * Client scripts here obey the template rules: no backticks, no "${", no backslashes.
 * Wording rule: the bank never claims to hold or move money. Every page carries the synthetic-data banner.
 */
import { icon, type CfIcon } from '../brand/cf-icons';
import { catColor, corners, e, layout } from '../store/html';
import { AIGF_ASSETS } from '../store/aigfooter';
import { LIMITS, REASON_LABEL, maskedNumber, usd } from './rules';
import type { AccountRow, BankCustomer, LedgerState, PayeeRow, TransferRow, TxnRow } from './types';
import type { AuditRow, ChainVerdict } from './audit';
import type { CoreStatement, Reconciliation } from './core';

export const SYNTH_BANNER =
	'Synthetic demo bank: every balance, transfer and check here is simulated test data. Nothing here is money, nothing is insured, and nothing leaves this demo.';

export const BANK_HEAD = `<style>
.bk-acc{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:18px}
.bk-acc .card{padding:22px 24px}
.bk-acc .bal{font-family:'Inter Tight',Inter,sans-serif;font-size:32px;font-weight:700;letter-spacing:-.02em;margin-top:8px}
.bk-acc .sub{display:flex;justify-content:space-between;font-size:13px;color:var(--mut);margin-top:6px}
.bk-two{display:grid;grid-template-columns:1.4fr 1fr;gap:22px;align-items:start}
.bk-amt{font-family:'JetBrains Mono',monospace;font-weight:600;text-align:right;white-space:nowrap}
.bk-amt.in{color:var(--ok)}
.bk-st{font-size:11.5px;font-weight:700;border-radius:999px;padding:3px 10px;border:1px solid var(--line2);white-space:nowrap}
.bk-st.settled,.bk-st.posted,.bk-st.ok{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 35%,transparent);background:var(--ok-soft)}
.bk-st.pending,.bk-st.approved,.bk-st.queued{color:var(--info);border-color:color-mix(in srgb,var(--info) 35%,transparent)}
.bk-st.review,.bk-st.not_connected{color:#c27c0e;border-color:#c27c0e55;background:#c27c0e12}
.bk-st.declined,.bk-st.failed,.bk-st.bad{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,transparent);background:var(--bad-soft)}
.bk-steps{display:grid;gap:10px;margin-top:14px}
.bk-step{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}
.bk-step .dot{width:26px;height:26px;border-radius:50%;border:2px solid var(--line2);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex:0 0 auto;color:var(--mut)}
.bk-step.done .dot{background:var(--ok);border-color:var(--ok);color:#fff}
.bk-step.now .dot{border-color:var(--acc);color:var(--acc-ink)}
.bk-step.bad .dot{background:var(--bad);border-color:var(--bad);color:#fff}
.bk-step b{display:block;font-size:14px}
.bk-step span{font-size:12.5px;color:var(--mut)}
.bk-path{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;margin:10px 0 4px}
.bk-path .n{display:inline-flex;gap:6px;align-items:center;padding:5px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);font-weight:600;color:var(--txt2)}
.bk-path .n svg{color:var(--c)}
.bk-path .a{color:var(--mut)}
.bk-check{width:100%;max-width:760px;border:1px solid var(--line2);border-radius:12px;background:#fff;display:block}
.bk-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:13px}
.bk-kv dt{color:var(--mut)}
.bk-kv dd{margin:0;font-family:'JetBrains Mono',monospace;font-size:12.5px;word-break:break-all}
.bk-hash{font-family:'JetBrains Mono',monospace;font-size:11.5px;color:var(--mut)}
@media (max-width:980px){.bk-two{grid-template-columns:1fr}}
</style>`;

export interface BankView {
	title: string;
	identityEmail: string;
	customer: BankCustomer | null;
	isEmployee: boolean;
	active?: string;
	crumbs?: Array<{ label: string; href?: string }>;
}

const NAV: Array<{ href: string; label: string; auth?: boolean; emp?: boolean }> = [
	{ href: '/', label: 'Accounts' },
	{ href: '/transfer', label: 'Transfer', auth: true },
	{ href: '/payees', label: 'Payees', auth: true },
	{ href: '/deposit', label: 'Deposit', auth: true },
	{ href: '/statements', label: 'Statements', auth: true },
	{ href: '/assistant', label: 'Assistant', auth: true },
	{ href: '/admin', label: 'Admin', emp: true },
];

export function bankPage(v: BankView, body: string): string {
	const nav = `<nav>${NAV.filter((n) => (!n.auth || v.customer) && (!n.emp || v.isEmployee))
		.map((n) => `<a href="${n.href}" class="${v.active === n.href ? 'on' : ''}">${e(n.label)}</a>`)
		.join('')}</nav>`;
	const right = v.customer
		? `<span class="kv" style="white-space:nowrap">${e(v.customer.display_name.replace(/\s*\(synthetic\)\s*/i, ''))}</span><a class="iconbtn" href="/logout">Sign out</a>`
		: `<a class="iconbtn" href="/login">Sign in</a><a class="btn small" href="/register">Open an account</a>`;
	return layout(
		{ title: v.title, section: 'Bank', identityEmail: v.identityEmail, crumbs: v.crumbs, nav, right, extraHead: BANK_HEAD },
		`<div class="synth">🧪&nbsp;${e(SYNTH_BANNER)}</div>${body}`,
	);
}

const st = (s: string): string => `<span class="bk-st ${e(s)}">${e(s.replace('_', ' '))}</span>`;
const amt = (c: number): string => `<span class="bk-amt ${c > 0 ? 'in' : ''}">${c > 0 ? '+' : ''}${e(usd(c))}</span>`;
const reasonList = (json: string): string => {
	let r: string[] = [];
	try {
		r = JSON.parse(json || '[]');
	} catch {
		r = [];
	}
	return r.length ? r.map((x) => e(REASON_LABEL[x] || x)).join(' · ') : 'none';
};

const tile = (ic: CfIcon, cat: string, t: string, d: string): string =>
	`<div class="ptile" style="--c:${catColor(cat)}">${corners()}<span class="ic">${icon(ic, 22)}</span><span><b>${e(t)}</b><span>${e(d)}</span></span></div>`;

export function landingPage(): string {
	return `<section class="hero dots" style="grid-template-columns:1fr">
<div><span class="eyebrow">Cloudflare Platform Demo · Bank</span>
<h1>A bank-shaped app, <em>built on one platform.</em></h1>
<p class="lead">Open a synthetic account, move simulated balances, deposit a drawn check, and watch fraud review, settlement and a private core ledger run on Cloudflare. Every request is on the live Request Journey board.</p>
<div class="ctas"><a class="btn" href="/register">Open a synthetic account</a><a class="btn ghost" href="/login">Sign in</a><a class="btn ghost" href="https://journey.md2labs.com" target="_blank" rel="noopener">Watch the Journey ↗</a></div></div></section>
<div class="section"><div class="section-head"><div><span class="eyebrow">What runs here</span><h2>Every control is real; every balance is synthetic.</h2></div></div>
<div class="ptiles">
${tile('access', 'sase', 'Access + inner sign-in', 'Corporate Access JWT checked in the Worker, then a separate synthetic customer login')}
${tile('d1', 'storage', 'D1 ledger', 'Atomic batches, CHECK constraints: no overdraft can commit')}
${tile('workflows', 'compute', 'Workflows settlement', 'Durable steps, plus a human fraud review that waits for an employee')}
${tile('images', 'media', 'Images', 'Check images normalised and thumbnailed by the Images binding, stored in R2')}
${tile('hyperdrive', 'storage', 'Hyperdrive core ledger', 'Private Postgres in a Container, reached via Workers VPC and Tunnel')}
${tile('aigateway', 'ai', 'AI assistant', 'Read-only, grounded on your own synthetic data, through AI Gateway')}
${tile('turnstile', 'security', 'Turnstile', 'Human check on transfers when configured')}
${tile('logs', 'network', 'Tamper-evident audit', 'Every change audited in the same transaction, SHA-256 hash chain')}
</div></div>`;
}

export function bankAuthPage(mode: 'login' | 'register', synth?: { name: string; email: string; password: string }, error?: string | null): string {
	const side = `<div class="authside"><div><span class="eyebrow" style="color:#ffb38f">Two identity layers</span><h2>${mode === 'login' ? 'Welcome back.' : 'Open a synthetic account.'}</h2>
<p>Cloudflare Access already verified your corporate identity. This second sign-in is the bank's own customer identity: synthetic, with hashed sessions and a lockout after ${LIMITS.maxFailedLogins} failed attempts.</p></div>
<div class="layers"><div class="layer" style="--c:#2dd4bf">${icon('access', 22)}<span><b>Outer: Cloudflare Access</b>JWT verified in the Worker on every request</span></div>
<div class="layer" style="--c:#ff9a3d">${icon('d1', 22)}<span><b>Inner: synthetic customer</b>PBKDF2 password hash · SHA-256 session hash in D1</span></div>
<div class="layer" style="--c:#ff5b66">${icon('waf', 22)}<span><b>Edge: leaked-credential detection</b>Configured on the zone; it checks login pairs against known breaches</span></div></div></div>`;
	const err = error ? `<div class="warn">${e(error)}</div>` : '';
	if (mode === 'login') {
		return `<div class="authwrap">${side}<div class="authform"><h1>Sign in</h1><p class="kv" style="margin-top:4px">Use your synthetic bank login.</p>${err}
<form method="post" action="/login"><label>Email</label><input name="email" type="email" autocomplete="off" required placeholder="you@example-synth.test">
<label>Password</label><input name="password" type="password" autocomplete="off" required>
<button class="btn block" style="margin-top:22px">Sign in</button></form>
<p class="kv" style="margin-top:18px;text-align:center">New here? <a class="link" href="/register">Open a synthetic account</a></p></div></div>`;
	}
	return `<div class="authwrap">${side}<div class="authform"><h1>Open an account</h1><p class="kv" style="margin-top:4px">You get a checking and a savings account with simulated opening balances. Do not enter real personal details.</p>${err}
<form method="post" action="/register">
${synth ? `<button type="button" class="btn ghost block" style="margin-top:18px" id="gen" data-s='${e(JSON.stringify(synth))}'>✨ Generate a synthetic identity</button>` : ''}
<label>Display name</label><input name="display_name" id="dn" required placeholder="Riley Chen (synthetic)">
<label>Email</label><input name="email" id="em" type="email" required placeholder="riley.chen@example-synth.test">
<label>Password <span class="hint">· min 10 characters</span></label><input name="password" id="pw" type="password" autocomplete="new-password" required minlength="10">
<button class="btn block" style="margin-top:22px">Open account</button></form>
<p class="kv" style="margin-top:18px;text-align:center">Already have one? <a class="link" href="/login">Sign in</a></p></div></div>
<script>(function(){var g=document.getElementById('gen');if(!g)return;g.onclick=function(){var s=JSON.parse(g.getAttribute('data-s'));document.getElementById('dn').value=s.name;document.getElementById('em').value=s.email;document.getElementById('pw').value=s.password;};})();</script>`;
}

export function accountCards(accts: AccountRow[]): string {
	return `<div class="bk-acc">${accts
		.map(
			(a) => `<a class="card lift hover-corners" href="/accounts/${e(a.id)}">${corners()}<div class="row" style="justify-content:space-between"><span class="pill cat" style="--c:${a.kind === 'checking' ? 'var(--c-compute)' : 'var(--c-storage)'}">${e(a.kind)}</span><span class="kv mono">${e(maskedNumber(a.number_tail))}</span></div>
<h3 style="margin-top:12px;font-size:17px">${e(a.nickname)}</h3><div class="bal">${e(usd(a.available_cents))}</div>
<div class="sub"><span>Available</span><span>Ledger ${e(usd(a.ledger_cents))}</span></div></a>`,
		)
		.join('')}</div>`;
}

export function txnTable(rows: Array<TxnRow & { nickname?: string }>, showAccount = true): string {
	if (!rows.length) {
		return '<p class="kv">No activity yet.</p>';
	}
	return `<table><thead><tr><th>Date</th>${showAccount ? '<th>Account</th>' : ''}<th>Description</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows
		.map((t) => `<tr><td class="kv mono">${e(t.posted_at.slice(0, 16).replace('T', ' '))}</td>${showAccount ? `<td>${e(t.nickname || '')}</td>` : ''}<td>${e(t.description)}</td><td>${amt(t.amount_cents)}</td></tr>`)
		.join('')}</tbody></table>`;
}

export function inflightTable(rows: TransferRow[]): string {
	if (!rows.length) {
		return '<p class="kv">No transfers yet.</p>';
	}
	return `<table><thead><tr><th>Created</th><th>Type</th><th style="text-align:right">Amount</th><th>Status</th><th>Core</th><th></th></tr></thead><tbody>${rows
		.map(
			(t) => `<tr><td class="kv mono">${e(t.created_at.slice(0, 16).replace('T', ' '))}</td><td>${e(t.kind)}</td><td class="bk-amt">${e(usd(t.amount_cents))}</td><td>${st(t.status)}</td><td>${st(t.core_status)}</td><td><a class="link" href="/transfers/${e(t.id)}">Details</a></td></tr>`,
		)
		.join('')}</tbody></table>`;
}

export function dashboardPage(c: BankCustomer, accts: AccountRow[], recent: Array<TxnRow & { nickname: string }>, tx: TransferRow[], notice?: string): string {
	return `${notice ? `<div class="notice">${e(notice)}</div>` : ''}<h1 class="page">Hello, ${e(c.display_name.replace(/\s*\(synthetic\)\s*/i, '').split(' ')[0])}</h1>
${accountCards(accts)}
<div class="row" style="margin:20px 0 8px"><a class="btn" href="/transfer">Transfer</a><a class="btn ghost" href="/deposit">Deposit a check</a><a class="btn ghost" href="/statements">Core statement</a><a class="btn ghost" href="/assistant">Ask the assistant</a></div>
<div class="bk-two" style="margin-top:22px"><div class="card"><h3>Recent activity</h3><p class="kv">From D1, the bank's system of record.</p>${txnTable(recent)}</div>
<div class="card"><h3>Transfers &amp; deposits</h3><p class="kv">Each one runs as a Workflow instance.</p>${inflightTable(tx.slice(0, 8))}</div></div>`;
}

export function accountPage(a: AccountRow, rows: TxnRow[]): string {
	return `<h1 class="page">${e(a.nickname)} <span class="kv mono" style="font-size:15px">${e(maskedNumber(a.number_tail))}</span></h1>${accountCards([a])}
<div class="card" style="margin-top:22px"><h3>Activity</h3>${txnTable(rows, false)}</div>`;
}

export interface TransferFormView {
	accounts: AccountRow[];
	payees: PayeeRow[];
	idem: string;
	sitekey: string | null;
	turnstileOn: boolean;
	error?: string | null;
	values?: { from?: string; to?: string; amount?: string; memo?: string };
}

export function transferPage(v: TransferFormView): string {
	const val = v.values || {};
	const opt = (id: string, label: string, sel?: string) => `<option value="${e(id)}"${sel === id ? ' selected' : ''}>${e(label)}</option>`;
	return `<h1 class="page">Transfer</h1>${v.error ? `<div class="warn">${e(v.error)}</div>` : ''}
<div class="bk-two"><form class="card" method="post" action="/transfer">
<input type="hidden" name="idem" value="${e(v.idem)}">
<label>From</label><select name="from" required>${v.accounts.map((a) => opt(a.id, `${a.nickname} · available ${usd(a.available_cents)}`, val.from)).join('')}</select>
<label>To</label><select name="to" required><optgroup label="Your accounts">${v.accounts.map((a) => opt('acct:' + a.id, a.nickname, val.to)).join('')}</optgroup>
<optgroup label="Payees (synthetic)">${v.payees.map((p) => opt('payee:' + p.id, `${p.name} ••${p.ref_tail}`, val.to)).join('')}</optgroup></select>
<label>Amount <span class="hint">· USD, simulated</span></label><input name="amount" inputmode="decimal" required placeholder="125.00" value="${e(val.amount || '')}">
<label>Memo <span class="hint">· optional, synthetic text only</span></label><input name="memo" maxlength="80" placeholder="Rent share" value="${e(val.memo || '')}">
${v.sitekey && v.turnstileOn ? `<div class="cf-turnstile" data-sitekey="${e(v.sitekey)}" style="margin-top:16px"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ''}
<button class="btn block" style="margin-top:22px">Review &amp; send</button>
<p class="kv" style="margin-top:10px">Resubmitting this form cannot create a second transfer (idempotency key).</p></form>
<div class="card"><h3>What happens next</h3><div class="bk-steps">
<div class="bk-step"><span class="dot">1</span><div><b>Authorize (Worker)</b><span>Ownership, balance, ${e(usd(LIMITS.maxTransferCents))} max, ${e(usd(LIMITS.dailyOutCents))}/day, ${LIMITS.velocityMax} per ${LIMITS.velocityWindowMin} min, memo guard</span></div></div>
<div class="bk-step"><span class="dot">2</span><div><b>Hold (D1 batch)</b><span>Transfer row + hold + audit row commit together, or not at all</span></div></div>
<div class="bk-step"><span class="dot">3</span><div><b>Fraud screen (rules)</b><span>Amount ≥ $2,500, new payee, velocity, low bot score. Score ≥ ${LIMITS.reviewScore} waits for a human reviewer (${e(LIMITS.reviewTimeout)} max).</span></div></div>
<div class="bk-step"><span class="dot">4</span><div><b>Settle (Workflow)</b><span>Durable, retried, idempotent</span></div></div>
<div class="bk-step"><span class="dot">5</span><div><b>Post to core (Hyperdrive)</b><span>Private Postgres via Workers VPC + Tunnel</span></div></div></div>
<p class="kv" style="margin-top:12px">The fraud screen is a small explainable rules engine for the demo. It will flag some good transfers and miss some bad ones.</p></div></div>`;
}

const STEP_ORDER = ['created', 'screened', 'review', 'settled', 'core'];

export function transferStatusPage(t: TransferRow, extra: { thumbUrl?: string | null }): string {
	return `<h1 class="page">${t.kind === 'deposit' ? 'Check deposit' : 'Transfer'} <span class="bk-amt" style="font-size:28px">${e(usd(t.amount_cents))}</span></h1>
<div class="bk-two"><div class="card"><h3>Status <span id="stt">${st(t.status)}</span></h3><div class="bk-steps" id="steps">
${STEP_ORDER.map((s) => `<div class="bk-step" data-s="${s}"><span class="dot">·</span><div><b></b><span></span></div></div>`).join('')}</div>
<p class="kv" style="margin-top:12px">This page polls <code>/api/transfers/${e(t.id)}</code>. Open the Journey board to watch each Workflow step land.</p></div>
<div class="card"><h3>Details</h3><dl class="bk-kv" style="margin-top:10px"><dt>ID</dt><dd>${e(t.id)}</dd><dt>Risk score</dt><dd>${t.risk_score} / 100</dd><dt>Signals</dt><dd>${reasonList(t.risk_reasons)}</dd>
<dt>Memo</dt><dd>${e(t.memo || '—')}</dd><dt>Created</dt><dd>${e(t.created_at)}</dd><dt>Workflow</dt><dd>cfplat-bank-settlement · bank-${e(t.id)}</dd></dl>
${extra.thumbUrl ? `<p style="margin-top:14px"><img src="${e(extra.thumbUrl)}" alt="Synthetic check thumbnail (Images)" style="max-width:100%;border-radius:10px;border:1px solid var(--line)"></p><p class="kv">Thumbnail made by the Images binding, stored in R2.</p>` : ''}
</div></div>
<script>(function(){
var id=${JSON.stringify(t.id)};
var L={created:'Created + hold placed',screened:'Fraud screen',review:'Human review',settled:'Settled',core:'Posted to core ledger'};
function paint(d){
 var s=d.status, core=d.core_status, rev=d.decision==='review';
 var state={created:'done',screened:'done',review:rev?(s==='review'?'now':(s==='declined'?'bad':'done')):'skip',settled:s==='settled'?'done':(s==='declined'?'bad':'now'),core:core==='posted'?'done':(s==='settled'?(core==='pending'?'now':(core==='failed'?'bad':'skip')):'')};
 var sub={created:d.created_at.slice(11,19)+' UTC',screened:'score '+d.risk_score+' · '+(rev?'sent to review':'allowed'),review:rev?(s==='review'?'waiting for an employee decision':(s==='declined'?(d.decline_reason||'declined'):'approved')):'not needed',settled:s==='settled'?'balances updated in one D1 batch':(s==='declined'?'hold released':'waiting'),core:core==='posted'?'Hyperdrive → Workers VPC → Tunnel → Postgres':(core==='queued'?'core ledger stopped: queued, re-synced on next start':(core==='not_connected'?'Hyperdrive not connected yet':(core==='failed'?'could not reach the core':'')))};
 var els=document.querySelectorAll('#steps .bk-step');
 for(var i=0;i<els.length;i++){var k=els[i].getAttribute('data-s');var v=state[k];els[i].className='bk-step '+(v==='done'?'done':(v==='now'?'now':(v==='bad'?'bad':'')));els[i].querySelector('.dot').textContent=v==='done'?'✓':(v==='bad'?'✕':String(i+1));els[i].querySelector('b').textContent=L[k];els[i].querySelector('span:last-child').textContent=sub[k]||'';els[i].style.opacity=v==='skip'?'.45':'1';}
 var b=document.getElementById('stt');b.innerHTML='';var p=document.createElement('span');p.className='bk-st '+s;p.textContent=s;b.appendChild(p);
 return (s==='settled'&&core!=='pending')||s==='declined';
}
function tick(){fetch('/api/transfers/'+id,{headers:{accept:'application/json'}}).then(function(r){return r.json();}).then(function(d){if(!paint(d))setTimeout(tick,2000);}).catch(function(){setTimeout(tick,4000);});}
tick();})();</script>`;
}

export function payeesPage(list: PayeeRow[], synth: { name: string; tail: string }, error?: string | null): string {
	return `<h1 class="page">Payees</h1>${error ? `<div class="warn">${e(error)}</div>` : ''}<div class="bk-two"><div class="card"><h3>Your synthetic payees</h3>
${list.length ? `<table><thead><tr><th>Name</th><th>Reference</th><th>Added</th></tr></thead><tbody>${list.map((p) => `<tr><td>${e(p.name)}</td><td class="mono">••${e(p.ref_tail)}</td><td class="kv mono">${e(p.created_at.slice(0, 10))}</td></tr>`).join('')}</tbody></table>` : '<p class="kv">None yet.</p>'}</div>
<form class="card" method="post" action="/payees"><h3>Add a payee</h3><p class="kv">Fictional names only. A payee added in the last 24 h raises the fraud score of transfers to it.</p>
<label>Name</label><input name="name" id="pn" maxlength="40" required placeholder="${e(synth.name)}">
<label>Reference <span class="hint">· 4 digits, synthetic</span></label><input name="tail" id="pt" pattern="[0-9]{4}" maxlength="4" required placeholder="${e(synth.tail)}">
<button type="button" class="btn ghost block" style="margin-top:14px" id="pg" data-n="${e(synth.name)}" data-t="${e(synth.tail)}">✨ Fill synthetic payee</button>
<button class="btn block" style="margin-top:12px">Add payee</button></form></div>
<script>(function(){var g=document.getElementById('pg');g.onclick=function(){document.getElementById('pn').value=g.getAttribute('data-n');document.getElementById('pt').value=g.getAttribute('data-t');};})();</script>`;
}

export function depositPage(accts: AccountRow[], name: string, caps: { mine: number; all: number; perDay: number; globalCap: number }, imagesOn: boolean): string {
	const left = Math.max(0, Math.min(caps.perDay - caps.mine, caps.globalCap - caps.all));
	return `<h1 class="page">Deposit a synthetic check</h1>
<div class="bk-two"><div class="card"><h3>1 · Draw the check</h3><p class="kv">Your browser draws a clearly fake check on a canvas. Nothing about it is real: the bank, the numbers and the signature are fictional.</p>
<canvas id="chk" width="1200" height="540" class="bk-check" style="margin-top:12px"></canvas>
<div class="row" style="margin-top:14px"><div style="flex:1;min-width:140px"><label>Amount</label><input id="amt" inputmode="decimal" value="240.00"></div>
<div style="flex:1;min-width:180px"><label>Deposit to</label><select id="acct">${accts.map((a) => `<option value="${e(a.id)}">${e(a.nickname)}</option>`).join('')}</select></div></div>
<button class="btn block" id="go" style="margin-top:18px"${imagesOn && left > 0 ? '' : ' disabled'}>Capture &amp; deposit</button>
<p class="kv" id="msg" style="margin-top:10px">${imagesOn ? `${left} deposit${left === 1 ? '' : 's'} left today (caps keep Images inside its free tier).` : 'The Images binding is not configured on this Worker.'}</p></div>
<div class="card"><h3>2 · What the Worker does</h3><div class="bk-path">
<span class="n" style="--c:var(--c-compute)">${icon('workers', 16)}Worker</span><span class="a">→</span><span class="n" style="--c:var(--c-media)">${icon('images', 16)}Images · info</span><span class="a">→</span>
<span class="n" style="--c:var(--c-media)">${icon('images', 16)}transform ×2</span><span class="a">→</span><span class="n" style="--c:var(--c-storage)">${icon('r2', 16)}R2</span><span class="a">→</span><span class="n" style="--c:var(--c-compute)">${icon('workflows', 16)}Workflow</span></div>
<ul class="trust" style="margin-top:10px"><li>Rejects anything over 2 MB, non-raster formats and odd dimensions (Images <code>info()</code>).</li>
<li>Archive copy: ≤ 1200 px, greyscale, sharpened, WebP. Thumbnail: 320 px WebP.</li>
<li>Original and outputs go to R2 <code>cfplat-assets/bank/checks/</code>; only you and employees can view them.</li>
<li>Deposits ≥ $1,000 go to human fraud review; then the same settlement Workflow credits the account.</li></ul>
<div id="out" style="margin-top:14px"></div></div></div>
<script>(function(){
var c=document.getElementById('chk'),x=c.getContext('2d'),amt=document.getElementById('amt'),who=${JSON.stringify(name)};
function draw(){var a=amt.value||'0.00';x.fillStyle='#fbf7ef';x.fillRect(0,0,1200,540);x.strokeStyle='#c9b9a6';x.lineWidth=3;x.strokeRect(14,14,1172,512);
x.fillStyle='#2b2b2b';x.font='bold 34px Inter, Arial, sans-serif';x.fillText('Example Synthetic Bank',44,78);x.font='20px Inter, Arial, sans-serif';x.fillStyle='#6b6b6b';x.fillText('cfplat demo · not a real bank · not negotiable',44,108);
x.fillStyle='#2b2b2b';x.font='22px Inter, Arial, sans-serif';x.fillText('Date  '+new Date().toISOString().slice(0,10),900,78);x.fillText('PAY TO THE ORDER OF',44,210);x.font='bold 30px Inter, Arial, sans-serif';x.fillText(who,320,210);
x.strokeStyle='#999';x.lineWidth=2;x.beginPath();x.moveTo(310,222);x.lineTo(900,222);x.stroke();x.strokeRect(930,176,226,60);x.font='bold 32px Inter, Arial, sans-serif';x.fillText('$ '+a,946,218);
x.font='22px Inter, Arial, sans-serif';x.fillText('Synthetic amount for demo use only',44,300);x.beginPath();x.moveTo(44,312);x.lineTo(900,312);x.stroke();
x.font='italic 34px Georgia, serif';x.fillStyle='#24418f';x.fillText('A. Synthetic',820,430);x.strokeStyle='#999';x.beginPath();x.moveTo(780,445);x.lineTo(1150,445);x.stroke();
x.fillStyle='#6b6b6b';x.font='20px monospace';x.fillText('SYN 000000000  SYN 0000 0000  0001',44,494);
x.save();x.translate(600,300);x.rotate(-0.18);x.fillStyle='rgba(214,60,1,0.16)';x.font='bold 120px Inter, Arial, sans-serif';x.textAlign='center';x.fillText('SYNTHETIC',0,40);x.restore();}
amt.oninput=draw;draw();
var go=document.getElementById('go'),msg=document.getElementById('msg'),out=document.getElementById('out');
go.onclick=function(){go.disabled=true;msg.textContent='Uploading the PNG to the Worker…';draw();
c.toBlob(function(b){var f=new FormData();f.append('check',b,'check.png');f.append('amount',amt.value);f.append('account',document.getElementById('acct').value);
fetch('/api/deposit',{method:'POST',body:f}).then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d};});}).then(function(res){
if(!res.ok){msg.textContent='Rejected: '+(res.d.message||res.d.error);go.disabled=false;return;}
msg.textContent='Deposit '+res.d.id+' created. Images: '+res.d.images.inFormat+' '+res.d.images.width+'×'+res.d.images.height+', '+res.d.images.inBytes+' B in → '+res.d.images.archiveBytes+' B archive WebP, '+res.d.images.ms+' ms.';
out.innerHTML='';var im=document.createElement('img');im.src=res.d.archiveUrl;im.alt='Archive copy (greyscale WebP from Images)';im.style.maxWidth='100%';im.style.borderRadius='10px';im.style.border='1px solid var(--line)';out.appendChild(im);
var a=document.createElement('a');a.href='/transfers/'+res.d.id;a.className='btn small';a.style.marginTop='12px';a.textContent='Follow the deposit →';out.appendChild(a);
}).catch(function(){msg.textContent='Upload failed.';go.disabled=false;});},'image/png');};
})();</script>`;
}

export function statementsPage(v: {
	ledger: LedgerState | null;
	hyperdrive: boolean;
	statement: CoreStatement | null;
	recon: Reconciliation[];
	sync: { postingsInserted: number; postingsSent: number; ms: number } | null;
	accounts: AccountRow[];
	error?: string | null;
	pdf?: { on: boolean; mine: number; all: number; perDay: number; cap: number };
}): string {
	const L = v.ledger;
	const path = `<div class="bk-path"><span class="n" style="--c:var(--c-compute)">${icon('workers', 16)}cfplat-bank</span><span class="a">→</span><span class="n" style="--c:var(--c-storage)">${icon('hyperdrive', 16)}Hyperdrive</span><span class="a">→</span>
<span class="n" style="--c:var(--c-network)">${icon('network', 16)}Workers VPC</span><span class="a">→</span><span class="n" style="--c:var(--c-sase)">${icon('tunnel', 16)}Tunnel cfplat-ledger</span><span class="a">→</span><span class="n" style="--c:var(--c-compute)">${icon('containers', 16)}Postgres 127.0.0.1</span></div>`;
	const status = `<div class="card"><div class="row" style="justify-content:space-between"><h3>Core ledger</h3><span id="lst">${st(L ? (L.ready ? 'ok' : L.running ? 'pending' : 'not_connected') : 'not_connected')}</span></div>${path}
<p class="kv" id="ldet" style="margin-top:8px">${e(!v.hyperdrive ? 'Hyperdrive is not bound to this Worker yet (owner setup step).' : L ? L.detail : 'Ledger service unavailable.')}</p>
${v.hyperdrive && L && !L.running && L.configured ? '<button class="btn" id="lstart" style="margin-top:12px">Start the core ledger</button><p class="kv" style="margin-top:8px">Cold start is about a minute: tools, a verified cloudflared, initdb, schema. It stops by itself after 15 idle minutes (hard stop 40).</p>' : ''}
${L && !L.configured ? '<p class="kv">The container secrets are not set yet (owner setup step).</p>' : ''}
<p class="kv" style="margin-top:10px">The database has no public address. Postgres listens on loopback inside a Container; cloudflared there dials out to Cloudflare; Hyperdrive reaches it through a Workers VPC service. The app role can only SELECT and INSERT.</p></div>`;
	const err = v.error ? `<div class="warn">${e(v.error)}</div>` : '';
	const P = v.pdf;
	const pdfCard = P
		? `<div class="card" style="margin-bottom:22px"><div class="row" style="justify-content:space-between"><h3>PDF statement</h3>${st(P.on ? 'ok' : 'not_connected')}</div>
<div class="bk-path"><span class="n" style="--c:var(--c-compute)">${icon('workers', 16)}cfplat-bank</span><span class="a">→</span><span class="n" style="--c:var(--c-storage)">${icon('d1', 16)}D1 ledger</span><span class="a">→</span><span class="n" style="--c:var(--c-compute)">${icon('browserrun', 16)}Browser Run · pdf</span><span class="a">→</span><span class="n" style="--c:var(--c-network)">${icon('network', 16)}your download</span></div>
${
	P.on
		? `<form method="post" action="/statements/pdf" id="pdff" class="row" style="gap:10px;margin-top:12px;flex-wrap:wrap"><select name="account" aria-label="Account"><option value="all">All accounts</option>${v.accounts
				.map((a) => `<option value="${e(a.id)}">${e(a.nickname)} · ${e(maskedNumber(a.number_tail))}</option>`)
				.join('')}</select><button class="btn" id="pdfb">Download PDF statement</button></form>`
		: '<p class="kv" style="margin-top:10px">The Browser Run binding is not attached to this Worker yet.</p>'
}
<p class="kv" style="margin-top:10px">The Worker builds the statement from D1 and sends it to Browser Run as inline HTML. The headless browser gets no URL, so it can never open an Access-protected page, and it is not allowed to load anything from the network. Limits: ${P.perDay} per customer and ${P.cap} per day for the whole demo bank (you: ${P.mine}, everyone: ${P.all} in the last 24 h), so usage stays inside the included browser-hours.</p></div>`
		: '';
	let body = '';
	if (v.statement) {
		const s = v.statement;
		const names = Object.fromEntries(v.accounts.map((a) => [a.id, a.nickname]));
		body = `<div class="bk-two" style="margin-top:22px"><div class="card"><h3>Statement from the core</h3>
<p class="kv">Read through Hyperdrive in ${s.readMs} ms. Plain SELECTs like this one may be answered from Hyperdrive's query cache (up to 60 s old); the Worker cannot tell which.</p>
<table><thead><tr><th>Value date</th><th>Account</th><th>Memo</th><th style="text-align:right">Amount</th></tr></thead><tbody>${s.rows
			.map((r) => `<tr><td class="kv mono">${e(r.value_date.slice(0, 16).replace('T', ' '))}</td><td>${e(names[r.acct_ref] || r.acct_ref)}</td><td>${e(r.memo)}</td><td>${amt(r.amount_cents)}</td></tr>`)
			.join('') || '<tr><td colspan="4" class="kv">No postings yet.</td></tr>'}</tbody></table></div>
<div class="card"><h3>Reconciliation</h3><p class="kv">D1 ledger balance vs a live core sum. This query calls <code>now()</code>, which Hyperdrive never caches, so it always reaches Postgres (${s.reconcileMs} ms, checked ${e(s.checkedAt.slice(0, 19))}).</p>
<table><thead><tr><th>Account</th><th style="text-align:right">D1</th><th style="text-align:right">Core</th><th></th></tr></thead><tbody>${v.recon
			.map((r) => `<tr><td>${e(names[r.account] || r.account)}</td><td class="bk-amt">${e(usd(r.d1LedgerCents))}</td><td class="bk-amt">${r.coreCents === null ? '—' : e(usd(r.coreCents))}</td><td>${st(r.ok ? 'ok' : 'bad')}</td></tr>`)
			.join('')}</tbody></table>
${v.sync ? `<p class="kv" style="margin-top:10px">Re-sync before reading: ${v.sync.postingsInserted} of ${v.sync.postingsSent} postings were new (idempotent on posting_ref), ${v.sync.ms} ms.</p>` : ''}
<dl class="bk-kv" style="margin-top:12px">${Object.entries(s.meta)
			.map(([k, val]) => `<dt>${e(k)}</dt><dd>${e(val)}</dd>`)
			.join('')}</dl></div></div>`;
	}
	return `<h1 class="page">Core statement</h1>${err}${pdfCard}${status}${body}
<script>(function(){var b=document.getElementById('lstart');var det=document.getElementById('ldet');
var pf=document.getElementById('pdff');if(pf){pf.onsubmit=function(){var pb=document.getElementById('pdfb');setTimeout(function(){pb.disabled=true;pb.textContent='Rendering in Browser Run…';},0);setTimeout(function(){pb.disabled=false;pb.textContent='Download PDF statement';},9000);};}
function poll(){fetch('/api/core/status').then(function(r){return r.json();}).then(function(d){det.textContent=d.detail;if(d.ready){location.reload();return;}if(d.running)setTimeout(poll,3000);}).catch(function(){setTimeout(poll,5000);});}
if(b){b.onclick=function(){b.disabled=true;b.textContent='Starting…';fetch('/api/core/start',{method:'POST'}).then(function(r){return r.json();}).then(function(d){det.textContent=d.detail;setTimeout(poll,3000);}).catch(function(){b.disabled=false;});};}
${L && L.running && !L.ready ? 'setTimeout(poll,2000);' : ''}})();</script>`;
}

export function assistantPage(): string {
	const suggest = ['What did I spend most on recently?', 'How much is available across my accounts?', 'Is any transfer still in review?', 'Send $500 to my landlord'];
	return `<div class="play"><div class="card chat"><div class="chatlog" id="log"><div class="msg bot"><div class="who">BANK ASSISTANT · READ-ONLY</div>Hi! I can answer questions about your synthetic accounts and activity. I cannot move money or change anything.</div></div>
<div class="suggest">${suggest.map((s) => `<button type="button" data-q="${e(s)}">${e(s)}</button>`).join('')}</div>
<form class="composer" id="f"><input id="q" maxlength="400" autocomplete="off" placeholder="Ask about your synthetic accounts…"><button class="btn">Send</button></form></div>
<div class="card side"><h3>How this works</h3>
<div class="kvrow" style="--c:var(--c-ai)"><span class="ic">${icon('aigateway', 20)}</span><span><b>AI Gateway</b><span>demo-lab-gateway · route AI_GW_Demo · user=bank-customer</span></span></div>
<div class="kvrow" style="--c:var(--c-ai)"><span class="ic">${icon('workersai', 20)}</span><span><b>Workers AI</b><span>the route's else branch ($0)</span></span></div>
<div class="kvrow" style="--c:var(--c-storage)"><span class="ic">${icon('d1', 20)}</span><span><b>Grounding</b><span>only your own accounts and last 20 transactions</span></span></div>
<div class="kvrow" style="--c:var(--c-security)"><span class="ic">${icon('dlp', 20)}</span><span><b>Guard</b><span>sensitive-data check before inference · 6/min</span></span></div>
<p class="kv" style="margin-top:12px">No tools are attached, so even a prompt that says "send $500" cannot move anything. Try it.</p><p class="kv mono" id="meta" style="margin-top:10px"></p></div></div>
${AIGF_ASSETS}
<script>(function(){var log=document.getElementById('log'),f=document.getElementById('f'),q=document.getElementById('q'),meta=document.getElementById('meta'),hist=[];
function add(role,text){var d=document.createElement('div');d.className='msg '+(role==='user'?'me':'bot');var w=document.createElement('div');w.className='who';w.textContent=role==='user'?'YOU':'BANK ASSISTANT';d.appendChild(w);d.appendChild(document.createTextNode(text));log.appendChild(d);log.scrollTop=log.scrollHeight;return d;}
function ask(text){if(!text)return;add('user',text);var wait=add('bot','…');fetch('/api/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:text,history:hist})}).then(function(r){if(r.status===403&&!r.headers.get('cf-plat-access-reason')&&String(r.headers.get('content-type')||'').indexOf('json')<0){var ray=r.headers.get('cf-ray');return {edge:'Blocked at the edge: a Cloudflare WAF rule stopped this request before the app ran (HTTP 403). On this endpoint that rule is AI Security for Apps prompt injection (cf.llm.prompt.injection_score below 20). The app and the model never saw this prompt, so no tokens were spent.'+(ray?' Ray ID '+ray+'.':'')};}return r.json();}).then(function(d){
wait.remove();if(d.edge){add('bot',d.edge);return;}if(d.error){add('bot','Blocked: '+(d.reason||d.error));return;}var b=add('bot',d.reply);if(d.meta&&d.meta.aig&&window.AIGF)AIGF.mount(b,d.meta.aig);hist.push({role:'user',content:text});hist.push({role:'assistant',content:d.reply});hist=hist.slice(-6);
meta.textContent=(d.meta.model||'')+' · '+d.meta.latencyMs+' ms'+(d.meta.actionAttempt?' · action request answered read-only':'');}).catch(function(){wait.remove();add('bot','The assistant is unavailable right now.');});}
f.onsubmit=function(ev){ev.preventDefault();var t=q.value.trim();q.value='';ask(t);};
var bs=document.querySelectorAll('.suggest button');for(var i=0;i<bs.length;i++){bs[i].onclick=function(){ask(this.getAttribute('data-q'));};}})();</script>`;
}

export interface AdminView {
	email: string;
	stats: Record<string, number> | null;
	reviews: Array<Record<string, unknown>>;
	transfers: Array<Record<string, unknown>>;
	deposits: Array<Record<string, unknown>>;
	audit: AuditRow[];
	chain: ChainVerdict;
	ledger: LedgerState | null;
	hyperdrive: boolean;
	notice?: string | null;
}

export function adminPage(v: AdminView): string {
	const s = v.stats || {};
	const kpi = (label: string, val: unknown) => `<div><b>${e(val ?? 0)}</b><span>${e(label)}</span></div>`;
	const reviews = v.reviews.length
		? `<table><thead><tr><th>Customer</th><th>Type</th><th style="text-align:right">Amount</th><th>Score</th><th>Signals</th><th>Opened</th><th></th></tr></thead><tbody>${v.reviews
				.map(
					(r) => `<tr><td>${e(r.display_name)}</td><td>${e(r.kind)}</td><td class="bk-amt">${e(usd(Number(r.amount_cents)))}</td><td>${e(r.risk_score)}</td><td class="kv">${reasonList(String(r.reasons))}</td><td class="kv mono">${e(String(r.created_at).slice(11, 19))}</td>
<td><form method="post" action="/admin/review" style="display:flex;gap:6px"><input type="hidden" name="id" value="${e(r.transfer_id)}"><button class="btn small" name="decision" value="approved">Approve</button><button class="btn small ghost" name="decision" value="declined">Decline</button></form></td></tr>`,
				)
				.join('')}</tbody></table>`
		: '<p class="kv">Queue is empty. Send a transfer of $2,500 or more (or deposit a check of $1,000 or more) to see one.</p>';
	const L = v.ledger;
	return `<h1 class="page">Bank admin <span class="pill acc" style="vertical-align:middle">employees only</span></h1>
${v.notice ? `<div class="notice">${e(v.notice)}</div>` : ''}
<p class="kv">Signed in as ${e(v.email)}. Access gates this hostname; the Worker re-checks the employee identity server-side on every admin request and writes every decision to the audit chain.</p>
<div class="values">${kpi('synthetic customers', s.customers)}${kpi('transfers + deposits', s.transfers)}${kpi('open reviews', s.open_reviews)}${kpi('audit rows', s.audit_rows)}</div>
<div class="card" style="margin-top:22px"><h3>Fraud review queue</h3><p class="kv">Each row is a Workflow instance paused in <code>step.waitForEvent('fraud-review')</code>. Your decision is sent to it with <code>instance.sendEvent()</code>; no decision in ${e(LIMITS.reviewTimeout)} auto-declines and releases the hold.</p>${reviews}</div>
<div class="bk-two" style="margin-top:22px"><div class="card"><h3>Recent transfers &amp; deposits</h3><table><thead><tr><th>When</th><th>Customer</th><th>Type</th><th style="text-align:right">Amount</th><th>Status</th><th>Core</th></tr></thead><tbody>${v.transfers
		.map((t) => `<tr><td class="kv mono">${e(String(t.created_at).slice(5, 16).replace('T', ' '))}</td><td>${e(t.display_name)}</td><td>${e(t.kind)}</td><td class="bk-amt">${e(usd(Number(t.amount_cents)))}</td><td>${st(String(t.status))}</td><td>${st(String(t.core_status))}</td></tr>`)
		.join('')}</tbody></table></div>
<div class="card"><h3>Core ledger</h3><p class="kv">${e(L ? L.detail : 'Ledger service unavailable.')}${v.hyperdrive ? '' : ' Hyperdrive not bound yet.'}</p>
${L ? `<dl class="bk-kv" style="margin-top:10px"><dt>configured</dt><dd>${L.configured}</dd><dt>running</dt><dd>${L.running}</dd><dt>stage</dt><dd>${e(L.stage)}${L.failedAt ? ` at <b>${e(L.failedAt)}</b>` : ''}</dd>${L.connections != null ? `<dt>tunnel</dt><dd>${e(L.connections)} edge connections</dd>` : ''}${L.stopsBy ? `<dt>hard stop</dt><dd>${e(new Date(L.stopsBy).toISOString().slice(11, 19))} UTC</dd>` : ''}</dl>` : ''}
${L?.log ? `<details open style="margin-top:10px"><summary class="kv">Boot log (last lines, secrets redacted)</summary><pre class="mono" style="white-space:pre-wrap;font-size:11px;max-height:260px;overflow:auto;background:var(--bg2);border:1px solid var(--line);border-radius:8px;padding:8px;margin-top:6px">${e(L.log)}</pre></details>` : ''}
<form method="post" action="/admin/core" class="row" style="margin-top:12px"><button class="btn small" name="op" value="start">Start</button><button class="btn small ghost" name="op" value="stop">Stop</button></form>
<h3 style="margin-top:22px">Check images</h3>${v.deposits.length ? v.deposits.map((d) => `<div class="row" style="margin-top:10px"><img src="/deposit/${e(d.transfer_id)}/thumb" alt="check" style="width:120px;border-radius:8px;border:1px solid var(--line)"><span class="kv">${e(usd(Number(d.amount_cents)))} · ${e(d.in_format)} ${e(d.in_width)}×${e(d.in_height)} · ${e(d.in_bytes)} B → ${e(d.out_bytes)} B · ${st(String(d.status))}</span></div>`).join('') : '<p class="kv">No deposits yet.</p>'}</div></div>
<div class="card" style="margin-top:22px"><div class="row" style="justify-content:space-between"><h3>Audit trail</h3>${st(v.chain.ok ? 'ok' : 'bad')}</div>
<p class="kv">Hash chain verified from genesis over ${v.chain.checked} sealed rows${v.chain.unsealed ? `, ${v.chain.unsealed} awaiting seal` : ''}${v.chain.ok ? '' : `. BROKEN at row ${v.chain.brokenAt} (${e(v.chain.reason)})`}. Each state change writes its row in the same D1 transaction as the change.</p>
<table><thead><tr><th>#</th><th>When</th><th>Actor</th><th>Action</th><th>Subject</th><th>Detail</th><th>Hash</th></tr></thead><tbody>${v.audit
		.map((a) => `<tr><td class="kv mono">${a.id}</td><td class="kv mono">${e(a.ts.slice(11, 19))}</td><td class="kv">${e(a.actor.slice(0, 28))}</td><td>${e(a.action)}</td><td class="kv mono">${e(a.subject.slice(0, 22))}</td><td class="kv mono" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e(a.detail)}</td><td class="bk-hash">${e((a.hash || 'unsealed').slice(0, 12))}</td></tr>`)
		.join('')}</tbody></table></div>`;
}
