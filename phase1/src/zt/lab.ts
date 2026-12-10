/**
 * Zero Trust lab (Phase 4A) — pure helpers + page for zt.md2labs.com.
 *
 *  1. Access JWT inspector: the server verifies the token (RS256 vs JWKS, iss, aud, exp) and shows the
 *     header + a safe subset of claims. The raw token is never rendered or logged.
 *  2. Identity: the BROWSER calls /cdn-cgi/access/get-identity directly (same origin), so the full identity
 *     never passes through our Worker.
 *  3. Service tokens (m2m): the zt Worker calls https://api.md2labs.com/m2m/whoami three ways (no credentials,
 *     valid token, wrong secret). Access app `cfplat-api-m2m` (path-scoped, Service Auth only) decides at the
 *     edge; cfplat-api re-verifies the JWT and accepts only service-token principals (defence in depth).
 * NOTE: the client script is inside a TS template literal: no backticks, no "${", no backslashes.
 */
import { icon, type CfIcon } from '../brand/cf-icons';
import { e, corners, catColor } from '../store/html';
import type { AccessClaims } from '../access';

export const M2M_APP = { id: 'fcda2d34-7cf4-48f9-ac18-ef247c579805', name: 'cfplat-api-m2m', aud: '0000000000000000000000000000000000000000000000000000000000000000', path: 'api.md2labs.com/m2m' };
export const TEST_IDENTITY = 'you@example.com';

/** A non-reversible display hint for a service-token Client ID (never show the full value). */
export function clientHint(id: string | undefined | null): string {
	const s = String(id || '');
	if (!s) {
		return '—';
	}
	const head = s.split('.')[0];
	return `${head.slice(0, 6)}…${s.endsWith('.access') ? '.access' : ''}`;
}

/** True only for a service-token JWT minted for the m2m app (no user identity, right audience). */
export function isServiceTokenPrincipal(claims: Partial<AccessClaims> | undefined, m2mAud: string): boolean {
	if (!claims) {
		return false;
	}
	const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
	return !claims.email && !!claims.common_name && aud.includes(m2mAud);
}

export type M2mCase = 'none' | 'valid' | 'wrong';
export interface M2mResult {
	case: M2mCase;
	label: string;
	expected: 'denied' | 'allowed';
	status: number;
	outcome: 'denied' | 'allowed' | 'error' | 'skipped';
	deniedBy?: 'access-edge' | 'worker-jwt-check';
	pass: boolean;
	ms: number;
	ray: string | null;
	note: string;
	principal?: { type: string; client: string; audOk: boolean; iat?: number; exp?: number } | null;
}

export const M2M_CASES: Array<{ case: M2mCase; label: string; expected: 'denied' | 'allowed' }> = [
	{ case: 'none', label: 'No credentials', expected: 'denied' },
	{ case: 'valid', label: 'Valid service token (cfplat-m2m)', expected: 'allowed' },
	{ case: 'wrong', label: 'Right Client ID, wrong secret', expected: 'denied' },
];

/** Classify one m2m response. `deniedByWorker` = our own JWT check answered (header cfplat-denied-by: worker). */
export function classifyM2m(status: number, deniedByWorker: boolean): { outcome: 'denied' | 'allowed' | 'error'; deniedBy?: 'access-edge' | 'worker-jwt-check' } {
	if (status === 200) {
		return { outcome: 'allowed' };
	}
	if (status === 401 || status === 403 || (status >= 300 && status < 400)) {
		return { outcome: 'denied', deniedBy: deniedByWorker ? 'worker-jwt-check' : 'access-edge' };
	}
	return { outcome: 'error' };
}

/** Header + a safe subset of claims for display. Never returns the signature or the raw token. */
export function jwtView(jwt: string): { header: Record<string, unknown>; claims: Record<string, unknown> } | null {
	const p = String(jwt || '').split('.');
	if (p.length !== 3) {
		return null;
	}
	const dec = (s: string): Record<string, unknown> => {
		const n = s.replace(/-/g, '+').replace(/_/g, '/');
		return JSON.parse(atob(n + '='.repeat((4 - (n.length % 4)) % 4))) as Record<string, unknown>;
	};
	try {
		const h = dec(p[0]);
		const c = dec(p[1]);
		const keep = ['email', 'sub', 'iss', 'aud', 'iat', 'nbf', 'exp', 'type', 'country', 'common_name'];
		const claims: Record<string, unknown> = {};
		for (const k of keep) {
			if (c[k] !== undefined) {
				claims[k] = c[k];
			}
		}
		return { header: { alg: h.alg, kid: h.kid, typ: h.typ }, claims };
	} catch {
		return null;
	}
}

