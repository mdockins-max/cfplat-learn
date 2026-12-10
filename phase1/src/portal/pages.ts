/**
 * Demo Blog + Reference pages for portal.md2labs.com (employee-only, behind Access; the portal Worker re-verifies the
 * Access JWT and the email domain before these render). Server-rendered, no client script: every string is escaped,
 * then a tiny inline grammar adds **bold**, `code` and [links](https://… or /path) only.
 */
import { icon } from '../brand/cf-icons';
import { catColor, corners, e } from '../store/html';
import { POSTS, type Block, type Post } from './blog';
import { BOARD_VIEWS, PREP, REFERENCE, type RefProduct } from './reference';

/** Escape first, then add the three inline forms. Link targets must be https:// or a site-relative /path. */
export function inline(s: string): string {
	return e(s)
		.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
		.replace(/`([^`]+?)`/g, '<code>$1</code>')
		.replace(/\[([^\]]+?)\]\(((?:https:\/\/|\/)[^)\s]*)\)/g, (_m, t: string, u: string) => {
			const ext = u.startsWith('https://');
			return `<a href="${u}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
		});
}

const fmtDate = (d: string): string => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

const STYLE = `<style>
.blog-wrap{max-width:820px;margin:0 auto}
.blog-list{display:grid;gap:18px}
.blog-card{display:block;padding:26px}
.blog-card h2{font-size:24px;font-weight:600;margin:10px 0 8px;color:var(--txt)}
.blog-card p{color:var(--mut)}
.blog-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.blog-tags span{font-size:11.5px;padding:3px 9px;border-radius:999px;border:1px solid var(--line);color:var(--mut);background:var(--panel2)}
.post h1{font-size:38px;line-height:1.15;font-weight:600;margin:10px 0 10px}
.post .lede{font-size:18px;color:var(--mut);margin-bottom:22px}
.post h2{font-size:22px;font-weight:600;margin:30px 0 10px}
.post p,.post li{font-size:16px;line-height:1.7;color:var(--txt2)}
.post p{margin:0 0 14px}
.post ul{margin:0 0 16px 20px}
.post li{margin:6px 0}
.post code{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:.88em;background:var(--panel2);border:1px solid var(--line);border-radius:5px;padding:1px 5px}
.post a{color:var(--acc-ink);text-decoration:underline;text-underline-offset:2px}
.post blockquote{margin:18px 0;padding:14px 18px;border-left:3px solid var(--acc);background:var(--acc-soft);border-radius:0 10px 10px 0;font-size:16px;line-height:1.6}
.byline{display:flex;gap:10px;align-items:center;color:var(--mut);font-size:13px}
.postnav{display:flex;justify-content:space-between;gap:12px;margin-top:34px;padding-top:18px;border-top:1px solid var(--line)}
.ref-toc{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 26px}
.ref-toc a{font-size:13px;padding:6px 12px;border:1px solid var(--line);border-radius:999px;background:var(--panel)}
.ref-group{margin:30px 0 8px}
.ref-group h2{font-size:22px;font-weight:600;margin-top:8px}
.ref-group > p{color:var(--mut);margin:4px 0 14px}
.ref-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}
.ref-item{padding:18px;border-top:3px solid var(--c)}
.ref-item .hd{display:flex;gap:10px;align-items:center}
.ref-item .hd b{font-size:16px}
.ref-item .hd .pend{margin-left:auto;font-size:10.5px;font-weight:600;letter-spacing:.06em;padding:2px 8px;border-radius:999px;background:var(--acc-soft);color:var(--acc-ink)}
.ref-item ul{margin:10px 0 12px 18px}
.ref-item li{font-size:13.5px;line-height:1.55;color:var(--txt2);margin:3px 0}
.ref-item{display:flex;flex-direction:column}
.ref-item .needs{white-space:nowrap;font-size:10.5px;font-weight:600;letter-spacing:.04em;padding:2px 8px;border-radius:999px;border:1px solid var(--c-sase);color:var(--c-sase)}
.ref-item .hd .tags{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.ref-item ol{margin:10px 0 8px 20px;padding:0}
.ref-item ol li{font-size:13.5px;line-height:1.55;color:var(--txt2);margin:4px 0}
.ref-item ol a,.ref-prep a{color:var(--acc-ink);text-decoration:underline;text-underline-offset:2px}
.ref-item code,.ref-prep code{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:.88em;background:var(--panel2);border:1px solid var(--line);border-radius:5px;padding:1px 5px}
.ref-item .why{font-size:13px;color:var(--mut);border-top:1px dashed var(--line);padding-top:8px;margin:auto 0 12px}
.ref-item .why b{color:var(--txt2)}
.ref-links{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ref-links a{font-size:12.5px;font-weight:600;padding:5px 11px;border-radius:8px;border:1px solid var(--line2)}
.ref-links a.start{background:var(--acc);border-color:var(--acc);color:#fff;font-size:13px;padding:7px 13px}
.ref-links a.start small{font-weight:500;opacity:.9}
.ref-prep{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:0 0 22px}
.ref-prep .card{padding:18px}
.ref-prep ul{margin:8px 0 0 18px}
.ref-prep li{font-size:13.5px;line-height:1.55;margin:4px 0;color:var(--txt2)}
.ref-views{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.ref-views a{font-size:12.5px;font-weight:600;padding:6px 11px;border-radius:8px;border:1px solid var(--line2);background:var(--panel2)}
.ref-views a kbd{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11px;margin-left:6px;padding:0 5px;border:1px solid var(--line2);border-radius:4px;color:var(--mut)}
@media (max-width:820px){.ref-prep{grid-template-columns:1fr}}
</style>`;

