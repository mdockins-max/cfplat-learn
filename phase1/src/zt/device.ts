/**
 * Zero Trust lab, Phase 4B: device-side controls (Gateway, DLP, WARP, device posture).
 *
 *  - zt.md2labs.com/device is its own Access app (cfplat-zt-device) that REQUIRES the `Gateway` posture check.
 *    Reaching this page at all means the browser's device is enrolled in your-team and its traffic goes through Gateway.
 *  - Gateway HTTP rules cfplat-demo-dlp (7010), cfplat-demo-block-social (7020) and cfplat-demo-block-sports (7030) are scoped to the test identity only.
 *    They act on the DEVICE path, before traffic reaches md2labs.com, so this Worker can only ever see what Gateway let
 *    through. Blocks are reported from Gateway logs (GraphQL gatewayL7RequestsAdaptiveGroups) as DELAYED, never OBSERVED.
 *  - The upload test generates a synthetic marker in the browser. The Worker never logs or stores the body; it only
 *    reports byte count and whether the marker was present.
 * NOTE: the client script is inside a TS template literal: no backticks, no "${", no backslashes.
 */
import { icon } from '../brand/cf-icons';
import { e, corners } from '../store/html';
import { TEST_IDENTITY } from './lab';

export const DEVICE_APP = { id: '454c9f05-24eb-405f-a68c-ac04885a8034', name: 'cfplat-zt-device', aud: '0000000000000000000000000000000000000000000000000000000000000000', path: 'zt.md2labs.com/device' };
export const POSTURE_CHECK = { id: 'eb8cb34c-db0d-4108-9898-f5bc18747e3a', name: 'Gateway', type: 'gateway' };
export const DLP_PROFILE = { id: 'f3c12547-5b87-4f49-8777-265cfdb76423', name: 'cfplat-demo-confidential', regex: 'CFPLT-DEMO-SECRET-[A-Z0-9]{8}' };
export const GATEWAY_RULES = [
	{ id: '1f350956-727e-4000-82ae-a9264afc8f39', name: 'cfplat-demo-dlp', precedence: 7010, action: 'block', what: 'HTTP body matches DLP profile cfplat-demo-confidential' },
	{ id: 'a3ac913a-dbab-4a3f-8d01-dce7914c7259', name: 'cfplat-demo-block-social', precedence: 7020, action: 'block', what: 'Content category 149 (Social Networks)' },
	{ id: '5df39bb5-564d-416e-a94f-74863464b8c7', name: 'cfplat-demo-block-sports', precedence: 7030, action: 'block', what: 'Content categories 25 + 152 (Sports)' },
] as const;
export const UPLOAD_LIMIT = 16 * 1024;

const MARKER = /CFPLT-DEMO-SECRET-[A-Z0-9]{8}/;

/** Path belongs to the posture-gated app (exact /device or below it). */
export const isDevicePath = (p: string): boolean => p === '/device' || p.startsWith('/device/');

/** Who may use /device: employees (corporate SSO in the VM browser) or the WARP test identity (OTP). */
export const deviceIdentityOk = (email: string): boolean => email.endsWith('@cloudflare.com') || email === TEST_IDENTITY;

/** Inspect an upload WITHOUT keeping it: only size and marker presence leave this function. */
export function inspectUpload(body: string): { bytes: number; marker: boolean; tooLarge: boolean } {
	const bytes = new TextEncoder().encode(body).length;
	return { bytes, marker: MARKER.test(body), tooLarge: bytes > UPLOAD_LIMIT };
}

export interface GatewayRow {
	count: number;
	dimensions: { datetimeMinute: string; action: string; ruleId: string; httpHost?: string; categoryNames?: string[] };
}
export interface GatewayEvent {
	ts: string;
	rule: string;
	action: string;
	host: string;
	category: string;
	count: number;
	verity: 'DELAYED-ANALYTICS';
}

/** Map Gateway L7 analytics rows to labelled DELAYED events for our two rules only. Unknown rules are dropped. */
export function summarizeGateway(rows: GatewayRow[] | undefined | null): GatewayEvent[] {
	const byId = new Map<string, string>(GATEWAY_RULES.map((r) => [r.id, r.name]));
	return (rows || [])
		.filter((r) => byId.has(r.dimensions.ruleId))
		.map((r) => ({
			ts: r.dimensions.datetimeMinute,
			rule: byId.get(r.dimensions.ruleId) as string,
			action: r.dimensions.action,
			host: String(r.dimensions.httpHost || '?').slice(0, 80),
			category: (r.dimensions.categoryNames || []).slice(0, 2).join(', '),
			count: r.count,
			verity: 'DELAYED-ANALYTICS' as const,
		}));
}

