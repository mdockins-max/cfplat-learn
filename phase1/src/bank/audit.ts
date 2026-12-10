/**
 * Tamper-evident audit trail for cfplat-bank.
 *
 * Completeness: every state change writes its audit row in the SAME D1 batch (one transaction) as the change, keyed
 * by a unique event_key, so a change cannot commit without its audit row and a replayed Workflow step cannot write
 * a duplicate (INSERT OR IGNORE on event_key).
 *
 * Integrity: rows are sealed afterwards into a SHA-256 hash chain (hash = SHA-256(prev_hash | canonical row)). Sealing
 * is deterministic, so concurrent sealers write identical values. verifyChain() recomputes the chain from genesis and
 * reports the first row whose stored hash no longer matches (an edit, a deletion or a re-ordering).
 */

export const GENESIS = 'cfplat-bank-genesis';

export interface AuditRow {
	id: number;
	ts: string;
	actor: string;
	action: string;
	subject: string;
	detail: string;
	event_key: string;
	prev_hash: string | null;
	hash: string | null;
}

export const canonical = (r: Pick<AuditRow, 'id' | 'ts' | 'actor' | 'action' | 'subject' | 'detail' | 'event_key'>): string =>
	[r.id, r.ts, r.actor, r.action, r.subject, r.detail, r.event_key].map((x) => String(x).replace(/\|/g, '¦')).join('|');

export async function sha256Hex(s: string): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const linkHash = (prev: string, r: Parameters<typeof canonical>[0]): Promise<string> => sha256Hex(`${prev}|${canonical(r)}`);

/** Computes seals for consecutive unsealed rows that follow `prevHash`. Pure: returns the UPDATEs to apply. */
export async function sealRows(prevHash: string, unsealed: AuditRow[]): Promise<Array<{ id: number; prev_hash: string; hash: string }>> {
	const out: Array<{ id: number; prev_hash: string; hash: string }> = [];
	let prev = prevHash;
	for (const r of [...unsealed].sort((a, b) => a.id - b.id)) {
		const hash = await linkHash(prev, r);
		out.push({ id: r.id, prev_hash: prev, hash });
		prev = hash;
	}
	return out;
}

export interface ChainVerdict {
	ok: boolean;
	checked: number;
	unsealed: number;
	brokenAt?: number;
	reason?: 'hash_mismatch' | 'link_mismatch';
}

/** Recomputes the chain over rows sorted by id. Unsealed rows at the tail are counted, not failed. */
export async function verifyChain(rows: AuditRow[]): Promise<ChainVerdict> {
	const sorted = [...rows].sort((a, b) => a.id - b.id);
	let prev = GENESIS;
	let checked = 0;
	let unsealed = 0;
	for (const r of sorted) {
		if (!r.hash) {
			unsealed++;
			continue;
		}
		if (unsealed > 0 || r.prev_hash !== prev) {
			return { ok: false, checked, unsealed, brokenAt: r.id, reason: 'link_mismatch' };
		}
		if ((await linkHash(prev, r)) !== r.hash) {
			return { ok: false, checked, unsealed, brokenAt: r.id, reason: 'hash_mismatch' };
		}
		prev = r.hash;
		checked++;
	}
	return { ok: true, checked, unsealed };
}

/** Audit detail is a short, non-sensitive JSON summary (amounts, states, reasons). Never memos, emails or images. */
export const detailJson = (o: Record<string, string | number | boolean | null | string[]>): string => JSON.stringify(o).slice(0, 400);
