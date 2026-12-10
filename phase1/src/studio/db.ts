/** cfplat-studio D1 access (studio_* tables + read-only access to rest_menu / products for the agent). */
import { LIMITS, type KbChunk } from './core';

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Pseudonymous actor key: first 16 hex chars of SHA-256(lower-cased e-mail). The e-mail itself is never stored. */
export const actorHash = async (email: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()))).slice(0, 16);

/** `need` = how many model calls the next action can make (guard + main + tools), so one action cannot overshoot a limit. */
export async function budget(db: D1Database, actor: string, need = 1): Promise<{ minute: number; day: number; ok: boolean; reason?: string }> {
	const r = await db
		.prepare("SELECT (SELECT COUNT(*) FROM studio_runs WHERE actor = ? AND created_at > datetime('now', '-1 minute')) AS m, (SELECT COUNT(*) FROM studio_runs WHERE created_at > datetime('now', '-1 day')) AS d")
		.bind(actor)
		.first<{ m: number; d: number }>();
	const minute = r?.m || 0;
	const day = r?.d || 0;
	if (minute + need > LIMITS.callsPerMinutePerUser) {
		return { minute, day, ok: false, reason: `per-user limit: ${LIMITS.callsPerMinutePerUser} model calls per minute` };
	}
	if (day + need > LIMITS.callsPerDayAll) {
		return { minute, day, ok: false, reason: `daily Studio budget: ${LIMITS.callsPerDayAll} model calls per day` };
	}
	return { minute, day, ok: true };
}

