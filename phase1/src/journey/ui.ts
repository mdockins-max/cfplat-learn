/**
 * Live Request Journey v5: vertical columns in official Ruleset Engine phase order
 * (https://developers.cloudflare.com/ruleset-engine/reference/phases-list/), developer platform on the right,
 * response row right → left back to the Browser. One grid serves two views that crossfade in place:
 *
 *   Cloudflare platform: one enclosure, one network, every check in one pass.
 *   Multi-vendor:        each box relabels to a real competing point product (names only, no logos), traffic
 *                        bounces between providers (illustrative), SIM vendor logs, sprawl score.
 *
 * The packet is the real path, driven by OBSERVED events keyed by Ray ID. Every box the packet passes adds a
 * CONFIG `phase.check` row (Cloudflare view) or a SIM vendor log row (Multi-vendor view) to the timeline.
 * Nothing is invented: WAF/DLP matches are never simulated except the SIM demo-block button.
 * NOTE: the client script is inside a TS template literal: no backticks, no "${", no backslashes.
 */
import { icon } from '../brand/cf-icons';
import { clientModel } from './model';

export function journeyPage(): string {
	const model = JSON.stringify(clientModel()).replace(/</g, '\\u003c');
	return `
<div class="jwrap">
	<div class="jbar">
		<div class="jtitle"><span class="eyebrow">Live · Cloudflare Platform Demo</span><h1>Request journey</h1></div>
		<span class="connbadge" id="conn">connecting…</span>
		<span class="qbadge" id="qbadge"></span>
		<span class="spacer"></span>
		<div class="seg arch" role="tablist" aria-label="Architecture (V)">
			<button id="tabCf" class="on" role="tab" onclick="setArch('cf')">Cloudflare platform</button><button id="tabVs" role="tab" onclick="setArch('vs')">Multi-vendor <span class="illus">illustrative</span></button>
		</div>
		<div class="seg cloudseg" id="cloudSeg" aria-label="Customer cloud">
			<button id="clAws" class="on" onclick="setCloud('aws')">AWS</button><button id="clGcp" onclick="setCloud('gcp')">GCP</button><button id="clRef" onclick="setCloud('ref')" title="Anonymized reference enterprise profile (names only)">Reference enterprise</button>
		</div>
		<div class="seg" role="group" aria-label="View">
			<button id="modeSplit" class="on" onclick="setMode('split')">Split</button><button id="modeGraph" onclick="setMode('graph')">Graph</button><button id="modeTimeline" onclick="setMode('timeline')">Timeline</button>
		</div>
		<div class="seg" role="group" aria-label="Speed">
			<button data-s="1.45" onclick="setSpeed(this)">Cinematic</button><button data-s="0.85" class="on" onclick="setSpeed(this)">Normal</button><button data-s="0.5" onclick="setSpeed(this)">Fast</button>
		</div>
		<button class="iconbtn" id="pauseBtn" onclick="togglePause()" title="Pause the flow at the next hop (Space). While paused, hover any box that lit up to see exactly what this request did there.">❚❚ Pause</button>
		<span class="obsbadge" id="obsMs" title="Sum of the per-hop times this Worker actually measured for the most recent request. Edge time before the Worker and browser time are not included."></span>
		<button class="iconbtn" id="pidBtn" onclick="togglePhaseIds()" title="Show Ruleset Engine phase IDs (P)">Phase IDs</button>
		<button class="iconbtn" onclick="demoBlock()" title="SIM: show the red block path (B)">${icon('waf', 16)} Demo block</button>
		<button class="iconbtn polbtn on" id="polBtn" onclick="togglePolicy()" title="DELAYED-ANALYTICS: replays Access logins/denials and Gateway policy hits from logs (about 1–5 min late), polled every 30 s">Policy feed · on</button>
		<button class="iconbtn" onclick="toggleFull()" title="Fullscreen (F)">⛶</button>
		<button class="iconbtn" onclick="clearEvents()" title="Clear (C)">Clear</button>
	</div>

	<div class="stage" id="stage">
		<div id="graphView" class="graphcard">
			<svg id="graph" viewBox="0 0 1940 790" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Live request journey graph"></svg>
			<div class="legend"><span><i class="lg pk"></i>request</span><span><i class="lg rs"></i>response</span><span><i class="lg bd"></i>blocked</span><span><i class="sw on"></i>applies</span><span><i class="sw def"></i>default</span><span><i class="sw off"></i>off / n/a</span><span><i class="lg cf"></i>planned / not wired</span>
			<span class="vsonly"><i class="hopdot">↯</i>provider hop (illustrative)</span>
			<span class="verity OBSERVED">OBSERVED</span><span class="verity CONFIG">CONFIG 2026-11-01</span><span class="verity SIM">SIM</span><span class="verity DELAYED-ANALYTICS">DELAYED</span><span class="kv mono" id="polState">policy feed · starting</span></div>
		</div>
		<div class="split" id="split" title="Drag to resize"></div>
		<div id="tlPanel" class="tlcard">
			<div class="tlhead">
				<b>Timeline</b><span class="kv" id="eventCount">0 events</span>
				<div class="seg mini" role="group" aria-label="Filter"><button id="fAll" class="on" onclick="setTlFilter('all')">All checks</button><button id="fObs" onclick="setTlFilter('obs')">Observed only</button></div>
				<span class="spacer"></span>
				<span class="kv">Open <a class="link" href="https://store.md2labs.com" target="_blank" rel="noopener">the Store</a> in another window. Every request shows up here.</span>
			</div>
			<div class="tlscroll"><table class="tl" id="tlTable"><thead><tr><th style="width:110px">Time</th><th style="width:150px">Hop</th><th style="width:200px">Event</th><th>Detail</th><th style="width:60px">ms</th><th style="width:140px">Ray</th><th style="width:100px">Verity</th></tr></thead>
			<tbody id="tlBody"></tbody></table>
			<div class="tlempty" id="tlEmpty">Waiting for requests. Browse, buy, or ask the shopping assistant in the Store and each hop appears here as it animates.</div></div>
		</div>
	</div>

	<div class="jfoot">
		<button class="iconbtn" onclick="loadAnalytics()">${icon('analytics', 16)} Delayed analytics ▸</button>
		<span class="disc" id="disc"></span>
		<span class="spacer"></span>
		<span class="kv mono">Pause (Space) then hover a lit box for what this request did there · V view · F fullscreen · B demo block · P phase IDs · C clear · 1/2/3 speed</span>
	</div>
	<div id="analyticsBox" class="ztcard" style="display:none"><div id="analytics" class="kv">Zone GraphQL analytics (24h) are loaded on demand, always labelled DELAYED, and never mixed with OBSERVED events.</div></div>
	<div id="jtip" class="jtip" hidden></div>
</div>
<script type="application/json" id="jmodel">${model}</script>
<style>
main.wide{padding-bottom:14px;padding-top:14px}
[data-section=Journey] .ubar{display:none}
[data-section=Journey] .nav{max-width:1600px;padding-top:10px;padding-bottom:10px}
.jwrap{max-width:1600px;margin:0 auto;--resp:#3b8bff;--vend:#8f7cf7;--vend-ink:color-mix(in srgb,#8f7cf7 72%,var(--txt));--hop:#e2a03a}
.jbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.jtitle h1{font-size:22px;font-weight:600;line-height:1.1;margin-top:3px}
.jtitle{margin-right:10px}
.connbadge,.qbadge{font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:600;color:var(--mut);border:1px solid var(--line2);border-radius:999px;padding:4px 11px}
.connbadge.live{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 45%,transparent)}
.qbadge:empty{display:none}
.obsbadge{font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:600;color:var(--info);border:1px solid color-mix(in srgb,var(--info) 35%,transparent);border-radius:999px;padding:4px 11px}
.obsbadge:empty{display:none}
.seg{display:inline-flex;border:1px solid var(--line2);border-radius:999px;padding:3px;background:var(--panel)}
.seg button{border:0;background:transparent;color:var(--mut);font:500 13px Inter,sans-serif;padding:6px 13px;border-radius:999px;cursor:pointer;transition:all .2s}
.seg button.on{background:var(--txt);color:var(--bg)}
.seg.arch button.on#tabCf{background:var(--acc);color:#fff}
.seg.arch button.on#tabVs{background:var(--vend);color:#fff}
.seg .illus{font:600 9px 'JetBrains Mono',monospace;letter-spacing:.06em;opacity:.75;margin-left:4px;text-transform:uppercase}
.seg.mini button{font-size:11.5px;padding:3px 10px}
.cloudseg{opacity:0;pointer-events:none;transform:translateX(-6px);transition:all .35s}
.cloudseg.show{opacity:1;pointer-events:auto;transform:none}
#pidBtn.on{border-color:var(--acc);color:var(--acc-ink)}
.stage{--gh:66fr;display:grid;grid-template-rows:var(--gh) 8px minmax(120px,34fr);height:calc(100vh - 186px);min-height:600px}
.stage.modeGraph{grid-template-rows:1fr}.stage.modeGraph #tlPanel,.stage.modeGraph .split{display:none}
.stage.modeTimeline{grid-template-rows:1fr}.stage.modeTimeline #graphView,.stage.modeTimeline .split{display:none}
.stage:fullscreen{background:var(--bg);padding:22px;height:100vh}
.split{cursor:row-resize;position:relative}
.split::after{content:'';position:absolute;left:50%;top:2px;width:56px;height:4px;margin-left:-28px;border-radius:2px;background:var(--line2)}
.split:hover::after{background:var(--acc)}
.graphcard{position:relative;display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);border-radius:16px;overflow:hidden;min-height:0;
background-image:radial-gradient(var(--dots) 1px,transparent 1.2px);background-size:18px 18px}
#graph{width:100%;flex:1;min-height:0;display:block}
.legend{padding:4px 14px 8px;justify-content:flex-end;display:flex;gap:12px;align-items:center;font-size:11px;color:var(--mut);flex-wrap:wrap}
.legend .vsonly{display:none}.vsmode .legend .vsonly{display:inline}
.hopdot{font-style:normal;color:var(--hop);font-weight:700;margin-right:5px}
.lg{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
.lg.pk{background:var(--acc)}.lg.rs{background:var(--resp)}.lg.bd{background:var(--bad)}.lg.cf{background:repeating-linear-gradient(90deg,var(--mut) 0 4px,transparent 4px 8px)}
.sw{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}
.sw.on{background:var(--ok)}.sw.def{border:1.5px solid var(--ok)}.sw.off{background:var(--line2)}
.tlcard{background:var(--panel);border:1px solid var(--line);border-radius:16px;display:flex;flex-direction:column;min-height:0;overflow:hidden}
.tlhead{display:flex;gap:12px;align-items:center;padding:9px 16px;border-bottom:1px solid var(--line)}
.tlhead b{font-family:'Inter Tight',Inter,sans-serif;font-size:15px}
.tlscroll{overflow:auto;flex:1;min-height:0}
.tlempty{padding:26px 16px;text-align:center;color:var(--mut);font-size:13.5px}
.tl th{position:sticky;top:0;background:var(--panel);z-index:1;font-size:11px;padding:8px 12px}
.tl td{font-size:12.5px;padding:6px 12px;border-bottom:1px solid var(--line)}
.tl tbody tr{animation:rowin .45s ease}
.tl tbody tr.fresh td{background:color-mix(in srgb,var(--acc) 8%,transparent)}
.tl tbody tr.chk td{padding-top:4px;padding-bottom:4px}
.tl tbody tr.chk .evname{color:var(--txt2);font-weight:400}
.tl tbody tr.vlog td{background:color-mix(in srgb,var(--vend) 5%,transparent)}
.tl tbody tr.vlog .line{color:var(--vend-ink);white-space:pre-wrap;word-break:break-all}
.tl.obsonly tr.chk{display:none}
.tl tbody tr.blocked td{background:var(--bad-soft)}
.tl tbody tr.blocked td:first-child{box-shadow:inset 3px 0 0 var(--bad)}
.tl tbody tr.blocked .evname{color:var(--bad);font-weight:600}
@keyframes rowin{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.tl .evname{font-weight:500}
.tl .mono{font-family:'JetBrains Mono',monospace;font-size:11.5px}
.hop{display:inline-flex;gap:6px;align-items:center;font-size:11px;font-weight:600;border-radius:7px;padding:3px 8px;color:var(--c);background:color-mix(in srgb,var(--c) 11%,transparent);white-space:nowrap}
.hop.blocked{color:var(--bad);background:var(--bad-soft)}
.verity{border-radius:999px;padding:2px 9px;font-size:10px;font-weight:700;letter-spacing:.04em;font-family:'JetBrains Mono',monospace;white-space:nowrap}
.verity.OBSERVED{color:var(--ok);background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 35%,transparent)}
.verity.DELAYED-ANALYTICS{color:var(--info);background:color-mix(in srgb,var(--info) 10%,transparent);border:1px solid color-mix(in srgb,var(--info) 35%,transparent)}
.verity.CONFIG{color:var(--mut);background:color-mix(in srgb,var(--mut) 10%,transparent);border:1px solid color-mix(in srgb,var(--mut) 35%,transparent)}
.verity.SIM{color:#c27c0e;background:#c27c0e14;border:1px solid #c27c0e55}
.jfoot{display:flex;gap:12px;align-items:center;margin-top:12px}
.disc{font-size:11px;color:var(--mut);max-width:760px;line-height:1.4;opacity:0;transition:opacity .6s}
.vsmode ~ .jfoot .disc,.jwrap.vs .disc{opacity:1}
.ztcard{margin-top:10px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
/* ---------- graph ---------- */
.cfx,.vx{transition:opacity .9s cubic-bezier(.4,0,.2,1);transition-delay:calc(var(--d,0)*55ms)}
.vx{opacity:0;pointer-events:none}
#graph.vs .vx{opacity:1;pointer-events:auto}
#graph.vs .cfx{opacity:0;pointer-events:none}
#graph.vs.gcp .vaws{opacity:0}
#graph.vs:not(.gcp) .vgcp{opacity:0}
.band{fill:var(--mut);font:600 11.5px 'JetBrains Mono',monospace;letter-spacing:.1em;text-anchor:middle}
.band1{fill:var(--acc-ink);font:700 12px 'JetBrains Mono',monospace;letter-spacing:.14em;text-anchor:middle}
.band1.v{fill:var(--vend-ink)}
.encl{fill:color-mix(in srgb,var(--acc) 2.5%,transparent);stroke:var(--acc);stroke-opacity:.5;stroke-width:1.4;stroke-dasharray:9 7}
.dc-rect{fill:color-mix(in srgb,var(--acc) 3%,transparent);stroke:var(--acc);stroke-opacity:.45;stroke-width:1.2}
#graph.vs .dc-rect{stroke:var(--vend);fill:color-mix(in srgb,var(--vend) 4%,transparent);stroke-dasharray:7 5}
.dc-rect{transition:stroke .9s,fill .9s}
.dc-tab{fill:var(--acc);transition:fill .9s}
#graph.vs .dc-tab{fill:var(--vend)}
.dc-label{fill:#fff;font:700 11px 'JetBrains Mono',monospace;letter-spacing:.08em}
.ext-label{fill:var(--mut);font:600 10px 'JetBrains Mono',monospace;letter-spacing:.1em;text-anchor:middle}
.edge{fill:none;stroke:var(--line2);stroke-width:1.6;transition:stroke .4s,stroke-width .4s,opacity .9s}
.edge.bus{stroke-width:2.1}
.edge.cfg{stroke-dasharray:5 6}
.polbtn.on{border-color:var(--info);color:var(--info)}
.edge.dev{stroke-dasharray:2 5;opacity:.55}
.edge.dev.lit{opacity:1}
.edge.cfg.cfx{opacity:.6}
.edge.lit{stroke:color-mix(in srgb,var(--acc) 55%,var(--line2));stroke-width:2.4}
.edge.sedge{stroke:color-mix(in srgb,var(--vend) 45%,var(--line2))}
.edge.sedge.bus2{stroke-dasharray:3 5}
.trail{fill:none;stroke:var(--acc);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--acc) 70%,transparent));transition:opacity .9s}
.trail.bad{stroke:var(--bad);filter:drop-shadow(0 0 5px color-mix(in srgb,var(--bad) 70%,transparent))}
.pkt{fill:var(--acc);filter:drop-shadow(0 0 7px var(--acc))}
.pkt.resp{fill:var(--resp);filter:drop-shadow(0 0 7px var(--resp))}
.pkt-halo.resp{fill:var(--resp)}
.trail.resp{stroke:var(--resp);filter:drop-shadow(0 0 5px color-mix(in srgb,var(--resp) 70%,transparent))}
.sweep.resp{fill:var(--resp)}
.sweepEdge.resp{fill:var(--resp);filter:drop-shadow(0 0 6px var(--resp))}
.node.hotresp .box{stroke:var(--resp);stroke-width:2;stroke-dasharray:none}
.node.hotresp .badge{stroke:var(--resp);fill:var(--resp)}.node.hotresp .badgex{fill:#fff}
.pkt.bad{fill:var(--bad);filter:drop-shadow(0 0 7px var(--bad))}
.pkt-halo{fill:var(--acc);opacity:.22}
.pkt-halo.bad{fill:var(--bad)}
.node .box{fill:var(--panel);stroke:var(--line2);stroke-width:1.3;transition:stroke .9s,filter .3s,opacity .3s}
#graph.vs .node.hasv .box{stroke:color-mix(in srgb,var(--vend) 65%,var(--line2));stroke-dasharray:6 4}
.node.cfg .box{stroke-dasharray:5 4}
.node.ph4 .box{stroke-dasharray:3 4;fill:color-mix(in srgb,var(--c-sase) 4%,var(--panel))}
.node.plan .box{stroke-dasharray:3 4;fill:color-mix(in srgb,var(--mut) 5%,var(--panel))}
.node.plan .cfx{opacity:.82}
#graph.vs .node.gapv .box{stroke:var(--hop);stroke-dasharray:2 4;fill:color-mix(in srgb,var(--hop) 5%,var(--panel))}
#graph.vs .node.gapv .mt{fill:color-mix(in srgb,var(--hop) 14%,var(--panel));stroke:var(--hop)}
#graph.vs .node.gapv .lbl{fill:color-mix(in srgb,var(--hop) 80%,var(--txt))}
.pfx{opacity:0;transition:opacity .6s}
#graph.vs.p-aws .pa,#graph.vs.p-gcp .pg,#graph.vs.p-ref .pr{opacity:1}
.node.st-off .ic,.node.st-na .ic{opacity:.55}
.node.st-off .cfx .lbl,.node.st-na .cfx .lbl{fill:var(--txt2)}
.node .tile{fill-opacity:.13}
.node .lbl{fill:var(--txt);font:600 13.5px 'Inter Tight',Inter,sans-serif}
.node .sub{fill:var(--mut);font:400 11px Inter,sans-serif}
.node .pid{fill:var(--mut);font:500 9.5px 'JetBrains Mono',monospace}
.node .vsub{fill:var(--vend-ink);font:500 10px 'JetBrains Mono',monospace;opacity:.9}
.node .gh{fill:var(--txt);font:600 13.5px 'Inter Tight',Inter,sans-serif}
.node .ghs{fill:var(--mut);font:500 10px 'JetBrains Mono',monospace;text-anchor:end}
.node .rw{font:500 10.5px Inter,sans-serif;fill:var(--txt2);transition:fill .2s,opacity .9s}
.node .rw.pidmode{font:500 9px 'JetBrains Mono',monospace}
.node .rw.st-off,.node .rw.st-na{fill:var(--mut)}
.node .rw.vrow{fill:var(--vend-ink);font:500 10px 'JetBrains Mono',monospace}
.node .rdot.on{fill:var(--ok)}.node .rdot.def{fill:none;stroke:var(--ok);stroke-width:1.4}.node .rdot.off,.node .rdot.na{fill:var(--line2)}
.node .rw.flash{fill:var(--acc-ink)}
.node .rbar{fill:var(--acc);opacity:0;transition:opacity .35s}
.node .rbar.flash{opacity:.13}
.node .tag{font:700 8.5px 'JetBrains Mono',monospace;letter-spacing:.08em}
.node .tag.on,.node .tag.always{fill:var(--ok)}.node .tag.def{fill:var(--mut)}.node .tag.off,.node .tag.na{fill:var(--mut);opacity:.8}.node .tag.cfg{fill:var(--mut)}.node .tag.ph4{fill:var(--c-sase)}.node .tag.plan{fill:var(--mut);letter-spacing:.1em}
.node .vmode{font:700 8px 'JetBrains Mono',monospace;letter-spacing:.06em;fill:var(--vend-ink);text-anchor:end}
.node .mt{fill:color-mix(in srgb,var(--vend) 16%,var(--panel));stroke:color-mix(in srgb,var(--vend) 60%,transparent);stroke-width:1}
.node .mtx{fill:var(--vend-ink);font:700 10px 'JetBrains Mono',monospace;text-anchor:middle}
.node .badge{fill:var(--panel);stroke:var(--line2);stroke-width:1.2;transition:stroke .3s,fill .3s}
.node .badgex{fill:var(--mut);font:700 9px 'JetBrains Mono',monospace;text-anchor:middle}
.node.hot .badge{stroke:var(--acc);fill:var(--acc)}.node.hot .badgex{fill:#fff}
.node .led{fill:var(--line2);transition:fill .3s}
.node .cn{fill:var(--acc2);stroke:var(--panel);stroke-width:1.5;opacity:0;transition:opacity .25s}
.node.hot .box{stroke:var(--acc);stroke-width:2;opacity:1;stroke-dasharray:none}
.node.hot .led{fill:var(--acc)}
.node.hot .cn{opacity:1}
.node.glide .box{stroke:color-mix(in srgb,var(--acc) 45%,var(--line2))}
.node.processing .box{animation:proc .9s ease-in-out infinite}
@keyframes proc{0%,100%{filter:drop-shadow(0 0 4px color-mix(in srgb,var(--acc) 30%,transparent))}50%{filter:drop-shadow(0 0 18px color-mix(in srgb,var(--acc) 85%,transparent))}}
.node.bad .box{stroke:var(--bad);stroke-width:2.2}
.node.bad .led,.node.bad .cn{fill:var(--bad)}
.node.bad.processing .box{animation:procbad .8s ease-in-out infinite}
@keyframes procbad{0%,100%{filter:drop-shadow(0 0 5px color-mix(in srgb,var(--bad) 35%,transparent))}50%{filter:drop-shadow(0 0 20px color-mix(in srgb,var(--bad) 95%,transparent))}}
.sweep{fill:var(--acc);fill-opacity:.12;pointer-events:none}
.sweep.bad{fill:var(--bad);fill-opacity:.16}
.sweep.glide{fill-opacity:.07}
.sweepEdge{fill:var(--acc);opacity:0;pointer-events:none;filter:drop-shadow(0 0 6px var(--acc))}
.sweepEdge.bad{fill:var(--bad);filter:drop-shadow(0 0 6px var(--bad))}
.stat{font:600 11px 'JetBrains Mono',monospace;text-anchor:middle;fill:var(--acc-ink);opacity:0;transition:opacity .35s;pointer-events:none}
.stat.show{opacity:1}.stat.bad{fill:var(--bad)}
.statbg{fill:var(--panel);stroke:color-mix(in srgb,var(--acc) 50%,transparent);stroke-width:1;opacity:0;transition:opacity .35s;pointer-events:none}
.statbg.show{opacity:1}.statbg.bad{stroke:var(--bad)}
.bchip circle{fill:var(--panel);stroke:var(--hop);stroke-width:1.4}
.bchip text{fill:var(--hop);font:700 10px Inter,sans-serif;text-anchor:middle}
.ripple{fill:none;stroke:var(--hop);stroke-width:2;pointer-events:none}
.hoptxt{fill:var(--hop);font:700 10.5px 'JetBrains Mono',monospace;text-anchor:middle;pointer-events:none;transition:opacity .6s}
.score .sbg{fill:var(--panel);stroke:var(--line2);stroke-width:1.2}
#graph.vs .score .sbg{stroke:color-mix(in srgb,var(--vend) 55%,var(--line2))}
.score .st{font:700 10.5px 'JetBrains Mono',monospace;letter-spacing:.1em;fill:var(--acc-ink)}
.score .st.v{fill:var(--vend-ink)}
.score .sl{font:500 11.5px Inter,sans-serif;fill:var(--txt2)}
.score .sv{font:700 13px 'Inter Tight',Inter,sans-serif;fill:var(--txt);text-anchor:end}
.score .sv.v{fill:var(--vend-ink)}
.score .strack{fill:var(--line)}
.score .sbar{fill:var(--acc)}
#graph.vs .score .sbar{fill:var(--vend)}
.score .sbar{transition:fill .9s}
.score .sn{font:400 9.5px Inter,sans-serif;fill:var(--mut)}
.disc2{font:400 10px Inter,sans-serif;fill:var(--mut)}
.chip rect{fill:none;stroke:var(--line2);stroke-width:1;transition:fill .3s,stroke .3s}
.chip .chipx{fill:var(--mut);font:700 8px 'JetBrains Mono',monospace;letter-spacing:.06em;text-anchor:middle;transition:fill .3s}
.chip.on rect{fill:color-mix(in srgb,var(--ok) 15%,transparent);stroke:var(--ok)}.chip.on .chipx{fill:var(--ok)}
.chip.bad rect{fill:var(--bad-soft);stroke:var(--bad)}.chip.bad .chipx{fill:var(--bad)}
/* paused-inspection panel: what one request did in one box */
.jtip{position:fixed;z-index:70;width:min(430px,44vw);background:color-mix(in srgb,var(--panel) 94%,#000);border:1px solid var(--line2);border-radius:12px;padding:11px 13px;box-shadow:0 16px 44px #0009;pointer-events:none;color:var(--txt);font:400 12px/1.5 Inter,sans-serif}
.jtip[hidden]{display:none}
.jtip h4{margin:0;font:600 13px Inter,sans-serif;display:flex;align-items:center;gap:7px}
.jtip h4 .pid{font:400 9.5px 'JetBrains Mono',monospace;color:var(--mut);margin-left:auto}
.jtip .hint{color:var(--mut);font-size:11px;margin-top:3px}
.jtip .row{margin-top:8px;padding-top:8px;border-top:1px solid var(--line)}
.jtip .row:first-of-type{margin-top:6px;padding-top:0;border-top:0}
.jtip .row .top{display:flex;align-items:center;gap:6px;margin-bottom:2px}
.jtip .row .nm{font:600 10.5px 'JetBrains Mono',monospace;color:var(--mut);letter-spacing:.02em}
.jtip .row .ms{margin-left:auto;font:600 10.5px 'JetBrains Mono',monospace;color:var(--info)}
.jtip .say{color:var(--txt)}
.jtip .kv2{color:var(--mut);font:400 10.5px 'JetBrains Mono',monospace;margin-top:2px;word-break:break-word}
.jtip .tot{margin-top:9px;padding-top:7px;border-top:1px solid var(--line2);color:var(--mut);font-size:11px}
.jtip .tot b{color:var(--txt)}
#pauseBtn.on{border-color:var(--hop);color:var(--hop)}
</style>
<script>
(function(){
var M=JSON.parse(document.getElementById('jmodel').textContent);
var SVGNS='http://www.w3.org/2000/svg';
var CATC={client:'var(--acc)',network:'var(--c-network)',security:'var(--c-security)',sase:'var(--c-sase)',compute:'var(--c-compute)',storage:'var(--c-storage)',ai:'var(--c-ai)',ext:'var(--mut)'};
var GLYPH={
 browser:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3.5 3 13.5 0 17M12 3.5c-3 3.5-3 13.5 0 17"/>',
 rules:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
 compress:'<path d="M8 3.5l4 4 4-4M8 20.5l4-4 4 4M4 12h16"/>',
 model:'<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M10 2.5v3M14 2.5v3M10 18.5v3M14 18.5v3M2.5 10h3M2.5 14h3M18.5 10h3M18.5 14h3"/>',
 code:'<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>',
 cloud:'<path d="M7 18h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 18z"/>',
 shieldcode:'<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z"/><path d="M10 10l-2 2 2 2M14 10l2 2-2 2"/>',
 fingerprint:'<path d="M12 4a7 7 0 0 0-7 7v2M19 11a7 7 0 0 0-3.5-6M9 20c1.5-2 2-4.5 2-7a1 1 0 0 1 2 0c0 3-.6 5.8-2 8M15.5 19.5c.6-1.8 1-3.9 1-6.5a4.5 4.5 0 0 0-9 0v1"/>',
 crawl:'<rect x="6" y="8" width="12" height="10" rx="3"/><path d="M12 4v4M9.5 12.5h.01M14.5 12.5h.01M3 13h3M18 13h3"/>',
 server:'<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/><path d="M8 7h.01M8 17h.01"/>',
 mail:'<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 7l8 6 8-6"/>',
 branch:'<circle cx="6.5" cy="5.5" r="2.2"/><circle cx="6.5" cy="18.5" r="2.2"/><circle cx="17.5" cy="7.5" r="2.2"/><path d="M6.5 7.7v8.6M17.5 9.7c0 4.3-4.5 4.6-9.4 7.2"/>',
 image:'<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M5 17l5-5 4 4 2-2 3 3"/>'
};
var NB={}, ALL=M.boxes, REQ=M.req, RESP=M.resp, CROSS={};
M.cross.forEach(function(k){ CROSS[k]=1; });
ALL.forEach(function(n){ n.L=n.x; n.T=n.top; n.R=n.x+n.w; n.Bm=n.top+n.h; n.cx=n.x+n.w/2; n.cy=n.top+n.h/2; n.d=Math.round(n.x/180); NB[n.id]=n; });
var VS=false, CLOUD='aws';
function VEND(id){ var n=NB[id]; return n && n.v ? M.vendors[n.v] : null; }
function isBy(v){ return v!==null && typeof v==='object' && !Array.isArray(v) && v.aws!==undefined && v.gcp!==undefined; }
/* the reference enterprise runs on AWS, so cloud-dependent vendor text falls back to the AWS variant */
function pk(v){ return isBy(v) ? v[CLOUD==='ref'?'aws':CLOUD] : v; }
var BASEV={}; ALL.forEach(function(n){ BASEV[n.id]={v:n.v, vsub:n.vsub}; });
/* swap every box to the profile's vendor; the reference profile changes crossings, so the graph is rebuilt */
function applyProfile(p){
 var ref=p==='ref';
 ALL.forEach(function(n){ var b=BASEV[n.id]; if (ref && M.ref.map[n.id]!==undefined){ n.v=M.ref.map[n.id]; n.vsub=M.ref.vsub[n.id]; } else { n.v=b.v; n.vsub=b.vsub; } });
 CROSS={}; (ref?M.ref.cross:M.cross).forEach(function(k){ CROSS[k]=1; });
}

/* ---------- geometry ---------- */
function aR(n,o){ return [n.R, n.cy+(o||0)]; }
function aL(n,o){ return [n.L, n.cy+(o||0)]; }
function aT(n,o){ return [n.cx+(o||0), n.T]; }
function aB(n,o){ return [n.cx+(o||0), n.Bm]; }
var PTS={}, SPLIT={};
/* boxes not on the path (off / not applicable / pass-through, M.skipped) are never crossed: edges route around any box in between */
function boxBetween(a,c){ return ALL.some(function(n){ return n.col===a.col && n.id!==a.id && n.id!==c.id && n.T>Math.min(a.T,c.T) && n.T<Math.max(a.T,c.T); }); }
function boxAbove(c){ return ALL.some(function(n){ return n.col===c.col && n.id!==c.id && n.Bm<=c.T; }); }
function splitPts(p){
 var segs=[], tot=0, i;
 for (i=1;i<p.length;i++){ var l=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]); segs.push(l); tot+=l; }
 var half=tot/2, acc=0;
 for (i=0;i<segs.length;i++){
  if (acc+segs[i]>=half){ var t=(half-acc)/(segs[i]||1); var a=p[i], b=p[i+1]; var m=[a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
   return {p1:p.slice(0,i+1).concat([m]), p2:[m].concat(p.slice(i+1)), bp:m}; }
  acc+=segs[i];
 }
 return {p1:p, p2:[p[p.length-1]], bp:p[p.length-1]};
}
function defPaths(){
 var b=NB.browser, dns=NB.dns, d4=NB.ddos4, op=NB.onprem, w=NB.worker, r1=NB[RESP[1]], rl=NB[RESP[RESP.length-2]], i, a, c, k;
 /* every packet meets network-layer DDoS first (incl. the DNS query), then DNS answers, then TLS */
 PTS['browser>ddos4']=[aR(b,-8),[176,b.cy-8],[176,d4.cy],aL(d4)];
 /* Multi-vendor: the DNS answer comes from the on-prem grid, a separate round trip, drawn on the edge that enters DNS */
 SPLIT['ddos4>dns']={p1:[aR(d4,-8),[d4.R+14,d4.cy-8],[d4.R+14,60],[op.cx+16,60],aT(op,16)], p2:[aT(op,-16),[op.cx-16,68],[d4.R+22,68],[d4.R+22,dns.cy],aR(dns)], bp:[op.cx,op.T], onprem:true};
 for (i=1;i<REQ.length-1;i++){
  a=NB[REQ[i]]; c=NB[REQ[i+1]]; k=REQ[i]+'>'+REQ[i+1];
  /* into the Worker: straight across from the CDN column, otherwise over the top lane so no unused CDN box is crossed */
  if (c.id==='worker') PTS[k]=a.col==='cdn' ? [aR(a),[1211,a.cy],[1211,c.cy-12],aL(c,-12)] : [aR(a),[a.R+20,a.cy],[a.R+20,78],[1211,78],[1211,c.cy-12],aL(c,-12)];
  else if (a.id==='access') PTS[k]=(a.cy>=c.T && a.cy<=c.Bm) ? [aR(a),[c.L,a.cy]] : [aR(a),[a.R+20,a.cy],[a.R+20,c.cy],aL(c)];
  /* same column: straight down, or around the right side when a skipped box sits between */
  else if (a.col===c.col) PTS[k]=boxBetween(a,c) ? [aR(a),[a.R+10,a.cy],[a.R+10,c.cy],aR(c)] : [aB(a),aT(c)];
  else { var y=a.Bm+7, gx=a.R+28; PTS[k]=boxAbove(c) ? [aB(a),[a.cx,y],[gx,y],[gx,c.cy],aL(c)] : [aB(a),[a.cx,y],[gx,y],[gx,78],[c.cx,78],aT(c)]; }
  if (CROSS[k]) SPLIT[k]=splitPts(a.col===c.col && c.id!=='worker' ? [aR(a),[a.R+10,a.cy],[a.R+10,c.cy],aR(c)] : PTS[k]);
 }
 /* Worker → the first response phase that applies (lane above the response row, clear of unused phases) */
 k='worker>'+r1.id; PTS[k]=[aL(w,12),[1230,w.cy+12],[1230,620],[r1.cx,620],aT(r1)];
 if (CROSS[k]) SPLIT[k]=splitPts(PTS[k]);
 for (i=1;i<RESP.length-2;i++){
  a=NB[RESP[i]]; c=NB[RESP[i+1]]; k=RESP[i]+'>'+RESP[i+1];
  var adj=(a.L-c.R)<=20;
  PTS[k]=adj ? [aL(a),aR(c)] : [aB(a,-20),[a.cx-20,a.Bm+12],[c.cx+20,a.Bm+12],aB(c,20)];
  if (CROSS[k]) SPLIT[k]=splitPts(adj ? [[a.L+18,a.Bm],[a.L+18,a.Bm+16],[c.R-18,c.Bm+16],[c.R-18,c.Bm]] : PTS[k]);
 }
 /* last response phase that applies → Browser; under the row when an unused phase sits in between (the score panel sits above it) */
 var rowLeft=ALL.some(function(n){ return n.col===rl.col && n.R<=rl.L; });
 k=rl.id+'>browser'; PTS[k]=rowLeft ? [aB(rl),[rl.cx,rl.Bm+12],[b.cx,rl.Bm+12],aB(b)] : [aL(rl),[b.cx,rl.cy],aB(b)];
 PTS['browser>turnstile']=[aT(b),aB(NB.turnstile)];
 var d1=NB.d1, kv=NB.kv, r2=NB.r2, q=NB.queue, wf=NB.workflow, gw=NB.gateway, wai=NB.workersai, an=NB.anthropic, oa=NB.openai, vz=NB.vectorize, ct=NB.containers;
 PTS['worker>d1']=[aR(w,-6),aL(d1,-6)];
 [kv,r2,q].forEach(function(n){ PTS['worker>'+n.id]=[aR(w,8),[1404,w.cy+8],[1404,n.cy],aL(n)]; });
 PTS['worker>gateway']=[[w.cx+20,w.T],[w.cx+20,100],[gw.cx-20,100],[gw.cx-20,gw.T]];
 PTS['gateway>workersai']=[aB(gw),aT(wai)];
 PTS['gateway>anthropic']=[aR(gw,-6),[1776,gw.cy-6],[1776,an.cy],aL(an)];
 PTS['gateway>openai']=[aR(gw,8),[1758,gw.cy+8],[1758,oa.cy],aL(oa)];
 PTS['queue>workflow']=[aL(q,6),[1396,q.cy+6],[1396,wf.cy+6],aR(wf,6)];
 PTS['workflow>d1']=[aR(wf,-6),[1396,wf.cy-6],[1396,d1.cy+8],aL(d1,8)];
 PTS['workflow>kv']=[aR(wf,-1),aL(kv,-1)];
 PTS['worker>containers']=[aL(w,12),[1230,w.cy+12],[1230,ct.cy],aL(ct)];
 PTS['worker>vectorize']=[aR(w,8),[1404,w.cy+8],[1404,327],[1570,327],[1570,vz.cy],aL(vz)];
 /* Phase 6 (cfplat-bank): Images + Hyperdrive are live; the bank Worker starts its Workflow directly (no queue) */
 [NB.images, NB.hyperdrive].forEach(function(n){ PTS['worker>'+n.id]=[aR(w,8),[1404,w.cy+8],[1404,n.cy],aL(n)]; });
 PTS['worker>workflow']=[aB(w,-34),aT(wf,-34)];
 var hd=NB.hyperdrive; PTS['workflow>hyperdrive']=[aR(wf,12),[1399,wf.cy+12],[1399,hd.cy-8],aL(hd,-8)];
 /* build-out 7 (cfplat-restaurant): K2 order event stream (Worker + Workflow produce, cron consumers) and the Agents SDK
    concierge (a Durable Object the Worker routes to; it reads D1 and calls AI Gateway itself) */
 var k2=NB.k2, ag=NB.agents;
 PTS['worker>k2']=[aR(w,8),[1404,w.cy+8],[1404,k2.cy],aL(k2)];
 PTS['workflow>k2']=[aR(wf,12),[1399,wf.cy+12],[1399,k2.cy-8],aL(k2,-8)];
 PTS['worker>agents']=[aL(w,12),[1230,w.cy+12],[1230,ag.cy],aL(ag)];
 PTS['agents>gateway']=[aB(ag,40),[ag.cx+40,ag.Bm+7],[1574,ag.Bm+7],[1574,gw.cy+28],aL(gw,28)];
 /* Wave 1: Browser Run (bank PDFs) and Artifacts (Studio outputs) sit in the AI column; their edges leave the storage bus
    along the empty rows between storage boxes. Basin (Journey lake) hangs off the compute bus like Agents. */
 var brn=NB.browserrun, art=NB.artifacts, bsn=NB.basin;
 PTS['worker>browserrun']=[aR(w,8),[1404,w.cy+8],[1404,401],[brn.L,401]];
 PTS['worker>artifacts']=[aR(w,8),[1404,w.cy+8],[1404,475],[art.L,475]];
 PTS['worker>basin']=[aL(w,12),[1230,w.cy+12],[1230,bsn.cy],aL(bsn)];
 /* Wave 2: Sandboxes + AI Search (Studio) sit under Artifacts in the AI column. Neither edge may touch the agents line
    (y=549, corner at x=1574) or it reads as Agents → box: Sandboxes shares the Artifacts row (y=475) and drops down the
    x=1567 lane to 524; AI Search uses the row between K2 (bottom 608) and the data-center tab (top 614) and climbs
    x=1567 to 587. The two x=1567 segments never meet. */
 var sbx=NB.sandbox, ais=NB.aisearch;
 PTS['worker>sandbox']=[aR(w,8),[1404,w.cy+8],[1404,475],[1567,475],[1567,sbx.cy],aL(sbx)];
 PTS['worker>aisearch']=[aR(w,8),[1404,w.cy+8],[1404,611],[1567,611],[1567,ais.cy],aL(ais)];
 /* planned services: dashed config edges only, never animated */
 [NB.emailsvc].forEach(function(n){ PTS['worker>'+n.id]=[aL(w,12),[1230,w.cy+12],[1230,n.cy],aL(n)]; });
 /* any other AI Gateway provider (or provider not reported) */
 var ao=NB.aiother; PTS['gateway>aiother']=[aR(gw,18),[1749,gw.cy+18],[1749,ao.cy],aL(ao)];
 /* device lane (Phase 4B/4C): Browser → WARP → Gateway → DLP → Tunnel. Drawn faint; animated only from the policy feed */
 var wp=NB.warp4, g4=NB.gateway4, dl=NB.dlp4, tn=NB.tunnel4;
 PTS['browser>warp4']=[aL(b,10),[10,b.cy+10],[10,64],[800,64],[800,wp.cy],aL(wp)];
 PTS['warp4>gateway4']=[aB(wp),aT(g4)];
 PTS['gateway4>dlp4']=[aB(g4),aT(dl)];
 PTS['dlp4>tunnel4']=[aB(dl),aT(tn)];
}
var CFGEDGE={'worker>containers':1,'worker>emailsvc':1};
var DEVEDGE={'browser>warp4':1,'warp4>gateway4':1,'gateway4>dlp4':1,'dlp4>tunnel4':1};
var BUSEDGE={'browser>ddos4':1}; BUSEDGE[REQ[REQ.length-2]+'>worker']=1; BUSEDGE['worker>'+RESP[1]]=1; BUSEDGE[RESP[RESP.length-2]+'>browser']=1;
function rounded(p, r){
 var d='M '+p[0][0]+' '+p[0][1];
 for (var i=1;i<p.length-1;i++){
  var a=p[i-1], c=p[i], n=p[i+1];
  var d1=Math.hypot(c[0]-a[0],c[1]-a[1]), d2=Math.hypot(n[0]-c[0],n[1]-c[1]);
  var rr=Math.min(r,d1/2,d2/2);
  if (rr<0.5){ d+=' L '+c[0]+' '+c[1]; continue; }
  var ax=c[0]-(c[0]-a[0])/d1*rr, ay=c[1]-(c[1]-a[1])/d1*rr, bx=c[0]+(n[0]-c[0])/d2*rr, by=c[1]+(n[1]-c[1])/d2*rr;
  d+=' L '+ax+' '+ay+' Q '+c[0]+' '+c[1]+' '+bx+' '+by;
 }
 var l=p[p.length-1]; return d+' L '+l[0]+' '+l[1];
}
var ADJ={};
['worker>d1','worker>kv','worker>r2','worker>queue','worker>vectorize','worker>containers','worker>gateway','queue>workflow','workflow>d1','workflow>kv','worker>images','worker>hyperdrive','worker>workflow','workflow>hyperdrive','gateway>workersai','gateway>anthropic','gateway>openai','gateway>aiother','worker>k2','workflow>k2','worker>agents','agents>gateway','worker>browserrun','worker>artifacts','worker>basin','worker>sandbox','worker>aisearch'].forEach(function(k){ var p=k.split('>'); (ADJ[p[0]]=ADJ[p[0]]||[]).push(p[1]); (ADJ[p[1]]=ADJ[p[1]]||[]).push(p[0]); });

/* ---------- build ---------- */
var DIRRESP=false; /* true while the packet is the RESPONSE (player is sequential, so one flag is safe) */
var SPEED=0.85, mode='split', ws=null, Q=[], seen={}, cursor={}, events=[], running=false, pidMode=false, LOC=0;
function $(id){ return document.getElementById(id); }
function el(tag, attrs, parent){ var x=document.createElementNS(SVGNS, tag); for (var k in attrs) x.setAttribute(k, attrs[k]); if (parent) parent.appendChild(x); return x; }
function txt(parent, cls, x, y, s){ var t=el('text',{'class':cls,x:x,y:y},parent); t.textContent=s; return t; }
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function adapt(){ return Q.length > 16 ? 0.35 : Q.length > 8 ? 0.6 : 1; }
function fit(t, maxW, minPx){
 t.__fw=maxW; t.__fm=minPx;
 if (typeof maxW==='function') maxW=maxW();
 try {
  var full=(t.__ell && t.textContent===t.__ell) ? t.__full : t.textContent; t.__full=full; t.__ell=null; t.textContent=full;
  if (!t.getComputedTextLength()) return; /* hidden (display:none): fitted again when shown */
  var fs=parseFloat(getComputedStyle(t).fontSize)||12;
  while (t.getComputedTextLength()>maxW && fs>minPx){ fs-=0.5; t.style.fontSize=fs+'px'; }
  if (t.getComputedTextLength()>maxW){ var s=full; while (s.length>1 && t.getComputedTextLength()>maxW){ s=s.slice(0,-1); var s2=s; while (s2.length>1 && s2.charAt(s2.length-1)===' ') s2=s2.slice(0,-1); t.textContent=s2+'…'; } t.__ell=t.textContent; }
 } catch (x) {}
}
function refit(t){ if (t && t.__fw){ t.style.fontSize=''; fit(t, t.__fw, t.__fm); } }
var LAYER={}, FITS=[], BARS=[], TABL={};
function sizeTab(){ try { var lab=VS?TABL[CLOUD]:TABL.cf; TABL.tab.setAttribute('width', lab.getComputedTextLength()+24); } catch (x) {} }
function tagText(st){ return st==='on'?'APPLIES':st==='always'?'ALWAYS ON':st==='def'?'DEFAULT':st==='na'?'N/A HERE':'OFF'; }
var MODETAG={oob:'OUT-OF-BAND',agent:'BROWSER AGENT',edge:'EDGE PLUG-IN',onprem:'ON-PREM',dc:'',inline:'',gap:'GAP'};
function drawIcon(g, n, x, y, s){
 var col=CATC[n.cat];
 if (n.icon){ el('use',{href:'#cf-'+n.icon,x:x,y:y,width:s,height:s,'class':'ic',style:'color:'+col},g); }
 else { var gg=el('g',{'class':'ic',transform:'translate('+x+','+y+') scale('+(s/24)+')',fill:'none',stroke:col,'stroke-width':'1.9','stroke-linecap':'round','stroke-linejoin':'round'},g); gg.innerHTML=GLYPH[n.glyph]||GLYPH.rules; }
}
/* cloud-aware vendor text: one element, or an aws + gcp pair that crossfade */
function vtext(g, cls, x, y, val, maxW, minPx){
 var out=[];
 if (isBy(val)){
  if (val.aws===val.gcp){ out.push(txt(g, cls, x, y, val.aws)); }
  else { out.push(txt(g, cls+' vx vaws', x, y, val.aws)); out.push(txt(g, cls+' vx vgcp', x, y, val.gcp)); }
 } else { out.push(txt(g, cls, x, y, val)); }
 out.forEach(function(t){ FITS.push([t, maxW, minPx||8]); });
 return out;
}
function monoTile(g, x, y, s, v){ el('rect',{'class':'mt',x:x,y:y,width:s,height:s,rx:s>26?9:6},g); var t=txt(g,'mtx',x+s/2,y+s/2+3.5,v.mono); if (s>26) t.style.fontSize='12px'; }
function build(){
 PTS={}; SPLIT={}; FITS=[]; BARS=[];
 defPaths();
 var svg=$('graph'); svg.innerHTML='';
 LAYER.bg=el('g',{},svg); LAYER.edges=el('g',{},svg); LAYER.trails=el('g',{},svg); LAYER.nodes=el('g',{},svg); LAYER.fx=el('g',{},svg);
 var bg=LAYER.bg;
 /* one enclosure (Cloudflare) */
 var encl=el('g',{'class':'cfx',style:'--d:0'},bg);
 el('rect',{x:182,y:8,width:1578,height:756,rx:22,'class':'encl'},encl);
 var cfS=M.score.cf, aS=M.score.aws, gS=M.score.gcp, rS=M.score.ref;
 var t1=el('g',{'class':'cfx',style:'--d:2'},bg); txt(t1,'band1',692,28,'CLOUDFLARE  ·  ONE NETWORK  ·  EVERY CHECK IN ONE PASS');
 var t1v=el('g',{'class':'vx',style:'--d:2'},bg);
 txt(t1v,'band1 v pfx pa',692,28,'EDGE  ·  '+aS.vendors+' VENDORS  ·  '+aS.consoles+' CONSOLES  ·  '+aS.crossings+' PROVIDER HOPS');
 txt(t1v,'band1 v pfx pg',692,28,'EDGE  ·  '+gS.vendors+' VENDORS  ·  '+gS.consoles+' CONSOLES  ·  '+gS.crossings+' PROVIDER HOPS');
 txt(t1v,'band1 v pfx pr',692,28,'REFERENCE ENTERPRISE  ·  '+rS.vendors+' VENDORS  ·  '+M.ref.gaps.length+' GAPS  ·  '+rS.crossings+' PROVIDER HOPS');
 var t2=el('g',{'class':'cfx',style:'--d:7'},bg); txt(t2,'band1',1485,28,'DEVELOPER PLATFORM  ·  SAME SERVERS');
 var t2v=el('g',{'class':'vx',style:'--d:7'},bg); txt(t2v,'band1 v pfx pa',1485,28,'YOUR AWS ACCOUNT'); txt(t2v,'band1 v pfx pg',1485,28,'YOUR GOOGLE CLOUD PROJECT'); txt(t2v,'band1 v pfx pr',1485,28,'CLOUD ACCOUNTS  ·  AWS + GOOGLE AI');
 M.cols.forEach(function(c){ txt(bg,'band',c.x+c.w/2,50,c.label); });
 /* data center */
 el('rect',{x:1220,y:80,width:530,height:546,rx:16,'class':'dc-rect'},bg); /* build-out 7: taller for K2 */
 var tab=el('rect',{x:1416,y:614,width:330,height:24,rx:6,'class':'dc-tab'},bg);
 var tc=el('g',{'class':'cfx',style:'--d:7'},bg); TABL.cf=txt(tc,'dc-label',1428,630.5,'DATA CENTER · CLOUDFLARE DEVELOPER PLATFORM');
 var tv=el('g',{'class':'vx',style:'--d:7'},bg); TABL.aws=txt(tv,'dc-label pfx pa',1428,630.5,'DATA CENTER · AWS us-east-1'); TABL.gcp=txt(tv,'dc-label pfx pg',1428,630.5,'DATA CENTER · GCP us-central1'); TABL.ref=txt(tv,'dc-label pfx pr',1428,630.5,'DATA CENTER · AWS (reference enterprise)');
 TABL.tab=tab;
 txt(bg,'ext-label',1855,160,'VIA AI GATEWAY');
 var rb=el('text',{'class':'band',x:960,y:745},bg); rb.textContent='RESPONSE  ·  every response leaves through these phases, including Cloudflare block pages  ←  back to the browser';
 /* disclaimer (Multi-vendor only) */
 var dg=el('g',{'class':'vx',style:'--d:4'},bg); var dt=txt(dg,'disc2',970,782,M.disclaimer); dt.style.textAnchor='middle'; FITS.push([dt,1700,7]);
 /* edges: shared / Cloudflare-only / Multi-vendor-only */
 Object.keys(PTS).forEach(function(k){
  var a=NB[k.split('>')[0]]; var cls='edge'+(CFGEDGE[k]?' cfg':'')+(DEVEDGE[k]?' dev':'')+(BUSEDGE[k]?' bus':'')+(SPLIT[k]?' cfx':'');
  el('path',{d:rounded(PTS[k],14),id:'e-'+k,'class':cls,style:'--d:'+(a?a.d:0)},LAYER.edges);
 });
 Object.keys(SPLIT).forEach(function(k){
  var s=SPLIT[k], a=NB[k.split('>')[0]], dd=a?a.d:0;
  el('path',{d:rounded(s.p1,12),id:'es-'+k+'-1','class':'edge vx sedge'+(s.onprem?' bus2':''),style:'--d:'+dd},LAYER.edges);
  el('path',{d:rounded(s.p2,12),id:'es-'+k+'-2','class':'edge vx sedge'+(s.onprem?' bus2':''),style:'--d:'+dd},LAYER.edges);
  if (!s.onprem){ var bc=el('g',{'class':'bchip vx',style:'--d:'+dd},LAYER.edges); var tt=el('title',{},bc); tt.textContent='Provider hop (illustrative): traffic leaves one vendor network for the next, adding a TLS handshake and an Internet round trip.'; el('circle',{cx:s.bp[0],cy:s.bp[1],r:8},bc); txt(bc,'',s.bp[0],s.bp[1]+3.6,'↯'); }
 });
 ALL.forEach(drawNode);
 drawScore();
 FITS.forEach(function(f){ fit(f[0],f[1],f[2]); }); sizeTab();
 if (document.fonts && document.fonts.ready){ document.fonts.ready.then(function(){ sizeTab(); FITS.forEach(function(f){ f[0].style.fontSize=''; fit(f[0],f[1],f[2]); }); ALL.forEach(function(n){ if (n.pidEl && n.pidEl.style.display!=='none') refit(n.pidEl); }); }); }
}
function drawNode(n){
 var v=n.v?M.vendors[n.v]:null;
 var g=el('g',{'class':'node'+(n.cfg?' cfg':'')+(n.ph4?' ph4':'')+(n.plan?' plan':'')+(' st-'+n.st)+(v?' hasv':'')+(v&&v.mode==='gap'?' gapv':'')+(n.sprawlOnly?' vx':''),id:'n-'+n.id,style:'--d:'+n.d},LAYER.nodes);
 var col=CATC[n.cat], L=n.L, T=n.T, W=n.w, H=n.h;
 var tip=el('title',{},g);
 tip.textContent=[n.label.split('|').join(' ')+(n.pid?'  ·  '+n.pid:''), n.note||'', n.rows?n.rows.map(function(r){ return '• '+r.label+' ('+r.pid+'): '+tagText(r.st)+'. '+r.note; }).join('  '):'',
  v?'Multi-vendor illustration: '+(isBy(v.name)?v.name.aws+' (AWS) / '+v.name.gcp+' (GCP)':v.name)+(MODETAG[v.mode]?' · '+MODETAG[v.mode].toLowerCase():'')+'.':'',
  CLOUD==='ref' && M.ref.why[n.id] ? 'Reference enterprise: '+M.ref.why[n.id]+'.' : ''].filter(Boolean).join('  —  ');
 el('rect',{'class':'box',x:L,y:T,width:W,height:H,rx:12},g);
 var cp=el('clipPath',{id:'clip-'+n.id},g); el('rect',{x:L,y:T,width:W,height:H,rx:12},cp);
 n.vert=!n.resp && !!n.col && ['network','pre','appsec','zt','cdn','client'].indexOf(n.col)>=0;
 n.sweep=el('rect',{'class':'sweep',x:L,y:T,width:0,height:0,'clip-path':'url(#clip-'+n.id+')'},g);
 n.sweepEdge=el('rect',{'class':'sweepEdge',x:L,y:T,width:0,height:0,rx:1.2},g);
 var C=el('g',{'class':v?'cfx':'',style:'--d:'+n.d},g);
 var V=v?el('g',{'class':'vx',style:'--d:'+n.d},g):null;
 n.rowEls=[];
 if (n.rows){
  drawIcon(C,n,L+11,T+8,18);
  var gh=txt(C,'gh',L+35,T+22,n.label); FITS.push([gh,W-110,10]);
  var ghs=txt(C,'ghs',L+W-10,T+22,n.sub); FITS.push([ghs,function(){ var lw=40; try { lw=gh.getComputedTextLength(); } catch (x) {} return W-35-lw-18; },6.5]);
  if (V){ monoTile(V,L+10,T+7,20,v); vtext(V,'gh',L+36,T+22,v.name,W-46,9); }
  n.rows.forEach(function(r,i){
   var ry=T+32+i*16;
   var bar=el('rect',{'class':'rbar',x:L+4,y:ry,width:W-8,height:15,rx:4},g);
   var dot=el('circle',{'class':'rdot '+r.st,cx:L+14,cy:ry+7.5,r:3.2},C);
   var t=txt(C,'rw st-'+r.st,L+24,ry+11,r.label); FITS.push([t, W-32, 7.5]);
   var vt=null; if (V){ el('circle',{cx:L+14,cy:ry+7.5,r:2.4,fill:'var(--vend)'},V); vt=txt(V,'rw vrow',L+24,ry+11,r.vlabel); FITS.push([vt, W-32, 7]); }
   n.rowEls.push({bar:bar,dot:dot,t:t,r:r,vt:vt});
  });
 } else if (n.resp){
  drawIcon(C,n,L+10,T+9,20);
  var lines=n.label.split('|');
  lines.forEach(function(s,i){ var t=txt(C,'lbl',L+36,T+23+i*15,s); FITS.push([t,W-44,9.5]); });
  n.tagEl=txt(C,'tag '+n.st,L+36,T+H-9,tagText(n.st));
  n.pidEl=txt(C,'pid',L+10,T+H-9,n.pid); n.pidEl.style.display='none'; FITS.push([n.pidEl,W-18,7]);
  if (V){ monoTile(V,L+10,T+9,22,v); vtext(V,'lbl',L+40,T+25,v.name,W-48,9); vtext(V,'vsub',L+40,T+41,n.vsub||v.sub,W-48,7); var mt=txt(V,'vmode',L+W-9,T+H-9,MODETAG[v.mode]||'INLINE'); }
 } else if (n.col==='compute'||n.col==='storage'||n.col==='ai'||n.col==='ext'||n.id==='browser'){
  var s=n.cat==='ext'?22:24, cy0=n.chips?T+30:n.cy;
  el('rect',{'class':'tile',x:L+10,y:cy0-17,width:34,height:34,rx:9,style:'fill:'+col},C);
  drawIcon(C,n,L+15,cy0-12,s);
  var l=txt(C,'lbl',L+52,cy0-2,n.label); FITS.push([l,W-60,10]);
  var sb=txt(C,'sub',L+52,cy0+14,n.sub||''); FITS.push([sb,W-60,8]);
  if (V){ monoTile(V,L+10,cy0-17,34,v); vtext(V,'lbl',L+52,cy0-2,v.name,W-60,9); vtext(V,'vsub',L+52,cy0+14,n.vsub||v.sub,W-60,7); }
  if (n.chips) drawChips(C, n);
  if (n.cfg || n.ph4 || n.plan){ var ct=el('text',{'class':'tag '+(n.plan?'plan':n.ph4?'ph4':'cfg'),x:L+W-9,y:T+13},g); ct.textContent=n.plan?'PLANNED':n.ph4?'PHASE 4':'CONFIG'; ct.style.textAnchor='end'; }
  else if (!n.sprawlOnly){ el('circle',{'class':'led',cx:L+W-12,cy:T+12,r:3.6},g); }
 } else {
  drawIcon(C,n,L+10,T+(H-20)/2,20);
  var ll=n.label.split('|'), ty=ll.length>1?T+H-12:T+41;
  ll.forEach(function(s2,i){ var lb=txt(C,'lbl',L+38,(ll.length>1?T+21+i*15:T+24),s2); FITS.push([lb,W-46,9.5]); });
  n.tagEl=txt(C,'tag '+(n.plan?'plan':n.ph4?'ph4':n.st),L+38,ty,n.plan?'PLANNED':n.ph4?'PHASE 4':tagText(n.st));
  n.pidEl=txt(C,'pid',L+38,ty,n.pid); n.pidEl.style.display='none'; FITS.push([n.pidEl,W-46,6.5]);
  if (V){ monoTile(V,L+10,T+(H-24)/2,24,v); vtext(V,'lbl',L+40,T+24,v.name,W-48,8.5); vtext(V,'vsub',L+40,T+41,n.vsub||v.sub,W-48,6.5); if (MODETAG[v.mode]){ txt(V,'vmode',L+W-8,T+11,MODETAG[v.mode]); } }
 }
 var ord=M.order[n.id];
 if (ord){ el('circle',{'class':'badge',cx:L+1,cy:T+1,r:8.5},g); txt(g,'badgex',L+1,T+4.2,String(ord)); }
 [[0,0],[1,0],[0,1],[1,1]].forEach(function(k){ if (ord && k[0]===0 && k[1]===0) return; el('rect',{'class':'cn',x:L+k[0]*W-4.5,y:T+k[1]*H-4.5,width:9,height:9,rx:2},g); });
 var sy=n.resp?T+H+16:T+2;
 n.statBg=el('rect',{'class':'statbg',x:n.cx-70,y:sy-15,width:140,height:21,rx:10.5},g);
 n.stat=el('text',{'class':'stat',x:n.cx,y:sy},g);
}
/* AI Gateway indicators. Lit only from real event detail (never from config alone). */
var CHIPS=[['dlp','APP DLP','App DLP: the Worker checks every prompt against the synthetic-data policy BEFORE calling AI Gateway. Green = passed, red = blocked (the call never reached the gateway) or AI Gateway DLP blocked it. AI Gateway DLP itself is configured on demo-lab-gateway: FLAG on request + response, plus BLOCK on requests that match secrets, ID numbers or financial data (CONFIG 2026-11-03); its per-call result is in the chat footer and the gateway log.'],
 ['guard','GUARD','Guardrails: AI Gateway Guardrails (Llama Guard on the prompt and the response; sex crimes, child exploitation, self-harm and sexual content BLOCK, prompt injection BLOCK, violent crimes, weapons, hate and the rest FLAG; the user message is also screened alone, in parallel with the reply) are configured on demo-lab-gateway (CONFIG 2026-11-03). Green when the gateway log reports guardrails evaluated this call, or the Studio Llama Guard check passed; red when a guardrail blocked it. A cache HIT runs no guardrail (OBSERVED), so it stays dark.'],
 ['route','ROUTE','Dynamic route AI_GW_Demo chose the provider from metadata.user. The THIRD-PARTY or Workers AI box that answered lights on the reply. Dark for the Studio, which calls @cf models directly through the gateway.']];
function drawChips(g, n){
 var cw=(n.w-16-8)/3, y=n.T+n.h-20; n.chipEls={};
 CHIPS.forEach(function(c,i){
  var cg=el('g',{'class':'chip'},g); var tt=el('title',{},cg); tt.textContent=c[2];
  el('rect',{x:n.L+8+i*(cw+4),y:y,width:cw,height:14,rx:7},cg);
  var t=txt(cg,'chipx',n.L+8+i*(cw+4)+cw/2,y+10,c[1]); FITS.push([t,cw-6,6.5]);
  n.chipEls[c[0]]={g:cg};
 });
}
function chip(k, state){
 var n=NB.gateway, c=n && n.chipEls && n.chipEls[k]; if (!c) return;
 c.g.setAttribute('class','chip '+state); clearTimeout(c.t);
 c.t=setTimeout(function(){ c.g.setAttribute('class','chip'); }, 6500);
}
function drawScore(){
 var x=196, y=486, w=356, h=148;
 var g=el('g',{'class':'score',style:'--d:4'},LAYER.bg);
 el('rect',{'class':'sbg',x:x,y:y,width:w,height:h,rx:14},g);
 var ga=el('g',{'class':'cfx',style:'--d:4'},g); txt(ga,'st',x+14,y+20,'ONE PLATFORM  ·  PER REQUEST');
 var gb=el('g',{'class':'vx',style:'--d:4'},g); txt(gb,'st v',x+14,y+20,'VENDOR SPRAWL  ·  PER REQUEST');
 var rows=[['vendors','Vendors'],['consoles','Consoles to operate'],['logPipelines','Log sources to integrate'],['tlsTerminations','TLS terminations'],['crossings','Provider hops']];
 rows.forEach(function(r,i){
  var ry=y+42+i*21, cf=M.score.cf[r[0]], av=M.score.aws[r[0]], gv=M.score.gcp[r[0]], rv=M.score.ref[r[0]], mx=Math.max(av,gv,rv,cf,1);
  txt(g,'sl',x+14,ry,r[1]);
  var c1=el('g',{'class':'cfx',style:'--d:4'},g); txt(c1,'sv',x+190,ry,String(cf));
  var c2=el('g',{'class':'vx',style:'--d:4'},g);
  if (av===gv && gv===rv) txt(c2,'sv v',x+190,ry,String(av)); else { txt(c2,'sv v pfx pa',x+190,ry,String(av)); txt(c2,'sv v pfx pg',x+190,ry,String(gv)); txt(c2,'sv v pfx pr',x+190,ry,String(rv)); }
  el('rect',{'class':'strack',x:x+202,y:ry-8,width:140,height:7,rx:3.5},g);
  var bar=el('rect',{'class':'sbar',x:x+202,y:ry-8,width:Math.max(4,140*cf/mx),height:7,rx:3.5},g);
  var c0=Math.max(4,140*(VS?({aws:av,gcp:gv,ref:rv})[CLOUD]:cf)/mx); bar.setAttribute('width',c0);
  BARS.push({el:bar,cf:cf,aws:av,gcp:gv,ref:rv,mx:mx,cur:c0});
 });
 var nn=el('g',{'class':'vx',style:'--d:4'},g); txt(nn,'sn',x+14,y+h-10,'Derived from the vendor mapping only · illustrative, not measured');
 var nc=el('g',{'class':'cfx',style:'--d:4'},g); txt(nc,'sn',x+14,y+h-10,'One dashboard, one log platform (Log Explorer on), one TLS termination');
}
function animateBars(){
 BARS.forEach(function(b){
  var to=Math.max(4,140*(VS?b[CLOUD]:b.cf)/b.mx), from=b.cur, t0=performance.now(), dur=900;
  function f(t){ var k=Math.min(1,(t-t0)/dur), ez=1-Math.pow(1-k,3); var wv=from+(to-from)*ez; b.el.setAttribute('width',wv); b.cur=wv; if (k<1) requestAnimationFrame(f); }
  requestAnimationFrame(f);
 });
}
window.togglePhaseIds=function(){
 pidMode=!pidMode; $('pidBtn').classList.toggle('on', pidMode);
 ALL.forEach(function(n){
  if (n.tagEl && n.pidEl){ n.tagEl.style.display=pidMode?'none':''; n.pidEl.style.display=pidMode?'':'none'; if (pidMode) refit(n.pidEl); }
  n.rowEls.forEach(function(re){ re.t.__ell=null; re.t.textContent=pidMode?re.r.pid:re.r.label; re.t.style.fontSize=''; re.t.classList.toggle('pidmode', pidMode); fit(re.t, n.w-32, 6.5); });
 });
};

/* ---------- animation primitives ---------- */
function setStat(id, text, bad){
 var n=NB[id]; if (!n || !text) return;
 n.stat.__ell=null; n.stat.textContent=text; n.stat.style.fontSize='';
 var maxW=n.w-20; fit(n.stat, maxW, 7.5);
 var tw=text.length*6.6; try { tw=n.stat.getComputedTextLength()||tw; } catch (x) {}
 var w=Math.min(n.w-4, Math.max(56, tw+16));
 n.statBg.setAttribute('x', n.cx-w/2); n.statBg.setAttribute('width', w);
 n.stat.setAttribute('class','stat show'+(bad?' bad':'')); n.statBg.setAttribute('class','statbg show'+(bad?' bad':''));
 clearTimeout(n.statT); n.statT=setTimeout(function(){ n.stat.setAttribute('class','stat'); n.statBg.setAttribute('class','statbg'); }, 4600);
}
function lightNode(id, bad, cls){ var g=$('n-'+id); if (!g) return; var c=cls||'hot'; g.classList.add(c); if (bad) g.classList.add('bad'); clearTimeout(g['_t'+c]); g['_t'+c]=setTimeout(function(){ g.classList.remove(c); if (c==='hot' || (c==='glide' && !g.classList.contains('hot'))) g.classList.remove('bad'); }, c==='glide'?900:2600); }
function sweep(n, bad, ms, glide){
 return new Promise(function(resolve){
  var L=n.L, T=n.T, W=n.w, H=n.h, mode2=n.vert?'v':(n.resp?'hr':'h'), t0=performance.now();
  var rc=(!bad && DIRRESP)?' resp':'';
  n.sweep.setAttribute('class','sweep'+(bad?' bad':'')+rc+(glide?' glide':'')); n.sweepEdge.setAttribute('class','sweepEdge'+(bad?' bad':'')+rc);
  n.sweepEdge.style.opacity=glide?'0.6':'1';
  var lit=-1;
  function f(t){
   var k=Math.min(1,(t-t0)/ms), ez=glide?k:1-Math.pow(1-k,2);
   if (mode2==='v'){ var hh=H*ez; n.sweep.setAttribute('x',L); n.sweep.setAttribute('width',W); n.sweep.setAttribute('y',T); n.sweep.setAttribute('height',hh);
    n.sweepEdge.setAttribute('x',L+6); n.sweepEdge.setAttribute('width',W-12); n.sweepEdge.setAttribute('height',2.5); n.sweepEdge.setAttribute('y',T+Math.max(0,hh-2.5)); }
   else { var ww=W*ez, right=mode2==='hr'; n.sweep.setAttribute('y',T); n.sweep.setAttribute('height',H); n.sweep.setAttribute('width',ww); n.sweep.setAttribute('x',right?L+W-ww:L);
    n.sweepEdge.setAttribute('y',T+6); n.sweepEdge.setAttribute('height',H-12); n.sweepEdge.setAttribute('width',2.5); n.sweepEdge.setAttribute('x',right?L+W-ww:L+Math.max(0,ww-2.5)); }
   if (n.rowEls.length){ var idx=Math.min(n.rowEls.length-1, Math.floor(ez*n.rowEls.length)); while (lit<idx){ lit++; flashRow(n.rowEls[lit]); } }
   if (k<1){ requestAnimationFrame(f); return; }
   n.sweepEdge.style.opacity='0';
   setTimeout(function(){ n.sweep.setAttribute('width',0); n.sweep.setAttribute('height',0); }, glide?350:900);
   resolve();
  }
  requestAnimationFrame(f);
 });
}
function flashRow(re){ re.t.classList.add('flash'); re.bar.classList.add('flash'); setTimeout(function(){ re.t.classList.remove('flash'); re.bar.classList.remove('flash'); }, re.r.st==='on'?1500:600); }
async function processNode(id, bad, hold){
 var g=$('n-'+id), n=NB[id]; if (!g || !n) return;
 lightNode(id, bad); g.classList.add('processing');
 await sweep(n, bad, hold, false);
 g.classList.remove('processing');
}
/* pass THROUGH a phase box: glide if off / n/a, short hold if it applies, full hold if it is the event target */
var HOLD={target:700, on:260, always:180, def:140, off:85, na:85};
async function pass(id, kind, bad){
 var n=NB[id]; if (!n) return;
 var k=kind==='target'?'target':(n.st||'on');
 var ms=HOLD[k]*SPEED*adapt()*(VS?1.15:1);
 if (k==='target'){ await processNode(id, bad, ms); return; }
 lightNode(id, bad, (k==='off'||k==='na')?'glide':(DIRRESP && !bad?'hotresp':'hot'));
 await sweep(n, bad, ms, k==='off'||k==='na'||k==='def');
}
function runPts(pts, bad, scale, edgeIds){
 return new Promise(function(resolve){
  var d=rounded(pts,12);
  var rc=(!bad && DIRRESP)?' resp':'';
  var trail=el('path',{d:d,'class':'trail'+(bad?' bad':'')+rc},LAYER.trails);
  var len=trail.getTotalLength();
  if (!len){ trail.remove(); resolve(); return; }
  trail.style.strokeDasharray=len+' '+len; trail.style.strokeDashoffset=len;
  var halo=el('circle',{r:12,'class':'pkt-halo'+(bad?' bad':'')+rc},LAYER.fx);
  var dot=el('circle',{r:5.5,'class':'pkt'+(bad?' bad':'')+rc},LAYER.fx);
  var eds=(edgeIds||[]).map(function(i){ return $(i); }).filter(Boolean); eds.forEach(function(e){ e.classList.add('lit'); });
  var dur=Math.max(130, Math.min(900, 100 + len*0.7)) * SPEED * adapt() * (scale||1) * (VS?1.2:1);
  var t0=performance.now();
  function frame(t){
   var k=Math.min(1,(t-t0)/dur), ez=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
   var p=trail.getPointAtLength(len*ez);
   dot.setAttribute('cx',p.x); dot.setAttribute('cy',p.y); halo.setAttribute('cx',p.x); halo.setAttribute('cy',p.y);
   trail.style.strokeDashoffset=len*(1-ez);
   if (k<1){ requestAnimationFrame(frame); return; }
   dot.remove(); halo.remove();
   trail.style.opacity='0'; setTimeout(function(){ trail.remove(); }, 950);
   eds.forEach(function(e){ setTimeout(function(){ e.classList.remove('lit'); }, 1400); });
   resolve();
  }
  requestAnimationFrame(frame);
 });
}
async function bounceFx(k, bad, key){
 var s=SPLIT[k]; if (!s) return;
 if (s.onprem){ await processNode('onprem', bad, 520*SPEED*adapt()); setStat('onprem','on-prem DNS answer', false); logVendor('onprem', key, null); return; }
 var c=el('circle',{'class':'ripple',cx:s.bp[0],cy:s.bp[1],r:6},LAYER.fx);
 var to=k.split('>')[1], v=VEND(to);
 var lbl=el('text',{'class':'hoptxt',x:s.bp[0],y:s.bp[1]-14},LAYER.fx); lbl.textContent=(v && v.tls?'+TLS · ':'')+'+internet hop';
 var t0=performance.now(), dur=520*SPEED;
 await new Promise(function(res){ function f(t){ var q=Math.min(1,(t-t0)/dur); c.setAttribute('r',6+q*20); c.style.opacity=String(1-q); if (q<1) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
 c.remove(); setTimeout(function(){ lbl.style.opacity='0'; setTimeout(function(){ lbl.remove(); }, 650); }, 500);
}
function travel(a, b, bad, scale, key){
 var k=a+'>'+b, rev=false;
 if (!PTS[k] && PTS[b+'>'+a]){ k=b+'>'+a; rev=true; }
 if (!PTS[k]) return Promise.resolve();
 var sp=VS && SPLIT[k];
 if (sp && !rev){ return (async function(){ await runPts(sp.p1, bad, scale, ['es-'+k+'-1']); await bounceFx(k, bad, key); await runPts(sp.p2, bad, scale, ['es-'+k+'-2']); })(); }
 var pts=sp ? sp.p1.concat(sp.p2) : PTS[k];
 if (rev) pts=pts.slice().reverse();
 return runPts(pts, bad, scale, sp ? ['es-'+k+'-1','es-'+k+'-2'] : ['e-'+k]);
}
function bfs(from, to){
 if (from===to) return [from];
 var prev={}, q=[from], s={}; s[from]=1;
 while (q.length){ var u=q.shift(); var nx=ADJ[u]||[]; for (var i=0;i<nx.length;i++){ var v=nx[i]; if (s[v]) continue; s[v]=1; prev[v]=u; if (v===to){ var p=[to]; while (p[0]!==from) p.unshift(prev[p[0]]); return p; } q.push(v); } }
 return null;
}

/* ---------- per-box logs: CONFIG phase checks (Cloudflare) or SIM vendor lines (Multi-vendor) ---------- */
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function hashS(s){ var h=7; s=String(s); for (var i=0;i<s.length;i++){ h=(h*31+s.charCodeAt(i))|0; } return Math.abs(h); }
function hexN(n, len){ var s=Math.abs(n).toString(16); while (s.length<len) s='0'+s; return s.slice(-len); }
function baseCtx(key){
 var c=cursor[key]||{};
 if (c.ctx) return c.ctx;
 var x={method:'GET',path:'/',host:'store.md2labs.com',status:'-',ms:'40',score:'n/a'};
 var pool=Q.concat(events);
 for (var i=0;i<pool.length;i++){ var e=pool[i]; if (e.ray!==key) continue; var d=e.detail||{};
  if (e.name==='request.received'){ if (d.method) x.method=d.method; if (d.path) x.path=d.path; if (d.host) x.host=d.host; }
  if (e.name==='response.sent'){ if (d.status) x.status=String(d.status); if (e.ms!=null) x.ms=String(e.ms); }
  if (e.hop==='edge-security' && d.botScore!=null) x.score=String(d.botScore);
 }
 if (cursor[key]) cursor[key].ctx=x;
 return x;
}
function sqlFor(name){
 if (name==='d1.product.read') return 'SELECT * FROM products WHERE id = $1';
 if (name==='d1.catalog.read') return 'SELECT * FROM products ORDER BY name';
 if (name==='d1.cart.write') return 'INSERT INTO cart_items (cart_id, product_id, qty) VALUES ($1, $2, $3)';
 if (name==='d1.cart.update') return 'UPDATE cart_items SET qty = $1 WHERE cart_id = $2';
 if (name==='d1.order.write') return 'INSERT INTO orders (customer_id, total_cents) VALUES ($1, $2)';
 if (name==='d1.menu.read') return 'SELECT * FROM rest_menu WHERE active = 1 ORDER BY sort';
 if (name==='d1.guest.create') return 'INSERT INTO rest_guests (id, token_hash, expires_at) VALUES ($1, $2, $3)';
 if (name==='d1.order.loaded'||name==='d1.order.read') return 'SELECT * FROM rest_orders WHERE id = $1';
 if (name==='d1.order.preparing'||name==='d1.order.ready'||name==='d1.order.delivered') return 'UPDATE rest_orders SET status = $1 WHERE id = $2 AND status = $3';
 if (name==='d1.orders.read'||name==='d1.kitchen.read') return 'SELECT * FROM rest_orders ORDER BY created_at DESC LIMIT 20';
 if (name==='d1.studio.chunks') return 'SELECT * FROM studio_chunks WHERE id IN ($1, $2, $3, $4)';
 if (name==='d1.studio.index') return 'DELETE FROM studio_chunks; INSERT INTO studio_chunks (id, doc, heading, text) VALUES ($1, $2, $3, $4)';
 if (name==='d1.studio.read') return 'SELECT mode, COUNT(*), SUM(neurons) FROM studio_runs GROUP BY mode';
 return 'SELECT 1';
}
function fill(tpl, key, ev){
 var x={}, b=baseCtx(key), k; for (k in b) x[k]=b[k];
 var h=hashS(key), t=new Date(), iso=t.toISOString(), dd=t.getUTCDate();
 x.ip='203.0.113.'+(20+h%200); x.port=String(40000+h%20000); x.rid=String(h%100000);
 x.uuid=hexN(h,8)+'-4f1c-9a2b-'+hexN(h*7919,12);
 x.iso=iso; x.mon=MON[t.getUTCMonth()]; x.d=(dd<10?' ':'')+dd; x.hms=iso.slice(11,19);
 x.clf=(dd<10?'0':'')+dd+'/'+MON[t.getUTCMonth()]+'/'+t.getUTCFullYear()+':'+x.hms+' +0000';
 var d=(ev&&ev.detail)||{};
 if (ev && ev.ms!=null) x.ms=String(ev.ms);
 x.ms1=String(Number(x.ms)+1||41); x.sec=((Number(x.ms)||40)/1000).toFixed(3);
 x.model=d.model||'llama-4-scout'; x.prov=d.provider||d.firstChoice||'workers-ai';
 var tk=String(d.tokens||'').split('/'); x.tin=tk[0]||'0'; x.tout=tk[1]||'0';
 x.key=d.key||'products/p-mug.svg'; x.sql=sqlFor(ev?ev.name:'');
 var op=ev?String(ev.name).split('.').pop():'hit'; x.kvop=op==='write'?'PutItem':op==='delete'||op==='invalidate'?'DeleteItem':'GetItem'; x.kvcmd=op==='write'?'SET':op==='delete'||op==='invalidate'?'DEL':'GET';
 x.step=String(d.step||'reserve inventory').split(' ').join('_');
 var out=tpl; for (k in x) out=out.split('{'+k+'}').join(String(x[k]));
 return out;
}
function localRow(r){ r.id='loc-'+(++LOC); r.ts=Date.now(); r._loc=1; events.push(r); if (events.length>1200) events.shift(); addTimeline(r,true); }
function logPass(id, dir, key, blockedHere){
 var n=NB[id]; if (!n || id==='browser') return;
 if (VS){ if (id!=='dns') logVendor(id, key, null, blockedHere); return; }
 var sim=String(key).indexOf('sim-')===0;
 var rows=n.rows ? n.rows : [{label:n.label.split('|').join(' '), pid:n.pid, st:n.st}];
 rows.forEach(function(r,i){
  var c=M.checks[dir][r.st]||M.checks[dir].on;
  var res=blockedHere?(i===0?'BLOCKED (event)':'not reached'):c.result;
  localRow({hop:id, name:'phase.check', detail:{phase:r.label, pid:r.pid, state:c.state, result:res}, verity:sim?'SIM':'CONFIG', ray:key, blocked:!!blockedHere, _chk:1, label:n.label.split('|').join(' ')});
 });
}
function logVendor(id, key, ev, blockedHere){
 var v=VEND(id); if (!v) return;
 var line=fill(pk(v.log), key, ev);
 if (blockedHere){ [['REQ_PASSED','REQ_BLOCKED'],['decision=allow','decision=block'],['action=allow','action=deny'],['action=forward','action=drop'],['"ALLOW"','"BLOCK"'],['"ACCEPT"','"DENY"'],['policy=allow','policy=deny'],['action=pass','action=block'],['"success":true','"success":false']].forEach(function(r){ line=line.split(r[0]).join(r[1]); }); }
 localRow({hop:id, name:blockedHere?'vendor.log · deny':'vendor.log', detail:{line:line}, verity:'SIM', ray:key, blocked:!!blockedHere, _chk:1, _vlog:1, vendor:pk(v.name), generic:!!v.generic});
}

/* Off-path signal sources (Precursor): they feed the box the request is in, so they glow beside it; the packet never visits them. */
function signal(id, key){
 var s=(M.signals||{})[id]; if (!s || !NB[s]) return;
 lightNode(s, '', 'glide'); setStat(s, 'session signals → '+(id==='bots'?'bot score':id), false);
 if (VS) logVendor(s, key, null);
}
/* ---------- walkers ---------- */
async function walkReq(key, toIdx, bad, targetIsLast){
 var c=cursor[key]; var ci=REQ.indexOf(c.at);
 for (var i=ci;i<toIdx;i++){
  await travel(REQ[i], REQ[i+1], false, 0.8, key);
  var last=(i+1===toIdx), nx=REQ[i+1];
  if (nx==='worker'){ if (last && targetIsLast) await processNode('worker', bad, 700*SPEED*adapt()); else { lightNode('worker'); await sweep(NB.worker,false,220*SPEED*adapt(),false); } }
  else { await pass(nx, last && targetIsLast ? 'target' : 'through', bad && last); logPass(nx, 'req', key, bad && last); signal(nx, key); }
 }
 c.at=REQ[toIdx];
}
async function ensureWorker(key){
 var c=cursor[key];
 if (REQ.indexOf(c.at)>=0 && c.at!=='worker'){ await walkReq(key, REQ.indexOf('worker'), false, false); return; }
 if (c.at!=='worker' && c.home && c.at!==c.home){ await dcTo(key, c.home, false, false); }
}
async function dcTo(key, to, bad, hold){
 var c=cursor[key]; var path=bfs(c.at, to) || [c.at, to];
 if (path.length===1 && hold){ await processNode(to, bad, 680*SPEED*adapt()); c.at=to; return; } /* already there: process in place */
 for (var i=0;i<path.length-1;i++){
  var last=i===path.length-2;
  await travel(path[i], path[i+1], bad && last, last?0.95:0.75, key);
  if (last && hold) await processNode(path[i+1], bad, 680*SPEED*adapt());
  else { lightNode(path[i+1]); await sweep(NB[path[i+1]], false, 190*SPEED*adapt(), false); }
 }
 c.at=to;
}
/* the response always leaves through the response phases, right to left, back to the Browser */
async function walkResp(key, bad, fromIdx){
 var c=cursor[key];
 var i0=fromIdx||0;
 if (!i0 && c && c.at!=='worker') await dcTo(key, 'worker', bad, false);
 DIRRESP=true;
 try {
  for (var i=i0;i<RESP.length-1;i++){
   var b=RESP[i+1];
   await travel(RESP[i], b, bad, b==='browser'?1:0.75, key);
   if (b==='browser') await processNode('browser', bad, 560*SPEED*adapt());
   else { await pass(b, 'through', bad); logPass(b, 'resp', key, false); }
  }
 } finally { DIRRESP=false; }
 delete cursor[key]; DONE[key]=Date.now();
}
/* Edge block: Cloudflare generates the block page at the blocking phase. That response still leaves through the
   response phases that apply, so it drops to the response bus and runs the row from the first applicable phase. */
function blockPts(n){
 var r1=NB[RESP[1]], gx=n.R+Math.min(20,Math.max(10,(NB.worker.L-n.R)/2)), y=620;
 return [aR(n,8),[gx,n.cy+8],[gx,y],[r1.cx,y],aT(r1)];
}
async function blockViaResponse(key, fromId, ok){
 var n=NB[fromId]; if (!n) return; var bad=!ok;
 /* ok=true: an edge-generated response that is not a block (Access login redirect) takes the same drop to the response row */
 if (ok) DIRRESP=true;
 try { await runPts(blockPts(n), bad, 1.1, []); } finally { DIRRESP=false; }
 await pass(RESP[1], 'through', bad); logPass(RESP[1], 'resp', key, false);
 cursor[key]={at:RESP[1]};
 await walkResp(key, bad, 1);
}
/* Device lane (DELAYED-ANALYTICS from Gateway / Access logs): Browser → WARP → Gateway (→ DLP → Tunnel) and back.
   A Gateway block is decided on the device path, so the red packet returns to the Browser from Gateway and never
   reaches the Cloudflare edge request phases or any Worker. */
async function devicePlay(ev, key, to){
 var bad=!!ev.blocked, d=ev.detail||{}, hold=680*SPEED*adapt();
 var end=DEVPATH.indexOf(to); if (end<1) return;
 for (var i=0;i<end;i++){
  var nx=DEVPATH[i+1], here=(nx===to);
  await travel(DEVPATH[i], nx, bad && here, 0.85, key);
  if (here){ await processNode(nx, bad, hold); setStat(nx, statFor(ev, nx), bad); }
  else { lightNode(nx); await sweep(NB[nx], false, 240*SPEED*adapt(), false); setStat(nx, nx==='warp4'?statFor(ev,'warp4'):nx==='gateway4'?'inspected · no block':'inspected · no match', false); }
  if (VS) logVendor(nx, key, ev, bad && here); else logPass(nx, 'req', key, bad && here);
 }
 DIRRESP=true;
 try {
  for (var j=end;j>0;j--){ await travel(DEVPATH[j], DEVPATH[j-1], bad, 0.8, key); if (DEVPATH[j-1]!=='browser') lightNode(DEVPATH[j-1], bad, bad?'hot':'hotresp'); }
  await processNode('browser', bad, 560*SPEED*adapt());
 } finally { DIRRESP=false; }
 setStat('browser', bad ? 'blocked on device' : (to==='tunnel4'?'private app via Tunnel':'allowed by Gateway'), bad);
 cursor[key]={done:true}; DONE[key]=Date.now();
}

/* ---------- event player (one request = one Ray ID) ---------- */
var PROV={anthropic:'anthropic',openai:'openai','workers-ai':'workersai',workersai:'workersai',workers_ai:'workersai'};
var LLM={workersai:1,anthropic:1,openai:1,aiother:1};
/* every successful AI Gateway call ends at an LLM box: Workers AI, Anthropic, OpenAI, or "Other LLM" for any other or unreported provider */
function llmOf(d){ var p=String(d.provider||'').toLowerCase(); if (PROV[p]) return PROV[p]; return String(d.model||'').indexOf('@cf/')===0 ? 'workersai' : 'aiother'; }
var DEVHOP={warp:'warp4','gateway-policy':'gateway4',dlp:'dlp4',tunnel:'tunnel4'};
var DEVPATH=['browser','warp4','gateway4','dlp4','tunnel4'];
function targetOf(ev){
 var h=ev.hop, d=ev.detail||{};
 if (h==='tls') return 'tls';
 if (h==='edge-security') return 'bots';
 if (h==='waf') return 'wafc';
 if (h==='access'||h==='zero-trust') return 'access';
 if (h==='worker') return 'worker';
 if (h==='ai-gateway') return 'gateway';
 if (h==='ai-provider') return llmOf(d);
 if (DEVHOP[h]) return DEVHOP[h];
 if (h==='workers-ai'||h==='ai') return 'workersai';
 if (h==='response') return 'browser';
 if (NB[h] && !NB[h].sprawlOnly) return h;
 return 'worker';
}
var ANNOTATE={'ai.gateway.log':1,'ai.gateway.log.unavailable':1,'kv.catalog.write':1};
var LEAF={d1:1,kv:1,r2:1,vectorize:1,containers:1,workersai:1,anthropic:1,openai:1,aiother:1,images:1,hyperdrive:1,k2:1,browserrun:1,artifacts:1,basin:1,sandbox:1,aisearch:1};
function short(m){ return String(String(m||'').split('/').pop()).replace('-17b-16e-instruct','').slice(0,22); }
function statFor(ev, to){
 var d=ev.detail||{}, ms=ev.ms!=null?' · '+ev.ms+' ms':'';
 if (ev.blocked && to==='warp4') return 'enrolled device · to Gateway';
 if (ev.blocked) return 'BLOCKED · '+String(d.reason||d.kind||d.result||d.rule||ev.name).replace('cfplat-demo-','').slice(0,24);
 if (ev.name==='ai.gateway.log') return 'log ✓ '+(d.cached?'cache HIT':'MISS'+(d.turns>0?' · follow-up':''))+(d.step!=null?' · step '+d.step:'')+' · $'+Number(d.cost||0).toFixed(5);
 if (ev.name==='ai.gateway.log.unavailable') return 'log not available yet';
 if (to==='tls') return [d.tls, d.http, d.colo].filter(Boolean).join(' · ');
 if (to==='bots') return d.botScore!=null ? 'score '+d.botScore : 'score n/a';
 if (to==='access' && String(ev.name).indexOf('access.login')===0) return 'login ✓ · '+String(d.app||'')+(d.viaWarp?' · via WARP':'');
 if (to==='access') return (String(ev.name).indexOf('service_token')>=0?'service token ✓':'JWT ✓')+ms;
 if (to==='warp4') return 'enrolled device · to Gateway';
 if (to==='gateway4') return String(d.rule||'Gateway').slice(0,26)+' · '+String(d.action||'pass');
 if (to==='dlp4') return 'DLP '+String(d.action||'match')+' · '+String(d.rule||'').replace('cfplat-demo-','').slice(0,16);
 if (to==='tunnel4') return 'Tunnel → '+String(d.domain||'private app').slice(0,22);
 if (to==='containers' && String(ev.name).indexOf('container.ledger')===0) return 'core ledger '+String(d.stage||'?');
 if (to==='containers') return ev.name==='container.cli.start' ? 'exec '+String(d.cmd||'').slice(0,14)+' …' : d.cmd ? d.cmd+' · exit '+(d.exitCode==null?'?':d.exitCode)+(d.cold?' · cold':'')+ms : 'tunnel '+(d.ready?'connected':d.running?'starting':'stopped');
 if (to==='gateway') return d.route ? String(d.route).split('/').pop()+' · '+String(d.user||'?')+' → '+String(d.firstChoice||'?') : 'direct · '+String(d.mode||'@cf model');
 if (to==='aiother') return (PROV[String(d.provider||'').toLowerCase()]||!d.provider||d.provider==='unknown' ? 'provider not reported' : String(d.provider).slice(0,14))+(d.model&&d.model!=='unknown'?' · '+short(d.model):'')+ms;
 if (LLM[to]) return short(d.model)+ms;
 if (to==='kv') return String(ev.name.split('.').pop()).toUpperCase()+(ev.name==='kv.catalog.write'?' · ttl '+(d.ttl_s||60)+'s':ms);
 if (to==='r2') return (d.objects!=null?d.objects+' objects':(d.key||'object'))+ms;
 if (to==='vectorize') return (d.upserted!=null?'upsert '+d.upserted+(d.deleted?' · del '+d.deleted:''):(d.matches!=null?d.matches+' matches'+(d.best!=null?' · top '+d.best:''):'query'))+ms;
 if (to==='images') return ev.blocked?'rejected':(String(d.bytes||'transformed')+' B'+ms);
 if (to==='hyperdrive') return (d.synced?'sync '+d.synced+' · ':'')+(d.reconciled===true?'reconciled ✓':d.inserted!=null?'posted '+d.inserted:'core')+ms;
 if (to==='k2') return ev.blocked||String(ev.name).indexOf('failed')>0 ? 'produce failed' : ev.name==='k2.consume' ? String(d.subscription||'reader').slice(0,16)+' read '+(d.records||0)+ms : 'append '+String(d.type||'event').replace('order.','')+ms;
 if (to==='agents') return d.kind==='schedule' ? 'watch · every '+String(d.every||'15s') : d.kind==='alarm' ? 'alarm → '+String(d.status||'').slice(0,16) : d.kind==='connect' ? 'WebSocket open' : d.transport ? 'route → own instance' : d.kind==='reply' ? 'reply sent' : 'question · '+(d.chars||0)+' chars';
 if (to==='browserrun') return String(ev.name).indexOf('failed')>0 ? 'render failed' : 'PDF '+(d.pages!=null?d.pages+'p · ':'')+Math.round(Number(d.bytes||0)/1024)+' KB'+(d.browserMs!=null?' · '+(Number(d.browserMs)/1000).toFixed(1)+' s':ms);
 if (to==='artifacts') return String(ev.name).indexOf('failed')>0 ? 'commit failed' : ev.name==='artifacts.commit.pushed' ? 'commit v'+(d.version||'?')+' · '+String(d.sha||'').slice(0,7)+ms : 'readFile v'+(d.version||'?')+' · '+String(d.sha||'').slice(0,7)+ms;
 if (to==='basin') return String(ev.name).indexOf('failed')>0 ? 'SQL failed' : d.waiting ? 'table not flushed yet' : 'SQL '+(d.rows||0)+' rows · '+(Number(d.bytes||0)/1048576).toFixed(1)+' MB'+ms;
 if (to==='sandbox') return ev.blocked ? 'withheld · app DLP' : String(ev.name).indexOf('failed')>0 ? (d.env==='linux'?'microVM':'isolate')+' · code error'+ms : String(ev.name).indexOf('refused')>0||String(ev.name).indexOf('unavailable')>0 ? 'refused' : (d.env==='linux' ? 'Linux microVM'+(d.cold?' · cold':' · warm') : 'isolate')+ms;
 if (to==='aisearch') return String(ev.name).indexOf('failed')>0 ? 'search failed' : ev.name==='aisearch.items.synced' ? 'sync · '+(d.uploaded||0)+' up · '+(d.unchanged||0)+' same' : 'hybrid · '+(d.results||0)+' chunks'+ms;
 if (to==='browser') return (d.status||'')+ms;
 if (to==='worker') return (d.method||'')+' '+String(d.path||'').slice(0,18);
 if (to==='workflow') return String(d.step||'workflow.created').slice(0,24);
 return ev.ms!=null ? ev.ms+' ms' : ev.name.split('.').slice(-2).join('.');
}
/* AI Gateway indicators + the reply leg. Lit only from what the Worker reported on this request. */
function aiDlp(d){ return !!d.mode || String(d.field||'').indexOf('assistant')>=0 || d.field==='internal-ai'; }
function aiMarks(ev, c, bad){
 var d=ev.detail||{}, nm=String(ev.name);
 if (nm==='ai.gateway.routing'){ c.route=d.route||null; if (d.appDlp==='pass') chip('dlp','on'); if (d.route) chip('route','on'); }
 if (nm.indexOf('ai.guard.')===0) chip('guard', bad?'bad':'on');
 if (nm==='ai.gateway.guardrail.blocked') chip('guard','bad');
 if (nm==='ai.gateway.dlp.blocked') chip('dlp','bad');
}
var LLMNAME={workersai:'Workers AI',anthropic:'Anthropic',openai:'OpenAI'};
function replyStat(ev, to, c){
 var d=ev.detail||{};
 if (String(ev.name).indexOf('ai.guard.')===0) return 'Llama Guard ✓ · via gateway';
 var who=LLMNAME[to] || String(d.provider&&d.provider!=='unknown'?d.provider:'other LLM');
 return (c.route?'routed':'direct')+' → '+who;
}
/* Client-side security runs in the browser: lit only when the Worker reported the HTML response carried its enforced CSP. */
async function clientSide(ev, key){
 var d=ev.detail||{};
 if (d.csp==='enforced'){ await processNode('cspc', false, 420*SPEED*adapt()); setStat('cspc', 'CSP enforced in browser', false); if (VS) logVendor('cspc', key, ev); else logPass('cspc', 'resp', key, false); }
 else if (d.csp==='monitor'){ lightNode('cspc', '', 'glide'); setStat('cspc', 'monitor only · no CSP', false); }
}
function dcLog(to, key, ev){ if (VS && NB[to] && NB[to].v) logVendor(to, key, ev); }
/* Noise control. Subresources (images) and Worker subrequests made for the CLI container are real and stay on the
   timeline, but they light their box instead of replaying the whole journey. Late events for a request whose
   response already played are annotated, never replayed. */
var DONE={}, SUBN={n:0,t:0};

/* ---------- paused inspection: what THIS request did inside each box ----------
   FACTS[key][node] holds the events the Worker actually reported for one request (one Ray ID).
   Every sentence below is built from that event's detail. A box with no event for the request
   says so instead of inventing one, and CONFIG-only boxes (DNS, Managed Rules) explain their
   configured state and why the Worker cannot observe them. */
var paused=false, FACTS={}, LASTKEY=null, KEYMS={}, TIPNODE=null;
function record(key, node, ev){
 LASTKEY=key;
 var m=FACTS[key]||(FACTS[key]={});
 var arr=m[node]||(m[node]=[]);
 arr.push(ev); if (arr.length>6) arr.shift();
 if (ev.ms!=null) KEYMS[key]=(KEYMS[key]||0)+(Number(ev.ms)||0);
 refreshObs(key);
}
function refreshObs(key){
 var e=$('obsMs'); if (!e) return;
 var ms=KEYMS[key]||0, n=(FACTS[key]&&Object.keys(FACTS[key]).length)||0;
 e.textContent=(ms||n)?('this request · '+(ms?ms+' ms':'0 ms')+' observed · '+n+' boxes'):'';
}
/* One plain sentence for what this box did on this request. */
function explain(id, ev){
 var d=ev.detail||{}, nm=String(ev.name);
 if (nm==='edge.tls.terminated') return 'TLS '+(d.tls||'?')+' over '+(d.http||'?')+' terminated at '+(d.colo||'?')+(d.country?' ('+d.country+')':'');
 if (nm==='edge.rules.passed') return 'Nothing at the edge blocked it: the request reached the Worker'+(d.botScore!=null?' (bot score '+d.botScore+')':'');
 if (nm==='access.jwt.verified') return 'Access JWT verified inside the Worker · deny by default';
 if (nm==='access.jwt.rejected') return 'Access JWT rejected ('+(d.result||'invalid')+') · the request stopped here';
 if (nm==='access.service_token.verified') return 'Access service token verified';
 if (nm==='access.service_token.denied') return 'Access service token denied · the request stopped here';
 if (nm==='access.posture.verified') return 'Access device posture check passed';
 if (nm==='access.m2m.worker_denied') return 'M2M call denied by the Worker';
 if (nm.indexOf('access.login')===0) return 'Access login '+nm.split('.').pop()+' · app '+(d.app||'?')+(d.viaWarp?' · via WARP':'');
 if (nm==='request.received') return (d.method||'')+' '+(d.host||'')+(d.path||'');
 if (nm==='response.sent') return 'Response sent · HTTP '+(d.status||'?')+(d.csp?' · CSP '+d.csp:'');
 if (nm==='d1.cart.write') return 'Saved to D1 → cart: '+d.qty+' × '+d.product;
 if (nm==='d1.cart.update') return 'Saved to D1 → cart quantity set to '+d.qty;
 if (nm==='d1.order.write') return 'Saved to D1 → order '+d.order+' for '+d.total;
 if (nm==='d1.product.read') return 'Read from D1 → product '+d.product+' ('+(d.stock||'stock')+')';
 if (nm==='d1.catalog.read') return 'Read from D1 → '+d.rows+' catalog rows'+(d.reason?' ('+d.reason+')':'');
 if (nm==='d1.orders.read') return 'Read from D1 → '+d.rows+' orders';
 if (nm==='d1.order.read') return 'Read from D1 → order '+(d.order||'');
 if (nm==='d1.menu.read') return 'Read from D1 → '+d.rows+' menu rows';
 if (nm==='d1.kitchen.read') return 'Read from D1 → kitchen queue';
 if (nm==='d1.guest.create') return 'Saved to D1 → new guest record';
 if (nm==='kv.catalog.hit') return 'KV cache HIT → '+d.key+' ('+d.rows+' rows) · no D1 read';
 if (nm==='kv.catalog.miss') return 'KV cache MISS → '+d.key+' · fell through to D1';
 if (nm==='kv.catalog.write') return 'Wrote to KV → '+d.key+' cached for '+(d.ttl_s||60)+' s';
 if (nm==='kv.catalog.invalidated') return 'KV invalidated → '+d.key+(d.reason?' ('+d.reason+')':'');
 if (nm==='kv.catalog.error') return 'KV read failed · fell back to D1';
 if (nm==='r2.object.get') return 'Read from R2 → '+d.bucket+'/'+d.key+(d.bytes?' ('+Math.round(Number(d.bytes)/1024)+' KB)':'');
 if (nm==='r2.object.miss') return 'R2 miss → '+d.key+' · served the code fallback';
 if (nm==='turnstile.verified') return 'Turnstile siteverify passed · treated as human';
 if (nm==='turnstile.blocked') return 'Turnstile siteverify failed · the request stopped here';
 if (nm==='app.dlp.blocked') return 'App DLP blocked the prompt before AI Gateway · '+(d.kind||d.reason||'policy match');
 if (nm==='ai.gateway.routing') return 'AI Gateway dynamic route · '+(d.user||'?')+' → '+(d.firstChoice||'?');
 if (nm==='ai.gateway.dlp.blocked') return 'AI Gateway DLP blocked this call · '+(d.rule||d.kind||'policy match');
 if (nm==='ai.gateway.guardrail.blocked') return 'Guardrails blocked this call · '+(d.rule||d.category||'policy match');
 if (nm==='ai.gateway.log') return 'Gateway logged the call'+(d.cached?' · cache HIT':' · cache MISS')+(d.step!=null?' · step '+d.step:'');
 if (nm==='ai.gateway.error') return 'Gateway call failed';
 if (nm.indexOf('queue.')===0) return 'Queue '+(nm==='queue.order.enqueued'?'enqueued '+d.order:'message consumed'+(d.order_id?' '+d.order_id:''));
 if (nm.indexOf('workflow.')===0) return 'Workflow '+(d.step||nm.split('.').pop());
 if (nm.indexOf('ai-provider.')===0||nm.indexOf('workers-ai.')===0) return 'Model answered · '+(d.model||d.provider||'?');
 if (nm.indexOf('waf.')===0) return ev.blocked?'WAF blocked · '+(d.reason||d.rule||'rule match'):'WAF passed';
 if (nm.indexOf('gateway-policy.')===0) return 'Gateway '+(d.action||'pass')+' · '+(d.rule||'rule')+(d.category?' ('+d.category+')':'');
 if (nm.indexOf('dlp.')===0) return 'DLP '+(d.action||'match')+' · '+(d.rule||'profile');
 if (nm.indexOf('tunnel.')===0) return 'Tunnel → '+(d.domain||'private app');
 return nm;
}
/* Boxes the Worker cannot observe: say what is configured, never claim an observation. */
function nodeConfigNote(id){
 if (id==='dns') return 'path only, never observed by the Worker — this hostname is a proxied Worker custom domain, so Cloudflare answers with its own anycast address and there is no origin A record or CNAME to fail over to';
 if (id==='wafm') return 'CONFIG: two managed rulesets execute on every request; no managed-rule block was reported, because the request reached the Worker';
 if (id==='wafc') return 'CONFIG: 14 custom rules; the cfplat skip rule lets these hosts past the legacy demo rules';
 if (id==='access') return 'runs at the edge before the Worker — denials and logins are replayed from Access logs by the Policy feed';
 if (id==='ddos4'||id==='ddos7') return 'always on and unmetered; it only surfaces when it mitigates';
 if (id==='bots') return 'scored on every request, enforced in WAF custom rules that are skipped for these hosts';
 if (id==='zaraz'||id==='cspc'||id==='precursor') return 'runs in the browser, so the Worker never sees it';
 if (id==='cache'||id==='argo') return 'configured on the zone, but these Worker responses are dynamic';
 var n=NB[id]||{}, note=String(n.note||'');
 return note?note.split('. ')[0].slice(0,170):'';
}
function buildTip(id){
 var n=NB[id]; if (!n) return '';
 var key=LASTKEY, facts=(key&&FACTS[key]&&FACTS[key][id])||[];
 var h='<h4>'+escH(n.label.split('|').join(' '))+(n.pid?'<span class="pid">'+escH(n.pid)+'</span>':'')+'</h4>';
 if (!facts.length){
  var note=nodeConfigNote(id);
  h+='<div class="hint">No event from this box on this request'+(note?' — '+escH(note):'')+'.</div>';
  return h;
 }
 facts.forEach(function(ev){
  h+='<div class="row"><div class="top"><span class="nm">'+escH(ev.name)+'</span>'+
   '<span class="verity '+escH(ev.verity)+'">'+escH(ev.verity)+'</span>'+
   (ev.ms!=null?'<span class="ms">'+escH(String(ev.ms))+' ms</span>':'')+'</div>'+
   '<div class="say">'+escH(explain(id,ev))+'</div>'+
   (ev.blocked?'<div class="kv2">⛔ blocked at this phase</div>':'')+'</div>';
 });
 var ms=KEYMS[key]||0;
 if (ms) h+='<div class="tot">Measured inside the Worker on this request: <b>'+ms+' ms</b> across '+Object.keys(FACTS[key]).length+' boxes. Edge time before the Worker and browser time are not included.</div>';
 return h;
}
function moveTip(ev){
 var t=$('jtip'); if (!t||t.hidden) return;
 var pad=14, w=t.offsetWidth||380, hh=t.offsetHeight||150;
 var x=ev.clientX+pad, y=ev.clientY+pad;
 if (x+w>window.innerWidth-8) x=ev.clientX-w-pad;
 if (y+hh>window.innerHeight-8) y=ev.clientY-hh-pad;
 t.style.left=Math.max(8,x)+'px'; t.style.top=Math.max(8,y)+'px';
}
function hideTip(){ var t=$('jtip'); if (t) t.hidden=true; TIPNODE=null; }
function showTip(ev){
 var g=ev.target&&ev.target.closest?ev.target.closest('g.node'):null;
 if (!g){ hideTip(); return; }
 var t=$('jtip'); if (!t) return;
 if (TIPNODE!==g.id){ t.innerHTML=buildTip(g.id.slice(2)); t.hidden=false; TIPNODE=g.id; }
 moveTip(ev);
}
window.togglePause=function(){
 paused=!paused;
 var b=$('pauseBtn');
 if (b){ b.classList.toggle('on',paused); b.textContent=paused?'▶ Resume':'❚❚ Pause'; }
 if (paused){
  var q=$('qbadge'); if (q) q.textContent='paused'+(Q.length?' · '+Q.length+' queued':'');
  if (LASTKEY) refreshObs(LASTKEY);
 } else hideTip();
};

function collapse(ev, to){
 var d=ev.detail||{}, now=Date.now();
 if (d.via){ if (to!=='browser'){ lightNode(to); setStat(to, statFor(ev,to)+' · via broker', false); } return; }
 if (now-SUBN.t>4000) SUBN.n=0; SUBN.n++; SUBN.t=now;
 lightNode(to); lightNode('worker','', 'glide');
 setStat(to, '+'+SUBN.n+' '+String(d.sub)+(SUBN.n>1?'s':'')+' · same edge path', false);
}
async function play(ev){
 var to=targetOf(ev);
 var key=ev.ray || ('solo-'+ev.id);
 var wf=ev.ray && String(ev.ray).indexOf('wf-')===0;
 var hold=680*SPEED*adapt(), bad=!!ev.blocked;
 addTimeline(ev, true);
 record(key, to, ev);
 var d0=ev.detail||{};
 if (DEVHOP[ev.hop]){ await devicePlay(ev, key, to); return; }
 if ((d0.sub || d0.via) && !bad){ collapse(ev, to); return; }
 if (!cursor[key] && DONE[key] && Date.now()-DONE[key]<30000){ if (to!=='browser'){ setStat(to, statFor(ev,to), bad); lightNode(to, bad); } return; }
 var dk=Object.keys(DONE); if (dk.length>200){ dk.slice(0,dk.length-200).forEach(function(k){ delete DONE[k]; }); }
 /* store Workflows are kicked by the queue consumer; cfplat-bank creates its Workflow directly, so its walks start at the Workflow box */
 /* ag-: a concierge turn arrives over an already-open WebSocket, so it starts (and stays) at the agent; bg-: cron/alarm work starts in the Worker */
 var ag=ev.ray && String(ev.ray).indexOf('ag-')===0, bg=ev.ray && String(ev.ray).indexOf('bg-')===0;
 if (!cursor[key]) cursor[key]={at: wf?(d0.svc==='cfplat-bank'?'workflow':'queue'):ag?'agents':bg?'worker':'browser', home: wf?'workflow':ag?'agents':'worker', t:Date.now()};
 var c=cursor[key];
 if (c.done || ANNOTATE[ev.name]){ setStat(to, statFor(ev,to), bad); lightNode(to); if (ev.name==='ai.gateway.log' && (d0.guard==='evaluated' || d0.guard==='flagged')) chip('guard','on'); if (c.done && to==='browser') delete cursor[key]; return; }
 if (to==='turnstile'){ await travel('browser','turnstile',bad,0.8,key); await processNode('turnstile',bad,hold); setStat('turnstile', bad?'siteverify ✗':'siteverify ✓', bad); if (VS) logVendor('turnstile', key, ev, bad); else logPass('turnstile','req',key,bad); return; }
 var ri=REQ.indexOf(to);
 /* ri>0: the Browser is REQ[0] but a Browser target means the RESPONSE arrived, handled below (bug fixed in 4B) */
 if (ri>0 && to!=='worker'){
  var ci=REQ.indexOf(c.at);
  if (ci<0 || ri<=ci){
   setStat(to, statFor(ev,to), bad); lightNode(to, bad);
   if (bad){ /* denial decided inside the Worker (e.g. employee-only admin): app block, red along the response row */
    await ensureWorker(key); await processNode('worker', true, hold); setStat('worker', statFor(ev,to), true);
    await walkResp(key, true); setStat('browser','app block · '+String((ev.detail||{}).reason||'').slice(0,18), true); cursor[key]={done:true};
   }
   return;
  }
  await walkReq(key, ri, bad, true);
  setStat(to, statFor(ev,to), bad);
  if (to==='bots'){ setStat('wafc', 'passed · skip rule', false); }
  if (bad){ await blockViaResponse(key, to); setStat('browser','edge block page', true); cursor[key]={done:true}; }
  else if (ev.name==='access.login.allowed'){ await blockViaResponse(key, to, true); setStat('browser','signed in → app', false); cursor[key]={done:true}; }
  return;
 }
 if (to==='browser'){ await ensureWorker(key); setStat('worker', 'response '+((ev.detail||{}).status||''), false); await walkResp(key, false); setStat('browser', statFor(ev,'browser'), false); await clientSide(ev, key); return; }
 /* data-center targets */
 if (REQ.indexOf(c.at)>=0 && c.at!=='worker'){ await walkReq(key, REQ.indexOf('worker'), to==='worker'&&bad, to==='worker'); }
 if (to==='worker'){
  if (c.at!=='worker'){ await dcTo(key,'worker',bad,true); } else if (REQ.indexOf(c.at)<0 || ev.name!=='request.received'){ await processNode('worker', bad, hold); }
  setStat('worker', statFor(ev,'worker'), bad);
  if (ev.name==='app.dlp.blocked' && aiDlp(ev.detail||{})) chip('dlp','bad');
  if (ev.name==='request.received') dcLog('worker', key, ev);
  if (bad){ await walkResp(key, true); setStat('browser', 'app block · '+String((ev.detail||{}).reason||ev.name).slice(0,18), true); cursor[key]={done:true}; }
  return;
 }
 if (wf && c.at==='queue' && to==='queue'){ await processNode('queue', bad, hold); setStat('queue', statFor(ev,'queue'), bad); dcLog('queue', key, ev); return; }
 if (LLM[to] && c.at!=='gateway'){ await dcTo(key,'gateway',false,false); }
 if (LEAF[c.at] && c.at!==to){ var back=LLM[c.at]?'gateway':c.home; await dcTo(key, back, false, false); }
 await dcTo(key, to, bad, true);
 setStat(to, statFor(ev,to), bad);
 if (ev.name==='app.dlp.blocked' && aiDlp(ev.detail||{})) chip('dlp','bad');
 aiMarks(ev, c, bad);
 dcLog(to, key, ev);
 if (bad){
  if (to!=='worker') await dcTo(key,'worker',true,false);
  await walkResp(key, true); setStat('browser','app block · '+String((ev.detail||{}).kind||(ev.detail||{}).reason||'').slice(0,18), true); cursor[key]={done:true}; return;
 }
 if (LLM[to]){ await dcTo(key,'gateway',false,false); setStat('gateway', replyStat(ev, to, c), false); if (c.route && String(ev.name).indexOf('ai.guard.')<0) chip('route','on'); await dcTo(key,c.home,false,false); return; }
 if (LEAF[to]){ await dcTo(key, c.home, false, false); }
}
/* events from one request can arrive out of order (fire-and-forget emits): order by ts, then by phase rank */
var RANK={warp:1,'gateway-policy':2,dlp:3,tunnel:4,tls:1,'edge-security':2,waf:2,access:3,worker:4,kv:5,d1:5,r2:6,queue:6,turnstile:6,containers:6,images:6,hyperdrive:6,vectorize:6,agents:5,k2:6,browserrun:6,artifacts:6,basin:6,sandbox:6,aisearch:6,'ai-gateway':7,'ai-provider':8,workflow:6,response:9};
function nextEvent(){
 var now=Date.now(), i0=-1;
 for (var i=0;i<Q.length;i++){ if (now-Q[i]._rx>=220 || Q.length>8){ i0=i; break; } }
 if (i0<0) return null;
 var ray=Q[i0].ray, best=i0;
 if (ray){ for (var j=0;j<Q.length;j++){ var e=Q[j]; if (e.ray!==ray) continue; var b=Q[best];
  if (e.ts<b.ts-5 || (Math.abs(e.ts-b.ts)<=5 && (RANK[e.hop]||5)<(RANK[b.hop]||5))) best=j; } }
 return Q.splice(best,1)[0];
}
async function runner(){
 if (running) return; running=true;
 while (true){
  if (paused){ $('qbadge').textContent='paused'+(Q.length?' · '+Q.length+' queued':''); await sleep(140); continue; }
  if (!Q.length || mode==='timeline'){ $('qbadge').textContent=''; await sleep(110); continue; }
  $('qbadge').textContent = Q.length>1 ? (Q.length-1)+' queued' : '';
  var ev=nextEvent(); if (!ev){ await sleep(60); continue; }
  try { await play(ev); } catch (x) { if (window.console) console.warn('journey play', x); }
  var ks=Object.keys(cursor); if (ks.length>60){ ks.slice(0,ks.length-60).forEach(function(k){ delete cursor[k]; }); }
  await sleep(80*SPEED*adapt());
 }
}

/* ---------- timeline ---------- */
var HOPCAT={agents:'compute',k2:'storage',browserrun:'compute',artifacts:'storage',basin:'storage',sandbox:'compute',aisearch:'ai',warp:'sase','gateway-policy':'sase',dlp:'sase',tunnel:'sase',dns:'network',tls:'security','edge-security':'security',waf:'security',access:'sase',worker:'compute',d1:'storage',kv:'storage',r2:'storage',queue:'storage',workflow:'compute','ai-gateway':'ai','ai-provider':'ai','workers-ai':'ai',turnstile:'security',response:'client',cache:'network',containers:'compute',images:'storage',hyperdrive:'storage',vectorize:'ai'};
function escH(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function addTimeline(ev, fresh){
 var tb=$('tlBody'); if (!tb) return;
 var tr=document.createElement('tr');
 tr.className=(ev.blocked?'blocked ':'')+(fresh?'fresh ':'')+(ev._chk?'chk ':'')+(ev._vlog?'vlog':'');
 var t=new Date(ev.ts).toISOString().slice(11,23);
 var det, hopHtml, nm=ev.name;
 if (ev._vlog){
  det='<span class="line">'+escH(ev.detail.line)+'</span>'+(ev.generic?' <span class="kv">(generic fields)</span>':'');
  hopHtml='<span class="hop" style="--c:var(--vend)">'+escH(ev.vendor)+'</span>';
 } else if (ev._chk){
  var d=ev.detail; det=escH(d.pid+'  ·  '+d.state+'  ·  '+d.result);
  var n=NB[ev.hop]; hopHtml='<span class="hop'+(ev.blocked?' blocked':'')+'" style="--c:'+CATC[n?n.cat:'network']+'">'+escH(ev.label||ev.hop)+'</span>'; nm='phase.check · '+d.phase;
 } else {
  det=ev.detail?Object.keys(ev.detail).slice(0,6).map(function(k){ return k+'='+String(ev.detail[k]).slice(0,40); }).join('  '):'';
  det=escH(det);
  hopHtml='<span class="hop'+(ev.blocked?' blocked':'')+'" style="--c:'+CATC[HOPCAT[ev.hop]||'compute']+'">'+escH(ev.hop)+'</span>';
 }
 tr.innerHTML='<td class="mono kv">'+t+'</td><td>'+hopHtml+'</td><td class="evname">'+(ev.blocked?'⛔ ':'')+escH(nm)+
  '</td><td class="kv mono">'+det+'</td><td class="mono">'+(ev.ms!=null?ev.ms:'—')+'</td><td class="mono kv">'+escH(ev.ray?String(ev.ray).slice(0,16):'—')+'</td><td><span class="verity '+escH(ev.verity)+'">'+escH(ev.verity)+'</span></td>';
 tb.prepend(tr);
 if (fresh) setTimeout(function(){ tr.classList.remove('fresh'); }, 1600);
 while (tb.rows.length>700) tb.deleteRow(-1);
 var obs=0; for (var i=0;i<events.length;i++){ if (!events[i]._loc) obs++; }
 $('eventCount').textContent=obs+' events · '+(events.length-obs)+' checks';
 $('tlEmpty').style.display=tb.rows.length?'none':'';
}
function rerenderTimeline(){ $('tlBody').innerHTML=''; events.slice(-700).forEach(function(ev){ addTimeline(ev,false); }); }

/* ---------- controls ---------- */
window.setArch=function(m){
 VS=(m==='vs');
 var svg=$('graph'); svg.classList.toggle('vs', VS);
 $('tabCf').classList.toggle('on', !VS); $('tabVs').classList.toggle('on', VS);
 $('cloudSeg').classList.toggle('show', VS);
 $('stage').classList.toggle('vsmode', VS);
 document.querySelector('.jwrap').classList.toggle('vs', VS);
 $('disc').textContent=VS?(CLOUD==='ref'?M.ref.note+' ':'')+M.disclaimer:'';
 animateBars(); sizeTab();
};
window.setCloud=function(cl){
 var was=CLOUD; CLOUD=cl; var g=$('graph');
 g.classList.toggle('gcp', cl==='gcp');
 ['aws','gcp','ref'].forEach(function(p){ g.classList.toggle('p-'+p, p===cl); });
 $('clAws').classList.toggle('on', cl==='aws'); $('clGcp').classList.toggle('on', cl==='gcp'); $('clRef').classList.toggle('on', cl==='ref');
 if ((was==='ref') !== (cl==='ref')){ applyProfile(cl); build(); if (pidMode){ pidMode=false; togglePhaseIds(); } }
 $('disc').textContent=VS?(cl==='ref'?M.ref.note+' ':'')+M.disclaimer:'';
 animateBars(); sizeTab();
};
window.setTlFilter=function(f){ $('tlTable').classList.toggle('obsonly', f==='obs'); $('fAll').classList.toggle('on', f!=='obs'); $('fObs').classList.toggle('on', f==='obs'); };
window.setMode=function(m){
 mode=m; var st=$('stage'); st.classList.remove('modeGraph','modeTimeline');
 if (m==='graph') st.classList.add('modeGraph'); if (m==='timeline') st.classList.add('modeTimeline');
 ['Split','Graph','Timeline'].forEach(function(k){ $('mode'+k).classList.toggle('on', m===k.toLowerCase()); });
 if (m==='timeline'){ Q.length=0; rerenderTimeline(); }
};
window.setSpeed=function(b){ SPEED=parseFloat(b.dataset.s); Array.prototype.forEach.call(b.parentNode.children, function(x){ x.classList.toggle('on', x===b); }); };
window.toggleFull=function(){ var st=$('stage'); if (document.fullscreenElement) document.exitFullscreen(); else if (st.requestFullscreen) st.requestFullscreen(); };
window.clearEvents=function(){ if (ws && ws.readyState===1) ws.send(JSON.stringify({type:'clear'})); events=[]; Q.length=0; cursor={}; seen={}; FACTS={}; KEYMS={}; LASTKEY=null; hideTip(); var o=$('obsMs'); if (o) o.textContent=''; $('tlBody').innerHTML=''; $('eventCount').textContent='0 events'; $('tlEmpty').style.display=''; };
window.demoBlock=function(){ var r='sim-'+Date.now(); onEvent({id:r,ts:Date.now(),hop:'waf',name:'waf.block.demo',detail:{note:'SIM: illustrates the edge block path only. Real blocks come from Access, app DLP, budget guard and Turnstile denials.',reason:'SIM demo'},verity:'SIM',blocked:true,ray:r}); };
window.loadAnalytics=async function(){
 var box=$('analyticsBox'); box.style.display=''; var a=$('analytics'); a.textContent='Loading…';
 try { var r=await fetch('/api/analytics'); var d=await r.json();
  var html='';
  if (!d.available){ html='<span class="verity DELAYED-ANALYTICS">DELAYED</span> <b>Zone analytics unavailable:</b> '+escH(d.reason||'unknown')+'. Labelled honestly and never simulated.'; }
  else {
   var z=d.data&&d.data.viewer&&d.data.viewer.zones&&d.data.viewer.zones[0]||{};
   var req=(z.httpRequests1hGroups||[]).slice(0,6).map(function(g){ return g.dimensions.datetime.slice(11,16)+' '+g.sum.requests+' req'; }).join(' · ');
   var fw=(z.firewallAdaptiveGroups||[]).slice(0,5).map(function(g){ return g.dimensions.action+'×'+g.count; }).join(' · ');
   html='<span class="verity DELAYED-ANALYTICS">DELAYED</span> <b>Zone requests (24h):</b> '+escH(req||'none')+' &nbsp; <b>Firewall actions:</b> '+escH(fw||'none');
  }
  var gw=d.gateway||{};
  html+='<div style="margin-top:10px"><span class="verity DELAYED-ANALYTICS">DELAYED</span> <b>Gateway · device path (cfplat-demo-* rules, 24h):</b> ';
  if (!gw.available) html+='unavailable: '+escH(gw.reason||'unknown')+'.';
  else if (!gw.events || !gw.events.length) html+='no hits yet. Gateway logs arrive a few minutes after the VM test.';
  else html+=gw.events.slice(0,8).map(function(g){ return escH(String(g.ts).slice(11,16)+' '+g.rule+' '+g.action+' '+g.host+(g.category?' ('+g.category+')':'')+' ×'+g.count); }).join(' · ');
  html+='<div class="kv" style="font-size:11.5px;margin-top:4px">Gateway blocks happen on the device, before traffic reaches md2labs.com, so no Worker on this board ever observes them. This lane is read from Gateway analytics.</div></div>';
  if (gw.inspected && gw.inspected.length){
   html+='<div style="margin-top:10px"><span class="verity DELAYED-ANALYTICS">DELAYED</span> <b>Gateway · inspected for the WARP test identity (top hosts, 24h):</b> '+gw.inspected.slice(0,10).map(function(g){ return escH(g.host+' '+g.action+' · '+g.decidedBy+(g.category?' ('+g.category+')':'')+' ×'+g.count); }).join(' · ');
   html+='<div class="kv" style="font-size:11.5px;margin-top:4px">Any site the VM opens is inspected here (HTTP, TLS decrypted). Allowed with no matching policy is normal: DLP only acts on uploads that carry the synthetic marker.</div></div>';
  }
  a.innerHTML=html;
 } catch (x){ a.textContent='Analytics error: '+x; }
};
document.addEventListener('keydown', function(k){
 if (k.target && (k.target.tagName==='INPUT' || k.target.tagName==='TEXTAREA')) return;
 var key=k.key.toLowerCase();
 if (key===' '||key==='spacebar'){ k.preventDefault(); togglePause(); }
 else if (key==='f') toggleFull(); else if (key==='b') demoBlock(); else if (key==='c') clearEvents(); else if (key==='p') togglePhaseIds();
 else if (key==='v') setArch(VS?'cf':'vs');
 else if (key==='1'||key==='2'||key==='3'){ var bs=document.querySelectorAll('[data-s]'); setSpeed(bs[+key-1]); }
});
/* paused inspection: hover a box that lit up to see what this request did there */
(function(){
 var g=$('graph'); if (!g) return;
 g.addEventListener('mouseover', function(e){ if (paused) showTip(e); });
 g.addEventListener('mousemove', function(e){ if (paused){ if (!TIPNODE) showTip(e); else moveTip(e); } });
 g.addEventListener('mouseout', function(e){
  if (!paused) return;
  var n=e.target&&e.target.closest?e.target.closest('g.node'):null;
  if (!n) return;
  if (e.relatedTarget && n.contains(e.relatedTarget)) return;
  hideTip();
 });
 window.addEventListener('scroll', hideTip, true);
})();
(function splitter(){
 var sp=$('split'), st=$('stage'), drag=false;
 sp.addEventListener('mousedown', function(e){ drag=true; e.preventDefault(); });
 window.addEventListener('mouseup', function(){ drag=false; });
 window.addEventListener('mousemove', function(e){ if (!drag) return; var r=st.getBoundingClientRect(); var h=Math.max(300, Math.min(r.height-130, e.clientY-r.top)); st.style.setProperty('--gh', h+'px'); });
})();

/* ---------- live feed ---------- */
function onEvent(ev){
 if (!ev || seen[ev.id]) return; seen[ev.id]=1;
 events.push(ev); if (events.length>1200) events.shift();
 if (mode==='timeline'){ addTimeline(ev,true); return; }
 ev._rx=Date.now(); Q.push(ev);
}
function connect(){
 ws=new WebSocket((location.protocol==='https:'?'wss':'ws')+'://'+location.host+'/ws');
 ws.onopen=function(){ $('conn').textContent='● live'; $('conn').classList.add('live'); };
 ws.onclose=function(){ $('conn').textContent='○ reconnecting…'; $('conn').classList.remove('live'); setTimeout(connect,2500); };
 ws.onmessage=function(m){ try { var d=JSON.parse(m.data);
  if (d.type==='replay'){ (d.events||[]).forEach(function(ev){ if (!seen[ev.id]){ seen[ev.id]=1; events.push(ev); } }); rerenderTimeline(); }
  else if (d.type==='journey-event'){ onEvent(d.event); }
 } catch (x) {} };
}
/* ---------- policy feed (DELAYED-ANALYTICS): Access + Gateway decisions, polled from logs ---------- */
var POL={on:true, seen:{}, first:true, last:0};
function polState(t){ var e=$('polState'); if (e) e.textContent=t; }
async function pollPolicy(){
 if (!POL.on || document.hidden) return;
 var since=POL.first?15:Math.min(30, Math.max(2, Math.ceil((Date.now()-POL.last)/60000)+3));
 try {
  var r=await fetch('/api/policy-feed?since='+since, {credentials:'same-origin', cache:'no-store'});
  if (!r.ok){ polState('policy feed · HTTP '+r.status); return; }
  var d=await r.json(); POL.last=Date.now();
  var off=[];
  if (!d.access || !d.access.available) off.push('Access: '+String((d.access && d.access.reason)||'unavailable'));
  if (!d.gateway || !d.gateway.available) off.push('Gateway: '+String((d.gateway && d.gateway.reason)||'unavailable'));
  var fresh=(d.events||[]).filter(function(p){ return p && p.key && !POL.seen[p.key]; });
  fresh.forEach(function(p){ POL.seen[p.key]=1; });
  /* on first load, replay only decisions from the last 6 minutes (max 4), so opening the board never floods it */
  if (POL.first){ var cut=Date.now()-6*60000; fresh=fresh.filter(function(p){ return Date.parse(p.ts)>=cut; }).slice(0,4); POL.first=false; }
  fresh=fresh.slice(0,8).reverse();
  fresh.forEach(function(p){ var id='pol-'+hexN(hashS(p.key),8); onEvent({id:id, ts:Date.parse(p.ts)||Date.now(), hop:p.hop, name:p.name, detail:p.detail||{}, verity:'DELAYED-ANALYTICS', blocked:!!p.blocked, ray:id}); });
  polState('policy feed · '+new Date().toISOString().slice(11,16)+' UTC'+(fresh.length?' · +'+fresh.length:'')+(off.length?' · '+off.join(' · '):''));
 } catch (x){ polState('policy feed · error'); }
}
window.togglePolicy=function(){ POL.on=!POL.on; var b=$('polBtn'); b.classList.toggle('on', POL.on); b.textContent='Policy feed · '+(POL.on?'on':'off'); if (POL.on) pollPolicy(); else polState('policy feed · off'); };
window.__journeyInject=onEvent; /* local-only rehearsal hook: affects this browser tab only */
window.__journeyArch=function(m, cl){ setArch(m); if (cl) setCloud(cl); }; /* rehearsal hook for screenshots */
window.__journeyState=function(){ return {vs:VS, cloud:CLOUD, cross:Object.keys(CROSS).length}; }; /* read-only test hook */
$('graph').classList.add('p-aws');
build(); connect(); runner();
/* Reference cheat-sheet presets: ?view=aws|gcp|ref opens the multi-vendor view, ?phases=1 shows the phase IDs */
(function(){ var q=new URLSearchParams(location.search), v=q.get('view'); if (v==='aws'||v==='gcp'||v==='ref'){ setArch('vs'); setCloud(v); } if (q.get('phases')==='1') togglePhaseIds(); })();
if (location.protocol!=='file:'){ setTimeout(pollPolicy, 1500); setInterval(pollPolicy, 30000); } else polState('policy feed · offline');
})();
</script>`;
}
