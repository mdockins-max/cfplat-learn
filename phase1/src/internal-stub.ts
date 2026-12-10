/**
 * Internal workers (cfplat-portal / cfplat-studio / cfplat-zt / cfplat-api) —
 * styled Phase-N placeholder with the shared design system. Access JWT validated.
 */
import { extractAccessJwt, verifyAccessJwt } from './access';
import { layout, e } from './store/html';

interface StubEnv {
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	SERVICE_NAME: string;
	EXPERIENCE: string;
}

const PHASE_NOTE: Record<string, { phase: string; note: string }> = {
	portal: { phase: 'Phase 2.5', note: 'The employee portal (app launcher) lands with the internal tools build.' },
	studio: { phase: 'Phase 5', note: 'The AI Developer Studio — model playground, RAG, agents — lands in Phase 5.' },
	zt: { phase: 'Phase 4', note: 'The Zero Trust Lab — live JWT claims, Gateway/DLP demos, device posture — lands in Phase 4.' },
	api: { phase: 'Phase 2+', note: 'The storefront APIs already run through the store worker; this host becomes the dedicated API surface as Phase 4+ services arrive.' },
};

export default {
	async fetch(request: Request, env: StubEnv): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === '/health') {
			const ok = (await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, env.ACCESS_AUD.split(',').map((a) => a.trim()).filter(Boolean))).ok;
			return new Response(JSON.stringify({ service: env.SERVICE_NAME, access: ok ? 'verified' : 'rejected' }), { headers: { 'content-type': 'application/json' } });
		}
		const access = await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, (env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean));
		if (!access.ok) {
			return new Response(`<h1>403 — Access validation failed</h1><p>${e(access.reason || 'unknown')}</p>`, { status: 403, headers: { 'content-type': 'text/html; charset=utf-8' } });
		}
		const info = PHASE_NOTE[env.EXPERIENCE] || { phase: 'upcoming', note: 'Coming in a later phase.' };
		const section = (env.EXPERIENCE || '').charAt(0).toUpperCase() + (env.EXPERIENCE || '').slice(1);
		return new Response(
			layout(
				{ title: section, section: (section as 'Portal') || 'Portal' },
				`<h1 class="hero" style="font-size:28px">${e(section)}</h1>
				<div class="card" style="padding:38px;margin-top:14px;max-width:640px">
				<span class="badge">${e(info.phase)}</span>
				<p style="margin-top:14px;font-size:15px">${e(info.note)}</p>
				<p class="kv" style="margin-top:10px">Signed in via corporate Access as <b>${e(access.claims?.email || '')}</b> — outer boundary enforced, per-app AUD validated server-side.</p>
				<p style="margin-top:16px"><a class="btn" href="https://store.md2labs.com">Visit the store</a></p></div>`,
			),
			{ headers: { 'content-type': 'text/html; charset=utf-8' } },
		);
	},
} satisfies ExportedHandler<StubEnv>;
