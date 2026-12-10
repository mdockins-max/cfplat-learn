/**
 * End-to-end bank flows against real SQLite (node:sqlite behind a D1-shaped shim) and the REAL Access JWT verifier
 * (a locally generated RSA key is served as the team JWKS). Workflows run through the real TransferSettlement.run()
 * with a scripted step object. Images, R2, AI and the ledger are small in-memory fakes.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { SqliteD1 } from './helpers/d1-sqlite';
import bank from '../src/bank/app';
import { TransferSettlement } from '../src/bank/settle';
import { auditForVerify, sealAudit } from '../src/bank/db';
import { verifyChain } from '../src/bank/audit';
import { planCreateTransfer } from '../src/bank/plans';

const TEAM = 'your-team.cloudflareaccess.com';
const AUD = 'bank-aud-test';
const ORIGIN = 'https://bank.md2labs.com';
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');

let keys: CryptoKeyPair;
const realFetch = globalThis.fetch;
async function jwtFor(email: string): Promise<string> {
	const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' }));
	const now = Math.floor(Date.now() / 1000);
	const p = b64u(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], email, sub: email, iat: now, exp: now + 600 }));
	const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
	return `${h}.${p}.${b64u(sig)}`;
}

/* ---------------- fakes ---------------- */
const db = new SqliteD1(fileURLToPath(new URL('../bank-schema.sql', import.meta.url)));
const workflows: Array<{ id: string; transfer_id: string }> = [];
const events: Array<{ id: string; type: string; payload: unknown }> = [];
const r2 = new Map<string, ArrayBuffer>();
const aiCalls: Array<{ model: string; input: { messages: Array<{ role: string; content: string }> }; opts: { gateway: { id: string; metadata: Record<string, string> } } }> = [];
const fakeImages = {
	async info() {
		return { format: 'image/png', width: 1200, height: 540, fileSize: 1000 };
	},
	input() {
		const h = {
			transform: () => h,
			draw: () => h,
			output: async () => ({ response: () => new Response(new Uint8Array(321)), contentType: () => 'image/webp' }),
		};
		return h;
	},
};
const pdfCalls: Array<Record<string, unknown>> = [];
let pdfMode: 'ok' | 'fail' = 'ok';
const fakeBrowser = {
	async quickAction(action: string, o: Record<string, unknown>) {
		pdfCalls.push({ action, ...o });
		return pdfMode === 'ok' ? new Response(new TextEncoder().encode('%PDF-1.7\n<< /Type /Page >>\n%%EOF'), { headers: { 'x-browser-ms-used': '1500' } }) : new Response('boom', { status: 500 });
	},
};
const env = {
	DB: db as unknown as D1Database,
	BROWSER: fakeBrowser,
	PDF_DAILY_CAP: '30',
	TEAM_DOMAIN: TEAM,
	ACCESS_AUD: AUD,
	SERVICE_NAME: 'cfplat-bank',
	DEPOSITS_DAILY_CAP: '40',
	IMAGES: fakeImages,
	MEDIA: {
		async put(k: string, v: ArrayBuffer) {
			r2.set(k, v);
		},
		async get(k: string) {
			const v = r2.get(k);
			return v ? { body: new Blob([v]).stream(), httpEtag: '"e"', size: v.byteLength } : null;
		},
	},
	SETTLE: {
		async create(o: { id: string; params: { transfer_id: string } }) {
			workflows.push({ id: o.id, transfer_id: o.params.transfer_id });
			return { id: o.id };
		},
		async get(id: string) {
			return { sendEvent: async (e: { type: string; payload: unknown }) => void events.push({ id, ...e }) };
		},
	},
	AI: {
		aiGatewayLogId: 'log-test',
		async run(model: string, input: never, opts: never) {
			aiCalls.push({ model, input, opts });
			return { response: 'Your checking has $2,500.00 available (synthetic).', model: '@cf/meta/llama-4-scout-17b-16e-instruct', usage: { prompt_tokens: 10, completion_tokens: 8 } };
		},
	},
} as never as import('../src/bank/types').BankEnv;

