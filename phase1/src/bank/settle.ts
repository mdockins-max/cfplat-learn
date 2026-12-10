/**
 * cfplat-bank-settlement — durable transfer/deposit settlement (Workflows).
 *
 *   load → [fraud review: open → waitForEvent('fraud-review', 30 min) → approve | decline/expire] → settle → post-to-core
 *
 * Every step body is idempotent (guarded SQL plans + unique audit keys), so a retried or replayed step never moves
 * money twice. Journey events are emitted inside step bodies, so cached steps do not re-emit on replay.
 * Imports `cloudflare:workers`: kept out of the plain-Node test graph (tests cover plans/rules instead).
 */
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { emitNow } from '../journey/emit';
import { safeCoreError, syncCustomer, withCore } from './core';
import { accounts, allTxns, nowIso, runPlan, sealAudit, transferById } from './db';
import { planApprove, planCoreStatus, planDecline, planOpenReview, planSettle } from './plans';
import { LIMITS, isTerminal, usd } from './rules';
import type { BankEnv, SettleParams } from './types';

type CoreOutcome = { status: 'posted' | 'queued' | 'not_connected' | 'failed'; detail: Record<string, string | number> };

/** Posts by re-syncing the customer's whole (bounded) history: idempotent, and repairs a freshly booted core. */
export async function postToCore(env: BankEnv, customerId: string): Promise<CoreOutcome> {
	if (!env.CORE || !env.LEDGER) {
		return { status: 'not_connected', detail: { reason: 'Hyperdrive binding not configured yet' } };
	}
	const st = await env.LEDGER.ledgerStatus();
	if (!st.running) {
		return { status: 'queued', detail: { reason: 'core ledger stopped; re-synced on its next start' } };
	}
	if (!st.ready) {
		throw new Error(`core_not_ready_${st.stage}`);
	}
	const [accts, txns] = await Promise.all([accounts(env.DB, customerId), allTxns(env.DB, customerId)]);
	const r = await withCore(env.CORE, null, (c) => syncCustomer(c, customerId, accts, txns));
	return { status: 'posted', detail: { inserted: r.postingsInserted, sent: r.postingsSent, ms: r.ms } };
}

export class TransferSettlement extends WorkflowEntrypoint<BankEnv, SettleParams> {
	async run(event: WorkflowEvent<SettleParams>, step: WorkflowStep): Promise<void> {
		const id = event.payload.transfer_id;
		const db = this.env.DB;
		const ray = `wf-${id}`;
		const ev = (hop: string, name: string, detail: Record<string, unknown>, extra: { ms?: number; blocked?: boolean } = {}) =>
			emitNow(this.env, { hop, name, detail: { ...detail, svc: 'cfplat-bank' }, ray, ...extra });

		const t = await step.do('load-transfer', async () => {
			const t0 = Date.now();
			const r = await transferById(db, id);
			await ev('d1', 'd1.bank.transfer.loaded', { step: 'load-transfer', kind: r?.kind || '?', status: r?.status || 'missing' }, { ms: Date.now() - t0 });
			return r
				? { id: r.id, customer_id: r.customer_id, kind: r.kind, from_account: r.from_account, to_account: r.to_account, payee_id: r.payee_id, amount_cents: r.amount_cents, status: r.status, decision: r.decision, risk_reasons: r.risk_reasons }
				: null;
		});
		if (!t || isTerminal(t.status)) {
			return;
		}

		if (t.decision === 'review' && (t.status === 'pending' || t.status === 'review')) {
			await step.do('open-fraud-review', async () => {
				const reasons = JSON.parse(t.risk_reasons || '[]') as string[];
				await runPlan(db, planOpenReview(id, t.customer_id, reasons, nowIso()));
				await sealAudit(db);
				await ev('workflow', 'workflow.bank.review_opened', { step: 'fraud-review (waiting)', reasons: reasons.join(',') });
			});
			let decision: 'approve' | 'decline' | 'expire' = 'expire';
			try {
				const got = await step.waitForEvent<{ decision: string }>('await-fraud-review', { type: 'fraud-review', timeout: LIMITS.reviewTimeout });
				decision = got.payload?.decision === 'approved' ? 'approve' : 'decline';
			} catch {
				decision = 'expire';
			}
			if (decision !== 'approve') {
				await step.do('decline-and-release', async () => {
					const reason = decision === 'expire' ? 'review_expired' : 'reviewer_declined';
					await runPlan(db, planDecline(id, reason, nowIso()));
					await sealAudit(db);
					await ev('workflow', 'workflow.bank.declined', { step: 'decline (hold released)', reason }, { blocked: true });
				});
				return;
			}
			await step.do('approve', async () => {
				await runPlan(db, planApprove(id, nowIso()));
				await sealAudit(db);
				await ev('workflow', 'workflow.bank.approved', { step: 'approved by reviewer' });
			});
		}

		await step.do('settle', { retries: { limit: 3, delay: '2 seconds', backoff: 'linear' } }, async () => {
			const t0 = Date.now();
			const names = await db
				.prepare(
					`SELECT (SELECT nickname FROM bank_accounts WHERE id = ?) AS from_name, (SELECT nickname FROM bank_accounts WHERE id = ?) AS to_name,
					 (SELECT name FROM bank_payees WHERE id = ?) AS payee_name`,
				)
				.bind(t.from_account, t.to_account, t.payee_id)
				.first<{ from_name: string | null; to_name: string | null; payee_name: string | null }>();
			const debitText = t.payee_id ? `Transfer to ${names?.payee_name || 'payee'} (synthetic)` : `Transfer to ${names?.to_name || 'account'}`;
			const creditText = t.kind === 'deposit' ? 'Mobile check deposit (synthetic check)' : `Transfer from ${names?.from_name || 'account'}`;
			await runPlan(db, planSettle({ id, kind: t.kind, fromAccount: t.from_account, toAccount: t.payee_id ? null : t.to_account, amountCents: t.amount_cents, debitText, creditText }, nowIso()));
			await sealAudit(db);
			await ev('d1', 'd1.bank.settled', { step: 'settle', amount: usd(t.amount_cents), kind: t.kind }, { ms: Date.now() - t0 });
		});

		let core: CoreOutcome;
		try {
			core = await step.do('post-to-core', { retries: { limit: 4, delay: '15 seconds', backoff: 'exponential' }, timeout: '2 minutes' }, async () => {
				const t0 = Date.now();
				const r = await postToCore(this.env, t.customer_id);
				if (r.status === 'posted') {
					await ev('hyperdrive', 'hyperdrive.core.posted', { step: 'post-to-core', inserted: r.detail.inserted, via: 'Workers VPC → tunnel cfplat-ledger' }, { ms: Date.now() - t0 });
				}
				return r;
			});
		} catch (e) {
			core = { status: 'failed', detail: { error: safeCoreError(e) } };
		}
		await step.do('record-core-status', async () => {
			await runPlan(db, planCoreStatus(id, core.status, core.detail, nowIso()));
			await sealAudit(db);
			if (core.status !== 'posted') {
				await ev('workflow', `workflow.bank.core_${core.status}`, { step: 'post-to-core', ...core.detail });
			}
		});
	}
}
