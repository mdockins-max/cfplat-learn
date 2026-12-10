/** /lake on journey.md2labs.com: the Journey's own events, queried back out of Iceberg with Basin SQL (Wave 1). */
import { icon } from '../brand/cf-icons';
import { catColor, e } from '../store/html';
import { LAKE_BUCKET, LAKE_REFRESH_PER_DAY, LAKE_STREAM, LAKE_TABLE } from './lake';

const node = (ic: Parameters<typeof icon>[0], cat: string, label: string): string =>
	`<span class="n lit" style="--c:${catColor(cat)};display:inline-flex;gap:6px;align-items:center;padding:4px 10px;border:1px solid var(--c);border-radius:999px">${icon(ic, 14)}${e(label)}</span>`;

export function lakePage(): string {
	const arrow = '<span style="opacity:.6;padding:0 6px">→</span>';
	return `<h1 class="page">Journey lake <span class="kv" style="font-size:15px;font-weight:400">· Basin Pipelines → Iceberg on R2 → Basin SQL</span></h1>
<div class="card"><div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">${node('workers', 'compute', 'Journey Durable Object')}${arrow}${node('basin', 'storage', 'stream ' + LAKE_STREAM)}${arrow}${node('basin', 'storage', 'Iceberg ' + LAKE_TABLE)}${arrow}${node('r2', 'storage', 'R2 ' + LAKE_BUCKET)}${arrow}${node('basin', 'storage', 'Basin SQL')}</div>
<p class="kv" style="margin-top:10px">Every event that lights the Journey board is also written to a Basin Pipelines stream, reduced to operational fields only: hop, event name, app, timing, blocked flag, HTTP status, data center and Ray ID. Identities, prompts, model output and free-text details are never sent. The sink writes an Apache Iceberg table in R2 (Basin Catalog), and the two fixed queries below read it back with Basin SQL. New events become queryable after the sink's next flush (about a minute; the very first flush takes a few minutes).</p>
<p class="kv">Results are cached for 10 minutes and refreshed at most ${LAKE_REFRESH_PER_DAY} times a day, because every Basin SQL query bills at least 10 MB scanned. Labels: <b>DELAYED-ANALYTICS</b> (the lake trails the live board).</p></div>
<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;align-items:center"><span class="kv" id="lmeta">Loading…</span><button class="btn ghost" id="lref" type="button">Refresh</button></div><div id="lwarn"></div></div>
<div class="card" style="margin-top:14px"><h3 style="font-size:16px">Events per hop, last 24 h</h3><table><thead><tr><th>Hop</th><th>Events</th><th>Blocked</th><th>Avg ms</th><th>Max ms</th></tr></thead><tbody id="t1"></tbody></table></div>
<div class="card" style="margin-top:14px"><h3 style="font-size:16px">Blocked decisions by app and event, last 24 h</h3><table><thead><tr><th>App</th><th>Event</th><th>Count</th></tr></thead><tbody id="t2"></tbody></table></div>
<p class="kv" style="margin-top:14px"><a href="/">Back to the Journey board</a></p>
<script>
(function(){
 function el(t, txt){ var x=document.createElement(t); if (txt!=null) x.textContent=String(txt); return x; }
 function fill(id, rows, cols){
  var tb=document.getElementById(id); tb.textContent='';
  if (!rows || !rows.length){ var tr=el('tr'); var td=el('td','No rows yet.'); td.setAttribute('colspan', String(cols.length)); td.className='kv'; tr.appendChild(td); tb.appendChild(tr); return; }
  rows.forEach(function(r){ var tr=el('tr'); cols.forEach(function(c){ var v=r[c]; tr.appendChild(el('td', v==null?'-':v)); }); tb.appendChild(tr); });
 }
 function mb(b){ return b==null ? '?' : (Number(b)/1048576).toFixed(2)+' MB'; }
 function load(force){
  var meta=document.getElementById('lmeta'), warn=document.getElementById('lwarn');
  meta.textContent='Loading…'; warn.textContent='';
  fetch('/api/lake'+(force?'?refresh=1':''), {credentials:'same-origin'}).then(function(r){ return r.json(); }).then(function(d){
   var s=d.stream||{};
   var line='Stream: '+(s.bound?(s.sent+' events sent, '+s.failed+' failed since '+new Date(s.since).toISOString().slice(11,16)+' UTC'):'binding not attached');
   if (!d.available){ meta.textContent=line; warn.appendChild(el('p', d.message||d.reason||'Not available.')); fill('t1', [], [1,2,3,4,5]); fill('t2', [], [1,2,3]); return; }
   meta.textContent=line+' · queried '+new Date(d.at).toISOString().slice(11,19)+' UTC'+(d.cached?' (cached)':'')+' · scanned '+mb(d.bytesScanned)+' in '+(d.filesScanned==null?'?':d.filesScanned)+' files · '+d.budget.used+' of '+d.budget.cap+' refreshes today';
   if (d.waiting) warn.appendChild(el('p', 'The Iceberg table does not exist yet: the sink creates it on its first flush. Try again in a few minutes.'));
   (d.errors||[]).forEach(function(x){ warn.appendChild(el('p', 'Query error: '+x)); });
   fill('t1', d.byHop, ['hop','events','blocked','avg_ms','max_ms']);
   fill('t2', d.blocked, ['app','name','events']);
  }).catch(function(){ meta.textContent='Could not load the lake.'; });
 }
 document.getElementById('lref').onclick=function(){ load(true); };
 load(false);
})();
</script>`;
}