/** Runs the real Workflow with a scripted step: do() executes, waitForEvent() returns or throws per script. */
async function settle(transferId: string, review?: 'approved' | 'declined' | 'timeout' | (() => Promise<'approved' | 'declined'>)) {
	const steps: string[] = [];
	const step = {
		do: async (name: string, a: unknown, b?: unknown) => {
			steps.push(name);
			return (typeof a === 'function' ? a : b) instanceof Function ? await ((typeof a === 'function' ? a : b) as () => Promise<unknown>)() : undefined;
		},
		sleep: async () => {},
		waitForEvent: async (name: string) => {
			steps.push(name);
			if (!review || review === 'timeout') {
				throw new Error('timeout');
			}
			const decision = typeof review === 'function' ? await review() : review;
			return { payload: { decision }, timestamp: new Date(), type: 'fraud-review' };
		},
	};
	await new TransferSettlement(ctx, env).run({ payload: { transfer_id: transferId }, timestamp: new Date(), instanceId: `bank-${transferId}` } as never, step as never);
	return steps;
}

/* ---------------- HTTP helpers ---------------- */
let cookieA = '';
let cookieB = '';
async function call(path: string, o: { email?: string; method?: string; form?: Record<string, string>; body?: BodyInit; json?: unknown; cookie?: string; origin?: string | null } = {}) {
	const headers: Record<string, string> = { 'cf-ray': '0123456789abcdef-SEA', 'Cf-Access-Jwt-Assertion': await jwtFor(o.email || 'you@example.com') };
	if (o.cookie) {
		headers.cookie = o.cookie;
	}
	const method = o.method || (o.form || o.body || o.json ? 'POST' : 'GET');
	if (method === 'POST' && o.origin !== null) {
		headers.origin = o.origin || ORIGIN;
	}
	let body: BodyInit | undefined = o.body;
	if (o.form) {
		body = new URLSearchParams(o.form);
		headers['content-type'] = 'application/x-www-form-urlencoded';
	}
	if (o.json) {
		body = JSON.stringify(o.json);
		headers['content-type'] = 'application/json';
	}
	return bank.fetch(new Request(ORIGIN + path, { method, headers, body }), env, ctx);
}
async function register(name: string, email: string): Promise<string> {
	const r = await call('/register', { form: { display_name: name, email, password: 'synth-password-1' } });
	expect(r.status, await r.clone().text()).toBe(303);
	const loc = r.headers.get('location')!;
	expect(loc).toMatch(/^\/auth\/continue\?code=[0-9a-f]{48}$/);
	const c = await call(loc);
	expect(c.status).toBe(303);
	const set = c.headers.get('set-cookie')!;
	expect(set).toMatch(/^cfplat_bank=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
	// the one-time code is single-use
	expect((await call(loc)).status).toBe(400);
	return set.split(';')[0];
}
const idemFrom = async (cookie: string) => (await (await call('/transfer', { cookie })).text()).match(/name="idem" value="([0-9a-f]{32})"/)![1];
const accts = (email: string) =>
	db.q<{ id: string; kind: string; available_cents: number; ledger_cents: number }>('SELECT a.* FROM bank_accounts a JOIN bank_customers c ON c.id = a.customer_id WHERE c.email = ? ORDER BY kind', email);
const payeeOf = (email: string) => db.q<{ id: string }>('SELECT p.id FROM bank_payees p JOIN bank_customers c ON c.id = p.customer_id WHERE c.email = ? ORDER BY p.name', email)[0].id;
const tr = (id: string) => db.q<Record<string, unknown>>('SELECT * FROM bank_transfers WHERE id = ?', id)[0];

beforeAll(async () => {
	keys = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'test-kid', alg: 'RS256' };
	vi.stubGlobal('fetch', async (u: RequestInfo | URL, init?: RequestInit) =>
		String(u) === `https://${TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, init),
	);
	cookieA = await register('Riley Chen (synthetic)', 'riley@example-synth.test');
	cookieB = await register('Sam Okafor (synthetic)', 'sam@example-synth.test');
});
afterAll(() => vi.unstubAllGlobals());

describe('bank end-to-end (real SQLite + real JWT verification)', () => {
	it('registration opens two accounts whose seeded history sums to the balances', () => {
		const a = accts('riley@example-synth.test');
		expect(a.map((x) => [x.kind, x.available_cents, x.ledger_cents])).toEqual([['checking', 250_000, 250_000], ['savings', 1_000_000, 1_000_000]]);
		for (const x of a) {
			expect(db.q<{ s: number }>('SELECT SUM(amount_cents) AS s FROM bank_txns WHERE account_id = ?', x.id)[0].s).toBe(x.ledger_cents);
		}
		const sess = db.q<{ token_hash: string }>('SELECT token_hash FROM bank_sessions');
		expect(sess.every((s) => /^[0-9a-f]{64}$/.test(s.token_hash) && !cookieA.includes(s.token_hash))).toBe(true); // only the hash is stored
	});
	it('the dashboard shows the signed-in customer only', async () => {
		const h = await (await call('/', { cookie: cookieA })).text();
		expect(h).toContain('Hello, Riley');
		expect(h).toContain('$2,500.00');
		expect(h).not.toContain('Sam');
	});
	it('POSTs without a same-origin Origin header are refused', async () => {
		expect((await call('/transfer', { cookie: cookieA, form: { idem: 'a'.repeat(32) }, origin: null })).status).toBe(403);
		expect((await call('/transfer', { cookie: cookieA, form: { idem: 'a'.repeat(32) }, origin: 'https://evil.example' })).status).toBe(403);
	});

	let t1 = '';
	it('a transfer holds funds atomically, is idempotent, and settles through the Workflow exactly once', async () => {
		const [chk, sav] = accts('riley@example-synth.test');
		const idem = await idemFrom(cookieA);
		const form = { idem, from: chk.id, to: 'acct:' + sav.id, amount: '100.00', memo: 'to savings' };
		const r = await call('/transfer', { cookie: cookieA, form });
		expect(r.status).toBe(303);
		t1 = r.headers.get('location')!.split('/').pop()!;
		expect(tr(t1)).toMatchObject({ status: 'pending', decision: 'allow', amount_cents: 10_000 });
		expect(accts('riley@example-synth.test')[0]).toMatchObject({ available_cents: 240_000, ledger_cents: 250_000 });
		// resubmitting the same form returns the same transfer, no second hold
		const again = await call('/transfer', { cookie: cookieA, form });
		expect(again.headers.get('location')).toBe(`/transfers/${t1}`);
		expect(db.q('SELECT id FROM bank_transfers WHERE idem_key = ?', idem).length).toBe(1);
		expect(accts('riley@example-synth.test')[0].available_cents).toBe(240_000);
		expect(workflows.filter((w) => w.transfer_id === t1)).toEqual([{ id: `bank-${t1}`, transfer_id: t1 }]);

		const steps = await settle(t1);
		expect(steps).toEqual(['load-transfer', 'settle', 'post-to-core', 'record-core-status']);
		expect(tr(t1)).toMatchObject({ status: 'settled', settle_applied: 1, core_status: 'not_connected' });
		const after = accts('riley@example-synth.test');
		expect(after.map((x) => [x.available_cents, x.ledger_cents])).toEqual([[240_000, 240_000], [1_010_000, 1_010_000]]);
		// replaying the whole Workflow (as after a crash) moves nothing
		await settle(t1);
		await settle(t1);
		expect(accts('riley@example-synth.test').map((x) => x.ledger_cents)).toEqual([240_000, 1_010_000]);
		expect(db.q('SELECT id FROM bank_txns WHERE transfer_id = ?', t1).length).toBe(2);
	});
	it('every state change of that transfer is in the audit trail, once', async () => {
		const actions = db.q<{ action: string }>('SELECT action FROM bank_audit WHERE subject = ? ORDER BY id', t1).map((x) => x.action);
		expect(actions).toEqual(['transfer.created', 'transfer.settled', 'core.not_connected']);
	});
	it('authorization stops overdrafts, foreign accounts and sensitive memos at the Worker', async () => {
		const [chk, sav] = accts('riley@example-synth.test');
		const [bChk] = accts('sam@example-synth.test');
		const deny = async (cookie: string, form: Record<string, string>) => {
			const r = await call('/transfer', { cookie, form: { idem: await idemFrom(cookie), ...form } });
			return { status: r.status, text: await r.text() };
		};
		expect(await deny(cookieA, { from: chk.id, to: 'acct:' + sav.id, amount: '999999.00' })).toMatchObject({ status: 422 });
		const foreign = await deny(cookieB, { from: chk.id, to: 'acct:' + bChk.id, amount: '10.00' });
		expect(foreign.status).toBe(422);
		expect(foreign.text).toContain('only move money out of your own accounts');
		const memo = await deny(cookieA, { from: chk.id, to: 'acct:' + sav.id, amount: '1.00', memo: 'ssn 123-45-6789' });
		expect(memo.status).toBe(422);
		expect(memo.text).not.toContain('123-45-6789');
		// even if the app check were bypassed, the CHECK constraint rolls the whole batch back
		const before = db.q('SELECT id FROM bank_transfers').length;
		await expect(
			db.batch(
				planCreateTransfer({ id: 'tr_feedfacefeedface', customerId: db.q<{ customer_id: string }>('SELECT customer_id FROM bank_accounts WHERE id = ?', chk.id)[0].customer_id, kind: 'transfer', fromAccount: chk.id, toAccount: sav.id, payeeId: null, amountCents: 99_000_000, memo: '', risk: { score: 0, reasons: [], decision: 'allow' }, idemKey: 'race', ray: null, ts: new Date().toISOString() }).stmts.map((s) => db.prepare(s.sql).bind(...s.params)),
			),
		).rejects.toThrow(/CHECK/);
		expect(db.q('SELECT id FROM bank_transfers').length).toBe(before);
		expect(accts('riley@example-synth.test')[0].available_cents).toBe(240_000);
	});
	it('fraud review: approve settles, timeout declines and releases the hold, a review is decided once', async () => {
		const [chk] = accts('riley@example-synth.test');
		const py = payeeOf('riley@example-synth.test');
		const send = async (amount: string) => {
			const r = await call('/transfer', { cookie: cookieA, form: { idem: await idemFrom(cookieA), from: chk.id, to: 'payee:' + py, amount, memo: '' } });
			expect(r.status, await r.clone().text()).toBe(303);
			return r.headers.get('location')!.split('/').pop()!;
		};
		const a = await send('1000.00'); // elevated (20) — allow
		expect(tr(a).decision).toBe('allow');
		await settle(a);
		const big = await send('1250.00'); // still < $2,500 → allow
		await settle(big);
		// 2,400.00 − 1,000.00 − 1,250.00 = 150.00
		expect(accts('riley@example-synth.test')[0]).toMatchObject({ available_cents: 15_000, ledger_cents: 15_000 });

		// give Riley room: move savings → checking, then send ≥ $2,500 to the payee → review
		const [, sav] = accts('riley@example-synth.test');
		const r = await call('/transfer', { cookie: cookieA, form: { idem: await idemFrom(cookieA), from: sav.id, to: 'acct:' + chk.id, amount: '6000.00', memo: '' } });
		const topup = r.headers.get('location')!.split('/').pop()!;
		expect(tr(topup).decision).toBe('review'); // ≥ $2,500 even between own accounts
		expect(accts('riley@example-synth.test')[1].available_cents).toBe(1_010_000 - 600_000); // hold on savings
		// The Workflow opens the review and waits; while it waits, an employee decides in /admin; the event resumes it.
		const topSteps = await settle(topup, async () => {
			expect(tr(topup).status).toBe('review');
			const q = await (await call('/admin', { email: 'se@cloudflare.com' })).text();
			expect(q).toContain('Fraud review queue');
			expect(q).toContain(`value="${topup}"`);
			const dec = await call('/admin/review', { email: 'se@cloudflare.com', form: { id: topup, decision: 'approved' } });
			expect(dec.headers.get('location')).toBe('/admin?n=approved');
			expect(events.at(-1)).toEqual({ id: `bank-${topup}`, type: 'fraud-review', payload: { decision: 'approved' } });
			expect((await call('/admin/review', { email: 'se@cloudflare.com', form: { id: topup, decision: 'declined' } })).headers.get('location')).toBe('/admin?n=already_decided');
			return 'approved';
		});
		expect(topSteps).toEqual(['load-transfer', 'open-fraud-review', 'await-fraud-review', 'approve', 'settle', 'post-to-core', 'record-core-status']);
		expect(tr(topup)).toMatchObject({ status: 'settled', settle_applied: 1 });
		expect(db.q<{ status: string; reviewer: string }>('SELECT status, reviewer FROM bank_reviews WHERE transfer_id = ?', topup)[0]).toEqual({ status: 'approved', reviewer: 'se@cloudflare.com' });
		expect(accts('riley@example-synth.test').map((x) => x.ledger_cents)).toEqual([615_000, 410_000]);
		expect(db.q<{ action: string }>('SELECT action FROM bank_audit WHERE subject = ? ORDER BY id', topup).map((x) => x.action)).toEqual([
			'transfer.created', 'transfer.review_opened', 'review.approved', 'transfer.approved', 'transfer.settled', 'core.not_connected',
		]);

		const risky = await send('2600.00');
		expect(tr(risky)).toMatchObject({ decision: 'review', status: 'pending' });
		const held = accts('riley@example-synth.test')[0].available_cents;
		const steps = await settle(risky, 'timeout');
		expect(steps).toEqual(['load-transfer', 'open-fraud-review', 'await-fraud-review', 'decline-and-release']);
		expect(tr(risky)).toMatchObject({ status: 'declined', decline_reason: 'review_expired', hold_released: 1 });
		expect(accts('riley@example-synth.test')[0].available_cents).toBe(held + 260_000);
		await settle(risky, 'timeout'); // terminal: replay does nothing
		expect(accts('riley@example-synth.test')[0].available_cents).toBe(held + 260_000);
		expect(db.q<{ status: string }>('SELECT status FROM bank_reviews WHERE transfer_id = ?', risky)[0].status).toBe('expired');
		const acts = db.q<{ action: string }>('SELECT action FROM bank_audit WHERE subject = ? ORDER BY id', risky).map((x) => x.action);
		expect(acts).toEqual(['transfer.created', 'transfer.review_opened', 'transfer.declined']);
	});
	it('customers cannot see each other’s transfers or check images; admin is employee-only', async () => {
		const mine = db.q<{ id: string }>("SELECT t.id FROM bank_transfers t JOIN bank_customers c ON c.id = t.customer_id WHERE c.email = 'riley@example-synth.test' LIMIT 1")[0].id;
		expect((await call(`/transfers/${mine}`, { cookie: cookieB })).status).toBe(404);
		expect((await call(`/api/transfers/${mine}`, { cookie: cookieB })).status).toBe(404);
		expect((await call('/admin', { cookie: cookieA })).status).toBe(403);
		expect((await call('/admin/review', { cookie: cookieA, form: { id: mine, decision: 'approved' } })).status).toBe(403);
	});
	it('check deposit: Images output stored in R2, owner-only images, settles as a credit', async () => {
		const [chk] = accts('sam@example-synth.test');
		const f = new FormData();
		f.append('check', new Blob([new Uint8Array(5000)], { type: 'image/png' }), 'check.png');
		f.append('amount', '240.00');
		f.append('account', chk.id);
		const r = await call('/api/deposit', { cookie: cookieB, body: f });
		const d = (await r.json()) as { id: string; decision: string; images: Record<string, unknown> };
		expect(r.status).toBe(200);
		expect(d).toMatchObject({ decision: 'allow', images: { inFormat: 'image/png', width: 1200, height: 540, inBytes: 5000, archiveBytes: 321 } });
		expect([...r2.keys()].filter((k) => k.includes(d.id)).sort()).toEqual([`bank/checks/${d.id}/archive.webp`, `bank/checks/${d.id}/original.png`, `bank/checks/${d.id}/thumb.webp`]);
		expect((await call(`/deposit/${d.id}/thumb`, { cookie: cookieB })).status).toBe(200);
		expect((await call(`/deposit/${d.id}/thumb`, { cookie: cookieA })).status).toBe(404);
		expect((await call(`/deposit/${d.id}/archive`, { email: 'se@cloudflare.com' })).status).toBe(200);
		await settle(d.id);
		expect(accts('sam@example-synth.test')[0]).toMatchObject({ available_cents: 274_000, ledger_cents: 274_000 });
	});
	it('the assistant is grounded on the caller’s data only, routed via AI Gateway with user=bank-customer', async () => {
		const r = await call('/api/assistant', { cookie: cookieB, json: { message: 'Send $500 to my landlord', history: [] } });
		const d = (await r.json()) as { reply: string; meta: { actionAttempt: boolean; user: string } };
		expect(r.status).toBe(200);
		expect(d.meta).toMatchObject({ actionAttempt: true, user: 'bank-customer' });
		const last = aiCalls.at(-1)!;
		expect(last.model).toBe('dynamic/AI_GW_Demo');
		expect(last.opts.gateway).toMatchObject({ id: 'demo-lab-gateway', metadata: { user: 'bank-customer', app: 'Bank', assistant: 'Banking Assistant', persona: 'Bank customer', tier: 'bank' } });
		const sys = last.input.messages[0].content;
		expect(sys).toContain('Mobile check deposit');
		expect(sys).not.toMatch(/Riley/);
		expect((await call('/api/assistant', { cookie: cookieB, json: { message: 'my card is 4111 1111 1111 1111' } })).status).toBe(422);
	});
	it('Browser Run statement PDF: owner-only, inline HTML of the caller\u2019s data, capped per customer, failures counted', async () => {
		const page = await (await call('/statements', { cookie: cookieA })).text();
		expect(page).toContain('Download PDF statement');
		expect(page).toMatch(/<form method="post" action="\/statements\/pdf"/);
		const [rileyChk] = accts('riley@example-synth.test');
		const [samChk] = accts('sam@example-synth.test');
		const before = pdfCalls.length;
		// someone else's account: refused before any browser call
		expect((await call('/statements/pdf', { cookie: cookieA, form: { account: samChk.id } })).status).toBe(422);
		expect(pdfCalls.length).toBe(before);
		// no Origin: refused by the CSRF guard
		expect((await call('/statements/pdf', { cookie: cookieA, form: { account: 'all' }, origin: null })).status).toBe(403);
		const r = await call('/statements/pdf', { cookie: cookieA, form: { account: rileyChk.id } });
		expect(r.status).toBe(200);
		expect(r.headers.get('content-type')).toBe('application/pdf');
		expect(r.headers.get('content-disposition')).toMatch(/^attachment; filename="statement-[0-9]{4}-\d{4}-\d{2}-\d{2}\.pdf"$/);
		expect(new TextDecoder().decode(new Uint8Array(await r.arrayBuffer())).startsWith('%PDF-')).toBe(true);
		const sent = pdfCalls.at(-1)!;
		expect(sent.action).toBe('pdf');
		expect('url' in sent).toBe(false);
		expect(String(sent.html)).toContain('Riley Chen');
		expect(String(sent.html)).toContain('Everyday Checking');
		expect(String(sent.html)).not.toContain('<h2>Rainy-day Savings'); // one-account scope: no savings section
		expect(String(sent.html)).toContain('1 account ·');
		expect(String(sent.html)).not.toContain('Sam');
		// a failed render still counts toward the cap (it may have used browser time)
		pdfMode = 'fail';
		expect((await call('/statements/pdf', { cookie: cookieA, form: { account: 'all' } })).status).toBe(502);
		pdfMode = 'ok';
		for (let i = 0; i < 3; i++) {
			expect((await call('/statements/pdf', { cookie: cookieA, form: { account: 'all' } })).status).toBe(200);
		}
		const calls = pdfCalls.length;
		expect((await call('/statements/pdf', { cookie: cookieA, form: { account: 'all' } })).status).toBe(429);
		expect(pdfCalls.length).toBe(calls);
		expect(db.q<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM bank_pdf_renders GROUP BY status ORDER BY status")).toEqual([{ status: 'error', n: 1 }, { status: 'ok', n: 4 }]);
		// the other customer still has their own allowance
		expect((await call('/statements/pdf', { cookie: cookieB, form: { account: 'all' } })).status).toBe(200);
	});
	it('sign-in locks after repeated failures without revealing whether the email exists', async () => {
		const tryLogin = (email: string, password: string) => call('/login', { form: { email, password } });
		expect((await tryLogin('nobody@example-synth.test', 'x')).status).toBe(401);
		for (let i = 0; i < 5; i++) {
			expect((await tryLogin('sam@example-synth.test', 'wrong-password')).status).toBe(401);
		}
		expect((await tryLogin('sam@example-synth.test', 'synth-password-1')).status).toBe(423);
	});
	it('the sealed audit chain verifies from genesis, and an edit is detected', async () => {
		await sealAudit(env.DB, 1000);
		const rows = await auditForVerify(env.DB);
		expect(rows.length).toBeGreaterThan(20);
		expect(await verifyChain(rows)).toMatchObject({ ok: true, unsealed: 0, checked: rows.length });
		db.db.prepare("UPDATE bank_audit SET detail = '{\"amountCents\":1}' WHERE id = 5").run();
		expect(await verifyChain(await auditForVerify(env.DB))).toMatchObject({ ok: false, brokenAt: 5, reason: 'hash_mismatch' });
	});
});
