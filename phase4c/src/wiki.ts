/** The private "wiki" served through Tunnel only. Static HTML, no scripts, synthetic content. */
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function privateWikiPage(host: string, at: string): string {
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>cfplat private wiki · ${esc(host)}</title>
<style>
body{margin:0;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;background:#0b0d12;color:#e8eaf0}
main{max-width:860px;margin:0 auto;padding:56px 28px}
.eb{font:600 12px/1 ui-monospace,Menlo,monospace;letter-spacing:.12em;color:#f6821f;text-transform:uppercase}
h1{font-size:40px;margin:14px 0 8px;letter-spacing:-.02em}
p{color:#a9afc0;line-height:1.6}
.path{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:26px 0}
.path span{border:1px solid #2a2f3d;border-radius:999px;padding:7px 13px;font-size:13px;background:#131722}
.path i{color:#5d6477;font-style:normal}
table{width:100%;border-collapse:collapse;margin-top:18px;font-size:14px}
td{padding:10px 12px;border-bottom:1px solid #222735;vertical-align:top}
td:first-child{color:#8b92a6;font-family:ui-monospace,Menlo,monospace;font-size:12.5px;white-space:nowrap;width:210px}
.synth{margin-top:26px;border:1px dashed #6b4a1f;background:#1a140c;color:#f3b878;border-radius:10px;padding:12px 16px;font-size:13px}
</style></head><body><main>
<div class="eb">cfplat · private application · Phase 4C</div>
<h1>You reached a private app.</h1>
<p>This page has <b>no public DNS record, no public IP and no listening port</b>. The hostname only resolves for devices enrolled in WARP, and the bytes only travel through Cloudflare Tunnel.</p>
<div class="path"><span>Your device · WARP</span><i>→</i><span>Gateway · hostname route</span><i>→</i><span>Cloudflare Tunnel cfplat-private</span><i>→</i><span>cloudflared in a Container</span><i>→</i><span>private origin</span></div>
<table>
<tr><td>hostname</td><td>${esc(host)}</td></tr>
<tr><td>served at</td><td>${esc(at)}</td></tr>
<tr><td>public DNS</td><td>none (NXDOMAIN off-WARP)</td></tr>
<tr><td>origin</td><td>answered inside the connector container's private network by a Worker handler. In production this is your internal server</td></tr>
</table>
<div class="synth">Synthetic demo content only. Internal runbook #42 (fictional): rotate the demo service token every 90 days.</div>
</main></body></html>`;
}
