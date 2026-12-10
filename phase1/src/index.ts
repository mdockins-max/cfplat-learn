/**
 * cfplat-app — Flagship demo platform worker (Phase 2: retail storefront + bank stub).
 * Outer boundary: corporate Access JWT validated on EVERY request (never trusted passthrough).
 * Inner identity: synthetic customer sessions (D1-backed, PBKDF2-hashed passwords).
 */
import { extractAccessJwt, verifyAccessJwt } from './access';
import { cspDetail, fetchDest, isSubresource, makeEmitter, quietEmitter } from './journey/emit';
import { blogIndexPage, blogPostPage, referencePage } from './portal/pages';
import { postBySlug } from './portal/blog';
import { layout, catalogPage, productPage, cartPage, authPage, ordersPage, adminPage, internalAiPage, portalHome, messagePage, e } from './store/html';
import { validateSyntheticField } from './store/pii';
import { hashPassword, newSalt, newToken, newId, sessionCookie, clearCookie, readSessionCookie, verifyPassword, type CustomerRow } from './store/inner-auth';
import * as dbx from './store/db';
import * as aig from './store/assistant';
import { aigLogResponse, gatewayChecks, routeFooter } from './store/aigfooter';
import { cachedCatalog, invalidateCatalog, resolveR2Art, mediaKey, productSvg, MEDIA_SPEC } from './store/media';
import type { Env, OrderParams } from './workflows';
import { OrderFulfillment } from './workflows';

export { OrderFulfillment };

const err = (msg: string, status = 400): Response => new Response(msg, { status, headers: { 'content-type': 'text/plain' } });
const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const redirect = (loc: string, setCookie?: string): Response => {
	const headers: Record<string, string> = { location: loc };
	if (setCookie) {
		headers['set-cookie'] = setCookie;
	}
	return new Response(null, { status: 303, headers });
};

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function unauthorized(reason: string, wantsJson: boolean, identityEmail?: string | null): Response {
	const html = layout(
		{ title: 'Access denied', identityEmail },
		messagePage(
			reason === 'employee_only' ? 'Employees only' : 'Access validation failed',
			reason === 'employee_only'
				? 'This area requires a Cloudflare employee identity. The Worker re-checks this server-side, even behind Access.'
				: 'The Cloudflare Access token on this request could not be verified, so the Worker refused it (deny by default).',
			{ tone: 'bad' },
		),
	);
	return new Response(wantsJson ? JSON.stringify({ error: 'access_denied', reason }) : html, {
		status: 403,
		headers: { 'content-type': wantsJson ? 'application/json' : 'text/html; charset=utf-8', 'cf-plat-access-reason': reason },
	});
}

function bankStub(identityEmail?: string | null): Response {
	return new Response(
		layout(
			{ title: 'Bank', section: 'Bank', identityEmail },
			messagePage('Cloudflare Platform Demo · Bank', 'The synthetic banking vertical arrives in Phase 6. The outer Cloudflare Access boundary is already live and enforced on this hostname.', {
				cta: { href: 'https://store.md2labs.com', label: 'Visit the Store meanwhile' },
			}),
		),
		{ headers: { 'content-type': 'text/html; charset=utf-8' } },
	);
}

async function verifyTurnstile(secret: string, token: string, ip: string | null): Promise<boolean> {
	if (!secret || !token) {
		return false;
	}
	const body = new FormData();
	body.append('secret', secret);
	body.append('response', token);
	if (ip) {
		body.append('remoteip', ip);
	}
	const r = await fetch(TURNSTILE_VERIFY_URL, { method: 'POST', body });
	const v = (await r.json()) as { success: boolean };
	return v.success === true;
}

export default {
	fetch: (request: Request, env: Env, ctx: ExecutionContext): Promise<Response> =>
		(async () => {
			const started = Date.now();
			try {
				const result = await handle(request, env, ctx);
				// Subresources (images etc.) are summarised by one compact event inside handle(); no per-request response walk.
				if (isSubresource(fetchDest(request)) && result.status < 400) {
					return result;
				}
				makeEmitter(env, ctx)({
					hop: 'response',
					name: 'response.sent',
					// Store/portal pages carry no app CSP yet: for HTML the board shows client-side security monitoring (zone setting).
					detail: { path: new URL(request.url).pathname, status: result.status, ...cspDetail(result.headers) },
					ms: Date.now() - started,
					ray: request.headers.get('cf-ray') || undefined,
				});
				return result;
			} catch (ex) {
				// Structured error capture — stack goes to Workers Logs; page shown without sensitive detail.
				console.error(
					'cfplat-app unhandled exception',
					JSON.stringify({ path: new URL(request.url).pathname, error: String(ex), stack: ex instanceof Error ? ex.stack : undefined }),
				);
				return new Response(
					layout(
						{ title: 'Temporary error' },
						messagePage('Something went wrong', 'This request failed and has been logged to Workers Logs for investigation. No sensitive detail is shown here.', {
							ray: request.headers.get('cf-ray'),
							tone: 'bad',
						}),
					),
					{ status: 500, headers: { 'content-type': 'text/html; charset=utf-8' } },
				);
			}
		})(),
	queue: queueConsumer,
} satisfies ExportedHandler<Env>;

