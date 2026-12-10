/**
 * Cloudflare Platform Demo — shared design system.
 * Tokens mirror cloudflare.com (warm off-white, #ff5e1f accent, warm borders, dot grid,
 * orange corner markers, category colours). Official product icons via ../brand/cf-icons.
 */
import { CF_LOGO, CF_SPRITE, icon, type CfIcon } from '../brand/cf-icons';
import { artMarked } from './media';
import { PERSONAS, REQUESTED_MODELS, ROUTE_CONFIG, ROUTE_NAME, GATEWAY_ID, type Persona, type PersonaId } from './assistant';
import { AIGF_ASSETS } from './aigfooter';

export const e = (s: unknown): string =>
	String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export type Section = 'Store' | 'Bank' | 'Restaurant' | 'Portal' | 'Studio' | 'Journey' | 'Zero Trust' | 'API' | 'Demo Blog' | 'Reference';

export interface PageOpts {
	title: string;
	section?: Section;
	theme?: 'light' | 'dark';
	crumbs?: Array<{ label: string; href?: string }>;
	user?: { display_name: string; email: string } | null;
	identityEmail?: string | null;
	cartCount?: number;
	extraHead?: string;
	wide?: boolean;
	/** Optional header nav / right-side slots (used by the Bank). Defaults keep the Store and Portal unchanged. */
	nav?: string;
	right?: string;
}

