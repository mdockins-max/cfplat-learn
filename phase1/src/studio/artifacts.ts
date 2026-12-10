/**
 * Wave 1 — Artifacts: versioned Studio agent outputs.
 *
 * Namespace `cfplat-studio` (binding ARTIFACTS), one repo `cfplat-studio-outputs`. "Save to Artifacts" commits the
 * caller's own agent run (read back from D1, never from the browser) to outputs/<task-slug>.md. Saving the same task
 * again creates the next version of the same file, so the history is real Git history.
 *
 * Writes: the binding cannot write files, so the Worker mints a 5-minute write token, shallow-clones into memory
 * (isomorphic-git + MemoryFS), commits, pushes, and revokes the token. The token is never logged, stored or returned.
 * Reads: `repo.readFile({ ref: <commit>, path })` through the binding.
 * Caps (rolling 24 h): 10 saves per person, ARTIFACTS_DAILY_CAP (default 40) for the Studio. Each save is about
 * 4 operations (token, clone, push, revoke), so the cap stays well inside 10,000 free operations a month.
 */
import git from 'isomorphic-git';
import http from 'isomorphic-git/http/web';
import { MemoryFS } from './memory-fs';

export const ART_NAMESPACE = 'cfplat-studio';
export const ART_REPO = 'cfplat-studio-outputs';
export const ART_BRANCH = 'main';
export const ART_PER_ACTOR_PER_DAY = 10;
export const ART_DEFAULT_DAILY_CAP = 40;
export const ART_MAX_BYTES = 64 * 1024;
const DIR = '/repo';
const AUTHOR = { name: 'cfplat Studio agent', email: 'agent@studio.md2labs.invalid' };

export const artCap = (raw: string | undefined): number => Math.max(0, Math.min(200, Math.floor(Number(raw ?? ART_DEFAULT_DAILY_CAP)) || 0));

export function artCapCheck(mine: number, all: number, cap: number): { ok: true } | { ok: false; scope: 'person' | 'studio' } {
	if (mine >= ART_PER_ACTOR_PER_DAY) {
		return { ok: false, scope: 'person' };
	}
	if (all >= cap) {
		return { ok: false, scope: 'studio' };
	}
	return { ok: true };
}

/** outputs/<slug>.md, slug from the task (lowercase ASCII words, max 48 chars). */
export function slugify(task: string): string {
	const s = String(task || '')
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/, '');
	return s || 'untitled';
}
export const outputPath = (slug: string): string => `outputs/${slug}.md`;
export const isSha = (s: string): boolean => /^[0-9a-f]{40}$/.test(s);
export const isOutputPath = (p: string): boolean => /^outputs\/[a-z0-9][a-z0-9-]{0,47}\.md$/.test(p);

export interface OutputDoc {
	task: string;
	answer: string;
	model: string;
	tools: string[];
	runId: string;
	version: number;
	at: string;
}

/** The committed file: a small front-matter block, then the answer. Synthetic demo data only. */
export function outputMarkdown(o: OutputDoc): string {
	const one = (s: string) => String(s).replace(/[\r\n]+/g, ' ').trim();
	return [
		'---',
		`task: ${JSON.stringify(one(o.task))}`,
		`model: ${one(o.model)}`,
		`version: ${o.version}`,
		`run: ${one(o.runId)}`,
		`saved: ${o.at}`,
		`tools: [${o.tools.map((t) => one(t)).join(', ')}]`,
		'data: synthetic (cfplat demo)',
		'---',
		'',
		`# ${one(o.task).slice(0, 120)}`,
		'',
		String(o.answer).trim(),
		'',
	].join('\n');
}

const errCode = (e: unknown): string => String((e as { code?: string })?.code || (e as Error)?.message || e);

/** Repo handle; creates the repo (and, implicitly, the namespace) on first use. */
async function openRepo(art: Artifacts): Promise<{ repo: ArtifactsRepo; created: boolean }> {
	try {
		return { repo: await art.get(ART_REPO), created: false };
	} catch (e) {
		if (!/NOT_FOUND/.test(errCode(e))) {
			throw e;
		}
	}
	try {
		await art.create(ART_REPO, { description: 'cfplat Studio: versioned agent outputs (synthetic demo data)', setDefaultBranch: ART_BRANCH });
	} catch (e) {
		if (!/ALREADY_EXISTS|CREATE_IN_PROGRESS/.test(errCode(e))) {
			throw e;
		}
	}
	return { repo: await art.get(ART_REPO), created: true };
}

