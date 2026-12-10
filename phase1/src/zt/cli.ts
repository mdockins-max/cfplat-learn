/**
 * zt.md2labs.com/cli — Phase 4C page. Buttons only: the browser sends a command NAME, cfplat-ztc maps it to a fixed argv.
 * NOTE: the client script is inside a TS template literal: no backticks, no "${", no backslashes.
 */
import { icon } from '../brand/cf-icons';
import { e, corners } from '../store/html';

export const PRIVATE_HOST = 'wiki.private.md2labs.com';
export const TUNNEL_NAME = 'cfplat-private';

export interface ZtcCommand {
	name: string;
	desc: string;
	shows: string;
}

/** RPC surface of cfplat-ztc (service binding ZTC, entrypoint ZtcApi). */
export interface ZtcApi {
	commands(): Promise<ZtcCommand[]>;
	runCli(name: string, ray?: string): Promise<{ ok: boolean; cmd: string; exitCode?: number; stdout?: string; stderr?: string; ms?: number; coldStart?: boolean; error?: string }>;
	tunnelStart(): Promise<TunnelView>;
	tunnelStatus(): Promise<TunnelView>;
	tunnelStop(): Promise<TunnelView>;
}
export interface TunnelView {
	configured: boolean;
	running: boolean;
	ready: boolean;
	detail: string;
	startedAt?: number;
	stopsBy?: number;
}

const CMD_RE = /^[a-z-]{1,20}$/;
/** Shape check at the zt edge (cfplat-ztc re-checks against its allow-list). */
export const cmdShapeOk = (c: unknown): c is string => typeof c === 'string' && CMD_RE.test(c);