/**
 * "Inspected" lane: what Gateway saw for the WARP test identity (top hosts, any action), so traffic that matched no
 * policy (for example a news site) is visible as inspected + allowed. Filtered by the test identity in the query;
 * the email is never returned. Rows with no rule ID and action block are labelled as account-level settings.
 */
export const INSPECT_QUERY =
	'query($a:String!,$s:Time!,$e:String!){ viewer { accounts(filter:{accountTag:$a}) { gatewayL7RequestsAdaptiveGroups(limit:10, filter:{datetime_geq:$s, email:$e}, orderBy:[count_DESC]) { count dimensions { action ruleId httpHost categoryNames } } } } }';

export interface InspectedHost {
	host: string;
	action: string;
	decidedBy: string;
	category: string;
	count: number;
	verity: 'DELAYED-ANALYTICS';
}

export function summarizeInspected(rows: GatewayRow[] | undefined | null): InspectedHost[] {
	const byId = new Map<string, string>(GATEWAY_RULES.map((r) => [r.id, r.name]));
	return (rows || []).map((r) => {
		const rule = r.dimensions.ruleId || '';
		const decidedBy = rule ? byId.get(rule) || 'another org rule' : r.dimensions.action === 'block' ? 'account setting (no rule ID)' : 'no matching policy';
		return {
			host: String(r.dimensions.httpHost || '?').slice(0, 80),
			action: r.dimensions.action,
			decidedBy,
			category: (r.dimensions.categoryNames || []).slice(0, 2).join(', '),
			count: r.count,
			verity: 'DELAYED-ANALYTICS' as const,
		};
	});
}

export const GATEWAY_QUERY =
	'query($a:String!,$s:Time!,$r:[String!]){ viewer { accounts(filter:{accountTag:$a}) { gatewayL7RequestsAdaptiveGroups(limit:25, filter:{datetime_geq:$s, ruleId_in:$r}, orderBy:[datetimeMinute_DESC]) { count dimensions { datetimeMinute action ruleId httpHost categoryNames } } } } }';

/** Safe subset of the device-app JWT (device_id truncated; never the signature or raw token). */
export function deviceClaims(claims: Record<string, unknown>): Array<[string, string]> {
	const s = (v: unknown): string => (v === undefined || v === null || v === '' ? '—' : String(v));
	const aud = Array.isArray(claims.aud) ? (claims.aud as string[]) : [s(claims.aud)];
	return [
		['email', s(claims.email)],
		['aud', aud.map((a) => a.slice(0, 12) + '…').join(', ')],
		['device_id', claims.device_id ? String(claims.device_id).slice(0, 8) + '…' : '— (not in this token)'],
		['country', s(claims.country)],
	];
}

export interface DeviceView {
	email: string;
	claims: Record<string, unknown>;
	audOk: boolean;
}