const fmtTs = (n: unknown): string => (typeof n === 'number' ? new Date(n * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '—');

export interface LabView {
	email: string;
	view: { header: Record<string, unknown>; claims: Record<string, unknown> } | null;
	appAud: string;
	m2mConfigured: boolean;
}

/** zt.md2labs.com page body (layout() wraps it). */
export function ztLabPage(v: LabView): string {
	const c = v.view?.claims || {};
	const h = v.view?.header || {};
	const aud = Array.isArray(c.aud) ? (c.aud as string[]) : [String(c.aud || '')];
	const audOk = aud.includes(v.appAud);
	const domain = v.email.split('@')[1] || '';
	const claimRows: Array<[string, string, string]> = [
		['email', String(c.email || '—'), 'Identity from the IdP, asserted by Access'],
		['sub', String(c.sub || '—'), 'Stable Access user ID'],
		['iss', String(c.iss || '—'), 'Must be our team domain'],
		['aud', aud.map((a) => a.slice(0, 12) + '…').join(', '), audOk ? 'Matches this app (zt) ✓' : 'Does not match'],
		['iat', fmtTs(c.iat), 'Issued at'],
		['exp', fmtTs(c.exp), 'Expires (session 24h)'],
		['type', String(c.type || '—'), 'app = application token'],
		['country', String(c.country || '—'), 'Country at login'],
	];
	const next: Array<{ name: string; icon: CfIcon; cat: string; desc: string; tag: string; href?: string }> = [
		{ name: 'Gateway · block social', icon: 'gateway', cat: 'sase', desc: `cfplat-demo-block-social (7020), ${TEST_IDENTITY} only. Open from the enrolled VM: elsewhere Access denies /device by design`, tag: 'WARP ONLY · 4B', href: '/device' },
		{ name: 'DLP · confidential marker', icon: 'dlp', cat: 'sase', desc: 'Profile cfplat-demo-confidential + rule cfplat-demo-dlp (7010), test identity only. Open from the enrolled VM', tag: 'WARP ONLY · 4B', href: '/device' },
		{ name: 'WARP + device posture', icon: 'warp', cat: 'sase', desc: '/device requires the Gateway posture check. Without WARP you will see "That account does not have access": that denial is the demo', tag: 'WARP ONLY · 4B', href: '/device' },
		{ name: 'CLI in a Container', icon: 'containers', cat: 'compute', desc: 'Offline container; the Worker attaches the service token on its one allowed outbound call', tag: 'LIVE · 4C', href: '/cli' },
		{ name: 'Tunnel-only private app', icon: 'tunnel', cat: 'sase', desc: 'cloudflared in a Container; wiki.private.md2labs.com has no public DNS, WARP only', tag: 'LIVE · 4C', href: '/cli' },
	];
	return `<div class="section-head" style="margin-bottom:18px"><div><span class="eyebrow">Zero Trust lab · Cloudflare Access</span><h2 style="font-size:34px">You, as Access sees you.</h2>
<p>Every request to this lab carries a signed Access token. This Worker verifies it itself on every request, and never trusts a passthrough. The raw token is never shown or logged.</p></div></div>

<div class="ztgrid">
<div class="card ztc">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('access', 20)}</span><div><b>Access token · verified by this Worker</b><span class="kv">Cf-Access-Jwt-Assertion · RS256</span></div><span class="spacer"></span><span class="verity OBSERVED">OBSERVED</span></div>
<ol class="ztchecks">
<li class="ok">Signature RS256, key <code>${e(String(h.kid || '—').slice(0, 16))}…</code> from <code>/cdn-cgi/access/certs</code></li>
<li class="ok">Issuer is <code>${e(String(c.iss || ''))}</code></li>
<li class="${audOk ? 'ok' : 'bad'}">Audience is this app's AUD (stops token replay from other apps)</li>
<li class="ok">Not expired (30 s leeway)</li>
<li class="ok">Employee check in the Worker: <code>@${e(domain)}</code></li>
</ol>
<table class="zttbl"><tbody>${claimRows.map((r) => `<tr><td class="mono">${e(r[0])}</td><td class="mono">${e(r[1])}</td><td class="kv">${e(r[2])}</td></tr>`).join('')}</tbody></table>
</div>

<div class="card ztc">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('cfone', 20)}</span><div><b>Identity · straight from Access</b><span class="kv">your browser → /cdn-cgi/access/get-identity</span></div><span class="spacer"></span><span class="verity OBSERVED">OBSERVED</span></div>
<div id="ident" class="kv" style="margin-top:12px">Loading your identity from Access…</div>
<p class="kv" style="margin-top:12px;font-size:12px">Fetched by your browser from the same origin. It never passes through this Worker, and the lab shows only a safe subset.</p>
<div class="zth" style="margin-top:20px"><span class="zti" style="--c:var(--c-sase)">${icon('waf', 20)}</span><div><b>Policy evaluation · cfplat-zt app</b><span class="kv">CONFIG 2026-11-01 · first match wins</span></div><span class="spacer"></span><span class="verity CONFIG">CONFIG</span></div>
<table class="zttbl"><thead><tr><th>#</th><th>Policy</th><th>Rule</th><th>Result</th></tr></thead><tbody>
<tr><td>1</td><td>Allow Cloudflare SE</td><td class="mono">include email_domain = cloudflare.com</td><td>${domain === 'cloudflare.com' ? '<b class="okc">✓ matched</b>' : '✗'}</td></tr>
<tr><td>2</td><td>Default Deny All</td><td class="mono">include everyone</td><td class="kv">not reached</td></tr>
</tbody></table>
</div>
</div>

<div class="card ztc" id="m2m" style="margin-top:18px">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('access', 20)}</span><div><b>Service tokens · machine-to-machine</b><span class="kv">Access app ${e(M2M_APP.name)} · ${e(M2M_APP.path)} · Service Auth only</span></div><span class="spacer"></span>
<span class="badge ${v.m2mConfigured ? 'okb' : ''}">${v.m2mConfigured ? '● token configured' : 'token not configured yet'}</span></div>
<div class="m2mflow">
<span style="--c:var(--c-compute)">${icon('workers', 16)} cfplat-zt Worker</span><i>→</i>
<span style="--c:var(--c-sase)">${icon('access', 16)} Access · ${e(M2M_APP.name)}</span><i>→</i>
<span style="--c:var(--c-compute)">${icon('workers', 16)} cfplat-api re-verifies JWT</span><i>→</i>
<span style="--c:var(--c-storage)">${icon('d1', 16)} /m2m/whoami</span>
</div>
<p class="kv" style="margin:10px 0 14px">Three real calls from this Worker. Access decides at the edge. cfplat-api then re-checks the token and accepts only service-token principals, so even an employee's browser token is refused on <code>/m2m</code>. The secret lives only in a Worker secret and is never shown, returned or logged.</p>
<button class="btn" id="m2mRun" type="button">${icon('access', 16)} Run the 3 checks</button>
<span class="kv" id="m2mHint" style="margin-left:10px">${v.m2mConfigured ? 'Watch them on the journey too.' : 'The valid-token check is skipped until the token secrets are set (see below).'}</span>
<table class="zttbl" id="m2mTbl" style="margin-top:14px;display:none"><thead><tr><th>Check</th><th>Expected</th><th>Status</th><th>Decided by</th><th>Principal</th><th>ms</th><th>Ray</th><th></th></tr></thead><tbody></tbody></table>
<details class="ztd"><summary>Rotate and revoke (dashboard, about 2 minutes)</summary>
<ol class="kv">
<li><b>Rotate with a grace period:</b> Zero Trust → Access controls → Service credentials → <code>cfplat-m2m</code> → Rotate secret → keep the current secret for 1 hour. Run the checks: the old secret still works.</li>
<li><b>Swap the secret:</b> <code>npx wrangler secret put CFPLAT_M2M_CLIENT_SECRET -c wrangler.cfplat-zt.jsonc</code>. Run again: it passes with the new secret.</li>
<li><b>Revoke:</b> rotate again with <i>Revoke immediately</i> and don't update the Worker. The valid-token check now fails at the edge.</li>
</ol></details>
</div>

<div class="section-head" style="margin:34px 0 14px"><div><span class="eyebrow">Device-side controls · Phase 4B</span><h2 style="font-size:24px">Gateway, DLP and device posture</h2><p>These run on the device path, so they need an enrolled device. Open <a href="/device"><b>/device</b></a> from the VM. From anywhere else Access denies it, which is the point.</p></div></div>
<div class="ptiles ztnext">${next
		.map(
			(t) =>
				`<${t.href ? `a href="${e(t.href)}"` : 'div'} class="ptile" style="--c:${catColor(t.cat)}"><span class="ic">${icon(t.icon, 22)}</span><span><b>${e(t.name)}</b><span>${e(t.desc)}</span></span><span class="st ${t.href ? 'live' : 'next'}">${e(t.tag)}</span></${t.href ? 'a' : 'div'}>`,
		)
		.join('')}</div>

<details class="card ztc ztd" style="margin-top:18px">${corners()}<summary>Set up the Windows VM for the device demo (about 10 minutes, once)</summary>
<ol class="kv">
<li><b>Bridged networking.</b> In the hypervisor, set the VM's network adapter to <b>Bridged</b>, not NAT or Shared. In NAT mode the VM's traffic goes out through the host's corporate WARP and the VM inherits the host's settings. Bridged gives the VM its own path, so its own WARP client can connect. Check that corporate IT allows a bridged VM on this laptop.</li>
<li><b>Install the Cloudflare One Client (WARP)</b> for Windows in the VM: <code>downloads.cloudflareclient.com/v1/download/windows/ga</code> (supports ARM64). Give the VM at least 3 vCPU and 4 GB RAM.</li>
<li><b>Enroll</b>: system tray icon → Preferences → Account → Login to Cloudflare Zero Trust → team name <code>your-team</code> → sign in as <code>${e(TEST_IDENTITY)}</code> with the one-time PIN. Mode: Gateway with WARP (the default profile).</li>
<li><b>Check the Gateway certificate</b> (needed for HTTP inspection and DLP). The org already has <i>Install CA to system certificate store</i> on, so WARP installs it for you: press Win+R → <code>certlm.msc</code> → Trusted Root Certification Authorities → Certificates → look for <b>Gateway CA - Cloudflare Managed G1</b>. Only if it is missing: Zero Trust → Traffic policies → Traffic settings → Certificates → More actions → Download .crt, then install it into Trusted Root Certification Authorities. Use Edge or Chrome; Firefox keeps its own certificate store.</li>
<li><b>Check</b>: the client shows <i>Connected</i>, and the VM appears in Zero Trust → Team &amp; Resources → Devices as <code>${e(TEST_IDENTITY)}</code>.</li>
<li><b>Run the demo</b>: open <code>zt.md2labs.com/device</code> in the VM. Sign in to Access with corporate SSO or the test identity; both are allowed there. Try both uploads, then a social site. Then open the journey → <b>Delayed analytics</b> (Gateway logs take a few minutes).</li>
</ol></details>

<style>
.ztgrid{display:grid;grid-template-columns:1.15fr 1fr;gap:18px}
.ztc{padding:24px}
.zth{display:flex;gap:12px;align-items:center}
.zth b{display:block;font-family:'Inter Tight',Inter,sans-serif;font-size:16px}
.zth .kv{font-size:12px;font-family:'JetBrains Mono',monospace}
.zti{width:38px;height:38px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent);flex:0 0 auto}
.ztchecks{list-style:none;margin:16px 0 8px;padding:0;display:grid;gap:7px;font-size:13.5px}
.ztchecks li::before{content:'✓';display:inline-block;width:20px;color:var(--ok);font-weight:700}
.ztchecks li.bad::before{content:'✗';color:var(--bad)}
.zttbl{margin-top:12px}
.zttbl td{padding:7px 10px;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}
.zttbl td:first-child{white-space:nowrap}
.ztnext .ptile{padding-top:30px}
.zttbl td.mono{font-family:'JetBrains Mono',monospace;font-size:12px;word-break:break-all}
.zttbl th{padding:8px 10px}
.okc{color:var(--ok)}.badc{color:var(--bad)}
.badge.okb{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent)}
.m2mflow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px}
.m2mflow span{display:inline-flex;gap:7px;align-items:center;font-size:12.5px;border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:var(--panel)}
.m2mflow svg{color:var(--c)}
.m2mflow i{font-style:normal;color:var(--mut)}
.ztd{margin-top:16px}.ztd summary{cursor:pointer;font-weight:600;font-size:14px}.ztd ol{margin-top:10px;display:grid;gap:8px;font-size:13px}
.idg{display:grid;grid-template-columns:140px 1fr;gap:6px 12px;font-size:13px;margin-top:12px}
.idg .k{color:var(--mut);font-family:'JetBrains Mono',monospace;font-size:12px}
.verity{border-radius:999px;padding:2px 9px;font-size:10px;font-weight:700;letter-spacing:.04em;font-family:'JetBrains Mono',monospace;white-space:nowrap}
.verity.OBSERVED{color:var(--ok);background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 35%,transparent)}
.verity.CONFIG{color:var(--mut);background:color-mix(in srgb,var(--mut) 10%,transparent);border:1px solid color-mix(in srgb,var(--mut) 35%,transparent)}
@media (max-width:1000px){.ztgrid{grid-template-columns:1fr}}
</style>
<script>
(function(){
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
var box=document.getElementById('ident');
fetch('/cdn-cgi/access/get-identity',{credentials:'same-origin'}).then(function(r){ if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); }).then(function(d){
 var idp=d.idp||{}, geo=d.geo||{}, groups=(d.groups||[]).map(function(g){ return g.name||g.id||g; });
 var dev=d.device_sessions?Object.keys(d.device_sessions).length:0;
 var rows=[['email',d.email],['identity provider',(idp.type||'?')+(idp.id?' · '+String(idp.id).slice(0,8)+'…':'')],['groups',groups.length?groups.slice(0,5).join(', ')+(groups.length>5?' +'+(groups.length-5):''):'none'],['country',geo.country||'?'],['via WARP',d.is_warp?'yes':'no'],['via Gateway',d.is_gateway?'yes':'no'],['device sessions',String(dev)],['user uuid',d.user_uuid?String(d.user_uuid).slice(0,8)+'…':'?']];
 box.className='idg'; box.innerHTML=rows.map(function(r){ return '<span class="k">'+esc(r[0])+'</span><span>'+esc(r[1])+'</span>'; }).join('');
}).catch(function(x){ box.textContent='Identity endpoint unavailable ('+x.message+'). The token panel still shows the verified claims.'; });
var btn=document.getElementById('m2mRun'), tbl=document.getElementById('m2mTbl'), tb=tbl.querySelector('tbody'), hint=document.getElementById('m2mHint');
btn.addEventListener('click', async function(){
 btn.disabled=true; hint.textContent='Running…'; tb.innerHTML=''; tbl.style.display='';
 try {
  var r=await fetch('/api/m2m/run',{method:'POST'}); var d=await r.json();
  if (!d.results){ hint.textContent=d.error||'Failed'; btn.disabled=false; return; }
  d.results.forEach(function(x){
   var tr=document.createElement('tr');
   var res=x.outcome==='skipped'?'<span class="kv">skipped</span>':(x.pass?'<b class="okc">✓ as expected</b>':'<b class="badc">✗ unexpected</b>');
   var by=x.outcome==='allowed'?'Access ✓ → Worker ✓':(x.deniedBy==='worker-jwt-check'?'Worker JWT check':(x.outcome==='denied'?'Access (edge)':'—'));
   var pr=x.principal?esc(x.principal.type+' · '+x.principal.client+(x.principal.audOk?' · aud ✓':'')):'—';
   tr.innerHTML='<td><b>'+esc(x.label)+'</b><div class="kv" style="font-size:11.5px">'+esc(x.note)+'</div></td><td>'+esc(x.expected)+'</td><td class="mono">'+(x.status||'—')+'</td><td>'+esc(by)+'</td><td class="mono">'+pr+'</td><td class="mono">'+(x.ms!=null?x.ms:'—')+'</td><td class="mono">'+esc(x.ray?String(x.ray).slice(0,16):'—')+'</td><td>'+res+'</td>';
   tb.appendChild(tr);
  });
  hint.textContent=d.summary||'';
 } catch(x){ hint.textContent='Network error'; }
 btn.disabled=false;
});
})();
</script>`;
}