async function handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
	const url = new URL(request.url);
	const hostname = url.hostname;
	const wantsJson = url.pathname.startsWith('/api/') || url.pathname === '/health';

	// Browsers fetch this automatically; skip it so it doesn't clutter the journey board.
	if (url.pathname === '/favicon.ico') {
		return new Response(null, { status: 204 });
	}
	const emitAll = makeEmitter(env, ctx);
	const dest = fetchDest(request);
	const sub = isSubresource(dest) ? dest : '';
	// Subresources only emit blocked events plus the one compact event below (journey noise control).
	const emit = sub ? quietEmitter(emitAll, sub) : emitAll;
	const ray = request.headers.get('cf-ray') || undefined;
	// OBSERVED edge facts: request.cf is populated by the Cloudflare edge that terminated this request.
	const cf = (request.cf || {}) as { tlsVersion?: string; httpProtocol?: string; colo?: string; country?: string; botManagement?: { score?: number } };
	emit({ hop: 'tls', name: 'edge.tls.terminated', detail: { tls: cf.tlsVersion, http: cf.httpProtocol, colo: cf.colo, country: cf.country }, ray });
	emit({
		hop: 'edge-security',
		name: 'edge.rules.passed',
		detail: { basis: 'request reached the Worker', ...(typeof cf.botManagement?.score === 'number' ? { botScore: cf.botManagement.score } : {}) },
		ray,
	});
	const verifyStart = Date.now();
	const access = await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, (env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean));
	emit({ hop: 'access', name: access.ok ? 'access.jwt.verified' : 'access.jwt.rejected', detail: { result: access.ok ? 'ok' : access.reason }, ms: Date.now() - verifyStart, ray, blocked: !access.ok });
	if (!access.ok || !access.claims) {
		return unauthorized(access.reason || 'unknown', wantsJson);
	}
	emit({ hop: 'worker', name: 'request.received', detail: { method: request.method, path: url.pathname, host: hostname }, ray });
		const claims = access.claims;
		const isEmployee = (claims.email || '').endsWith('@cloudflare.com');

		if (hostname.startsWith('portal')) {
			return portalHandle(request, env, ctx, claims.email || '', isEmployee, emit, ray);
		}
		if (hostname.startsWith('bank')) {
			return bankStub(claims.email);
		}

		// Inner session (synthetic customer)
		const sessionToken = readSessionCookie(request);
		const customer = sessionToken ? await dbx.customerForSession(env.DB, sessionToken) : null;
		let cartCount = 0;
		if (customer) {
			const cartId = await dbx.getOpenCart(env.DB, customer.id);
			cartCount = (await dbx.cartItems(env.DB, cartId)).reduce((s, i) => s + Number(i.qty), 0);
		}

		// Every store page passes through the R2 resolver so product art is read from cfplat-assets inside this request's trace.
		const page = async (title: string, body: string, opts: Partial<import('./store/html').PageOpts> = {}, status = 200): Promise<Response> =>
			new Response(
				await resolveR2Art(
					layout({ title, user: customer ? { display_name: customer.display_name, email: customer.email } : null, cartCount, identityEmail: claims.email, ...opts }, body),
					env.MEDIA,
					emit,
					ray,
				),
				{ status, headers: { 'content-type': 'text/html; charset=utf-8' } },
			);

		const m = request.method;
		const p = url.pathname;

		if (m === 'GET' && p === '/health') {
			return json({ service: env.SERVICE_NAME, experience: 'retail', hostname, phase: '2-retail', access: 'verified', identity: claims.email, customer: customer ? customer.email : null });
		}

		/* ---------------- R2 media (direct object view) ---------------- */
		if (m === 'GET' && p.startsWith('/media/products/') && p.endsWith('.svg')) {
			const id = p.slice('/media/products/'.length, -4);
			if (!MEDIA_SPEC[id]) {
				return err('unknown media object', 404);
			}
			const t0 = Date.now();
			const obj = env.MEDIA ? await env.MEDIA.get(mediaKey(id)) : null;
			emitAll({
				hop: 'r2',
				name: obj ? 'r2.object.get' : 'r2.object.miss',
				detail: { bucket: 'cfplat-assets', key: mediaKey(id), ...(obj ? { bytes: obj.size } : { fallback: 'code' }), ...(sub ? { sub, path: p } : {}) },
				ms: Date.now() - t0,
				ray,
			});
			return new Response(obj ? obj.body : productSvg(id), {
				headers: {
					'content-type': 'image/svg+xml; charset=utf-8',
					'cache-control': 'private, max-age=300',
					'x-content-type-options': 'nosniff',
					'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
					'cf-plat-media-source': obj ? 'r2' : 'code-fallback',
					...(obj ? { etag: obj.httpEtag } : {}),
				},
			});
		}

		/* ---------------- catalog ---------------- */
		if (m === 'GET' && p === '/') {
			const products = await cachedCatalog(env, emit, ctx, ray);
			return page('Store', catalogPage(products as unknown as Record<string, unknown>[], { cat: url.searchParams.get('cat'), q: url.searchParams.get('q') }));
		}
		if (m === 'GET' && p.startsWith('/product/')) {
			const t0 = Date.now();
			const prod = await dbx.getProduct(env.DB, p.slice(9));
			if (!prod) {
				return page('Not found', messagePage('Product not found', 'That item is not in the synthetic catalogue.'), {}, 404);
			}
			emit({ hop: 'd1', name: 'd1.product.read', detail: { product: prod.id, stock: 'authoritative' }, ms: Date.now() - t0, ray });
			const all = (await cachedCatalog(env, emit, ctx, ray)) as unknown as Record<string, unknown>[];
			const related = [...all.filter((x) => x.id !== prod.id && x.category === prod.category), ...all.filter((x) => x.id !== prod.id && x.category !== prod.category)].slice(0, 4);
			const catLabel = ({ apparel: 'Apparel', kitchen: 'Drinkware', office: 'Office', swag: 'Swag' } as Record<string, string>)[String(prod.category)] || 'Shop';
			return page(prod.name, productPage(prod as unknown as Record<string, unknown>, prod.stock, related), {
				crumbs: [{ label: 'Shop', href: '/' }, { label: catLabel, href: `/?cat=${encodeURIComponent(String(prod.category))}` }, { label: prod.name }],
			});
		}

		/* ---------------- cart ---------------- */
		if (m === 'POST' && p === '/cart/add') {
			if (!customer) {
				return redirect('/login?next=cart');
			}
			const form = await request.formData();
			const productId = String(form.get('product_id') || '');
			const qty = Math.max(1, Math.min(10, Number(form.get('qty') || 1)));
			const prod = await dbx.getProduct(env.DB, productId);
			if (!prod) {
				return err('unknown product', 404);
			}
			const cartId = await dbx.getOpenCart(env.DB, customer.id);
			const t0 = Date.now();
			await dbx.addToCart(env.DB, cartId, productId, qty);
			emit({ hop: 'd1', name: 'd1.cart.write', detail: { product: productId, qty }, ms: Date.now() - t0, ray });
			await dbx.audit(env.DB, customer.id, 'cart.add', `${productId} x${qty}`);
			return redirect('/cart');
		}
		if (m === 'GET' && p === '/cart') {
			if (!customer) {
				return page('Cart', cartPage([], 0, env.TURNSTILE_SITEKEY || null, Boolean(env.CFPLAT_TURNSTILE_SECRET)));
			}
			const cartId = await dbx.getOpenCart(env.DB, customer.id);
			const items = await dbx.cartItems(env.DB, cartId);
			return page('Cart', cartPage(items, dbx.cartTotal(items as never), env.TURNSTILE_SITEKEY || null, Boolean(env.CFPLAT_TURNSTILE_SECRET)));
		}
		if (m === 'POST' && p === '/cart/update') {
			if (!customer) {
				return redirect('/login');
			}
			const form = await request.formData();
			const cartId = await dbx.getOpenCart(env.DB, customer.id);
			const qty = form.get('remove') ? 0 : Number(form.get('qty') || 0);
			const t0 = Date.now();
			await dbx.updateCartItem(env.DB, cartId, String(form.get('product_id') || ''), qty);
			emit({ hop: 'd1', name: 'd1.cart.update', detail: { qty }, ms: Date.now() - t0, ray });
			return redirect('/cart');
		}

		/* ---------------- checkout ---------------- */
		if (m === 'POST' && p === '/checkout') {
			if (!customer) {
				return redirect('/login?next=checkout');
			}
			const form = await request.formData();
			const note = String(form.get('note') || '').slice(0, 200);
			const cartId = await dbx.getOpenCart(env.DB, customer.id);
			const items = (await dbx.cartItems(env.DB, cartId)) as Array<{ product_id: string; name: string; qty: number; price_cents: number }>;
			const rerender = (msg: string, status: number): Promise<Response> =>
				page('Cart', cartPage(items as never, dbx.cartTotal(items), env.TURNSTILE_SITEKEY || null, Boolean(env.CFPLAT_TURNSTILE_SECRET), msg), {}, status);
			const verdict = validateSyntheticField(note);
			if (!verdict.ok) {
				// Never echo or log the sensitive value itself, only the category of the match.
				emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'note', reason: verdict.reason }, blocked: true, ray });
				return rerender(`The delivery note looked like sensitive data (${verdict.reason}). This store only accepts synthetic data.`, 422);
			}
			if (env.CFPLAT_TURNSTILE_SECRET) {
				const tsStart = Date.now();
				const ok = await verifyTurnstile(env.CFPLAT_TURNSTILE_SECRET, String(form.get('cf-turnstile-response') || ''), request.headers.get('CF-Connecting-IP'));
				emit({ hop: 'turnstile', name: ok ? 'turnstile.verified' : 'turnstile.blocked', detail: { siteverify: ok ? 'success' : 'failed' }, ms: Date.now() - tsStart, blocked: !ok, ray });
				if (!ok) {
					return rerender('Turnstile could not verify this checkout as human. Please complete the check and try again.', 403);
				}
			}
			if (!items.length) {
				return redirect('/cart');
			}
			const total = dbx.cartTotal(items);
			const t0 = Date.now();
			const order = await dbx.placeOrder(env.DB, customer.id, items, total);
			emit({ hop: 'd1', name: 'd1.order.write', detail: { order: order.orderNumber, total }, ms: Date.now() - t0, ray });
			await dbx.clearCart(env.DB, cartId);
			await env.ORDER_EVENTS.send({ type: 'order.placed', order_id: order.id, placed_at: new Date().toISOString() });
			emit({ hop: 'queue', name: 'queue.order.enqueued', detail: { order: order.orderNumber }, ray });
			await dbx.audit(env.DB, customer.id, 'order.placed', `${order.orderNumber} total ${total}`);
			return redirect(`/orders?placed=${encodeURIComponent(order.orderNumber)}`);
		}

		/* ---------------- orders ---------------- */
		if (m === 'GET' && p === '/orders') {
			if (!customer) {
				return redirect('/login?next=orders');
			}
			const rows = await dbx.listCustomerOrders(env.DB, customer.id);
			const placed = url.searchParams.get('placed');
			const banner = placed ? `<div class="notice">✅&nbsp;Order <b>${e(placed)}</b> placed. Fulfilment was handed to Queues → Workflows.</div>` : '';
			return page('Orders', banner + ordersPage(rows), { crumbs: [{ label: 'Catalog', href: '/' }, { label: 'Orders' }] });
		}

		/* ---------------- inner auth (synthetic customers) ---------------- */
		if (m === 'GET' && p === '/register') {
			const first = ['Riley', 'Alex', 'Jordan', 'Sam', 'Morgan', 'Casey'];
			const last = ['Chen', 'Rivera', 'Kim', 'Okafor', 'Novak', 'Silva'];
			const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
			const synth = {
				name: `${pick(first)} ${pick(last)} (synthetic)`,
				email: `demo${Math.floor(Math.random() * 100000)}@example-synth.test`,
				password: `synth-${newToken().slice(0, 10)}`,
			};
			return page('Register', authPage('register', synth));
		}
		if (m === 'POST' && p === '/register') {
			const form = await request.formData();
			const name = String(form.get('display_name') || '').slice(0, 60);
			const email = String(form.get('email') || '').slice(0, 120).toLowerCase();
			const password = String(form.get('password') || '');
			const vName = validateSyntheticField(name);
			const vEmail = validateSyntheticField(email);
			if (!vName.ok || !vEmail.ok) {
				const reason = (!vName.ok ? vName : vEmail).reason;
				emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'register', reason }, blocked: true, ray });
				return page('Register', authPage('register', undefined, `Blocked: that looked like sensitive data (${reason}). Please use the synthetic identity generator.`), {}, 422);
			}
			if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) {
				return page('Register', authPage('register', undefined, 'Invalid synthetic identity format, or the password is shorter than 8 characters.'), {}, 400);
			}
			if (await dbx.findCustomerByEmail(env.DB, email)) {
				return page('Register', authPage('register', undefined, 'A synthetic account with that email already exists. Try signing in.'), {}, 409);
			}
			const salt = newSalt();
			const hash = await hashPassword(password, salt);
			const created = await dbx.createCustomer(env.DB, email, hash, salt, name);
			const token = newToken();
			await dbx.createSession(env.DB, token, created.id);
			await dbx.audit(env.DB, created.id, 'customer.registered', 'synthetic identity');
			return redirect(await dbx.authCodeFor(env.DB, token));
		}
		if (m === 'GET' && p === '/login') {
			return page('Sign in', authPage('login'));
		}
		if (m === 'POST' && p === '/login') {
			const form = await request.formData();
			const email = String(form.get('email') || '').toLowerCase();
			const password = String(form.get('password') || '');
			const row = await dbx.findCustomerByEmail(env.DB, email);
			if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
				return page('Sign in', authPage('login', undefined, 'Invalid email or password.'), {}, 401);
			}
			const token = newToken();
			await dbx.createSession(env.DB, token, row.id);
			return redirect(await dbx.authCodeFor(env.DB, token));
		}
		/* one-time code continuation — survives zone-challenge interception of the POST response */
		if (m === 'GET' && p === '/auth/continue') {
			const code = url.searchParams.get('code') || '';
			const token = await dbx.consumeAuthCode(env.DB, code);
			if (!token) {
				return page('Sign in', authPage('login', undefined, 'That sign-in link expired or was already used. Please sign in again.'), {}, 400);
			}
			return redirect('/', sessionCookie(token));
		}
		if (m === 'GET' && p === '/logout') {
			if (sessionToken) {
				await dbx.dropSession(env.DB, sessionToken);
			}
			return redirect('/', clearCookie());
		}

		/* ---------------- assistants (AI Gateway dynamic route AI_GW_Demo) ---------------- */
		// The persona assistant moved to the employee portal (Phase 3.6). Old links redirect; old API returns 410.
		if (p === '/assistant') {
			return new Response(null, { status: 302, headers: { location: `${PORTAL_ORIGIN}/ai${url.search}` } });
		}
		if (p.startsWith('/api/assistant')) {
			return json({ error: 'moved', to: `${PORTAL_ORIGIN}/ai` }, 410);
		}
		// Storefront Shopping Assistant: any Access-verified visitor, no store login needed. Free route branch.
		if (m === 'POST' && p === '/api/shop-assistant') {
			return shopAssistantTurn(request, env, ctx, claims.email || '', emit, ray);
		}
		// Footer verify: summary of one gateway log for a Shopping Assistant reply (metadata.app must be Store; no prompt text).
		if (m === 'GET' && p.startsWith('/api/aig/log/')) {
			return (await aigLogResponse(env.AI as never, p, ['Store'])) as Response;
		}

		/* ---------------- employee admin (outer boundary already enforced) ---------------- */
		if (p === '/admin' || p === '/admin/inventory') {
			if (!isEmployee) {
				emit({ hop: 'access', name: 'admin.employee_only.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
				return unauthorized('employee_only', false, claims.email);
			}
			if (m === 'GET') {
				// Admin reads D1 directly: employees must see authoritative stock, never a cached copy.
				const t0 = Date.now();
				const rows = await dbx.listCatalog(env.DB);
				emit({ hop: 'd1', name: 'd1.catalog.read', detail: { rows: rows.length, reason: 'admin (authoritative)' }, ms: Date.now() - t0, ray });
				return page('Admin', adminPage(rows as unknown as Record<string, unknown>[], await dbx.recentAudit(env.DB), claims.email || ''));
			}
			if (m === 'POST' && p === '/admin/inventory') {
				const form = await request.formData();
				const productId = String(form.get('product_id') || '');
				const stock = Math.max(0, Math.min(9999, Number(form.get('stock') || 0)));
				await dbx.adminSetStock(env.DB, productId, stock);
				await invalidateCatalog(env, emit, 'admin stock update', ray);
				await dbx.audit(env.DB, claims.email || 'employee', 'inventory.update', `${productId} -> ${stock}`);
				return redirect('/admin');
			}
		}

	return new Response(layout({ title: 'Not found', identityEmail: claims.email }, messagePage('Page not found', 'That page is not part of the demo.')), {
		status: 404,
		headers: { 'content-type': 'text/html; charset=utf-8' },
	});
}

const PORTAL_ORIGIN = 'https://portal.md2labs.com';

/** Stable, non-reversible key for an employee (raw emails are never stored with AI calls). */
async function identityKey(prefix: 'emp' | 'shop', email: string): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
	return `${prefix}:${[...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)}`;
}