/* ------------------------------------------------------------------ tokens + base CSS */
export const BASE_CSS = `
:root,[data-theme=light]{
	color-scheme:light;
	--bg:#fdfdfc;--bg2:#f9f7f6;--panel:#ffffff;--panel2:#fbfaf9;--line:#f0e3de;--line2:#e6d9d3;
	--txt:#171717;--txt2:#262626;--mut:#707070;--dots:#e9dfda;
	--acc:#ff5e1f;--acc2:#f6821f;--acc-ink:#d63c01;--acc-soft:#fff1ea;
	--ok:#0a8a5a;--ok-soft:#e8f6ef;--bad:#c5283d;--bad-soft:#fdecee;--info:#0a74d1;
	--art:#ffffff;--art-line:#d8ccc6;
	--c-compute:#0a95ff;--c-ai:#00a36c;--c-storage:#d60cc5;--c-security:#b52831;--c-sase:#0d9488;--c-media:#9616ff;--c-network:#f6821f;
	--shadow:0 1px 2px rgba(23,23,23,.04),0 10px 30px rgba(23,23,23,.06);
	--shadow-h:0 2px 4px rgba(23,23,23,.05),0 18px 40px rgba(23,23,23,.09);
}
[data-theme=dark]{
	color-scheme:dark;
	--bg:#151414;--bg2:#191817;--panel:#1c1b1a;--panel2:#201f1d;--line:#f0e3de1f;--line2:#f0e3de33;
	--txt:#fafafa;--txt2:#f0e3de;--mut:#a3a3a3;--dots:#f0e3de16;
	--acc:#ff5e1f;--acc2:#ff7038;--acc-ink:#ff8a5c;--acc-soft:#ff5e1f14;
	--ok:#3ddc97;--ok-soft:#3ddc9714;--bad:#ff5b66;--bad-soft:#ff5b6614;--info:#4db8ff;
	--art:#242321;--art-line:#4a4643;
	--c-compute:#4db8ff;--c-ai:#00bd7d;--c-storage:#ff5ef0;--c-security:#ff5b66;--c-sase:#2dd4bf;--c-media:#b866ff;--c-network:#ff9a3d;
	--shadow:0 1px 2px rgba(0,0,0,.3),0 12px 32px rgba(0,0,0,.35);
	--shadow-h:0 2px 6px rgba(0,0,0,.35),0 20px 44px rgba(0,0,0,.45);
}
*{box-sizing:border-box;margin:0}
html{scroll-behavior:smooth}
body{background:var(--bg);color:var(--txt);font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
font-size:15px;line-height:1.55;min-height:100vh;-webkit-font-smoothing:antialiased;transition:background .25s,color .25s}
h1,h2,h3,h4,.display{font-family:'Inter Tight',Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:-.025em;color:var(--txt)}
a{color:inherit;text-decoration:none}
.link{color:var(--acc-ink);font-weight:500}
.link:hover{text-decoration:underline;text-underline-offset:3px}
.mono,.eyebrow{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace}
.eyebrow{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--acc-ink);display:inline-flex;gap:8px;align-items:center}
.eyebrow::before{content:'';width:7px;height:7px;background:var(--acc);border-radius:1.5px}
.cfi{display:inline-block;flex:0 0 auto;vertical-align:middle}
.dots{background-image:radial-gradient(var(--dots) 1px,transparent 1.2px);background-size:16px 16px}

/* utility bar + header */
.ubar{background:#171717;color:#d4d4d4;font-size:12.5px}
.ubar .in{max-width:1240px;margin:0 auto;display:flex;align-items:center;gap:4px;padding:7px 28px}
.ubar a{padding:3px 10px;border-radius:999px;color:#a3a3a3;transition:color .15s,background .15s}
.ubar .ubsep{width:1px;height:14px;background:#3a3a3a;margin:0 6px}
.ubar a.demo{color:#ffb38f}
.ubar a:hover{color:#fff}
.ubar a.on{color:#fff;background:#ffffff14}
.ubar .who{margin-left:auto;color:#a3a3a3;display:flex;gap:14px;align-items:center}
.ubar .who b{color:#f0e3de;font-weight:500}
.ubar .synthpill{color:#ffb38f;border:1px solid #ff5e1f55;border-radius:999px;padding:2px 9px}
header.site{position:sticky;top:0;z-index:60;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:blur(14px) saturate(1.3);border-bottom:1px solid var(--line)}
.nav{max-width:1240px;margin:0 auto;display:flex;align-items:center;gap:18px;padding:14px 28px}
.nav nav{flex-wrap:nowrap}
.brand{display:flex;align-items:center;gap:12px;color:var(--txt)}
.brand svg{width:46px;height:auto;color:var(--txt)}
.brand .wm{white-space:nowrap;font-family:'Inter Tight',Inter,sans-serif;font-weight:700;font-size:17px;letter-spacing:-.02em;line-height:1.1}
.brand .wm small{display:block;font-family:'JetBrains Mono',monospace;font-weight:600;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);margin-top:2px}
.brand .wm small b{color:var(--acc-ink);font-weight:600}
.nav nav{display:flex;gap:4px;align-items:center}
.nav nav a{white-space:nowrap;color:var(--txt2);font-size:14px;font-weight:500;padding:7px 11px;border-radius:8px;transition:background .15s,color .15s}
.nav nav a:hover,.nav nav a.on{background:var(--bg2);color:var(--txt)}
.nav nav a.on{box-shadow:inset 0 -2px 0 var(--acc)}
.spacer{flex:1}
.search{position:relative;flex:0 0 180px}
@media (max-width:1440px){.search{display:none}}
.iconbtn,.iconbtn svg,.brand,.brand svg{flex:0 0 auto}
.search input{padding:9px 12px 9px 34px;border-radius:999px;font-size:13.5px;background:var(--bg2)}
.search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--mut)}
.iconbtn{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;min-width:38px;padding:0 12px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);color:var(--txt);font-size:13.5px;font-weight:500;cursor:pointer;transition:border-color .15s,transform .15s}
.iconbtn:hover{border-color:var(--acc)}
.iconbtn .count{background:var(--acc);color:#fff;font-size:11px;font-weight:700;border-radius:999px;min-width:19px;height:19px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center}

/* layout */
main{max-width:1240px;margin:0 auto;padding:36px 28px 80px}
main.wide{max-width:1480px;padding-top:18px}
.crumbs{font-size:13px;color:var(--mut);margin-bottom:22px;display:flex;gap:8px;align-items:center}
.crumbs a:hover{color:var(--txt)}
.crumbs span.sep{opacity:.5}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.kv{font-size:13px;color:var(--mut)}
.section{margin-top:72px}
.section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:24px}
.section-head h2{font-size:32px;font-weight:600;margin-top:10px}
.section-head p{color:var(--mut);max-width:560px;margin-top:6px}
h1.page,h2.page{font-size:36px;font-weight:600;margin:6px 0 18px}

/* hero */
.hero{position:relative;display:grid;grid-template-columns:1.15fr .85fr;gap:48px;align-items:center;padding:56px 56px;border:1px solid var(--line);border-radius:20px;background:var(--panel);overflow:hidden}
.hero::before{content:'';position:absolute;inset:0;background-image:radial-gradient(var(--dots) 1px,transparent 1.2px);background-size:16px 16px;mask-image:linear-gradient(90deg,transparent 0%,#000 55%);-webkit-mask-image:linear-gradient(90deg,transparent 0%,#000 55%);pointer-events:none}
.hero>*{position:relative}
.hero h1{font-size:clamp(40px,4.6vw,64px);line-height:1.02;font-weight:600;margin:16px 0 18px}
.hero h1 em{font-style:normal;color:var(--acc)}
.hero p.lead{font-size:18px;color:var(--mut);max-width:520px}
.hero .ctas{display:flex;gap:10px;margin-top:28px;flex-wrap:wrap}
.hero-art{position:relative;aspect-ratio:1/1;max-width:420px;justify-self:center;width:100%}
.hero-art .frame{position:absolute;inset:0;border:1px solid var(--acc);background:color-mix(in srgb,var(--acc) 5%,transparent);border-radius:4px}
.hero-art .chip{position:absolute;display:inline-flex;gap:8px;align-items:center;background:var(--panel);border:1px solid var(--line2);border-radius:999px;padding:7px 13px 7px 9px;font-size:12.5px;font-weight:600;box-shadow:var(--shadow);animation:float 6s ease-in-out infinite}
.hero-art .chip:nth-of-type(2){animation-delay:-2s}.hero-art .chip:nth-of-type(3){animation-delay:-4s}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}

/* corner markers (cloudflare.com selection motif) */
.cn{position:absolute;width:9px;height:9px;background:var(--acc2);border:1.5px solid var(--bg);border-radius:2px;z-index:3;transition:opacity .2s,transform .2s}
.cn.tl{left:-5px;top:-5px}.cn.tr{right:-5px;top:-5px}.cn.bl{left:-5px;bottom:-5px}.cn.br{right:-5px;bottom:-5px}
.hover-corners .cn{opacity:0;transform:scale(.6)}
.hover-corners:hover .cn{opacity:1;transform:scale(1)}

/* buttons + inputs */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--acc);color:#fff;font-weight:600;border:1px solid var(--acc);border-radius:999px;padding:12px 22px;font-size:14.5px;cursor:pointer;transition:transform .16s cubic-bezier(.25,.46,.45,.94),background .16s,box-shadow .16s;font-family:inherit}
.btn:hover{background:#f04f0f;box-shadow:0 8px 22px rgba(255,94,31,.28)}
.btn:active{transform:translateY(1px)}
.btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
.btn.ghost{background:var(--panel);color:var(--txt);border-color:var(--line2)}
.btn.ghost:hover{border-color:var(--txt);box-shadow:none;background:var(--panel)}
.btn.dark{background:var(--txt);border-color:var(--txt);color:var(--bg)}
.btn.small{padding:7px 14px;font-size:13px}
.btn.block{width:100%}
input,textarea,select{width:100%;background:var(--panel);border:1px solid var(--line2);border-radius:10px;color:var(--txt);padding:11px 13px;font-size:14.5px;font-family:inherit;transition:border-color .15s,box-shadow .15s}
input:focus,textarea:focus,select:focus{outline:0;border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 18%,transparent)}
label{display:block;font-size:13px;color:var(--txt2);font-weight:600;margin:18px 0 7px}
label .hint{font-weight:400;color:var(--mut)}

/* cards */
.card{position:relative;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:22px;transition:border-color .2s,box-shadow .2s,transform .2s}
.card.lift:hover{border-color:var(--line2);box-shadow:var(--shadow-h);transform:translateY(-2px)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:20px}
.pcard{display:flex;flex-direction:column;padding:0;overflow:visible}
.pcard .art{border-radius:13px 13px 0 0;border-bottom:1px solid var(--line);overflow:hidden}
.pcard .body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:4px;flex:1}
.pcard .tag{font-size:12px;color:var(--mut);display:flex;gap:6px;align-items:center}
.pcard h3{font-size:17px;font-weight:600;margin-top:4px}
.pcard p{font-size:13.5px;color:var(--mut);flex:1}
.pcard .foot{display:flex;align-items:center;justify-content:space-between;margin-top:14px}
.price{font-family:'Inter Tight',Inter,sans-serif;font-weight:700;font-size:18px;color:var(--txt)}
.stock{font-size:12px;font-weight:600;display:inline-flex;gap:6px;align-items:center;color:var(--ok)}
.stock::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.stock.low{color:#c27c0e}.stock.out{color:var(--bad)}
.art{position:relative;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;
background:radial-gradient(color-mix(in srgb,var(--c) 22%,transparent) 1px,transparent 1.3px) 0 0/14px 14px,linear-gradient(160deg,color-mix(in srgb,var(--c) 9%,var(--bg2)),var(--bg2) 70%)}
.art svg.item{width:62%;height:auto;filter:drop-shadow(0 14px 18px rgba(0,0,0,.10));transition:transform .35s cubic-bezier(.25,.46,.45,.94)}
.pcard:hover .art svg.item{transform:translateY(-4px) rotate(-1.5deg)}
.art .badge-new{position:absolute;left:12px;top:12px}

/* pills + badges */
.pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;border-radius:999px;padding:4px 11px;border:1px solid var(--line2);color:var(--txt2);background:var(--panel)}
.pill.acc{color:var(--acc-ink);background:var(--acc-soft);border-color:color-mix(in srgb,var(--acc) 30%,transparent)}
.pill.ok{color:var(--ok);background:var(--ok-soft);border-color:color-mix(in srgb,var(--ok) 30%,transparent)}
.pill.bad{color:var(--bad);background:var(--bad-soft);border-color:color-mix(in srgb,var(--bad) 30%,transparent)}
.pill.cat{color:var(--c);background:color-mix(in srgb,var(--c) 9%,transparent);border-color:color-mix(in srgb,var(--c) 28%,transparent)}
.pill.placed{color:var(--info);background:color-mix(in srgb,var(--info) 9%,transparent);border-color:color-mix(in srgb,var(--info) 28%,transparent)}
.pill.fulfilled{color:var(--ok);background:var(--ok-soft);border-color:color-mix(in srgb,var(--ok) 30%,transparent)}
.pill.backordered{color:#c27c0e;background:#c27c0e14;border-color:#c27c0e44}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chips a{font-size:13.5px;font-weight:500;padding:8px 16px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);color:var(--txt2);transition:all .15s}
.chips a:hover{border-color:var(--txt)}
.chips a.on{background:var(--txt);color:var(--bg);border-color:var(--txt)}
.chips a .n{opacity:.55;margin-left:4px;font-size:12px}

/* notices */
.notice,.warn,.synth{border-radius:12px;padding:12px 16px;font-size:14px;margin:14px 0;display:flex;gap:10px;align-items:flex-start}
.notice{background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 30%,transparent);color:var(--ok)}
.warn{background:var(--bad-soft);border:1px solid color-mix(in srgb,var(--bad) 30%,transparent);color:var(--bad)}
.synth{background:var(--acc-soft);border:1px dashed color-mix(in srgb,var(--acc) 45%,transparent);color:var(--acc-ink);font-size:13px}

/* value strip */
.values{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-top:20px}
.values>div,.values>a{padding:18px 20px;display:flex;gap:12px;align-items:center;font-size:13.5px}
.values>*+*{border-left:1px solid var(--line)}
.values>a:hover b{color:var(--acc-ink)}
.values b{display:block;font-size:14px;color:var(--txt)}
.values span{color:var(--mut)}
.values .vi{width:38px;height:38px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent)}

/* product tiles (cloudflare.com/products style) */
.ptiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.ptile{position:relative;display:flex;gap:14px;align-items:flex-start;padding:18px;border:1px solid var(--line);border-radius:12px;background:var(--panel);transition:border-color .2s,box-shadow .2s}
.ptile:hover{border-color:color-mix(in srgb,var(--c) 45%,var(--line));box-shadow:var(--shadow)}
.ptile .ic{width:42px;height:42px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent);flex:0 0 auto}
.ptile b{display:block;font-size:15px;font-family:'Inter Tight',Inter,sans-serif}
.ptile span{font-size:13px;color:var(--mut)}
.ptile .st{position:absolute;right:12px;top:12px;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;letter-spacing:.06em}
.ptile .st.live{color:var(--ok)}.ptile .st.next{color:var(--mut)}

/* tables */
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;color:var(--mut);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;padding:11px 12px;border-bottom:1px solid var(--line)}
td{padding:13px 12px;border-bottom:1px solid var(--line);vertical-align:middle}
tr:last-child td{border-bottom:0}

/* product detail */
.pdp{display:grid;grid-template-columns:1.05fr .95fr;gap:48px;align-items:start}
.pdp .gallery{position:relative;border:1px solid var(--line);border-radius:16px;overflow:visible}
.pdp .gallery .art{border-radius:15px;aspect-ratio:1/1}
.pdp h1{font-size:42px;font-weight:600;line-height:1.08;margin:12px 0 10px}
.pdp .pricebig{font-family:'Inter Tight',Inter,sans-serif;font-size:30px;font-weight:700;margin:6px 0 4px}
.pdp .desc{font-size:16px;color:var(--txt2);margin:18px 0 6px}
.qty{display:inline-flex;align-items:center;border:1px solid var(--line2);border-radius:999px;background:var(--panel);overflow:hidden}
.qty button{width:40px;height:44px;border:0;background:transparent;color:var(--txt);font-size:18px;cursor:pointer}
.qty input{width:48px;border:0;text-align:center;padding:0;background:transparent;box-shadow:none!important;font-weight:600}
.trust{list-style:none;padding:0;margin:22px 0 0;display:grid;gap:10px}
.trust li{display:flex;gap:12px;align-items:center;font-size:14px;color:var(--txt2)}
.trust li .ic{width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent)}
.hood{margin-top:26px;border-top:1px solid var(--line);padding-top:18px}
.hood .eyebrow{margin-bottom:12px}
.flowline{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px}
.flowline .step{display:inline-flex;gap:6px;align-items:center;padding:5px 10px 5px 7px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);color:var(--txt2);font-weight:500}
.flowline .step svg{color:var(--c)}
.flowline .arr{color:var(--mut)}

/* cart */
.cartgrid{display:grid;grid-template-columns:1.5fr .9fr;gap:28px;align-items:start}
.citem{display:grid;grid-template-columns:88px 1fr auto;gap:16px;align-items:center;padding:16px 0;border-bottom:1px solid var(--line)}
.citem:last-child{border-bottom:0}
.citem .thumb{width:88px;height:88px;border-radius:12px;overflow:hidden;border:1px solid var(--line)}
.citem .thumb .art{aspect-ratio:1/1;height:100%}
.summary{position:sticky;top:96px}
.summary .line{display:flex;justify-content:space-between;font-size:14px;padding:7px 0;color:var(--txt2)}
.summary .line.total{border-top:1px solid var(--line);margin-top:8px;padding-top:14px;font-size:17px;font-weight:700;color:var(--txt)}

/* orders tracker */
.tracker{display:grid;grid-template-columns:repeat(4,1fr);margin-top:16px;position:relative}
.tracker .st{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px;color:var(--mut);position:relative;text-align:center}
.tracker .st::before{content:'';position:absolute;top:13px;left:-50%;width:100%;height:2px;background:var(--line2);z-index:0}
.tracker .st:first-child::before{display:none}
.tracker .st .dot{width:28px;height:28px;border-radius:50%;border:2px solid var(--line2);background:var(--panel);display:flex;align-items:center;justify-content:center;z-index:1;color:var(--mut)}
.tracker .st.done{color:var(--txt2)}
.tracker .st.done::before{background:var(--acc)}
.tracker .st.done .dot{border-color:var(--acc);background:var(--acc);color:#fff}
.tracker .st.badst .dot{border-color:#c27c0e;background:#c27c0e;color:#fff}

/* auth */
.authwrap{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);border-radius:20px;overflow:hidden;background:var(--panel);max-width:980px;margin:10px auto 0}
.authside{position:relative;background:#171717;color:#f0e3de;padding:44px;display:flex;flex-direction:column;justify-content:space-between;gap:30px}
.authside::before{content:'';position:absolute;inset:0;background-image:radial-gradient(#f0e3de1c 1px,transparent 1.2px);background-size:16px 16px}
.authside>*{position:relative}
.authside h2{color:#fff;font-size:30px;font-weight:600;line-height:1.1;margin-top:14px}
.authside p{color:#a3a3a3;font-size:14px;margin-top:10px}
.authside .layers{display:grid;gap:10px}
.authside .layer{display:flex;gap:12px;align-items:center;border:1px solid #f0e3de22;border-radius:12px;padding:12px 14px;font-size:13px;background:#ffffff06}
.authside .layer b{color:#fff;display:block;font-size:13.5px}
.authside .layer svg{color:var(--c)}
.authform{padding:44px}
.authform h1{font-size:30px;font-weight:600}

/* assistant (playground-style) */
.play{display:grid;grid-template-columns:1fr 320px;gap:22px;align-items:start}
.chat{display:flex;flex-direction:column;height:calc(100vh - 260px);min-height:480px;padding:0;overflow:hidden}
.chatlog{flex:1;overflow:auto;padding:22px;display:flex;flex-direction:column;gap:14px}
.msg{max-width:78%;padding:12px 16px;border-radius:16px;font-size:14.5px;white-space:pre-wrap;line-height:1.55}
.msg.bot{background:var(--bg2);border:1px solid var(--line);border-top-left-radius:4px;align-self:flex-start}
.msg.me{background:var(--acc);color:#fff;border-top-right-radius:4px;align-self:flex-end}
.msg .who{display:flex;gap:7px;align-items:center;font-size:11.5px;font-weight:600;color:var(--mut);margin-bottom:5px;font-family:'JetBrains Mono',monospace;letter-spacing:.03em}
.msg.me .who{color:#ffe1d2}
.composer{border-top:1px solid var(--line);padding:14px;display:flex;gap:10px;background:var(--panel2)}
.composer input{border-radius:999px;padding-left:18px}
.suggest{display:flex;gap:8px;flex-wrap:wrap;padding:0 22px 14px}
.suggest button{font-size:12.5px;padding:7px 13px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);color:var(--txt2);cursor:pointer;font-family:inherit}
.suggest button:hover{border-color:var(--acc);color:var(--acc-ink)}
.side .kvrow{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.side .kvrow:last-child{border-bottom:0}
.side .kvrow .ic{width:36px;height:36px;border-radius:9px;display:flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 10%,transparent)}
.side .kvrow b{display:block;font-size:13.5px}
.side .kvrow span{font-size:12px;color:var(--mut);font-family:'JetBrains Mono',monospace}
.typing span{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--mut);margin-right:3px;animation:blink 1.2s infinite}
.typing span:nth-child(2){animation-delay:.2s}.typing span:nth-child(3){animation-delay:.4s}
@keyframes blink{0%,80%,100%{opacity:.25}40%{opacity:1}}
code{font-family:'JetBrains Mono',monospace;background:var(--bg2);border:1px solid var(--line);border-radius:6px;padding:1px 6px;font-size:12.5px}

/* footer */
footer.site{border-top:1px solid var(--line);background:var(--bg2);margin-top:40px}
footer.site .in{max-width:1240px;margin:0 auto;padding:48px 28px 30px;display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;gap:32px}
footer.site h4{font-size:12px;font-family:'JetBrains Mono',monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);margin-bottom:14px;font-weight:600}
footer.site a{display:block;font-size:14px;color:var(--txt2);padding:4px 0}
footer.site a.brand{display:flex}
footer.site a:hover{color:var(--acc-ink)}
footer.site .legal{max-width:1240px;margin:0 auto;padding:18px 28px 34px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mut);display:flex;gap:16px;flex-wrap:wrap}

@media (max-width:980px){
	.hero,.pdp,.cartgrid,.play,.authwrap{grid-template-columns:1fr}
	.hero{padding:34px}
	.values{grid-template-columns:1fr 1fr}
	.values>*:nth-child(3){border-left:0}
	.nav nav,.search{display:none}
	footer.site .in{grid-template-columns:1fr 1fr}
}
`;

