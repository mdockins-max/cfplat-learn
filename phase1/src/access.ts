/**
 * Cloudflare Access JWT validation — server-side enforcement (Phase 1).
 *
 * Verifies Cf-Access-Jwt-Assertion / CF_Authorization JWTs minted by
 * `your-team.cloudflareaccess.com`:
 *   1. RS256 signature against the org's public JWKS (cached per isolate)
 *   2. iss === team domain
 *   3. exp not expired (30s leeway)
 *   4. aud === this app's AUD tag (prevents cross-app token replay)
 */
export interface AccessClaims {
	iss: string;
	sub: string;
	aud: string | string[];
	exp: number;
	iat: number;
	email: string;
	common_name?: string;
}

export interface AccessVerifyResult {
	ok: boolean;
	reason?: string;
	claims?: AccessClaims;
}

const CERTS_URL = (team: string): string => `https://${team}/cdn-cgi/access/certs`;

interface JwksShape {
	keys: JsonWebKey[];
}

let cachedJwks: { keys: JsonWebKey[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 5 * 60 * 1000;

function b64urlDecode(input: string): Uint8Array {
	const pad = 4 - (input.length % 4 || 4);
	const normalized = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad % 4);
	const binary = atob(normalized);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function decodeSegment<T>(segment: string): T {
	return JSON.parse(new TextDecoder().decode(b64urlDecode(segment))) as T;
}

async function getJwks(team: string): Promise<JsonWebKey[]> {
	const now = Date.now();
	if (cachedJwks && now - cachedJwks.fetchedAt < JWKS_TTL_MS) {
		return cachedJwks.keys;
	}
	const res = await fetch(CERTS_URL(team), { cf: { cacheTtl: 300, cacheEverything: true } } as RequestInit);
	if (!res.ok) {
		throw new Error(`jwks_fetch_failed_${res.status}`);
	}
	const jwks = (await res.json()) as JwksShape;
	cachedJwks = { keys: jwks.keys, fetchedAt: now };
	return jwks.keys;
}

function audMatches(claim: string | string[], expected: string | string[]): boolean {
	const expectedList = Array.isArray(expected) ? expected : [expected];
	const claimList = Array.isArray(claim) ? claim : [claim];
	return expectedList.some((e) => claimList.includes(e));
}

export async function verifyAccessJwt(jwt: string, teamDomain: string, expectedAud: string | string[]): Promise<AccessVerifyResult> {
	if (!jwt || typeof jwt !== 'string') {
		return { ok: false, reason: 'missing_token' };
	}
	const parts = jwt.split('.');
	if (parts.length !== 3) {
		return { ok: false, reason: 'malformed_token' };
	}
	let header: { alg: string; kid: string };
	let payload: AccessClaims;
	try {
		header = decodeSegment(parts[0]);
		payload = decodeSegment(parts[1]);
	} catch {
		return { ok: false, reason: 'undecodable_token' };
	}
	if (header.alg !== 'RS256') {
		return { ok: false, reason: 'unsupported_alg' };
	}
	const now = Math.floor(Date.now() / 1000);
	if (payload.exp && payload.exp + 30 < now) {
		return { ok: false, reason: 'token_expired' };
	}
	if (payload.iss !== `https://${teamDomain}`) {
		return { ok: false, reason: 'issuer_mismatch' };
	}
	if (expectedAud && !audMatches(payload.aud, expectedAud)) {
		return { ok: false, reason: 'aud_mismatch' };
	}
	try {
		const keys = await getJwks(teamDomain);
		const candidates = header.kid ? keys.filter((k) => (k as { kid?: string }).kid === header.kid) : keys;
		if (candidates.length === 0) {
			return { ok: false, reason: 'unknown_kid' };
		}
		const signedInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
		const signature = b64urlDecode(parts[2]) as unknown as BufferSource;
		for (const key of candidates) {
			const cryptoKey = await crypto.subtle.importKey(
				'jwk',
				key,
				{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
				false,
				['verify'],
			);
			const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature, signedInput);
			if (valid) {
				return { ok: true, claims: payload };
			}
		}
		return { ok: false, reason: 'signature_invalid' };
	} catch (e) {
		return { ok: false, reason: `verify_error_${String(e).slice(0, 60)}` };
	}
}

/** Extracts the Access JWT from request headers/cookies (Access → origin contract). */
export function extractAccessJwt(request: Request): string | null {
	const headerJwt = request.headers.get('Cf-Access-Jwt-Assertion');
	if (headerJwt) {
		return headerJwt;
	}
	const cookie = request.headers.get('Cookie') || '';
	const match = cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
	return match ? decodeURIComponent(match[1]) : null;
}