export interface RunRow {
	actor: string;
	mode: string;
	model: string;
	status: 'ok' | 'blocked' | 'error';
	reason?: string | null;
	tokensIn?: number;
	tokensOut?: number;
	neurons?: number;
	latencyMs?: number;
	logId?: string | null;
	ray?: string | null;
}
export async function logRun(db: D1Database, r: RunRow): Promise<number> {
	const res = await db
		.prepare('INSERT INTO studio_runs (actor, mode, model, status, reason, tokens_in, tokens_out, neurons, latency_ms, log_id, ray) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
		.bind(r.actor, r.mode, r.model, r.status, (r.reason || '').slice(0, 160) || null, r.tokensIn || 0, r.tokensOut || 0, r.neurons || 0, r.latencyMs ?? null, r.logId || null, r.ray || null)
		.first<{ id: number }>();
	return res?.id || 0;
}
export const markCached = (db: D1Database, id: number, cached: boolean) => db.prepare('UPDATE studio_runs SET cached = ? WHERE id = ?').bind(cached ? 1 : 0, id).run();

export interface UsageSummary {
	byMode: Array<{ mode: string; n: number; blocked: number; neurons: number; avg_ms: number }>;
	byModel: Array<{ model: string; n: number; tin: number; tout: number; neurons: number; avg_ms: number; cached: number }>;
	recent: Array<{ created_at: string; mode: string; model: string; status: string; reason: string | null; neurons: number; latency_ms: number | null; cached: number }>;
	totals: { n: number; neurons: number; blocked: number };
}
export async function usage(db: D1Database): Promise<UsageSummary> {
	const since = "created_at > datetime('now', '-1 day')";
	const [a, b, c, t] = await db.batch([
		db.prepare(`SELECT mode, COUNT(*) n, SUM(status = 'blocked') blocked, ROUND(SUM(neurons), 2) neurons, CAST(AVG(latency_ms) AS INTEGER) avg_ms FROM studio_runs WHERE ${since} GROUP BY mode ORDER BY n DESC`),
		db.prepare(`SELECT model, COUNT(*) n, SUM(tokens_in) tin, SUM(tokens_out) tout, ROUND(SUM(neurons), 2) neurons, CAST(AVG(latency_ms) AS INTEGER) avg_ms, SUM(cached) cached FROM studio_runs WHERE ${since} GROUP BY model ORDER BY n DESC`),
		db.prepare('SELECT created_at, mode, model, status, reason, neurons, latency_ms, cached FROM studio_runs ORDER BY id DESC LIMIT 25'),
		db.prepare(`SELECT COUNT(*) n, ROUND(COALESCE(SUM(neurons), 0), 2) neurons, COALESCE(SUM(status = 'blocked'), 0) blocked FROM studio_runs WHERE ${since}`),
	]);
	return {
		byMode: (a.results || []) as UsageSummary['byMode'],
		byModel: (b.results || []) as UsageSummary['byModel'],
		recent: (c.results || []) as UsageSummary['recent'],
		totals: ((t.results || [])[0] as UsageSummary['totals']) || { n: 0, neurons: 0, blocked: 0 },
	};
}

/* ---------------- knowledge base ---------------- */
/**
 * Claims the index slot atomically: inserts a 'running' row only if no index run started in the last
 * LIMITS.indexEveryMinutes (failed runs count too, so a failing index cannot be hammered). Returns the run id or null.
 */
export async function claimIndex(db: D1Database): Promise<number | null> {
	const r = await db
		.prepare(
			`INSERT INTO studio_index_runs (docs, chunks, status) SELECT 0, 0, 'running' WHERE NOT EXISTS (SELECT 1 FROM studio_index_runs WHERE created_at > datetime('now', '-${LIMITS.indexEveryMinutes} minutes')) RETURNING id`,
		)
		.first<{ id: number }>();
	return r?.id ?? null;
}
export const finishIndex = (db: D1Database, runId: number, status: 'ok' | 'error', docs = 0, chunks = 0) =>
	db.prepare('UPDATE studio_index_runs SET status = ?, docs = ?, chunks = ? WHERE id = ?').bind(status, docs, chunks, runId).run();
export async function chunkIds(db: D1Database): Promise<string[]> {
	const r = await db.prepare('SELECT id FROM studio_chunks').all<{ id: string }>();
	return (r.results || []).map((x) => x.id);
}
/** Swaps the chunk table in one batch (D1 batches are transactions) and marks the run ok. */
export async function replaceChunks(db: D1Database, chunks: KbChunk[], runId: number): Promise<void> {
	await db.batch([
		db.prepare('DELETE FROM studio_chunks'),
		...chunks.map((c) => db.prepare('INSERT INTO studio_chunks (id, doc, title, heading, ord, text) VALUES (?, ?, ?, ?, ?, ?)').bind(c.id, c.doc, c.title, c.heading, c.ord, c.text)),
		db.prepare("UPDATE studio_index_runs SET status = 'ok', docs = ?, chunks = ? WHERE id = ?").bind(new Set(chunks.map((c) => c.doc)).size, chunks.length, runId),
	]);
}
export async function kbTitles(db: D1Database): Promise<string[]> {
	const r = await db.prepare('SELECT title FROM studio_chunks GROUP BY doc, title ORDER BY title').all<{ title: string }>();
	return (r.results || []).map((x) => x.title);
}
export async function chunksByIds(db: D1Database, ids: string[]): Promise<KbChunk[]> {
	if (!ids.length) {
		return [];
	}
	const r = await db.prepare(`SELECT id, doc, title, heading, ord, text FROM studio_chunks WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<KbChunk>();
	const by = new Map((r.results || []).map((c) => [c.id, c]));
	return ids.map((id) => by.get(id)).filter(Boolean) as KbChunk[];
}
export async function kbStatus(db: D1Database): Promise<{ chunks: number; docs: number; last: string | null; minutesSince: number | null }> {
	const r = await db
		.prepare("SELECT (SELECT COUNT(*) FROM studio_chunks) c, (SELECT COUNT(DISTINCT doc) FROM studio_chunks) d, (SELECT MAX(created_at) FROM studio_index_runs WHERE status = 'ok') l, (SELECT CAST((julianday('now') - julianday(MAX(created_at))) * 1440 AS INTEGER) FROM studio_index_runs) m")
		.first<{ c: number; d: number; l: string | null; m: number | null }>();
	return { chunks: r?.c || 0, docs: r?.d || 0, last: r?.l || null, minutesSince: r?.m ?? null };
}

/* ---------------- agent tools (read-only, bounded) ---------------- */
export async function menuTool(db: D1Database, category?: string): Promise<unknown> {
	const cat = ['mains', 'sides', 'sweets', 'drinks'].includes(String(category)) ? String(category) : null;
	const r = await db
		.prepare(`SELECT name, cat AS category, printf('$%.2f', price_cents / 100.0) AS price, description FROM rest_menu WHERE active = 1 ${cat ? 'AND cat = ?' : ''} ORDER BY sort LIMIT 12`)
		.bind(...(cat ? [cat] : []))
		.all();
	return { source: 'D1 rest_menu', items: r.results || [] };
}
export async function productsTool(db: D1Database, search?: string): Promise<unknown> {
	const q = String(search || '').replace(/[%_]/g, '').slice(0, 40);
	const r = await db
		.prepare(
			`SELECT p.name, p.category, printf('$%.2f', p.price_cents / 100.0) AS price, COALESCE(i.stock, 0) AS stock FROM products p LEFT JOIN inventory i ON i.product_id = p.id WHERE p.active = 1 ${q ? 'AND (p.name LIKE ? OR p.category LIKE ?)' : ''} ORDER BY p.name LIMIT 8`,
		)
		.bind(...(q ? [`%${q}%`, `%${q}%`] : []))
		.all();
	return { source: 'D1 products + inventory', items: r.results || [] };
}

/* ---------------- Artifacts (Wave 1): agent outputs + commit index ---------------- */
export interface AgentOutput {
	id: string;
	actor: string;
	task: string;
	answer: string;
	model: string;
	tools: string;
	created_at: number;
}
export interface ArtifactCommit {
	sha: string;
	path: string;
	title: string;
	version: number;
	actor: string;
	output_id: string;
	bytes: number;
	ms: number | null;
	created_at: number;
}

export async function saveAgentOutput(db: D1Database, o: Omit<AgentOutput, 'created_at'>): Promise<void> {
	await db.batch([
		db.prepare('INSERT INTO studio_agent_outputs (id, actor, task, answer, model, tools, created_at) VALUES (?,?,?,?,?,?,?)').bind(o.id, o.actor, o.task, o.answer, o.model, o.tools, Date.now()),
		// keep the 20 most recent per person (older drafts are never committed)
		db.prepare('DELETE FROM studio_agent_outputs WHERE actor = ? AND id NOT IN (SELECT id FROM studio_agent_outputs WHERE actor = ? ORDER BY created_at DESC LIMIT 20)').bind(o.actor, o.actor),
	]);
}

/** The caller's own output, if it is less than an hour old. */
export async function agentOutputFor(db: D1Database, actor: string, id: string): Promise<AgentOutput | null> {
	return db.prepare('SELECT * FROM studio_agent_outputs WHERE id = ? AND actor = ? AND created_at > ?').bind(id, actor, Date.now() - 3_600_000).first<AgentOutput>();
}

export async function artifactAttempts(db: D1Database, actor: string): Promise<{ mine: number; all: number }> {
	const r = await db
		.prepare('SELECT COALESCE(SUM(CASE WHEN actor = ? THEN 1 END),0) AS mine, COUNT(*) AS all_n FROM studio_artifact_attempts WHERE ts > ?')
		.bind(actor, Date.now() - 86_400_000)
		.first<{ mine: number; all_n: number }>();
	return { mine: Number(r?.mine || 0), all: Number(r?.all_n || 0) };
}
export async function reserveArtifactAttempt(db: D1Database, actor: string): Promise<number> {
	const r = await db.prepare("INSERT INTO studio_artifact_attempts (actor, ts, status) VALUES (?,?,'pending') RETURNING id").bind(actor, Date.now()).first<{ id: number }>();
	return Number(r?.id || 0);
}
export const finishArtifactAttempt = (db: D1Database, id: number, status: string) => db.prepare('UPDATE studio_artifact_attempts SET status = ? WHERE id = ?').bind(status, id).run();

export async function nextVersion(db: D1Database, path: string): Promise<number> {
	const r = await db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM studio_artifact_commits WHERE path = ?').bind(path).first<{ v: number }>();
	return Number(r?.v || 0) + 1;
}
export async function recordCommit(db: D1Database, c: Omit<ArtifactCommit, 'created_at'>): Promise<void> {
	await db
		.prepare('INSERT OR IGNORE INTO studio_artifact_commits (sha, path, title, version, actor, output_id, bytes, ms, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
		.bind(c.sha, c.path, c.title, c.version, c.actor, c.output_id, c.bytes, c.ms, Date.now())
		.run();
}
export async function artifactCommits(db: D1Database, limit = 60): Promise<ArtifactCommit[]> {
	const r = await db.prepare('SELECT * FROM studio_artifact_commits ORDER BY created_at DESC LIMIT ?').bind(limit).all<ArtifactCommit>();
	return r.results || [];
}
export async function artifactCommit(db: D1Database, sha: string): Promise<ArtifactCommit | null> {
	return db.prepare('SELECT * FROM studio_artifact_commits WHERE sha = ?').bind(sha).first<ArtifactCommit>();
}

/* ---------------- Wave 2: Sandboxes ---------------- */
export interface SandboxRunRow {
	id: string;
	actor: string;
	env: 'isolate' | 'linux';
	code: string;
	status: string;
	ms: number | null;
	cold: number | null;
	out_chars: number | null;
	origin: string;
	created_at: number;
}

/** Read-only snapshot handed to the sandbox: synthetic menu + store catalog (no people, no orders, no prices hidden). */
export async function sandboxSnapshot(db: D1Database): Promise<{ menu: Array<{ name: string; category: string; price_cents: number; description: string }>; products: Array<{ name: string; category: string; price_cents: number; stock: number }> }> {
	const [m, p] = await db.batch([
		db.prepare('SELECT name, cat AS category, price_cents, description FROM rest_menu WHERE active = 1 ORDER BY sort LIMIT 40'),
		db.prepare('SELECT p.name, p.category, p.price_cents, COALESCE(i.stock, 0) AS stock FROM products p LEFT JOIN inventory i ON i.product_id = p.id WHERE p.active = 1 ORDER BY p.name LIMIT 40'),
	]);
	return { menu: (m.results || []) as never, products: (p.results || []) as never };
}

export async function sandboxCounts(db: D1Database, actor: string, env: string): Promise<{ mine: number; env: number }> {
	const r = await db
		.prepare('SELECT COALESCE(SUM(CASE WHEN actor = ? THEN 1 END),0) AS mine, COALESCE(SUM(CASE WHEN env = ? THEN 1 END),0) AS env_n FROM studio_sandbox_runs WHERE created_at > ?')
		.bind(actor, env, Date.now() - 86_400_000)
		.first<{ mine: number; env_n: number }>();
	return { mine: Number(r?.mine || 0), env: Number(r?.env_n || 0) };
}
/** Reserve before running (so failures count toward the caps); prune rows older than 7 days. */
export async function reserveSandboxRun(db: D1Database, r: { id: string; actor: string; env: string; code: string; origin: string }): Promise<void> {
	await db.batch([
		db.prepare("INSERT INTO studio_sandbox_runs (id, actor, env, code, status, origin, created_at) VALUES (?,?,?,?,'pending',?,?)").bind(r.id, r.actor, r.env, r.code, r.origin, Date.now()),
		db.prepare('DELETE FROM studio_sandbox_runs WHERE created_at < ?').bind(Date.now() - 7 * 86_400_000),
	]);
}
export const finishSandboxRun = (db: D1Database, id: string, r: { status: string; ms: number; cold?: boolean; outChars: number }) =>
	db.prepare('UPDATE studio_sandbox_runs SET status = ?, ms = ?, cold = ?, out_chars = ? WHERE id = ?').bind(r.status, r.ms, r.cold == null ? null : r.cold ? 1 : 0, r.outChars, id).run();
/** The caller's own run, if it is less than an hour old (re-runs only ever use code the model wrote). */
export async function sandboxRunFor(db: D1Database, actor: string, id: string): Promise<SandboxRunRow | null> {
	return db.prepare('SELECT * FROM studio_sandbox_runs WHERE id = ? AND actor = ? AND created_at > ?').bind(id, actor, Date.now() - 3_600_000).first<SandboxRunRow>();
}
export async function sandboxStats(db: D1Database): Promise<Array<{ env: string; n: number; ok: number; avg_ms: number | null; cold: number }>> {
	const r = await db
		.prepare("SELECT env, COUNT(*) AS n, SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok, CAST(AVG(ms) AS INTEGER) AS avg_ms, SUM(COALESCE(cold,0)) AS cold FROM studio_sandbox_runs WHERE created_at > ? GROUP BY env")
		.bind(Date.now() - 86_400_000)
		.all<{ env: string; n: number; ok: number; avg_ms: number | null; cold: number }>();
	return r.results || [];
}

/* ---------------- Wave 2: AI Search ---------------- */
export async function aiSearchCounts(db: D1Database, actor: string): Promise<{ mine: number; all: number }> {
	const r = await db
		.prepare('SELECT COALESCE(SUM(CASE WHEN actor = ? THEN 1 END),0) AS mine, COUNT(*) AS all_n FROM studio_aisearch_queries WHERE ts > ?')
		.bind(actor, Date.now() - 86_400_000)
		.first<{ mine: number; all_n: number }>();
	return { mine: Number(r?.mine || 0), all: Number(r?.all_n || 0) };
}
export async function reserveAiSearchQuery(db: D1Database, actor: string): Promise<number> {
	const r = await db.prepare("INSERT INTO studio_aisearch_queries (actor, ts, status) VALUES (?,?,'pending') RETURNING id").bind(actor, Date.now()).first<{ id: number }>();
	return Number(r?.id || 0);
}
export const finishAiSearchQuery = (db: D1Database, id: number, status: string) => db.prepare('UPDATE studio_aisearch_queries SET status = ? WHERE id = ?').bind(status, id).run();

export interface AiSearchDoc {
	key: string;
	sha: string;
	item_id: string | null;
	status: string;
	synced_at: number;
}
export async function aiSearchDocs(db: D1Database): Promise<AiSearchDoc[]> {
	const r = await db.prepare('SELECT * FROM studio_aisearch_docs ORDER BY key').all<AiSearchDoc>();
	return r.results || [];
}
export const upsertAiSearchDoc = (db: D1Database, d: Omit<AiSearchDoc, 'synced_at'>) =>
	db
		.prepare('INSERT INTO studio_aisearch_docs (key, sha, item_id, status, synced_at) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET sha = excluded.sha, item_id = excluded.item_id, status = excluded.status, synced_at = excluded.synced_at')
		.bind(d.key, d.sha, d.item_id, d.status, Date.now())
		.run();
export const deleteAiSearchDoc = (db: D1Database, key: string) => db.prepare('DELETE FROM studio_aisearch_docs WHERE key = ?').bind(key).run();