/* ------------------------------------------------------------------ helpers */
export const corners = (): string => '<i class="cn tl"></i><i class="cn tr"></i><i class="cn bl"></i><i class="cn br"></i>';

const CAT_VAR: Record<string, string> = {
	compute: 'var(--c-compute)', ai: 'var(--c-ai)', storage: 'var(--c-storage)', security: 'var(--c-security)', sase: 'var(--c-sase)', media: 'var(--c-media)', network: 'var(--c-network)',
};
export const catColor = (cat: string): string => CAT_VAR[cat] || 'var(--acc)';

const SEARCH_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const BAG_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`;
const USER_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>`;
const THEME_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
const CHECK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>`;

/* ------------------------------------------------------------------ product merchandising */
export interface ProductMeta {
	kind: string;
	icon: CfIcon;
	inspired: string;
	cat: string;
	catLabel: string;
}
export const PRODUCT_META: Record<string, ProductMeta> = {
	'p-mug': { kind: 'mug', icon: 'basin', inspired: 'Basin', cat: 'storage', catLabel: 'Storage' },
	'p-tee': { kind: 'tee', icon: 'bot', inspired: 'Bot Management', cat: 'security', catLabel: 'Application security' },
	'p-hoodie': { kind: 'hoodie', icon: 'aigateway', inspired: 'AI Gateway', cat: 'ai', catLabel: 'AI' },
	'p-cap': { kind: 'cap', icon: 'turnstile', inspired: 'Turnstile', cat: 'security', catLabel: 'Application security' },
	'p-flask': { kind: 'flask', icon: 'queues', inspired: 'Queues', cat: 'storage', catLabel: 'Storage' },
	'p-sticker': { kind: 'stickers', icon: 'd1', inspired: 'D1', cat: 'storage', catLabel: 'Storage' },
	'p-socks': { kind: 'socks', icon: 'cache', inspired: 'Cache Reserve', cat: 'network', catLabel: 'Network' },
	'p-notebook': { kind: 'notebook', icon: 'workers', inspired: 'Workers', cat: 'compute', catLabel: 'Compute' },
	'p-bottle': { kind: 'bottle', icon: 'r2', inspired: 'R2', cat: 'storage', catLabel: 'Storage' },
	'p-lanyard': { kind: 'lanyard', icon: 'access', inspired: 'Access', cat: 'sase', catLabel: 'Zero Trust' },
	'p-poster': { kind: 'poster', icon: 'magictransit', inspired: 'Magic Transit', cat: 'security', catLabel: 'Network security' },
	'p-keychain': { kind: 'keychain', icon: 'kv', inspired: 'KV', cat: 'storage', catLabel: 'Storage' },
};
const metaFor = (id: unknown): ProductMeta => PRODUCT_META[String(id)] || { kind: 'stickers', icon: 'workers', inspired: 'Workers', cat: 'compute', catLabel: 'Compute' };

export const STORE_CATS: Array<{ key: string; label: string }> = [
	{ key: 'apparel', label: 'Apparel' },
	{ key: 'kitchen', label: 'Drinkware' },
	{ key: 'office', label: 'Office' },
	{ key: 'swag', label: 'Swag' },
];

/** Product art: code copy wrapped in R2 markers; the cfplat-app Worker swaps in the R2 object (see store/media.ts). */
export function productArt(id: unknown, cls = ''): string {
	const m = metaFor(id);
	return `<div class="art ${cls}" style="--c:${catColor(m.cat)}">${artMarked(String(id))}</div>`;
}

function stockLabel(stock: number): string {
	if (stock <= 0) {
		return '<span class="stock out">Out of stock</span>';
	}
	if (stock < 10) {
		return `<span class="stock low">Only ${stock} left</span>`;
	}
	return '<span class="stock">In stock</span>';
}

/* ------------------------------------------------------------------ shell */
const EXPERIENCES: Array<{ label: Section; href: string }> = [
	{ label: 'Store', href: 'https://store.md2labs.com' },
	{ label: 'Bank', href: 'https://bank.md2labs.com' },
	{ label: 'Restaurant', href: 'https://restaurant.md2labs.com' },
	{ label: 'Portal', href: 'https://portal.md2labs.com' },
	{ label: 'Studio', href: 'https://studio.md2labs.com' },
	{ label: 'Zero Trust', href: 'https://zt.md2labs.com' },
	{ label: 'Journey', href: 'https://journey.md2labs.com' },
];
/** Right side of the black utility bar: the build log and the product reference (both on the employee portal). */
const DEMO_LINKS: Array<{ label: Section; href: string }> = [
	{ label: 'Demo Blog', href: 'https://portal.md2labs.com/blog' },
	{ label: 'Reference', href: 'https://portal.md2labs.com/reference' },
];

const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#f6821f" d="M44 42H12a8 8 0 0 1-1-15.9A13 13 0 0 1 36 22a9 9 0 0 1 12 8.5A6 6 0 0 1 44 42z"/></svg>')}`;

export function layout(o: PageOpts, body: string): string {
	const section: Section = o.section || 'Store';
	const theme = o.theme || (section === 'Journey' ? 'dark' : 'light');
	const isStore = section === 'Store';
	const isEmployee = (o.identityEmail || '').endsWith('@cloudflare.com');
	const ubar = `<div class="ubar"><div class="in">
${EXPERIENCES.map((x) => `<a href="${x.href}" class="${x.label === section ? 'on' : ''}"${x.label === 'Journey' && section !== 'Journey' ? ' target="_blank" rel="noopener"' : ''}>${e(x.label)}</a>`).join('')}
<span class="ubsep" aria-hidden="true"></span>${DEMO_LINKS.map((x) => `<a href="${x.href}" class="demo${x.label === section ? ' on' : ''}">${e(x.label)}</a>`).join('')}
<span class="who"><span class="synthpill">Synthetic data only</span>${o.identityEmail ? `<span>Cloudflare Access · <b>${e(o.identityEmail)}</b></span>` : ''}</span>
</div></div>`;
	const storeNav = isStore
		? `<nav><a href="/">Shop</a>${STORE_CATS.map((c) => `<a href="/?cat=${c.key}">${c.label}</a>`).join('')}<a href="/orders">Orders</a>${isEmployee ? '<a href="/admin">Admin</a>' : ''}</nav>`
		: section === 'Portal'
			? `<nav><a href="https://portal.md2labs.com/">Home</a><a href="https://portal.md2labs.com/ai">Internal AI</a><a href="https://store.md2labs.com">Store</a></nav>`
			: '';
	const storeRight = isStore
		? `<form class="search" action="/" method="get">${SEARCH_ICON}<input name="q" placeholder="Search merch" aria-label="Search"></form>
${o.user ? `<a class="iconbtn" href="/orders" title="${e(o.user.email)}">${USER_ICON}<span>${e(o.user.display_name.replace(/\s*\(synthetic\)\s*/i, '').split(' ')[0])}</span></a><a class="iconbtn" href="/logout" title="Sign out">Sign out</a>` : `<a class="iconbtn" href="/login">${USER_ICON}<span>Sign in</span></a>`}
<a class="iconbtn" href="/cart" aria-label="Cart">${BAG_ICON}${o.cartCount ? `<span class="count">${o.cartCount}</span>` : ''}</a>`
		: section === 'Journey'
			? `<a class="iconbtn" href="https://store.md2labs.com" target="_blank" rel="noopener">${BAG_ICON}<span>Open the Store ↗</span></a>`
			: '';
	const header = `<header class="site"><div class="nav">
<a class="brand" href="/">${CF_LOGO}<span class="wm">Cloudflare<small>Platform Demo · <b>${e(section)}</b></small></span></a>
${o.nav ?? storeNav}<span class="spacer"></span>${o.right ?? storeRight}
<button class="iconbtn" onclick="cfTheme()" aria-label="Toggle theme" title="Toggle light/dark">${THEME_ICON}</button>
</div></header>`;
	const crumbs = o.crumbs?.length
		? `<div class="crumbs">${o.crumbs.map((c, i) => `${i ? '<span class="sep">/</span>' : ''}${c.href ? `<a href="${c.href}">${e(c.label)}</a>` : `<span>${e(c.label)}</span>`}`).join('')}</div>`
		: '';
	const footer =
		section === 'Journey'
			? ''
			: `<footer class="site"><div class="in">
<div><a class="brand" href="/" style="padding:0">${CF_LOGO}<span class="wm">Cloudflare<small>Platform Demo</small></span></a>
<p class="kv" style="margin-top:14px;max-width:320px">A multi-experience demo running entirely on Cloudflare's connectivity cloud. Every product, customer, order and payment here is synthetic.</p></div>
<div><h4>Shop</h4>${STORE_CATS.map((c) => `<a href="https://store.md2labs.com/?cat=${c.key}">${c.label}</a>`).join('')}<a href="https://store.md2labs.com/#assistant">Shopping Assistant</a><a href="https://portal.md2labs.com/ai">Internal AI (employees)</a></div>
<div><h4>Experiences</h4>${[...EXPERIENCES, ...DEMO_LINKS].map((x) => `<a href="${x.href}">${e(x.label)}</a>`).join('')}</div>
<div><h4>Built with</h4><a href="https://developers.cloudflare.com/workers/" target="_blank" rel="noopener">Workers</a><a href="https://developers.cloudflare.com/d1/" target="_blank" rel="noopener">D1, KV &amp; R2</a><a href="https://developers.cloudflare.com/queues/" target="_blank" rel="noopener">Queues &amp; Workflows</a><a href="https://developers.cloudflare.com/workers-ai/" target="_blank" rel="noopener">Workers AI &amp; AI Gateway</a><a href="https://developers.cloudflare.com/cloudflare-one/policies/access/" target="_blank" rel="noopener">Access &amp; Turnstile</a></div>
</div><div class="legal"><span>© Cloudflare Platform Demo — internal demonstration environment</span><span>Outer boundary: Cloudflare Access (JWT verified in every Worker)</span><span>No real PII, payments, or inventory</span></div></footer>`;
	return `<!doctype html><html lang="en" data-theme="${theme}" data-section="${e(section)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(o.title)} · Cloudflare Platform Demo — ${e(section)}</title>
<link rel="icon" href="${FAVICON}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet">
<script>(function(){try{var k='cfplat-theme-${e(section)}',t=localStorage.getItem(k);if(t)document.documentElement.dataset.theme=t;}catch(_){}})();
function cfTheme(){var h=document.documentElement,n=h.dataset.theme==='dark'?'light':'dark';h.dataset.theme=n;try{localStorage.setItem('cfplat-theme-'+h.dataset.section,n)}catch(_){}}</script>
<style>${BASE_CSS}</style>${o.extraHead || ''}</head><body>
${CF_SPRITE}${ubar}${header}<main class="${o.wide ? 'wide' : ''}">${crumbs}${body}</main>${footer}${isStore ? shopAssistantWidget() : ''}</body></html>`;
}

/* ------------------------------------------------------------------ store pages */
const POWERED: Array<{ name: string; icon: CfIcon; cat: string; desc: string; slug: string; live: boolean }> = [
	{ name: 'Access', icon: 'access', cat: 'sase', desc: 'Zero trust access to private resources', slug: 'zero-trust/access', live: true },
	{ name: 'Workers', icon: 'workers', cat: 'compute', desc: 'Global serverless functions', slug: 'workers', live: true },
	{ name: 'D1', icon: 'd1', cat: 'storage', desc: 'Serverless SQL', slug: 'd1', live: true },
	{ name: 'Queues', icon: 'queues', cat: 'storage', desc: 'Message processing', slug: 'queues', live: true },
	{ name: 'Workflows', icon: 'workflows', cat: 'compute', desc: 'Process orchestration', slug: 'workflows', live: true },
	{ name: 'Durable Objects', icon: 'durableobjects', cat: 'compute', desc: 'Stateful compute', slug: 'durable-objects', live: true },
	{ name: 'Workers AI', icon: 'workersai', cat: 'ai', desc: 'Edge AI models', slug: 'workers-ai', live: true },
	{ name: 'AI Gateway', icon: 'aigateway', cat: 'ai', desc: 'AI observability', slug: 'ai-gateway', live: true },
	{ name: 'Turnstile', icon: 'turnstile', cat: 'security', desc: 'A CAPTCHA replacement solution', slug: 'turnstile', live: true },
	{ name: 'WAF', icon: 'waf', cat: 'security', desc: 'Web Application Firewall', slug: 'waf', live: true },
	{ name: 'R2', icon: 'r2', cat: 'storage', desc: 'Egress-free storage', slug: 'r2', live: true },
	{ name: 'KV', icon: 'kv', cat: 'storage', desc: 'Ultra-fast key-value storage', slug: 'kv', live: true },
];