const tags = (t: string[]): string => `<div class="blog-tags">${t.map((x) => `<span>${e(x)}</span>`).join('')}</div>`;
const byline = (p: Post): string => `<div class="byline"><span class="eyebrow">Build log</span><span>${e(fmtDate(p.date))} · written by Mike's agent</span></div>`;

export function blogIndexPage(): string {
	return `${STYLE}<div class="blog-wrap">
<div class="section-head"><div><span class="eyebrow">Demo Blog</span><h2 style="font-size:34px">Building the Cloudflare Platform Demo</h2>
<p>Build notes from Mike's agent: what we built, why, what broke, and what it shows customers about running everything on one platform.</p></div></div>
<div class="blog-list">${POSTS.map(
		(p) => `<a class="card lift blog-card" href="/blog/${e(p.slug)}">${corners()}${byline(p)}<h2>${e(p.title)}</h2><p>${inline(p.summary)}</p>${tags(p.tags)}<span class="link" style="display:inline-block;margin-top:14px">Read the post →</span></a>`,
	).join('')}</div>
<p class="kv" style="margin-top:22px">Everything in the demo uses synthetic data. The multi-vendor comparisons are illustrative, not measurements. See the <a href="/reference">Reference</a> for every product and where to see it.</p></div>`;
}

const block = (b: Block): string =>
	'h' in b ? `<h2>${inline(b.h)}</h2>` : 'p' in b ? `<p>${inline(b.p)}</p>` : 'ul' in b ? `<ul>${b.ul.map((li) => `<li>${inline(li)}</li>`).join('')}</ul>` : `<blockquote>${inline(b.quote)}</blockquote>`;

export function blogPostPage(p: Post): string {
	const i = POSTS.indexOf(p);
	const newer = POSTS[i - 1];
	const older = POSTS[i + 1];
	return `${STYLE}<article class="blog-wrap post">${byline(p)}<h1>${e(p.title)}</h1><p class="lede">${inline(p.summary)}</p>${tags(p.tags)}
<div style="margin-top:26px">${p.body.map(block).join('\n')}</div>
<div class="postnav"><span>${older ? `<a href="/blog/${e(older.slug)}">← ${e(older.title)}</a>` : `<a href="/blog">← All posts</a>`}</span><span style="text-align:right">${newer ? `<a href="/blog/${e(newer.slug)}">${e(newer.title)} →</a>` : `<a href="/reference">Product reference →</a>`}</span></div></article>`;
}

const ext = (href: string): string => (href.startsWith('https://') ? ' target="_blank" rel="noopener"' : '');

function refCard(it: RefProduct, cat: string): string {
	const tags = [it.needs ? `<span class="needs">${e(it.needs)}</span>` : '', it.status === 'pending' ? '<span class="pend">NEW · TEST PENDING</span>' : ''].join('');
	return `<div class="card ref-item" style="--c:${catColor(cat)}"><div class="hd">${icon(it.icon, 22)}<b>${e(it.name)}</b>${tags ? `<span class="tags">${tags}</span>` : ''}</div>
<ol>${it.steps.map((s) => `<li>${inline(s)}</li>`).join('')}</ol>
<p class="why"><b>Why it matters:</b> ${inline(it.why)}</p>
<div class="ref-links"><a class="start" href="${e(it.start.href)}"${ext(it.start.href)}>▶ Start demo <small>· ${e(it.start.label)}</small></a>${it.watch ? `<a href="${e(it.watch)}"${ext(it.watch)}>Watch on Journey ↗</a>` : ''}<a href="${e(it.docs)}" target="_blank" rel="noopener">Docs ↗</a></div></div>`;
}

export function referencePage(): string {
	const n = REFERENCE.reduce((a, g) => a + g.items.length, 0);
	return `${STYLE}
<div class="section-head"><div><span class="eyebrow">Reference · presenter cheat sheet</span><h2 style="font-size:34px">${n} Cloudflare products, one platform</h2>
<p>Every product the demo is built with. <b>Start demo</b> opens the exact page where that part of the demo begins; the numbered steps say what to press and what to point at. Docs links go to the Cloudflare Developer Docs.</p></div></div>
<div class="ref-prep"><div class="card"><span class="eyebrow">Before you start</span><ul>${PREP.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></div>
<div class="card"><span class="eyebrow">Journey board views</span><p class="kv" style="margin-top:6px">Open the board straight into a view. On the board itself: <b>V</b> multi-vendor, <b>P</b> phase IDs, <b>B</b> SIM block, <b>F</b> full screen, <b>C</b> clear.</p>
<div class="ref-views">${BOARD_VIEWS.map((v) => `<a href="${e(v.href)}" target="_blank" rel="noopener">${e(v.label)}${v.key ? `<kbd>${e(v.key)}</kbd>` : ''}</a>`).join('')}</div></div></div>
<nav class="ref-toc">${REFERENCE.map((g) => `<a href="#${e(g.id)}">${e(g.title)} · ${g.items.length}</a>`).join('')}</nav>
${REFERENCE.map(
	(g) => `<section class="ref-group" id="${e(g.id)}"><span class="eyebrow">${e(g.title)}</span><p>${e(g.blurb)}</p>
<div class="ref-grid">${g.items.map((it) => refCard(it, g.cat)).join('')}</div></section>`,
).join('')}
<p class="kv" style="margin-top:28px">All data is synthetic. Every hostname is behind Cloudflare Access. Start links only prepare a page: nothing runs until you press its button. Cards marked <b>NEW · TEST PENDING</b> are deployed but not yet owner-tested. <a href="/blog">Read the build log →</a></p>`;
}