/* ================================================================== portal.md2labs.com (employee portal) */
async function portalHandle(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
	email: string,
	isEmployee: boolean,
	emit: ReturnType<typeof makeEmitter>,
	ray: string | undefined,
): Promise<Response> {
	const url = new URL(request.url);
	const p = url.pathname;
	const m = request.method;
	const wantsJson = p.startsWith('/api/');
	if (m === 'GET' && p === '/health') {
		return json({ service: env.SERVICE_NAME, experience: 'portal', access: 'verified', employee: isEmployee });
	}
	// Defence in depth: the portal is employee-only even though Access already gates the hostname.
	if (!isEmployee) {
		emit({ hop: 'access', name: 'portal.employee_only.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
		return unauthorized('employee_only', wantsJson, email);
	}
	const html = (title: string, body: string, crumbs?: Array<{ label: string; href?: string }>): Response =>
		new Response(layout({ title, section: 'Portal', identityEmail: email, crumbs }, body), { headers: { 'content-type': 'text/html; charset=utf-8' } });
	const who = await identityKey('emp', email);
	const dailyCap = Number(env.AI_DAILY_PAID_CAP_USD || '3');

	if (m === 'GET' && p === '/') {
		return html('Employee portal', portalHome(email));
	}
	/* Demo Blog + Reference (employee-only like the rest of the portal; static, server-rendered, escaped) */
	const page = (title: string, section: 'Demo Blog' | 'Reference', body: string, crumbs: Array<{ label: string; href?: string }>): Response =>
		new Response(layout({ title, section, identityEmail: email, crumbs }, body), { headers: { 'content-type': 'text/html; charset=utf-8' } });
	if (m === 'GET' && (p === '/blog' || p === '/blog/')) {
		return page('Demo Blog', 'Demo Blog', blogIndexPage(), [{ label: 'Portal', href: '/' }, { label: 'Demo Blog' }]);
	}
	if (m === 'GET' && p.startsWith('/blog/')) {
		const post = postBySlug(p.slice('/blog/'.length).replace(/\/$/, ''));
		if (post) {
			return page(post.title, 'Demo Blog', blogPostPage(post), [{ label: 'Portal', href: '/' }, { label: 'Demo Blog', href: '/blog' }, { label: post.date }]);
		}
	}
	if (m === 'GET' && (p === '/reference' || p === '/reference/')) {
		return page('Reference', 'Reference', referencePage(), [{ label: 'Portal', href: '/' }, { label: 'Reference' }]);
	}
	if (m === 'GET' && (p === '/ai' || p === '/ai/')) {
		const persona = aig.isPersona(url.searchParams.get('persona')) ? (url.searchParams.get('persona') as aig.PersonaId) : 'alex';
		const [history, spend] = await Promise.all([dbx.assistantHistory(env.DB, who, persona), dbx.aiSpend(env.DB, who)]);
		return html('Internal AI assistant', internalAiPage({ persona, history, spend: spend.persona, paid24h: spend.paid24h, dailyCap }), [
			{ label: 'Portal', href: '/' },
			{ label: 'Internal AI assistant' },
		]);
	}
	if (m === 'POST' && p === '/api/ai/reset') {
		const body = (await request.json().catch(() => ({}))) as { persona?: string };
		await dbx.resetAssistant(env.DB, who, aig.isPersona(body.persona) ? body.persona : null);
		return json({ ok: true, spend: (await dbx.aiSpend(env.DB, who)).persona });
	}
	if (m === 'GET' && p.startsWith('/api/ai/call/')) {
		const row = await dbx.getAiCall(env.DB, who, Number(p.slice('/api/ai/call/'.length)));
		return row ? json(row) : json({ error: 'not_found' }, 404);
	}
	if (m === 'POST' && p === '/api/ai') {
		return internalAiTurn(request, env, ctx, who, emit, ray, dailyCap);
	}
	// Footer verify: summary of one gateway log for an Internal AI Assistant reply (metadata.app must be Portal; no prompt text).
	if (m === 'GET' && p.startsWith('/api/aig/log/')) {
		return (await aigLogResponse(env.AI as never, p, ['Portal'])) as Response;
	}
	return new Response(layout({ title: 'Not found', section: 'Portal', identityEmail: email }, messagePage('Page not found', 'That page is not part of the portal.', { cta: { href: '/', label: 'Back to the portal' } })), {
		status: 404,
		headers: { 'content-type': 'text/html; charset=utf-8' },
	});
}

/** After the reply: read the authoritative gateway log, update D1, emit an annotation event. Never blocks the response. */
function verifyGatewayLogLater(env: Env, ctx: ExecutionContext, callId: number, res: aig.RouteResult, emit: ReturnType<typeof makeEmitter>, ray: string | undefined): void {
	if (!res.logId) {
		return;
	}
	ctx.waitUntil(
		(async () => {
			const log = await aig.fetchGatewayLog(env.AI as never, res.logId as string);
			if (!log) {
				emit({ hop: 'ai-gateway', name: 'ai.gateway.log.unavailable', detail: { logId: res.logId }, ray });
				return;
			}
			const cost = log.cached ? 0 : log.cost ?? aig.estimateCost(log.model || res.model, log.tokensIn, log.tokensOut, log.neurons ?? res.neurons);
			await dbx.applyGatewayLog(env.DB, callId, {
				provider: log.provider || res.provider, model: log.model || res.model, step: log.step, cached: log.cached,
				tokensIn: log.tokensIn || res.tokensIn, tokensOut: log.tokensOut || res.tokensOut, cost,
				costSource: log.cached ? 'cache-hit' : log.cost != null ? 'gateway-log' : 'estimate (log had no cost)',
			});
			emit({
				hop: 'ai-gateway',
				name: 'ai.gateway.log',
				detail: { provider: log.provider, model: log.model, cached: log.cached, step: log.step, cost: Number(cost.toFixed(6)), status: log.status, key: res.cacheKey, turns: res.priorTurns, path: res.path, ...gatewayChecks(log) },
				ms: log.durationMs,
				ray,
			});
		})().catch(() => {}),
	);
}

/**
 * Internal AI assistant turn (portal) through AI Gateway → dynamic route AI_GW_Demo.
 * Guards run BEFORE inference: app-level PII guard, per-persona session budget, 24 h paid safety cap.
 */
async function internalAiTurn(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
	who: string,
	emit: ReturnType<typeof makeEmitter>,
	ray: string | undefined,
	dailyCap: number,
): Promise<Response> {
	const body = (await request.json().catch(() => ({}))) as { message?: string; persona?: string; requestedModel?: string };
	const question = String(body.message || '').slice(0, 800).trim();
	if (!question) {
		return json({ error: 'empty' }, 400);
	}
	if (!aig.isPersona(body.persona)) {
		return json({ error: 'unknown_persona' }, 400);
	}
	const persona = aig.PERSONAS[body.persona];
	const requestedModel = aig.REQUESTED_MODELS.some((x) => x.value === body.requestedModel) ? String(body.requestedModel) : 'auto';

	const v = validateSyntheticField(question);
	if (!v.ok) {
		emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'internal-ai', reason: v.reason }, blocked: true, ray });
		return json({ error: 'rejected_synthetic_policy', reason: v.reason }, 422);
	}
	const spend = await dbx.aiSpend(env.DB, who);
	if (persona.paid && spend.persona[persona.id] >= persona.limitUsd) {
		emit({ hop: 'worker', name: 'app.budget.blocked', detail: { persona: persona.id, limit: persona.limitUsd, scope: 'session' }, blocked: true, ray });
		return json({ error: 'budget_exceeded', scope: 'session', persona: persona.id, limitUsd: persona.limitUsd, spentUsd: spend.persona[persona.id] }, 402);
	}
	if (persona.paid && spend.paid24h >= dailyCap) {
		emit({ hop: 'worker', name: 'app.budget.blocked', detail: { persona: persona.id, cap: dailyCap, scope: '24h-all-users' }, blocked: true, ray });
		return json({ error: 'budget_exceeded', scope: 'daily', persona: persona.id, limitUsd: dailyCap, spentUsd: spend.paid24h }, 402);
	}

	const history = (await dbx.assistantHistory(env.DB, who, persona.id, 8)) as Array<{ role: string; content: string }>;
	const branch = aig.branchFor(persona.id);
	const metadata = aig.routeMetadata(aig.portalIdentity(persona));
	emit({
		hop: 'ai-gateway',
		name: 'ai.gateway.routing',
		detail: { gateway: aig.GATEWAY_ID, route: `dynamic/${aig.ROUTE_NAME}`, user: persona.id, tier: persona.tier, requestedModel, firstChoice: branch.steps[0].provider, appDlp: 'pass' },
		ray,
	});
	const res = await aig.runRoute(env.AI as never, metadata, aig.buildInternalMessages(persona, question, history), { screen: question });

	if (!res.ok) {
		const kind = res.error?.kind || 'error';
		emit({ hop: 'ai-gateway', name: `ai.gateway.${kind === 'error' ? 'error' : kind + '.blocked'}`, detail: { route: aig.ROUTE_NAME, kind, stage: res.screen?.verdict === 'blocked' ? 'prompt screen' : 'route' }, ms: res.latencyMs, blocked: true, ray });
		// Log the failure class only — never the prompt.
		console.warn('internal ai route failure', JSON.stringify({ kind, persona: persona.id, logId: res.logId, ray }));
		await dbx.insertAiCall(env.DB, who, {
			persona: persona.id, requested_model: requestedModel, provider: null, model: null, step: null, cached: 0, tokens_in: 0, tokens_out: 0,
			cost_usd: 0, cost_source: 'none', log_id: res.logId, latency_ms: res.latencyMs, status: kind, ray: ray || null,
		});
		return json({ error: 'gateway_' + kind, kind, message: kind === 'error' ? 'The AI Gateway route returned an error.' : kind === 'budget' ? aig.gatewayErrorText(kind) : res.error?.message, logId: res.logId, metadata: res.metadata, latencyMs: res.latencyMs }, aig.gatewayErrorStatus(kind));
	}

	emit({ hop: 'ai-provider', name: 'ai.provider.response', detail: { provider: res.provider, model: res.model, basis: res.providerBasis, tokens: `${res.tokensIn}/${res.tokensOut}`, path: res.path, cache: res.cacheHeader }, ms: res.latencyMs, ray });
	const estCost = res.costUsd;
	const callId = await dbx.insertAiCall(env.DB, who, {
		persona: persona.id, requested_model: requestedModel, provider: res.provider, model: res.model, step: null, cached: 0,
		tokens_in: res.tokensIn, tokens_out: res.tokensOut, cost_usd: estCost, cost_source: 'estimate', log_id: res.logId, latency_ms: res.latencyMs, status: 'ok', ray: ray || null,
	});
	await dbx.saveAssistantMessage(env.DB, who, persona.id, 'user', question);
	await dbx.saveAssistantMessage(env.DB, who, persona.id, 'assistant', res.text, callId);
	verifyGatewayLogLater(env, ctx, callId, res, emit, ray);

	return json({
		reply: res.text,
		meta: {
			callId, persona: persona.id, tier: persona.tier, requestedModel, model: res.model, provider: res.provider, providerBasis: res.providerBasis,
			tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: estCost, costSource: 'estimate', logId: res.logId, latencyMs: res.latencyMs,
			ray: ray || null, metadata: res.metadata, route: aig.ROUTE_NAME, gateway: aig.GATEWAY_ID, cacheKey: res.cacheKey, priorTurns: res.priorTurns,
			path: res.path, cacheHeader: res.cacheHeader, cached: res.cacheHeader === 'HIT', step: res.step, neurons: res.neurons,
			aig: routeFooter(res),
		},
		spend: { persona: persona.id, sessionUsd: spend.persona[persona.id] + estCost, limitUsd: persona.limitUsd },
	});
}