export function poweredTiles(): string {
	return `<div class="ptiles">${POWERED.map(
		(p) => `<a class="ptile hover-corners" style="--c:${catColor(p.cat)}" href="https://www.cloudflare.com/products/${p.slug.startsWith('zero') ? 'access' : p.slug}/" target="_blank" rel="noopener">${corners()}
<span class="ic">${icon(p.icon, 22)}</span><span><b>${e(p.name)}</b><span>${e(p.desc)}</span></span>
<span class="st ${p.live ? 'live' : 'next'}">${p.live ? '● LIVE' : 'NEXT'}</span></a>`,
	).join('')}</div>`;
}

function productCard(p: Record<string, unknown>): string {
	const m = metaFor(p.id);
	const stock = Number(p.stock);
	return `<div class="card pcard lift hover-corners" style="--c:${catColor(m.cat)}">${corners()}
<a href="/product/${e(p.id)}">${productArt(p.id)}</a>
<div class="body">
<span class="tag"><span class="pill cat" style="padding:2px 9px">${icon(m.icon, 13)} ${e(m.inspired)}</span></span>
<a href="/product/${e(p.id)}"><h3>${e(p.name)}</h3></a>
<p>${e(String(p.description).slice(0, 84))}${String(p.description).length > 84 ? '…' : ''}</p>
<div class="foot"><span><span class="price">${money(Number(p.price_cents))}</span><br>${stockLabel(stock)}</span>
<form method="post" action="/cart/add"><input type="hidden" name="product_id" value="${e(p.id)}"><input type="hidden" name="qty" value="1">
<button class="btn small" ${stock > 0 ? '' : 'disabled'}>${BAG_ICON} Add</button></form></div>
</div></div>`;
}

export function catalogPage(products: Array<Record<string, unknown>>, opts: { cat?: string | null; q?: string | null } = {}): string {
	const cat = opts.cat || '';
	const q = (opts.q || '').trim().toLowerCase();
	const shown = products.filter(
		(p) => (!cat || p.category === cat) && (!q || `${p.name} ${p.description} ${metaFor(p.id).inspired}`.toLowerCase().includes(q)),
	);
	const counts: Record<string, number> = {};
	for (const p of products) {
		counts[String(p.category)] = (counts[String(p.category)] || 0) + 1;
	}
	const featured = products.find((p) => p.id === 'p-mug') || products[0];
	const filtering = Boolean(cat || q);
	const hero = filtering
		? ''
		: `<section class="hero">
<div>
<span class="eyebrow">Cloudflare Platform Demo · Store</span>
<h1>Merch for the people who <em>build the Internet.</em></h1>
<p class="lead">Every item honours a Cloudflare product, and every click runs on one. Browse, check out, and ask the Shopping Assistant, then watch each request move through the network on the live journey board.</p>
<div class="ctas"><a class="btn" href="#shop">Shop the collection</a><a class="btn ghost" href="https://journey.md2labs.com" target="_blank" rel="noopener">Watch the live request journey ↗</a></div>
</div>
<div class="hero-art">
<div class="frame"></div>${corners()}
<a href="/product/${e(featured?.id)}" style="position:absolute;inset:18px;border-radius:4px;overflow:hidden;display:block">${productArt(featured?.id, '')}</a>
<span class="chip" style="left:-26px;top:18%">${icon('workers', 18)} Rendered by Workers</span>
<span class="chip" style="right:-22px;top:46%">${icon('kv', 18)} Catalog: D1 → KV cache</span>
<span class="chip" style="left:-10px;bottom:12%">${icon('r2', 18)} Product art from R2</span>
</div>
</section>
<div class="values">
<div style="--c:var(--c-sase)"><span class="vi">${icon('access', 20)}</span><span><b>Zero Trust protected</b><span>Cloudflare Access on every request</span></span></div>
<div style="--c:var(--c-security)"><span class="vi">${icon('turnstile', 20)}</span><span><b>Human-verified checkout</b><span>Turnstile, no puzzles</span></span></div>
<div style="--c:var(--c-compute)"><span class="vi">${icon('workflows', 20)}</span><span><b>Durable fulfilment</b><span>Queues → Workflows</span></span></div>
<a href="#assistant" style="--c:var(--c-ai)"><span class="vi">${icon('aigateway', 20)}</span><span><b>Shopping Assistant</b><span>AI Gateway → Workers AI</span></span></a>
</div>
${shopAssistantSection()}`;
	return `${hero}
<section class="${filtering ? '' : 'section'}" id="shop">
<div class="section-head"><div><span class="eyebrow">${q ? 'Search results' : 'The collection'}</span>
<h2>${q ? `“${e(opts.q)}”` : cat ? e(STORE_CATS.find((c) => c.key === cat)?.label || 'Shop') : 'Shop all merch'}</h2>
<p>${shown.length} item${shown.length === 1 ? '' : 's'} · synthetic goods, priced for demonstration only.</p></div>
<div class="chips"><a href="/#shop" class="${!cat && !q ? 'on' : ''}">All<span class="n">${products.length}</span></a>${STORE_CATS.map((c) => `<a href="/?cat=${c.key}" class="${cat === c.key ? 'on' : ''}">${c.label}<span class="n">${counts[c.key] || 0}</span></a>`).join('')}</div></div>
${shown.length ? `<div class="grid">${shown.map(productCard).join('')}</div>` : `<div class="card" style="padding:56px;text-align:center"><h3>No matches</h3><p class="kv" style="margin-top:6px">Try another search or <a class="link" href="/">browse everything</a>.</p></div>`}
</section>
${filtering ? '' : `<section class="section"><div class="section-head"><div><span class="eyebrow">Under the hood</span><h2>Built on Cloudflare</h2>
<p>The products powering this storefront. <b>LIVE</b> ones emit observed events to the journey board; <b>NEXT</b> ones land in an upcoming phase.</p></div>
<a class="btn ghost small" href="https://www.cloudflare.com/products/" target="_blank" rel="noopener">All Cloudflare products ↗</a></div>${poweredTiles()}</section>`}`;
}

export function productPage(p: Record<string, unknown>, stock: number, related: Array<Record<string, unknown>> = []): string {
	const m = metaFor(p.id);
	return `<div class="pdp">
<div class="gallery hover-corners" style="--c:${catColor(m.cat)}">${corners()}${productArt(p.id)}</div>
<div>
<span class="pill cat" style="--c:${catColor(m.cat)}">${icon(m.icon, 14)} Inspired by ${e(m.inspired)} · ${e(m.catLabel)}</span>
<h1>${e(p.name)}</h1>
<div class="pricebig">${money(Number(p.price_cents))}</div>
<div class="row" style="gap:14px">${stockLabel(stock)}<span class="kv mono">SKU ${e(p.sku)}</span></div>
<p class="desc">${e(p.description)}</p>
<form method="post" action="/cart/add" class="row" style="margin-top:22px;gap:12px">
<input type="hidden" name="product_id" value="${e(p.id)}">
<span class="qty"><button type="button" onclick="var i=this.nextElementSibling;i.value=Math.max(1,+i.value-1)">−</button><input name="qty" type="number" min="1" max="10" value="1" aria-label="Quantity"><button type="button" onclick="var i=this.previousElementSibling;i.value=Math.min(10,+i.value+1)">+</button></span>
<button class="btn" style="flex:1;min-width:200px" ${stock > 0 ? '' : 'disabled'}>${BAG_ICON} Add to cart</button>
</form>
<ul class="trust">
<li style="--c:var(--c-security)"><span class="ic">${icon('turnstile', 17)}</span>Checkout verified by Turnstile. No puzzles, no tracking.</li>
<li style="--c:var(--c-compute)"><span class="ic">${icon('workflows', 17)}</span>Order fulfilment runs as a durable Workflow, retried automatically.</li>
<li style="--c:var(--acc)"><span class="ic">${CHECK}</span>Synthetic payment: no card is collected or charged.</li>
</ul>
<div class="hood"><span class="eyebrow">How this page reached you</span>
<div class="flowline">
<span class="step" style="--c:var(--c-network)">${icon('dns', 15)} DNS</span><span class="arr">→</span>
<span class="step" style="--c:var(--c-security)">${icon('waf', 15)} WAF</span><span class="arr">→</span>
<span class="step" style="--c:var(--c-security)">${icon('bot', 15)} Bots</span><span class="arr">→</span>
<span class="step" style="--c:var(--c-sase)">${icon('access', 15)} Access</span><span class="arr">→</span>
<span class="step" style="--c:var(--c-compute)">${icon('workers', 15)} Workers</span><span class="arr">→</span>
<span class="step" style="--c:var(--c-storage)">${icon('d1', 15)} D1</span><span class="arr">+</span>
<span class="step" style="--c:var(--c-storage)">${icon('kv', 15)} KV</span><span class="arr">+</span>
<span class="step" style="--c:var(--c-storage)">${icon('r2', 15)} R2</span>
<a class="link" style="margin-left:6px" href="/media/products/${e(p.id)}.svg" target="_blank" rel="noopener">R2 object ↗</a>
<a class="link" style="margin-left:6px" href="https://journey.md2labs.com" target="_blank" rel="noopener">See it live ↗</a>
</div></div>
</div></div>
${related.length ? `<section class="section"><div class="section-head"><div><span class="eyebrow">Complete the stack</span><h2>You might also like</h2></div></div>
<div class="grid">${related.map(productCard).join('')}</div></section>` : ''}`;
}

export function cartPage(
	items: Array<Record<string, unknown>>,
	total: number,
	sitekey: string | null,
	turnstileActive: boolean,
	error?: string | null,
): string {
	if (!items.length) {
		return `<h1 class="page">Your cart</h1>
<div class="card" style="padding:64px;text-align:center"><div style="color:var(--mut)">${BAG_ICON}</div><h3 style="margin-top:10px;font-size:22px">Your cart is empty</h3>
<p class="kv" style="margin-top:6px">Sign in with a synthetic account, then add some merch.</p><p style="margin-top:20px"><a class="btn" href="/">Continue shopping</a></p></div>`;
	}
	const count = items.reduce((s, i) => s + Number(i.qty), 0);
	const rows = items
		.map(
			(i) => `<div class="citem">
<a class="thumb" href="/product/${e(i.product_id)}">${productArt(i.product_id)}</a>
<div><a href="/product/${e(i.product_id)}"><b style="font-size:15.5px">${e(i.name)}</b></a><div class="kv">${money(Number(i.price_cents))} each · Inspired by ${e(metaFor(i.product_id).inspired)}</div>
<form method="post" action="/cart/update" class="row" style="gap:8px;margin-top:10px"><input type="hidden" name="product_id" value="${e(i.product_id)}">
<input name="qty" type="number" min="0" max="10" value="${Number(i.qty)}" style="width:76px;padding:7px 10px" aria-label="Quantity"><button class="btn small ghost">Update</button>
<button class="btn small ghost" name="remove" value="1" style="color:var(--bad)">Remove</button></form></div>
<div class="price">${money(Number(i.price_cents) * Number(i.qty))}</div></div>`,
		)
		.join('');
	return `<h1 class="page">Your cart <span class="kv" style="font-size:16px;font-weight:400">· ${count} item${count === 1 ? '' : 's'}</span></h1>
${error ? `<div class="warn"><b>Blocked.</b>&nbsp;${e(error)}</div>` : ''}
<div class="cartgrid">
<div class="card" style="padding:6px 22px">${rows}</div>
<form class="card summary" method="post" action="/checkout">
<h3 style="font-size:20px">Order summary</h3>
<div style="margin-top:12px"><div class="line"><span>Subtotal</span><span>${money(total)}</span></div>
<div class="line"><span>Shipping</span><span style="color:var(--ok);font-weight:600">Free (synthetic)</span></div>
<div class="line"><span>Tax</span><span>$0.00</span></div>
<div class="line total"><span>Total</span><span>${money(total)}</span></div></div>
<label>Delivery note <span class="hint">(synthetic only)</span></label>
<input name="note" placeholder="e.g. Leave at reception (SYNTHETIC)" maxlength="200">
<p class="kv" style="margin-top:6px">App-level DLP rejects card numbers, SSNs and confidential markers here. Try <code>4242 4242 4242 4242</code> to see a live block.</p>
${turnstileActive && sitekey ? `<div style="margin:16px 0 4px" class="cf-turnstile" data-sitekey="${e(sitekey)}" data-theme="auto"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : `<div class="synth" style="margin-top:16px">${icon('turnstile', 16)} Turnstile is pending activation. Checkout works without it until the widget secret is configured.</div>`}
<button class="btn block" style="margin-top:14px">Place synthetic order · ${money(total)}</button>
<p class="kv row" style="margin-top:12px;justify-content:center;gap:6px">${icon('turnstile', 14)} Protected by Cloudflare · no real payment taken</p>
</form></div>`;
}

export function authPage(mode: 'login' | 'register', synth?: { name: string; email: string; password: string }, error?: string | null): string {
	const side = `<div class="authside">