export function cliPage(cmds: ZtcCommand[] | null): string {
	const list = cmds || [];
	return `<div class="section-head" style="margin-bottom:18px"><div><span class="eyebrow">Zero Trust lab · Containers + Tunnel · Phase 4C</span><h2 style="font-size:34px">A CLI with no secrets, and an app with no address.</h2>
<p>Both run in Cloudflare Containers. The CLI container is <b>offline</b>: it can reach exactly one Worker-handled hostname, and the Worker attaches the service token on the way out. The private wiki is reachable only through Cloudflare Tunnel, from WARP devices.</p></div><a class="btn ghost" href="/">← Lab home</a></div>

<div class="card ztc">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-compute)">${icon('containers', 20)}</span><div><b>cfplat CLI · read-only</b><span class="kv">cfplat-ztc · CfplatCli · managed image cloudflare/debian-trixie · lite · enableInternet:false</span></div><span class="spacer"></span><span class="verity OBSERVED">OBSERVED</span></div>
<div class="m2mflow">
<span style="--c:var(--c-compute)">${icon('containers', 16)} container: GET http://m2m.cfplat/whoami</span><i>→</i>
<span style="--c:var(--c-compute)">${icon('workers', 16)} outbound handler (cfplat-ztc)</span><i>→</i>
<span style="--c:var(--c-compute)">${icon('workers', 16)} broker (cfplat-zt) adds token</span><i>→</i>
<span style="--c:var(--c-sase)">${icon('access', 16)} Access · cfplat-api-m2m</span><i>→</i>
<span style="--c:var(--c-storage)">${icon('d1', 16)} /m2m</span>
</div>
${
	list.length
		? `<div class="clibtns">${list.map((c) => `<button class="btn ghost clib" type="button" data-cmd="${e(c.name)}" title="${e(c.shows)}"><code>${e(c.name)}</code><span>${e(c.desc)}</span></button>`).join('')}</div>`
		: '<div class="warn">cfplat-ztc is not reachable (service binding missing or not deployed).</div>'
}
<pre class="term" id="term"><span class="tp">cfplat@container</span>:~$ <span class="kv">pick a command above. The first run cold-starts the container (a few seconds).</span></pre>
<p class="kv" style="font-size:12px;margin-top:8px">No free text: the browser sends only a command name, which cfplat-ztc maps to a fixed argv. The container sleeps 5 minutes after the last command.</p>
</div>

<div class="card ztc" style="margin-top:18px">${corners()}
<div class="zth"><span class="zti" style="--c:var(--c-sase)">${icon('tunnel', 20)}</span><div><b>Private app over Cloudflare Tunnel · WARP only</b><span class="kv">tunnel ${e(TUNNEL_NAME)} · hostname route ${e(PRIVATE_HOST)} · cloudflared 2026.10.7 in a Container</span></div><span class="spacer"></span><span class="badge" id="tunBadge">checking…</span></div>
<div class="m2mflow">
<span style="--c:var(--c-sase)">${icon('warp', 16)} VM · WARP</span><i>→</i>
<span style="--c:var(--c-sase)">${icon('gateway', 16)} Gateway · hostname route</span><i>→</i>
<span style="--c:var(--c-sase)">${icon('tunnel', 16)} Tunnel ${e(TUNNEL_NAME)}</span><i>→</i>
<span style="--c:var(--c-compute)">${icon('containers', 16)} cloudflared container</span><i>→</i>
<span style="--c:var(--c-storage)">private wiki</span>
</div>
<div style="margin-top:14px"><button class="btn" id="tunStart" type="button">${icon('tunnel', 16)} Start connector</button> <button class="btn ghost" id="tunStop" type="button">Stop</button> <span class="kv" id="tunDetail" style="margin-left:10px"></span></div>
<ol class="kv" style="margin-top:14px;display:grid;gap:6px;font-size:13px">
<li>Start the connector and wait for <b>connected</b> (cloudflared reports at least one edge connection).</li>
<li>On the <b>VM</b> (WARP connected): open <code>http://${e(PRIVATE_HOST)}</code>. Access checks you, then the page loads through the Tunnel.</li>
<li>On your <b>host</b>: <code>nslookup ${e(PRIVATE_HOST)}</code> → no such domain. It has no public DNS at all.</li>
<li>The connector stops by itself 20 minutes after this page stops checking, and never runs longer than 30 minutes.</li>
</ol>
</div>

<style>
.ztc{padding:24px}
.zth{display:flex;gap:12px;align-items:center}
.zth b{display:block;font-family:'Inter Tight',Inter,sans-serif;font-size:16px}
.zth .kv{font-size:12px;font-family:'JetBrains Mono',monospace}
.zti{width:38px;height:38px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent);flex:0 0 auto}
.m2mflow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px}
.m2mflow span{display:inline-flex;gap:7px;align-items:center;font-size:12.5px;border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:var(--panel)}
.m2mflow svg{color:var(--c)}
.m2mflow i{font-style:normal;color:var(--mut)}
.clibtns{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
.clib{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;padding:10px 14px;height:auto}
.clib code{font-size:13px}.clib span{font-size:12px;color:var(--mut);font-weight:400}
.term{margin-top:14px;background:#0b0d12;color:#d7dbe6;border-radius:12px;padding:16px 18px;font:12.5px/1.55 'JetBrains Mono',monospace;min-height:180px;max-height:420px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.term .tp{color:#f6821f}.term .ok{color:#4ade80}.term .bad{color:#f87171}.term .kv{color:#8b92a6}
.badge.okb{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent)}
.verity{border-radius:999px;padding:2px 9px;font-size:10px;font-weight:700;letter-spacing:.04em;font-family:'JetBrains Mono',monospace;white-space:nowrap}
.verity.OBSERVED{color:var(--ok);background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 35%,transparent)}
@media (max-width:1000px){.clibtns{grid-template-columns:1fr 1fr}}
</style>
<script>
(function(){
var term=document.getElementById('term');
function line(cls, text){ var s=document.createElement('span'); if (cls) s.className=cls; s.textContent=text; term.appendChild(s); term.appendChild(document.createTextNode(String.fromCharCode(10))); term.scrollTop=term.scrollHeight; }
var busy=false;
Array.prototype.forEach.call(document.querySelectorAll('.clib'), function(b){
 b.addEventListener('click', async function(){
  if (busy) return; busy=true;
  var cmd=b.getAttribute('data-cmd');
  term.appendChild(document.createTextNode(String.fromCharCode(10))); line('tp','cfplat@container:~$ cfplat '+cmd);
  try {
   var r=await fetch('/api/cli/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cmd:cmd})});
   var d=await r.json();
   if (d.error && !d.stdout){ line('bad','error: '+d.error); }
   else {
    if (d.stdout) line('', String(d.stdout).replace(/[ ]+$/,''));
    if (d.stderr) line('bad', d.stderr);
    line(d.ok?'ok':'bad','exit '+(d.exitCode==null?'?':d.exitCode)+' · '+(d.ms==null?'?':d.ms)+' ms'+(d.coldStart?' · cold start':''));
   }
  } catch(x){ line('bad','network error'); }
  busy=false;
 });
});
var badge=document.getElementById('tunBadge'), det=document.getElementById('tunDetail'), timer=null;
function show(s){
 if (!s || s.error){ badge.textContent='unavailable'; det.textContent=(s&&s.error)||''; return; }
 badge.className='badge'+(s.ready?' okb':'');
 badge.textContent=!s.configured?'token not set':(s.ready?'● connected':(s.running?'starting…':'stopped'));
 var left=s.stopsBy?Math.max(0,Math.round((s.stopsBy-Date.now())/60000)):null;
 det.textContent=s.detail+(s.running&&left!=null?' · auto-stop in at most '+left+' min':'');
 clearTimeout(timer); if (s.running) timer=setTimeout(poll, s.ready?15000:4000);
}
async function call(method, path){ try { var r=await fetch(path,{method:method}); show(await r.json()); } catch(x){ show({error:'network error'}); } }
function poll(){ call('GET','/api/tunnel/status'); }
document.getElementById('tunStart').addEventListener('click', function(){ badge.textContent='starting…'; call('POST','/api/tunnel/start'); });
document.getElementById('tunStop').addEventListener('click', function(){ call('POST','/api/tunnel/stop'); });
poll();
})();
</script>`;
}
