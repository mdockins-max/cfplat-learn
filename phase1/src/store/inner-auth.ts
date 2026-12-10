/** Inner identity layer — synthetic customer accounts, fully separate from corporate Access. */
import { randomBytes, pbkdf2 } from 'node:crypto';

export const PBKDF2_ITERATIONS = 100_000;

export function hashPassword(password: string, saltHex: string): Promise<string> {
	return new Promise((resolve, reject) => {
		pbkdf2(password, Buffer.from(saltHex, 'hex'), PBKDF2_ITERATIONS, 32, 'sha256', (err, key) =>
			err ? reject(err) : resolve(key.toString('hex')),
		);
	});
}

export function newSalt(): string {
	return randomBytes(16).toString('hex');
}

export function newToken(): string {
	return randomBytes(32).toString('hex');
}

export function newId(prefix: string): string {
	return `${prefix}_${randomBytes(8).toString('hex')}`;
}

const COOKIE_MAX_AGE = 7 * 24 * 3600;

export function sessionCookie(token: string): string {
	return `cfplat_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
}

export function clearCookie(): string {
	return `cfplat_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function readSessionCookie(request: Request): string | null {
	const cookie = request.headers.get('Cookie') || '';
	const m = cookie.match(/(?:^|;\s*)cfplat_session=([^;]+)/);
	return m ? m[1] : null;
}

export interface CustomerRow {
	id: string;
	email: string;
	display_name: string;
}

export async function verifyPassword(password: string, saltHex: string, expectedHash: string): Promise<boolean> {
	const actual = await hashPassword(password, saltHex);
	return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expectedHash, 'hex'));
}

function timingSafeEqual(a: Buffer, b: Buffer): boolean {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}