<div><span class="eyebrow" style="color:#ffb38f">Two identity layers</span><h2>${mode === 'login' ? 'Welcome back.' : 'Create a synthetic shopper.'}</h2>
<p>Your corporate identity already passed Cloudflare Access. This second sign-in is the store's own customer identity, and it only ever holds synthetic data.</p></div>
<div class="layers">
<div class="layer" style="--c:#2dd4bf">${icon('access', 22)}<span><b>Outer: Cloudflare Access</b>Corporate SSO · JWT verified in the Worker</span></div>
<div class="layer" style="--c:#ff9a3d">${icon('d1', 22)}<span><b>Inner: synthetic customer</b>PBKDF2 hashes in D1 · HttpOnly session</span></div>
</div></div>`;
	const err = error ? `<div class="warn">${e(error)}</div>` : '';
	if (mode === 'login') {
		return `<div class="authwrap">${side}<div class="authform"><h1>Sign in</h1><p class="kv" style="margin-top:4px">Use a synthetic account, for example <code>riley.chen@example-synth.test</code></p>${err}
<form method="post" action="/login">
<label>Email</label><input name="email" type="email" autocomplete="off" required placeholder="you@example-synth.test">
<label>Password</label><input name="password" type="password" autocomplete="off" required>
<button class="btn block" style="margin-top:22px">Sign in</button></form>
<p class="kv" style="margin-top:18px;text-align:center">New here? <a class="link" href="/register">Create a synthetic account</a></p></div></div>`;
	}
	return `<div class="authwrap">${side}<div class="authform"><h1>Create account</h1><p class="kv" style="margin-top:4px">Generate an identity. Please don't enter real personal details.</p>${err}
<form method="post" action="/register">
${synth ? `<button type="button" class="btn ghost block" style="margin-top:18px" onclick='generateSynth(${JSON.stringify(synth).replace(/'/g, '&#39;')})'>✨ Generate a synthetic identity</button>` : ''}
<label>Display name</label><input name="display_name" id="dn" required placeholder="Riley Chen (synthetic)">
<label>Email</label><input name="email" id="em" type="email" required placeholder="riley.chen@example-synth.test">
<label>Password <span class="hint">· min 8 characters</span></label><input name="password" type="password" autocomplete="new-password" required minlength="8">
<button class="btn block" style="margin-top:22px">Create account</button></form>
<p class="kv" style="margin-top:18px;text-align:center">Already have one? <a class="link" href="/login">Sign in</a></p></div></div>
<script>function generateSynth(s){document.getElementById('dn').value=s.name;document.getElementById('em').value=s.email;document.querySelector('input[name=password]').value=s.password;}</script>`;
}

export function ordersPage(rows: Array<Record<string, unknown>>): string {
	if (!rows.length) {
		return `<h1 class="page">Orders</h1><div class="card" style="padding:64px;text-align:center"><h3 style="font-size:22px">No orders yet</h3><p class="kv" style="margin-top:6px">Orders persist in D1 and are fulfilled by a Workflow.</p><p style="margin-top:20px"><a class="btn" href="/">Start shopping</a></p></div>`;
	}
	const steps = ['Placed · D1', 'Queued · Queues', 'Fulfilling · Workflows', 'Fulfilled'];
	return `<h1 class="page">Orders</h1>
<p class="kv" style="margin:-8px 0 22px">Each order is written to D1, enqueued on Queues and fulfilled by a durable Workflow. Watch it happen on the <a class="link" href="https://journey.md2labs.com" target="_blank" rel="noopener">journey board ↗</a></p>
${rows
	.map((r) => {
		const s = String(r.status);
		const done = s === 'fulfilled' ? 4 : s === 'backordered' ? 2 : 2;
		return `<div class="card" style="margin-bottom:16px">
<div class="row"><b class="mono" style="font-size:15px">${e(r.order_number)}</b><span class="pill ${e(s)}">${e(s)}</span><span class="spacer"></span>
<span class="kv">${e(String(r.placed_at).slice(0, 16).replace('T', ' '))} UTC</span><span class="price" style="margin-left:12px">${money(Number(r.total_cents))}</span></div>
<div class="kv" style="margin-top:8px">${e(r.items)}</div>
<div class="tracker">${steps
			.map((label, i) => {
				const cls = i < done ? 'done' : s === 'backordered' && i === 2 ? 'badst' : '';
				return `<div class="st ${cls}"><span class="dot">${i < done ? CHECK : s === 'backordered' && i === 2 ? '!' : i + 1}</span>${s === 'backordered' && i === 2 ? 'Backordered' : label}</div>`;
			})
			.join('')}</div></div>`;
	})
	.join('')}`;
}

export function adminPage(products: Array<Record<string, unknown>>, audit: Array<Record<string, unknown>>, employee: string): string {
	return `<div class="section-head" style="margin-bottom:18px"><div><span class="eyebrow">Employee only</span><h2 style="font-size:34px">Inventory admin</h2>
<p>Signed in through Cloudflare Access as <b>${e(employee)}</b>. The Worker re-checks the email domain server-side.</p></div></div>
<div class="card" style="padding:6px 18px 10px">
<table><tr><th></th><th>Product</th><th>SKU</th><th>Price</th><th>Stock</th><th style="width:220px">Set stock</th></tr>
${products
	.map(
		(p) => `<tr><td style="width:64px"><div style="width:48px;height:48px;border-radius:9px;overflow:hidden;border:1px solid var(--line)">${productArt(p.id).replace('class="art ', 'style="aspect-ratio:1/1;height:100%" class="art ')}</div></td>
<td><a href="/product/${e(p.id)}"><b>${e(p.name)}</b></a><div class="kv">${e(metaFor(p.id).inspired)}</div></td><td class="mono kv">${e(p.sku)}</td><td>${money(Number(p.price_cents))}</td><td>${stockLabel(Number(p.stock))}</td>
<td><form method="post" action="/admin/inventory" class="row" style="gap:8px;flex-wrap:nowrap"><input type="hidden" name="product_id" value="${e(p.id)}">
<input name="stock" type="number" min="0" max="9999" value="${Number(p.stock)}" style="width:90px;padding:7px 10px"><button class="btn small ghost">Save</button></form></td></tr>`,
	)
	.join('')}</table></div>
<div class="section-head" style="margin:40px 0 14px"><div><span class="eyebrow">D1 · audit_log</span><h2 style="font-size:24px">Audit trail</h2></div></div>
<div class="card" style="padding:6px 18px 10px"><table><tr><th>Time (UTC)</th><th>Actor</th><th>Action</th><th>Detail</th></tr>
${audit.map((a) => `<tr><td class="kv mono">${e(String(a.ts).slice(0, 19))}</td><td>${e(a.actor)}</td><td><span class="pill">${e(a.action)}</span></td><td class="kv">${e(a.detail)}</td></tr>`).join('')}</table></div>`;
}

export interface AssistantView {
	persona: PersonaId;
	history: Array<Record<string, unknown>>;
	spend: Record<string, number>;
	paid24h: number;
	dailyCap: number;
}

const PROVIDER_LABEL: Record<string, string> = { anthropic: 'Anthropic', openai: 'OpenAI', 'workers-ai': 'Workers AI' };

/** Internal AI assistant (portal.md2labs.com/ai) — same AI Gateway dynamic route (AI_GW_Demo) and personas as the AI Gateway demo. */
export function internalAiPage(v: AssistantView): string {
	const cur = PERSONAS[v.persona];
	const fmt = (n: number) => `$${n.toFixed(4)}`;
	const personaCards = (Object.values(PERSONAS) as Persona[])
		.sort((x, y) => (x.id === 'alex' ? -1 : y.id === 'alex' ? 1 : x.id === 'sarah' ? -1 : 1))
		.map(
			(pp) => `<a class="persona ${pp.id === v.persona ? 'on' : ''}" href="/ai?persona=${pp.id}" data-p="${pp.id}">
<span class="pn">${pp.emoji} ${e(pp.name)}</span><span class="pr">${e(pp.role)}</span>
<span class="pb">Route: ${e(pp.routeLabel)} · ${pp.limitUsd ? `$${pp.limitUsd.toFixed(2)} limit` : '$0 cost'}</span>
<span class="ps mono">session ${fmt(Number(v.spend[pp.id] || 0))}${pp.paid ? '<span class="paid">paid tokens</span>' : '<span class="free">free</span>'}</span></a>`,
		)
		.join('');
	const tree = ROUTE_CONFIG.branches
		.map((b, bi) => {
			const active = b.persona === v.persona || (b.persona === null && v.persona === 'alex');
			return `<div class="br ${active ? 'on' : ''}" data-branch="${bi}">
<div class="cond mono">${bi === 2 ? 'else' : `if ${e(b.when)}`}</div>
<div class="steps">${b.steps
				.map(
					(st, si) => `${si ? '<span class="fb mono">fallback →</span>' : ''}<span class="step" data-step="${si}" data-prov="${st.provider}"><b>${e(PROVIDER_LABEL[st.provider] || st.provider)}</b><span class="mono">${e(st.model.replace('@cf/meta/', ''))}</span></span>`,
				)
				.join('')}</div></div>`;
		})
		.join('');
	const ab = ROUTE_CONFIG.appBranch;
	const appNode = `<div class="br" data-app-branch="1"><div class="cond mono">if ${e(ab.when)}</div><div class="steps">${ab.steps
		.map((st) => `<span class="step" data-prov="${st.provider}"><b>${e(PROVIDER_LABEL[st.provider] || st.provider)}</b><span class="mono">${e(st.model.replace('@cf/meta/', ''))}</span></span>`)
		.join('')}</div><div class="fb mono" style="padding:6px 0 0">else (app = Portal) → persona branches below</div></div>`;
	const g = ROUTE_CONFIG.gateway;
	const boot = {
		persona: v.persona,
		personas: PERSONAS,
		models: REQUESTED_MODELS,
		history: v.history,
		spend: v.spend,
		branches: ROUTE_CONFIG.branches,
		paid24h: v.paid24h,
		dailyCap: v.dailyCap,
	};
	return `<div class="section-head" style="margin-bottom:16px"><div><span class="eyebrow">Employee portal · AI Gateway dynamic routing</span><h2 style="font-size:34px">Internal AI assistant</h2>
