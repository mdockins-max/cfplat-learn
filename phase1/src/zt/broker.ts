/**
 * Phase 4C credential broker (pure core). cfplat-ztc's container outbound handler asks cfplat-zt to make the m2m call,
 * so the cfplat-m2m Client ID / Secret exist in exactly one place: cfplat-zt's Worker secrets. The container and
 * cfplat-ztc never hold them. Only GET /m2m/whoami and /m2m/inventory are possible.
 */
export const BROKER_PATHS = ['/whoami', '/inventory'] as const;
export type BrokerPath = (typeof BROKER_PATHS)[number];

export interface BrokerEnv {
	M2M_URL: string;
	CFPLAT_M2M_CLIENT_ID?: string;
	CFPLAT_M2M_CLIENT_SECRET?: string;
}

export async function brokerCall(env: BrokerEnv, path: string, doFetch: typeof fetch = fetch): Promise<{ status: number; body: string }> {
	if (!(BROKER_PATHS as readonly string[]).includes(path)) {
		return { status: 404, body: JSON.stringify({ error: 'path_not_allowed' }) };
	}
	if (!env.CFPLAT_M2M_CLIENT_ID || !env.CFPLAT_M2M_CLIENT_SECRET) {
		return { status: 503, body: JSON.stringify({ error: 'token_not_configured' }) };
	}
	const url = new URL(env.M2M_URL).origin + '/m2m' + path;
	const r = await doFetch(url, {
		method: 'GET',
		redirect: 'manual',
		headers: {
			accept: 'application/json',
			'user-agent': 'cfplat-zt-broker (for cfplat-ztc CLI container)',
			// Lets cfplat-api label its journey events as a Worker subrequest (fixed value, no data).
			'cfplat-journey-via': 'cfplat-zt-broker',
			'CF-Access-Client-Id': env.CFPLAT_M2M_CLIENT_ID,
			'CF-Access-Client-Secret': env.CFPLAT_M2M_CLIENT_SECRET,
		},
	});
	const body = (await r.text()).slice(0, 4096);
	return { status: r.status, body };
}