/** zt.md2labs.com/device page body (layout() wraps it). */
export function devicePage(v: DeviceView): string {
	const rows = deviceClaims(v.claims);
	return `<div class="section-head" style="margin-bottom:18px"><div><span class="eyebrow">Zero Trust lab · device posture · Phase 4B</span><h2 style="font-size:34px">This device passed a posture check.</h2>
<p>This page is its own Access app and <b>requires the Gateway posture check</b>. You can only see it from a device that is enrolled in WARP and sends its traffic through Cloudflare Gateway. Everything else is denied at the edge.</p></div><a class="btn ghost" href="/">← Lab home</a></div>

<div class="ztgrid">
<div class="card ztc">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('warp', 20)}</span><div><b>Posture-gated Access · verified by this Worker</b><span class="kv">${e(DEVICE_APP.name)} · ${e(DEVICE_APP.path)}</span></div><span class="spacer"></span><span class="verity OBSERVED">OBSERVED</span></div>
<ol class="ztchecks">
<li class="ok">Access policy: <code>@cloudflare.com</code> or <code>${e(TEST_IDENTITY)}</code></li>
<li class="ok">Require: posture check <code>${e(POSTURE_CHECK.name)}</code> (type ${e(POSTURE_CHECK.type)}), evaluated by Access at the edge</li>
<li class="${v.audOk ? 'ok' : 'bad'}">Token audience is the device app only (a zt-home token is not accepted here)</li>
</ol>
<table class="zttbl"><tbody>${rows.map((r) => `<tr><td class="mono">${e(r[0])}</td><td class="mono">${e(r[1])}</td></tr>`).join('')}</tbody></table>
<div class="zth" style="margin-top:18px"><span class="zti" style="--c:var(--c-sase)">${icon('cfone', 20)}</span><div><b>Device as Access sees it</b><span class="kv">your browser → /cdn-cgi/access/get-identity</span></div><span class="spacer"></span><span class="verity OBSERVED">OBSERVED</span></div>
<div id="dident" class="kv" style="margin-top:12px">Loading…</div>
</div>

<div class="card ztc">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('gateway', 20)}</span><div><b>Gateway rules for the test identity</b><span class="kv">HTTP policies · first match wins</span></div><span class="spacer"></span><span class="verity CONFIG">CONFIG</span></div>
<table class="zttbl"><thead><tr><th>#</th><th>Rule</th><th>Matches</th><th>Action</th></tr></thead><tbody>
${GATEWAY_RULES.map((r) => `<tr><td class="mono">${r.precedence}</td><td class="mono">${e(r.name)}</td><td>${e(r.what)}</td><td><b class="badc">${e(r.action)}</b></td></tr>`).join('')}
<tr><td class="mono">8000</td><td class="mono">Isolate Social Networks</td><td>Existing org-wide rule (unchanged)</td><td class="kv">isolate</td></tr>
</tbody></table>
<p class="kv" style="margin-top:10px;font-size:12.5px">Both rules match only <code>identity.email == "${e(TEST_IDENTITY)}"</code>, which is the identity WARP is enrolled with. Gateway decides on the device path, so a block never reaches this Worker. The record of it is the Gateway log, shown on the journey as <b>DELAYED</b>.</p>

<div class="zth" style="margin-top:18px"><span class="zti" style="--c:var(--c-sase)">${icon('dlp', 20)}</span><div><b>DLP upload test</b><span class="kv">profile ${e(DLP_PROFILE.name)} · ${e(DLP_PROFILE.regex)}</span></div></div>
<p class="kv" style="margin:10px 0">Both buttons POST the same form to this Worker. One includes a freshly generated <b>synthetic</b> marker. On the enrolled VM, Gateway should stop the marked upload before it leaves Cloudflare's network, and the clean upload should arrive. This Worker never logs or stores what you send.</p>
<button class="btn" type="button" id="upClean">${icon('workers', 16)} Upload clean text</button>
<button class="btn" type="button" id="upMarked" style="margin-left:8px">${icon('dlp', 16)} Upload with marker</button>
<table class="zttbl" id="upTbl" style="margin-top:12px;display:none"><thead><tr><th>Upload</th><th>HTTP</th><th>Reached this Worker?</th><th>What it means</th></tr></thead><tbody></tbody></table>
<p class="kv" style="font-size:11.5px;margin-top:8px">The result here is what your browser saw. The authoritative record is the Gateway log (journey → Delayed analytics). Detection depends on TLS inspection and the content type; no DLP engine catches everything.</p>

<div class="zth" style="margin-top:18px"><span class="zti" style="--c:var(--c-sase)">${icon('gateway', 20)}</span><div><b>Social media block</b><span class="kv">category 149 · open in a new tab on the VM</span></div></div>
<p class="kv" style="margin-top:10px">Open <a href="https://www.linkedin.com/" target="_blank" rel="noopener noreferrer">linkedin.com</a> or <a href="https://www.reddit.com/" target="_blank" rel="noopener noreferrer">reddit.com</a>. Expect a Cloudflare Gateway block page that shows the rule's block reason. Every other identity on this account still gets the existing isolate rule.</p>
<p class="kv" style="margin-top:8px"><b>Sports block</b> (cfplat-demo-block-sports, 7030, categories 25 + 152): open <a href="https://www.espn.com/" target="_blank" rel="noopener noreferrer">espn.com</a>. Blocked for the test identity only.</p>
</div>
</div>

<style>
.ztgrid{display:grid;grid-template-columns:1fr 1.1fr;gap:18px}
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
.zttbl td.mono{font-family:'JetBrains Mono',monospace;font-size:12px;overflow-wrap:anywhere}
.zttbl th{padding:8px 10px}
.okc{color:var(--ok)}.badc{color:var(--bad)}
.idg{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;font-size:13px;margin-top:12px}
.idg .k{color:var(--mut);font-family:'JetBrains Mono',monospace;font-size:12px}
.verity{border-radius:999px;padding:2px 9px;font-size:10px;font-weight:700;letter-spacing:.04em;font-family:'JetBrains Mono',monospace;white-space:nowrap}
.verity.OBSERVED{color:var(--ok);background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 35%,transparent)}
.verity.CONFIG{color:var(--mut);background:color-mix(in srgb,var(--mut) 10%,transparent);border:1px solid color-mix(in srgb,var(--mut) 35%,transparent)}
@media (max-width:1000px){.ztgrid{grid-template-columns:1fr}}
</style>
<script>
(function(){
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
var box=document.getElementById('dident');
fetch('/cdn-cgi/access/get-identity',{credentials:'same-origin'}).then(function(r){ if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); }).then(function(d){
 var dp=d.devicePosture||{}, checks=Object.keys(dp).map(function(k){ var c=dp[k]||{}; return (c.rule_name||c.type||'check')+(c.success?' ✓':' ✗'); });
 var rows=[['email',d.email],['via WARP',d.is_warp?'yes':'no'],['via Gateway',d.is_gateway?'yes':'no'],['device id',d.device_id?String(d.device_id).slice(0,8)+'…':'—'],['posture results',checks.length?checks.slice(0,6).join(' · '):'none returned'],['WARP sessions',d.device_sessions?String(Object.keys(d.device_sessions).length):'0']];
 box.className='idg'; box.innerHTML=rows.map(function(r){ return '<span class="k">'+esc(r[0])+'</span><span>'+esc(r[1])+'</span>'; }).join('');
}).catch(function(x){ box.textContent='Identity endpoint unavailable ('+x.message+'). The token panel is still authoritative.'; });
var tbl=document.getElementById('upTbl'), tb=tbl.querySelector('tbody');
var AZ='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function marker(){ var a=new Uint8Array(8), s=''; crypto.getRandomValues(a); for (var i=0;i<8;i++) s+=AZ.charAt(a[i]%AZ.length); return 'CFPLT-DEMO-SECRET-'+s; }
async function up(withMarker){
 tbl.style.display='';
 var text='Quarterly synthetic planning notes for the cfplat demo. '+(withMarker?'Reference '+marker()+' (synthetic).':'No confidential markers here.');
 var tr=document.createElement('tr'); tb.insertBefore(tr, tb.firstChild);
 tr.innerHTML='<td><b>'+(withMarker?'with marker':'clean')+'</b></td><td colspan="3" class="kv">sending…</td>';
 var status='—', reached=false, meaning='';
 try {
  var r=await fetch('/device/upload',{method:'POST',headers:{'content-type':'text/plain'},body:text,credentials:'same-origin',redirect:'manual'});
  status=String(r.status||r.type);
  reached=r.headers.get('cfplat-origin')==='zt-worker';
  if (reached){ var d=await r.json(); meaning='Worker received '+d.bytes+' bytes'+(d.marker?', marker present: Gateway DLP did not stop it (check that TLS inspection is on and WARP is connected as the test identity).':', no marker.'); }
  else meaning='Stopped before this Worker. A response that is not from this Worker usually means a Gateway block'+(withMarker?' (expected for the DLP rule).':' (unexpected for clean text).');
 } catch(x){ status='network error'; meaning='The request did not complete. A Gateway block on a fetch can surface like this'+(withMarker?' (expected).':' (unexpected).'); }
 var good=withMarker?!reached:reached;
 tr.innerHTML='<td><b>'+(withMarker?'with marker':'clean')+'</b></td><td class="mono">'+esc(status)+'</td><td>'+(reached?'yes':'no')+'</td><td>'+(good?'<b class="okc">✓ </b>':'<b class="badc">✗ </b>')+esc(meaning)+'</td>';
}
document.getElementById('upClean').addEventListener('click', function(){ up(false); });
document.getElementById('upMarked').addEventListener('click', function(){ up(true); });
})();
</script>`;
}