<p>Employees only. Pick a persona and AI Gateway's dynamic route <code>${e(ROUTE_NAME)}</code> picks the model from <code>metadata.user</code>, using the same gateway, route and personas as the <a class="link" href="https://cloudflare.md2labs.com/" target="_blank" rel="noopener">AI Gateway demo ↗</a>. History and spend are keyed to a hash of your Access identity, never your raw email.</p></div>
<a class="btn ghost small" href="https://journey.md2labs.com" target="_blank" rel="noopener">Watch it on the journey ↗</a></div>
<div class="personas">${personaCards}</div>
${cur.paid ? `<div class="synth" style="margin:12px 0 0">${icon('aigateway', 16)}<span><b>${e(cur.name)}'s route calls third-party models (paid tokens).</b> Guarded server-side: $${cur.limitUsd.toFixed(2)} session limit per employee, plus a $${v.dailyCap.toFixed(2)} cap per 24 h across all users (${fmt(v.paid24h)} used). If a provider fails, the route falls back on its own and the log shows which step answered.</span></div>` : ''}
<div class="play aiplay">
<div class="card chat">
<div class="ctrl">
<label class="mono" for="model">requested model</label>
<select id="model">${REQUESTED_MODELS.map((m) => `<option value="${e(m.value)}">${e(m.label)}</option>`).join('')}</select>
<span class="routepill mono">⚡ Dynamic Route: ${e(ROUTE_NAME)}</span>
<span class="spacer"></span>
<span class="costbadge mono" id="cost">Session: ${fmt(Number(v.spend[v.persona] || 0))}</span>
<button class="btn ghost small" id="reset" type="button">Reset ${e(cur.name)}</button>
</div>
<div class="chatlog" id="log"></div>
<div class="suggest">${['Explain AI Gateway dynamic routing in 3 bullets', 'Draft a short security update for the board', 'WAF vs API Shield: what is the difference?', 'Plan a first week for a new intern']
		.map((x) => `<button type="button" data-ask="${e(x)}">${e(x)}</button>`)
		.join('')}</div>
<form id="f" class="composer"><input id="q" placeholder="Message the assistant as ${e(cur.name)}…" autocomplete="off" maxlength="800"><button class="btn">Send</button></form>
</div>
<aside class="side">
<div class="card" style="padding:18px">
<span class="eyebrow">Route · ${e(ROUTE_NAME)}</span>
<div class="tree" id="tree"><div class="start mono">START · ${e(GATEWAY_ID)}</div>${appNode}${tree}<div class="start mono">END</div></div>
<p class="kv" style="margin-top:10px;font-size:12px"><span class="verity CONFIG">CONFIG</span> Snapshot read from the API on ${e(ROUTE_CONFIG.snapshot)}. Version <span class="mono">${e(ROUTE_CONFIG.versionId.slice(0, 8))}</span>, deployed ${e(ROUTE_CONFIG.deployed)}. Each step has 0 retries and falls back to the next step. The highlighted step is the one that served the last reply.</p>
</div>
<div class="card" style="padding:18px;margin-top:14px">
<span class="eyebrow">Gateway · ${e(g.id)}</span>
<div class="gwcfg mono">
<div><span>authentication</span><b>${g.authenticated ? 'on' : 'off'}</b></div>
<div><span>logs</span><b>${g.logs ? 'collected' : 'off'}</b></div>
<div><span>cache TTL</span><b>${g.cacheTtlS}s</b></div>
<div><span>rate limit</span><b>${e(g.rateLimit)}</b></div>
<div><span>retries</span><b>${e(g.retries)}</b></div>
<div><span>zero data retention</span><b>${g.zdr ? 'on' : 'off'}</b></div>
<div><span>Workers AI billing</span><b>${e(g.workersAiBilling)}</b></div>
<div><span>call path</span><b>Workers AI binding</b></div>
</div>
<div class="gwcfg mono" style="margin-top:10px">
${g.spendLimits.map((r) => `<div><span>spend · ${e(r.id)}</span><b>$${r.usd} / 24 h</b></div>`).join('')}
<div><span>Guardrails</span><b>${g.guardrailsBlock.length} categories + prompt injection BLOCK</b></div>
<div><span>prompt screen</span><b>your message alone through Guardrails, in parallel</b></div>
<div><span>Gateway DLP</span><b>flag req+resp · ${g.dlpBlockRequest.length} profiles BLOCK req</b></div>
</div>
<div style="margin-top:12px">
<div class="kvrow" style="--c:var(--c-security)"><span class="ic">${icon('dlp', 18)}</span><span><b>App-level PII guard</b><span>blocks card numbers and SSNs before inference</span></span></div>
<div class="kvrow" style="--c:var(--c-sase)"><span class="ic">${icon('access', 18)}</span><span><b>Employees only</b><span>Access JWT + domain check in the Worker</span></span></div>
<div class="kvrow" style="--c:var(--c-storage)"><span class="ic">${icon('d1', 18)}</span><span><b>D1 history + spend</b><span>per persona · keyed by identity hash</span></span></div>
</div>
</div>
</aside></div>
${AIGF_ASSETS}
<script type="application/json" id="aiboot">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script>
<style>
.personas{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.persona{display:flex;flex-direction:column;gap:2px;padding:14px 16px;border:1px solid var(--line2);border-radius:14px;background:var(--panel);transition:all .18s}
.persona:hover{border-color:var(--txt)}
.persona.on{border-color:var(--acc);background:var(--acc-soft);box-shadow:0 0 0 1px var(--acc)}
.persona .pn{font:700 15px 'Inter Tight',Inter,sans-serif}
.persona .pr{font-size:12.5px;color:var(--txt2)}
.persona .pb{font-size:11.5px;color:var(--mut);margin-top:3px}
.persona .ps{font-size:11px;color:var(--mut);margin-top:6px;display:flex;gap:8px;align-items:center}
.persona .paid,.persona .free{font-size:10px;font-weight:700;letter-spacing:.04em;border-radius:999px;padding:1px 7px}
.persona .paid{color:#c27c0e;background:#c27c0e14;border:1px solid #c27c0e55}
.persona .free{color:var(--ok);background:var(--ok-soft);border:1px solid color-mix(in srgb,var(--ok) 35%,transparent)}
.aiplay{margin-top:16px;grid-template-columns:1fr 360px}
.ctrl{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);background:var(--panel2);flex-wrap:wrap}
.ctrl label{font-size:11px;color:var(--mut);text-transform:uppercase;letter-spacing:.06em}
.ctrl select{width:auto;max-width:230px;padding:6px 10px;font-size:13px}
.routepill{font-size:11.5px;font-weight:600;color:var(--acc-ink);background:var(--acc-soft);border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);border-radius:999px;padding:4px 10px}
.costbadge{font-size:12px;font-weight:600;border:1px solid var(--line2);border-radius:999px;padding:5px 11px}
.gwp{margin-top:10px;border-top:1px dashed var(--line2);padding-top:8px;white-space:normal}
.gwp summary{cursor:pointer;font:600 11.5px 'JetBrains Mono',monospace;color:var(--mut);list-style:none;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.gwp summary::-webkit-details-marker{display:none}
.gwp summary::before{content:'▸';transition:transform .15s}
.gwp[open] summary::before{transform:rotate(90deg)}
.gwp .chipx{font-size:10.5px;font-weight:700;border-radius:999px;padding:1px 8px;border:1px solid var(--line2);color:var(--txt2)}
.chipx.hit{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent);background:var(--ok-soft)}
.chipx.ovr{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 40%,transparent);background:var(--bad-soft)}
.chipx.match{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent)}
.chipx.ver{color:var(--info);border-color:color-mix(in srgb,var(--info) 40%,transparent)}
.gwrows{margin-top:8px;display:grid;grid-template-columns:150px 1fr;gap:3px 12px;font:500 11.5px 'JetBrains Mono',monospace}
.gwrows span{color:var(--mut)}
.gwrows b{font-weight:600;color:var(--txt);word-break:break-all}
.gwrows b.ovr{color:var(--bad)}.gwrows b.match{color:var(--ok)}
.msg.blocked{background:var(--bad-soft);border-color:color-mix(in srgb,var(--bad) 35%,transparent);color:var(--bad)}
.tree{margin-top:12px;display:flex;flex-direction:column;gap:8px}
.tree .start{font-size:10.5px;color:var(--mut);letter-spacing:.08em}
.tree .br{border:1px solid var(--line2);border-radius:12px;padding:10px;opacity:.55;transition:all .2s}
.tree .br.on{opacity:1;border-color:var(--acc);box-shadow:0 0 0 1px color-mix(in srgb,var(--acc) 35%,transparent)}
.tree .cond{font-size:11px;color:var(--acc-ink);font-weight:600}
.tree .steps{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.tree .step{display:flex;justify-content:space-between;gap:8px;border:1px solid var(--line);border-radius:8px;padding:5px 9px;font-size:12.5px;background:var(--panel)}
.tree .step .mono{font-size:10.5px;color:var(--mut)}
.tree .step.served{border-color:var(--ok);background:var(--ok-soft)}
.tree .step.served b::after{content:' ✓';color:var(--ok)}
.tree .step.failed{border-color:color-mix(in srgb,var(--bad) 50%,transparent);text-decoration:line-through;opacity:.7}
.tree .fb{font-size:10px;color:var(--mut);padding-left:10px}
.gwcfg{margin-top:10px;display:flex;flex-direction:column;font-size:11.5px}
.gwcfg div{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)}
.gwcfg span{color:var(--mut)}
.verity{border-radius:999px;padding:1px 8px;font-size:10px;font-weight:700;letter-spacing:.04em;font-family:'JetBrains Mono',monospace}
.verity.CONFIG{color:var(--mut);border:1px solid color-mix(in srgb,var(--mut) 35%,transparent)}
@media (max-width:1060px){.personas{grid-template-columns:1fr}.aiplay{grid-template-columns:1fr}}
</style>
<script>
(function(){
var B=JSON.parse(document.getElementById('aiboot').textContent);
var P=B.persona, per=B.personas[P], spend=B.spend;
var log=document.getElementById('log'), f=document.getElementById('f'), q=document.getElementById('q'), sel=document.getElementById('model');
try { var sm=localStorage.getItem('cfplat-reqmodel'); if (sm) sel.value=sm; } catch(_){}
sel.addEventListener('change', function(){ try { localStorage.setItem('cfplat-reqmodel', sel.value); } catch(_){} });
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function usd(n){ return '$'+Number(n||0).toFixed(6); }
function setCost(){ document.getElementById('cost').textContent='Session: $'+Number(spend[P]||0).toFixed(4); }
var PL={anthropic:'Anthropic','openai':'OpenAI','workers-ai':'Workers AI'};
function overridden(req, model){ if (!req || req==='auto') return false; var k=req.toLowerCase().split('/').pop().split('-')[0]; return String(model||'').toLowerCase().indexOf(k)<0; }
function branchIndex(){ return P==='bob'?0:P==='sarah'?1:2; }
function markServed(provider, step){
 var br=document.querySelector('.tree .br[data-branch="'+branchIndex()+'"]'); if (!br) return;
 var steps=br.querySelectorAll('.step'), idx=-1;
 for (var i=0;i<steps.length;i++){ steps[i].classList.remove('served','failed'); if (idx<0 && steps[i].getAttribute('data-prov')===provider) idx=i; }
 if (idx<0) return;
 for (var j=0;j<idx;j++) steps[j].classList.add('failed');
 steps[idx].classList.add('served');
}
// A MISS only says no cached answer was served. The UI cannot know WHY (new request, expired, evicted, or the call shape), so it never claims "first time seen".
function cacheText(m, cached, verified){
 if (cached) return 'HIT · served from AI Gateway cache, provider not called';
 if (!verified) return m.cacheHeader ? m.cacheHeader+' (response header) · gateway log pending' : 'pending log';
 if (m.path==='binding') return 'MISS · fallback call shape (env.AI.run), which does not cache on dynamic routes';
 if (m.priorTurns>0) return 'MISS · follow-up: includes '+m.priorTurns+' earlier turn(s), so it rarely matches a cached request';
 return 'MISS · no cached answer was served, so the provider answered. Ask the identical question within 5 min to see a HIT (cache is best-effort)';
}
function panel(m){
 var req=m.requestedModel||'auto', ov=overridden(req, m.model);
 var verified = m.costSource && m.costSource!=='estimate';
 var cached = !!m.cached;
 var rows=[
  ['gateway', m.gateway||'demo-lab-gateway'], ['route', 'dynamic/'+(m.route||'AI_GW_Demo')],
  ['requested model', req], ['routed to model', '<b class="'+(ov?'ovr':'match')+'">'+esc(m.model||'unknown')+'</b>'],
  ['provider', esc(PL[m.provider]||m.provider||'unknown')+(m.providerBasis&&!verified?' <span style="color:var(--mut)">('+esc(m.providerBasis)+')</span>':'')],
  ['cache', cacheText(m, cached, verified)],
  ['call shape', m.path==='binding'?'env.AI.run (fallback · does not cache on dynamic routes)':m.path==='universal'?'binding → gateway compat endpoint (cacheable)':'—'],
  ['request fingerprint', m.cacheKey?'…'+m.cacheKey+' · same persona + same history + same question = same request · gateway cache TTL 5 min':'—'],
  ['step', m.step==null?(verified?'n/a':'pending log'):String(m.step)],
  ['cf-aig-log-id', m.logId||'unavailable on this call'], ['cf-ray', m.ray||'—'],
  ['metadata sent', JSON.stringify(m.metadata||{user:P,tier:per.tier,requestedModel:req})],
  ['tokens in / out', (m.tokensIn||0)+' / '+(m.tokensOut||0)], ['latency', (m.latencyMs!=null?m.latencyMs+' ms':'—')],
  ['cost', usd(m.costUsd)+' · '+esc(m.costSource||'estimate')]
 ];
 var html='<details class="gwp"'+(m.open?' open':'')+'><summary>AI Gateway · Dynamic Route Details'+
  '<span class="chipx '+(ov?'ovr':'match')+'">'+(ov?'⛔ OVERRIDDEN by policy':'✅ Matches policy')+'</span>'+
  (cached?'<span class="chipx hit">⚡ cache HIT</span>':'')+
  '<span class="chipx">'+esc(PL[m.provider]||m.provider||'?')+'</span>'+
  '<span class="chipx ver">'+(verified?'✓ verified from gateway log':'estimate · verifying…')+'</span></summary><div class="gwrows">';
 rows.forEach(function(r){ html+='<span>'+esc(r[0])+'</span><b>'+(String(r[1]).indexOf('<b')===0||String(r[1]).indexOf('<span')>0?r[1]:esc(r[1]))+'</b>'; });
 return html+'</div></details>';
}
function bubble(role, text, meta, blocked){
 var d=document.createElement('div'); d.className='msg '+(role==='user'?'me':'bot')+(blocked?' blocked':'');
 d.innerHTML='<div class="who">'+(role==='user'?'YOU · '+esc(per.name.toUpperCase()):'ASSISTANT')+'</div><div class="tx"></div>';
 d.querySelector('.tx').textContent=text;
 if (meta && meta.aig && window.AIGF) AIGF.mount(d, meta.aig);
 if (meta){ var w=document.createElement('div'); w.className='gwwrap'; w.innerHTML=panel(meta); d.appendChild(w); d._meta=meta; }
 log.appendChild(d); log.scrollTop=log.scrollHeight; return d;
}
function rowToMeta(r){ return {callId:r.call_id||r.id, requestedModel:r.requested_model, model:r.model, provider:r.provider, step:r.step, cached:!!r.cached, tokensIn:r.tokens_in, tokensOut:r.tokens_out, costUsd:r.cost_usd, costSource:r.cost_source, logId:r.log_id, latencyMs:r.latency_ms, ray:r.ray}; }
if (B.history.length){ B.history.forEach(function(h){ bubble(h.role, h.content, h.role!=='user'&&h.call_id?rowToMeta(h):null); }); var last=B.history[B.history.length-1]; if (last && last.provider) markServed(last.provider, last.step); }
else bubble('assistant', 'Hi! I am the internal AI assistant, answering as '+per.name+' ('+per.role+'). AI Gateway will route this conversation: '+per.routeLabel+'. Ask me anything work-related, using synthetic data only.');
async function verify(el, callId, est){
 for (var i=0;i<4;i++){
  await new Promise(function(r){ setTimeout(r, i===0?2200:2600); });
  try { var r=await fetch('/api/ai/call/'+callId); if (!r.ok) continue; var row=await r.json();
   if (row.cost_source && row.cost_source!=='estimate'){
    var m=Object.assign({}, el._meta, rowToMeta(row), {open: el.querySelector('details') && el.querySelector('details').open, metadata: el._meta.metadata, providerBasis:'gateway log'});
    spend[P]=Number(spend[P]||0)-Number(est||0)+Number(row.cost_usd||0); setCost();
    el._meta=m; el.querySelector('.gwwrap').innerHTML=panel(m); markServed(row.provider, row.step); return;
   }
  } catch(_){}
 }
}
/* 2026-11-04: a WAF block (AI Security for Apps rule) is an HTML 403 from the edge; the Worker never ran. Worker 403s carry cf-plat-access-reason or JSON. */
function edgeBlocked(r){ return r.status===403 && !r.headers.get('cf-plat-access-reason') && String(r.headers.get('content-type')||'').indexOf('json')<0; }
function edgeText(r){ var ray=r.headers.get('cf-ray'); return 'Blocked at the edge: a Cloudflare WAF rule stopped this request before the app ran (HTTP 403). On this endpoint that rule is AI Security for Apps prompt injection (cf.llm.prompt.injection_score below 20). The app and the model never saw this prompt, so no tokens were spent.'+(ray?' Ray ID '+ray+' (Security > Events).':''); }
async function ask(text){
 text=String(text||'').trim(); if (!text) return;
 bubble('user', text); q.value='';
 var pend=document.createElement('div'); pend.className='msg bot'; pend.innerHTML='<div class="who">ASSISTANT · routing via AI Gateway…</div><span class="typing"><span></span><span></span><span></span></span>'; log.appendChild(pend); log.scrollTop=log.scrollHeight;
 try {
  var r=await fetch('/api/ai',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:text, persona:P, requestedModel:sel.value})});
  if (edgeBlocked(r)){ pend.remove(); bubble('assistant', edgeText(r), null, true); return; }
  var d=await r.json(); pend.remove();
  if (d.reply){ spend[P]=d.spend.sessionUsd; setCost(); var el=bubble('assistant', d.reply, d.meta); markServed(d.meta.provider, null); if (d.meta.logId) verify(el, d.meta.callId, d.meta.costUsd); return; }
  var msg = d.error==='rejected_synthetic_policy' ? 'Blocked by the app-level PII guard ('+d.reason+'). The prompt never reached AI Gateway. Please use synthetic data only.'
   : d.error==='budget_exceeded' ? 'Budget guard: '+per.name+' has used $'+Number(d.spentUsd).toFixed(4)+' of the $'+Number(d.limitUsd).toFixed(2)+' '+(d.scope==='daily'?'24-hour cap across all users':'session limit')+'. Reset the session or switch to Alex (Workers AI, $0).'
   : d.kind==='dlp' ? 'AI Gateway DLP blocked this prompt: '+(d.message||'')
   : d.kind==='guardrail' ? 'AI Gateway Guardrails blocked this prompt: '+(d.message||'')
   : d.kind==='budget' ? 'AI Gateway spend limit reached for this persona/app (gateway spend rule, rolling 24 h).'
   : d.kind==='rate_limited' ? 'AI Gateway rate limit reached (50 requests / 60 s). Try again in a minute.'
   : 'Error: '+(d.message||d.error||'unknown');
  bubble('assistant', msg, d.logId||d.metadata?{requestedModel:sel.value, model:'—', provider:'—', logId:d.logId, metadata:d.metadata, latencyMs:d.latencyMs, costUsd:0, costSource:'none'}:null, true);
 } catch(x){ pend.remove(); bubble('assistant','Network error. Please try again.', null, true); }
}
f.addEventListener('submit', function(ev){ ev.preventDefault(); ask(q.value); });
Array.prototype.forEach.call(document.querySelectorAll('[data-ask]'), function(b){ b.addEventListener('click', function(){ ask(b.getAttribute('data-ask')); }); });
document.getElementById('reset').addEventListener('click', async function(){
 await fetch('/api/ai/reset',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:P})});
 location.reload();
});
log.scrollTop=log.scrollHeight;
})();
</script>`;
}

export function messagePage(title: string, message: string, opts: { ray?: string | null; tone?: 'bad' | 'info'; cta?: { href: string; label: string } } = {}): string {
	return `<div class="card" style="max-width:640px;margin:40px auto;padding:44px;text-align:center">