/**
 * Does main already have a commit? Asked through the binding's log(), NOT repo.info().lastPushAt: on 2026-11-02 the
 * live repo still reported last_push_at=null after a successful git push, which made the second save start a new
 * root commit that the server (correctly) rejected as a non-fast-forward.
 */
async function hasHead(repo: ArtifactsRepo): Promise<boolean> {
	try {
		return (await repo.log({ ref: ART_BRANCH, limit: 1 })).length > 0;
	} catch {
		return false; // an empty repo has no main yet; if this guess is wrong the push is rejected, never forced
	}
}

export interface CommitResult {
	sha: string;
	bytes: number;
	created: boolean;
	firstCommit: boolean;
	ms: number;
}

/** Commit one file to main and push. Throws `artifacts_conflict` if main moved underneath (retry is safe). */
export async function commitOutput(art: Artifacts, path: string, content: string, message: string): Promise<CommitResult> {
	const t0 = Date.now();
	if (!isOutputPath(path)) {
		throw new Error('artifacts_bad_path');
	}
	const bytes = new TextEncoder().encode(content).byteLength;
	if (bytes > ART_MAX_BYTES) {
		throw new Error('artifacts_too_large');
	}
	const { repo, created } = await openRepo(art);
	try {
		const info = await repo.info();
		const tok = await repo.createToken('write', 300);
		const secret = tok.plaintext.split('?expires=')[0];
		const onAuth = () => ({ username: 'x', password: secret });
		const fs = new MemoryFS();
		const firstCommit = !(await hasHead(repo));
		try {
			if (firstCommit) {
				await git.init({ fs, dir: DIR, defaultBranch: ART_BRANCH });
			} else {
				await git.clone({ fs, http, dir: DIR, url: info.remote, ref: ART_BRANCH, singleBranch: true, depth: 1, noTags: true, onAuth });
			}
			await fs.promises.mkdir(`${DIR}/outputs`).catch(() => undefined);
			await fs.promises.writeFile(`${DIR}/${path}`, content);
			await git.add({ fs, dir: DIR, filepath: path });
			const sha = await git.commit({ fs, dir: DIR, message, author: AUTHOR, committer: AUTHOR });
			const push = await git.push({ fs, http, dir: DIR, url: info.remote, ref: ART_BRANCH, onAuth });
			if (!push.ok) {
				throw new Error(/fast-forward|rejected/i.test(String(push.error || '')) ? 'artifacts_conflict' : 'artifacts_push_failed');
			}
			return { sha, bytes, created, firstCommit, ms: Date.now() - t0 };
		} catch (e) {
			const m = String((e as Error)?.message || e);
			if (/fast-forward|PushRejected|rejected/i.test(m)) {
				throw new Error('artifacts_conflict');
			}
			throw e;
		} finally {
			await repo.revokeToken(tok.id).catch(() => false);
		}
	} finally {
		repo[Symbol.dispose]?.();
	}
}

/** One version of a file, read through the binding at a commit. */
export async function readVersion(art: Artifacts, sha: string, path: string): Promise<string | null> {
	if (!isSha(sha) || !isOutputPath(path)) {
		return null;
	}
	const repo = await art.get(ART_REPO);
	try {
		const blob = await repo.readFile({ ref: sha, path });
		return blob ? await blob.text() : null;
	} finally {
		repo[Symbol.dispose]?.();
	}
}

/** Short, value-free reason for logs and the Journey (never includes tokens or URLs). */
export const safeArtError = (e: unknown): string =>
	String((e as { code?: string })?.code || (e as Error)?.message || e)
		.replace(/https?:\S+/g, '[url]')
		.replace(/art_v1_\S+/g, '[token]')
		.replace(/[^a-zA-Z0-9_ .:[\]-]/g, '_')
		.slice(0, 60);