/**
 * Storefront Shopping Assistant turn. metadata.user = "shopper" → AI_GW_Demo else branch (Workers AI, $0).
 * History lives in the browser; every turn (current + history) passes the PII guard before inference.
 * Per-identity throttle protects the gateway's shared 50 req / 60 s limit.
 */
async function shopAssistantTurn(request: Request, env: Env, ctx: ExecutionContext, email: string, emit: ReturnType<typeof makeEmitter>, ray: string | undefined): Promise<Response> {
	const body = (await request.json().catch(() => ({}))) as { message?: string; history?: Array<{ role?: string; content?: string }> };
	const question = String(body.message || '').slice(0, 500).trim();
	if (!question) {
		return json({ error: 'empty' }, 400);
	}
	const history = (Array.isArray(body.history) ? body.history : [])
		.slice(-aig.SHOP_MAX_TURNS)
		.filter((h) => (h?.role === 'user' || h?.role === 'assistant') && typeof h.content === 'string')
		.map((h) => ({ role: String(h.role), content: String(h.content).slice(0, 600) }));
	for (const turn of [question, ...history.filter((h) => h.role === 'user').map((h) => h.content)]) {
		const v = validateSyntheticField(turn);
		if (!v.ok) {
			emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'shop-assistant', reason: v.reason }, blocked: true, ray });
			return json({ error: 'rejected_synthetic_policy', reason: v.reason }, 422);
		}
	}
	const who = await identityKey('shop', email);
	if ((await dbx.recentCallCount(env.DB, who, 60)) >= aig.SHOP_RATE_PER_MIN) {
		emit({ hop: 'worker', name: 'app.ratelimit.blocked', detail: { scope: 'shop-assistant', limit: `${aig.SHOP_RATE_PER_MIN}/min` }, blocked: true, ray });
		return json({ error: 'slow_down', limit: aig.SHOP_RATE_PER_MIN }, 429);
	}
	const catalog = await cachedCatalog(env, emit, ctx, ray);
	const metadata = aig.routeMetadata(aig.SHOPPER);
	emit({
		hop: 'ai-gateway',
		name: 'ai.gateway.routing',
		detail: { gateway: aig.GATEWAY_ID, route: `dynamic/${aig.ROUTE_NAME}`, user: aig.SHOPPER.user, tier: aig.SHOPPER.tier, firstChoice: 'workers-ai', appDlp: 'pass' },
		ray,
	});
	const res = await aig.runRoute(env.AI as never, metadata, aig.buildShopperMessages(question, catalog, history), { screen: question });
	if (!res.ok) {
		const kind = res.error?.kind || 'error';
		emit({ hop: 'ai-gateway', name: `ai.gateway.${kind === 'error' ? 'error' : kind + '.blocked'}`, detail: { route: aig.ROUTE_NAME, kind, user: 'shopper', stage: res.screen?.verdict === 'blocked' ? 'prompt screen' : 'route' }, ms: res.latencyMs, blocked: true, ray });
		console.warn('shop assistant route failure', JSON.stringify({ kind, logId: res.logId, ray }));
		await dbx.insertAiCall(env.DB, who, {
			persona: 'shopper', requested_model: 'auto', provider: null, model: null, step: null, cached: 0, tokens_in: 0, tokens_out: 0,
			cost_usd: 0, cost_source: 'none', log_id: res.logId, latency_ms: res.latencyMs, status: kind, ray: ray || null,
		});
		return json({ error: 'gateway_' + kind, kind, message: aig.gatewayErrorText(kind) }, aig.gatewayErrorStatus(kind));
	}
	emit({ hop: 'ai-provider', name: 'ai.provider.response', detail: { provider: res.provider, model: res.model, basis: res.providerBasis, tokens: `${res.tokensIn}/${res.tokensOut}`, path: res.path, cache: res.cacheHeader }, ms: res.latencyMs, ray });
	const estCost = res.costUsd;
	const callId = await dbx.insertAiCall(env.DB, who, {
		persona: 'shopper', requested_model: 'auto', provider: res.provider, model: res.model, step: null, cached: 0,
		tokens_in: res.tokensIn, tokens_out: res.tokensOut, cost_usd: estCost, cost_source: 'estimate', log_id: res.logId, latency_ms: res.latencyMs, status: 'ok', ray: ray || null,
	});
	verifyGatewayLogLater(env, ctx, callId, res, emit, ray);
	const picked = aig.extractProducts(res.text, catalog);
	const byId = new Map(catalog.map((p) => [p.id, p]));
	return json({
		reply: picked.text,
		products: picked.ids.map((id) => byId.get(id)).filter(Boolean).map((p) => ({ id: p!.id, name: p!.name, price_cents: p!.price_cents, stock: p!.stock })),
		meta: { model: res.model, provider: res.provider, latencyMs: res.latencyMs, logId: res.logId, route: aig.ROUTE_NAME, gateway: aig.GATEWAY_ID, user: aig.SHOPPER.user, costUsd: estCost, ray: ray || null, cacheKey: res.cacheKey, priorTurns: res.priorTurns, path: res.path, cacheHeader: res.cacheHeader, aig: routeFooter(res) },
	});
}

/** Queue consumer: kick the fulfillment workflow per order event. */
async function queueConsumer(batch: MessageBatch<unknown>, env: Env): Promise<void> {
	const emit = makeEmitter(env, null);
	for (const msg of batch.messages) {
		try {
			const body = msg.body as { type?: string; order_id?: string };
			if (body?.type === 'order.placed' && body.order_id) {
				emit({ hop: 'queue', name: 'queue.message.consumed', detail: { order_id: body.order_id }, ray: `wf-${body.order_id}` });
				emit({ hop: 'workflow', name: 'workflow.created', detail: { order_id: body.order_id, step: 'instance created' }, ray: `wf-${body.order_id}` });
				await env.FULFILLMENT.create({ id: `order-${body.order_id}`, params: { order_id: body.order_id } satisfies OrderParams });
			}
			msg.ack();
		} catch {
			msg.retry();
		}
	}
}