<span class="pill ${opts.tone === 'bad' ? 'bad' : 'acc'}">${opts.tone === 'bad' ? 'Request blocked' : 'Notice'}</span>
<h1 style="font-size:30px;font-weight:600;margin-top:16px">${e(title)}</h1>
<p class="kv" style="font-size:15px;margin-top:10px">${e(message)}</p>
${opts.ray ? `<p class="kv mono" style="margin-top:14px">Ray ID: ${e(opts.ray)}</p>` : ''}
<p style="margin-top:24px"><a class="btn" href="${e(opts.cta?.href || '/')}">${e(opts.cta?.label || 'Back to the store')}</a></p></div>`;
}

/* ------------------------------------------------------------------ storefront Shopping Assistant (Phase 3.6) */
const SHOP_SUGGEST = ['A gift under $30 for a developer', 'What apparel is in stock?', 'Compare the R2 bottle and the Queues flask', 'Something for a security engineer'];

/** Inline panel on the store front page. The chat itself is mounted by shopAssistantWidget()'s script. */
export function shopAssistantSection(): string {
	return `<section class="section" id="assistant"><div class="card sa-panel">
<div class="sa-intro">
<span class="eyebrow">Shopping Assistant · AI Gateway</span>
<h2>Not sure what to pick? Just ask.</h2>
<p>Answers come only from this synthetic catalog, read from KV. Every question goes through AI Gateway's dynamic route <code>${e(ROUTE_NAME)}</code>, which sends shoppers to Workers AI at $0.</p>
<div class="sa-sugg">${SHOP_SUGGEST.map((x) => `<button type="button" data-sa-ask="${e(x)}">${e(x)}</button>`).join('')}</div>
<div class="sa-stack">
<span style="--c:var(--c-ai)">${icon('aigateway', 15)} AI Gateway</span><span style="--c:var(--c-ai)">${icon('workersai', 15)} Workers AI</span><span style="--c:var(--c-storage)">${icon('kv', 15)} KV catalog</span><span style="--c:var(--c-security)">${icon('dlp', 15)} PII guard</span>
</div></div>
<div class="sa-mount" data-sa="inline"></div>
</div></section>`;
}

/** Floating launcher + drawer on every store page (mounts inline instead when the front-page panel exists). */
export function shopAssistantWidget(): string {
	return `<button class="sa-fab" id="saFab" type="button" aria-controls="saDrawer">${icon('aigateway', 18)}<span>Shopping Assistant</span></button>
<div class="sa-drawer card" id="saDrawer" hidden role="dialog" aria-label="Shopping Assistant">
<div class="sa-dhead"><span class="eyebrow">Shopping Assistant</span><span class="kv mono">AI Gateway → Workers AI</span><span class="spacer"></span><button type="button" class="sa-x" id="saClose" aria-label="Close">×</button></div>
<div class="sa-mount" data-sa="drawer"></div></div>
${AIGF_ASSETS}
<style>
.sa-panel{display:grid;grid-template-columns:1fr 1.15fr;gap:0;padding:0;overflow:hidden}
.sa-intro{padding:34px;border-right:1px solid var(--line);background-image:radial-gradient(var(--dots) 1px,transparent 1.2px);background-size:16px 16px}
.sa-intro h2{font-size:30px;margin-top:10px}
.sa-intro p{color:var(--mut);margin-top:10px;font-size:14.5px}
.sa-sugg{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
.sa-sugg button{font:500 13px Inter,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);color:var(--txt2);cursor:pointer;transition:all .15s}
.sa-sugg button:hover{border-color:var(--acc);color:var(--acc-ink)}
.sa-stack{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.sa-stack span{display:inline-flex;gap:6px;align-items:center;font-size:12px;color:var(--txt2);border:1px solid var(--line);border-radius:999px;padding:4px 10px;background:var(--panel)}
.sa-stack svg{color:var(--c)}
.sa-mount{display:flex;flex-direction:column;min-height:0}
.sa-panel .sa-mount{height:440px}
.sa-log{flex:1;overflow:auto;padding:20px;display:flex;flex-direction:column;gap:12px;min-height:0}
.sa-msg{max-width:86%;padding:11px 14px;border-radius:14px;font-size:14px;line-height:1.5}
.sa-msg.bot{background:var(--bg2);border:1px solid var(--line);border-top-left-radius:4px;align-self:flex-start}
.sa-msg.me{background:var(--acc);color:#fff;border-top-right-radius:4px;align-self:flex-end}
.sa-msg.bad{background:var(--bad-soft);border-color:color-mix(in srgb,var(--bad) 35%,transparent);color:var(--bad)}
.sa-tx{white-space:pre-wrap}
.sa-cards{display:grid;gap:8px;margin-top:10px}
.sa-card{display:grid;grid-template-columns:56px 1fr auto;gap:10px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px}
.sa-card img{width:56px;height:56px;border-radius:8px;border:1px solid var(--line);display:block;background:var(--art)}
.sa-card b{font-size:13.5px;display:block;line-height:1.3}
.sa-card .kv{font-size:12px}
.sa-meta{font-size:10.5px;color:var(--mut);margin-top:8px}
.sa-form{display:flex;gap:8px;padding:12px;border-top:1px solid var(--line);background:var(--panel2)}
.sa-form input{border-radius:999px;padding-left:16px}
.sa-foot{font-size:10.5px;color:var(--mut);padding:0 14px 10px;background:var(--panel2)}
.sa-fab{position:fixed;right:22px;bottom:22px;z-index:80;display:inline-flex;gap:8px;align-items:center;border:0;border-radius:999px;padding:12px 18px;background:var(--txt);color:var(--bg);font:600 14px Inter,sans-serif;cursor:pointer;box-shadow:var(--shadow-h);transition:transform .15s}
.sa-fab:hover{transform:translateY(-2px)}
.sa-fab svg{color:var(--acc)}
.sa-drawer{position:fixed;right:22px;bottom:84px;z-index:81;width:400px;max-width:calc(100vw - 30px);height:560px;max-height:calc(100vh - 120px);padding:0;display:flex;flex-direction:column;overflow:hidden;box-shadow:var(--shadow-h)}
.sa-drawer[hidden]{display:none}
.sa-drawer .sa-mount{flex:1}
.sa-dhead{display:flex;gap:10px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line);white-space:nowrap;min-width:0}
.sa-dhead .kv{overflow:hidden;text-overflow:ellipsis;font-size:11px}
.sa-x{border:0;background:transparent;color:var(--mut);font-size:22px;line-height:1;cursor:pointer}
.typing span{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--mut);margin-right:3px;animation:sablink 1.2s infinite}
.typing span:nth-child(2){animation-delay:.2s}.typing span:nth-child(3){animation-delay:.4s}
@keyframes sablink{0%,80%,100%{opacity:.25}40%{opacity:1}}
@media (max-width:980px){.sa-panel{grid-template-columns:1fr}.sa-intro{border-right:0;border-bottom:1px solid var(--line)}}
</style>
<script>
(function(){
var KEY='cfplat-shopai-v1';
var inline=document.querySelector('[data-sa="inline"]'), dmount=document.querySelector('[data-sa="drawer"]');
var drawer=document.getElementById('saDrawer'), fab=document.getElementById('saFab');
var mount=inline||dmount; if (!mount) return;
var hist=[]; try { hist=JSON.parse(sessionStorage.getItem(KEY)||'[]'); } catch(_){ hist=[]; }
mount.innerHTML='<div class="sa-log" role="log" aria-live="polite"></div><form class="sa-form"><input maxlength="500" autocomplete="off" placeholder="Ask about gifts, sizes or stock" aria-label="Message the Shopping Assistant"><button class="btn small">Send</button></form><div class="sa-foot mono">Synthetic catalog only · PII guard on · <a class="link" href="https://journey.md2labs.com" target="_blank" rel="noopener">watch it on the journey</a> · <a class="link" href="#" data-sa-clear>clear chat</a></div>';
var log=mount.querySelector('.sa-log'), form=mount.querySelector('form'), inp=mount.querySelector('input');
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function money(c){ return '$'+(Number(c)/100).toFixed(2); }
var PL={'workers-ai':'Workers AI',anthropic:'Anthropic',openai:'OpenAI'};
function card(p){
 var id=esc(p.id);
 return '<div class="sa-card"><a href="/product/'+id+'"><img src="/media/products/'+id+'.svg" alt="" loading="lazy" width="56" height="56"></a>'+
  '<div><a href="/product/'+id+'"><b>'+esc(p.name)+'</b></a><span class="kv">'+money(p.price_cents)+' · '+(p.stock>0?'in stock':'out of stock')+'</span></div>'+
  '<form method="post" action="/cart/add"><input type="hidden" name="product_id" value="'+id+'"><input type="hidden" name="qty" value="1"><button class="btn small"'+(p.stock>0?'':' disabled')+'>Add</button></form></div>';
}
function metaText(m){ return 'AI Gateway · '+(m.route||'AI_GW_Demo')+' (user=shopper) → '+(PL[m.provider]||m.provider||'?')+' · '+String(m.model||'').replace('@cf/meta/','').replace('-17b-16e-instruct','')+' · '+(m.latencyMs!=null?m.latencyMs+' ms':'')+(m.costUsd?' · $'+Number(m.costUsd).toFixed(5):' · $0'); }
function bubble(role, text, products, meta, bad){
 var d=document.createElement('div'); d.className='sa-msg '+(role==='user'?'me':'bot')+(bad?' bad':'');
 var t=document.createElement('div'); t.className='sa-tx'; t.textContent=text; d.appendChild(t);
 if (products && products.length){ var c=document.createElement('div'); c.className='sa-cards'; c.innerHTML=products.map(card).join(''); d.appendChild(c); }
 if (meta && meta.aig && window.AIGF){ AIGF.mount(d, restoring ? Object.assign({}, meta.aig, {verify:null}) : meta.aig); }
 else if (meta){ var m=document.createElement('div'); m.className='sa-meta mono'; m.textContent=metaText(meta); d.appendChild(m); }
 log.appendChild(d); log.scrollTop=log.scrollHeight; return d;
}
function save(){ try { sessionStorage.setItem(KEY, JSON.stringify(hist.slice(-12))); } catch(_){} }
function greet(){ bubble('assistant','Hi! I am the store Shopping Assistant. Ask me for a gift idea, what is in stock, or to compare two items.'); }
var restoring=true; if (hist.length) hist.forEach(function(h){ bubble(h.role, h.content, h.products, h.meta, false); }); else greet(); restoring=false;
var busy=false;
async function ask(text){
 text=String(text||'').trim(); if (!text || busy) return; busy=true;
 var mine=bubble('user', text); inp.value='';
 var pend=document.createElement('div'); pend.className='sa-msg bot'; pend.innerHTML='<span class="typing"><span></span><span></span><span></span></span>'; log.appendChild(pend); log.scrollTop=log.scrollHeight;
 try {
  var r=await fetch('/api/shop-assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:text, history:hist.slice(-6).map(function(h){ return {role:h.role, content:h.content}; })})});
  if (r.status===403 && !r.headers.get('cf-plat-access-reason') && String(r.headers.get('content-type')||'').indexOf('json')<0){ pend.remove(); var ray=r.headers.get('cf-ray'); bubble('assistant','Blocked at the edge: a Cloudflare WAF rule stopped this request before the app ran (HTTP 403). On this endpoint that rule is AI Security for Apps prompt injection (cf.llm.prompt.injection_score below 20). The app and the model never saw this prompt, so no tokens were spent.'+(ray?' Ray ID '+ray+'.':''), null, null, true); return; }
  var d=await r.json(); pend.remove();
  if (d.reply){
   hist.push({role:'user', content:text}); hist.push({role:'assistant', content:d.reply, products:d.products||[], meta:d.meta}); save();
   bubble('assistant', d.reply, d.products, d.meta, false);
  } else if (d.error==='rejected_synthetic_policy'){
   mine.querySelector('.sa-tx').textContent='[removed: looked like sensitive data]';
   bubble('assistant','Blocked by the app-level PII guard ('+d.reason+'). Your message never reached AI Gateway and was not saved. Please use synthetic data only.', null, null, true);
  } else if (d.error==='slow_down'){
   bubble('assistant','You are sending messages quickly. The demo allows '+d.limit+' questions a minute per visitor, so please wait a moment.', null, null, true);
  } else {
   bubble('assistant', d.message||'The assistant is unavailable right now. Please try again.', null, null, true);
  }
 } catch(x){ pend.remove(); bubble('assistant','Network error. Please try again.', null, null, true); }
 busy=false;
}
form.addEventListener('submit', function(ev){ ev.preventDefault(); ask(inp.value); });
Array.prototype.forEach.call(document.querySelectorAll('[data-sa-ask]'), function(b){ b.addEventListener('click', function(){ if (!inline && drawer){ drawer.hidden=false; } ask(b.getAttribute('data-sa-ask')); }); });
mount.querySelector('[data-sa-clear]').addEventListener('click', function(ev){ ev.preventDefault(); hist=[]; save(); log.innerHTML=''; greet(); });
if (fab){
 if (inline){ fab.addEventListener('click', function(){ document.getElementById('assistant').scrollIntoView({behavior:'smooth', block:'center'}); setTimeout(function(){ inp.focus(); }, 450); }); }
 else { fab.addEventListener('click', function(){ drawer.hidden=!drawer.hidden; if (!drawer.hidden){ inp.focus(); log.scrollTop=log.scrollHeight; } }); document.getElementById('saClose').addEventListener('click', function(){ drawer.hidden=true; }); }
}
})();
</script>`;
}

/* ------------------------------------------------------------------ employee portal (Phase 3.6) */
export function portalHome(email: string): string {
	const tiles: Array<{ name: string; icon: CfIcon; cat: string; desc: string; href: string; live: boolean; note: string }> = [
		{ name: 'Internal AI assistant', icon: 'aigateway', cat: 'ai', desc: 'Intern, Security Engineer and CEO personas on AI Gateway dynamic routing', href: '/ai', live: true, note: 'LIVE' },
		{ name: 'Store', icon: 'workers', cat: 'compute', desc: 'Synthetic retail storefront with the Shopping Assistant', href: 'https://store.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'Live request journey', icon: 'analytics', cat: 'network', desc: 'Watch every request cross the platform, or the multi-vendor equivalent', href: 'https://journey.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'Store inventory admin', icon: 'd1', cat: 'storage', desc: 'Employee-only stock management, D1 audit trail', href: 'https://store.md2labs.com/admin', live: true, note: 'LIVE' },
		{ name: 'Zero Trust lab', icon: 'cfone', cat: 'sase', desc: 'Your Access token, service tokens, Gateway, DLP, device posture, CLI container and Tunnel', href: 'https://zt.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'AI Developer Studio', icon: 'workersai', cat: 'ai', desc: 'Playground, compare, RAG (Vectorize and AI Search), agent with sandboxes, Artifacts', href: 'https://studio.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'Bank', icon: 'access', cat: 'sase', desc: 'Synthetic bank: transfers with Turnstile, check images, Hyperdrive ledger, PDF statements', href: 'https://bank.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'Restaurant', icon: 'agents', cat: 'compute', desc: 'Orders on Queues + Workflows, K2 event stream, Agents SDK concierge', href: 'https://restaurant.md2labs.com', live: true, note: 'LIVE' },
		{ name: 'Demo Blog', icon: 'pages', cat: 'network', desc: 'Build log: what we built each day, what broke, what it shows customers', href: '/blog', live: true, note: 'NEW' },
		{ name: 'Reference', icon: 'analytics', cat: 'network', desc: 'Every product used, its Developer Docs and where to see it in the demo', href: '/reference', live: true, note: 'NEW' },
	];
	return `<div class="section-head" style="margin-bottom:18px"><div><span class="eyebrow">Employee portal</span><h2 style="font-size:34px">Good to see you.</h2>
<p>Signed in through Cloudflare Access as <b>${e(email)}</b>. This portal is employee-only: the Worker re-checks the Access JWT and your email domain on every request.</p></div></div>
<div class="ptiles">${tiles
		.map(
			(t) => `<a class="ptile hover-corners" style="--c:${catColor(t.cat)}" href="${e(t.href)}">${corners()}
<span class="ic">${icon(t.icon, 22)}</span><span><b>${e(t.name)}</b><span>${e(t.desc)}</span></span>
<span class="st ${t.live ? 'live' : 'next'}">${t.live ? '● ' : ''}${e(t.note)}</span></a>`,
		)
		.join('')}</div>`;
}
