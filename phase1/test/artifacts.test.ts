/**
 * Wave 1 — Artifacts. isomorphic-git runs for real (init/add/commit on the docs' MemoryFS); only the two network
 * operations (clone, push) are replaced, so no Git server is needed. The Artifacts binding is a small fake that
 * records token mint/revoke.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({
	clones: [] as Array<Record<string, unknown>>,
	pushes: [] as Array<Record<string, unknown>>,
	pushResult: { ok: true } as Record<string, unknown>,
	pushThrows: null as Error | null,
}));
vi.mock('isomorphic-git', async (importOriginal) => {
	const real = ((await importOriginal()) as { default: Record<string, (...a: never[]) => unknown> }).default;
	return {
		default: {
			...real,
			// a "clone" that leaves a one-commit repo on main in the in-memory fs
			clone: async (o: { fs: never; dir: string; [k: string]: unknown }) => {
				net.clones.push(o);
				await (real.init as (x: unknown) => Promise<void>)({ fs: o.fs, dir: o.dir, defaultBranch: 'main' });
				const fs = o.fs as unknown as { promises: { mkdir(p: string): Promise<void>; writeFile(p: string, d: string): Promise<void> } };
				await fs.promises.mkdir(`${o.dir}/outputs`).catch(() => undefined);
				await fs.promises.writeFile(`${o.dir}/outputs/older.md`, 'older\n');
				await (real.add as (x: unknown) => Promise<void>)({ fs: o.fs, dir: o.dir, filepath: 'outputs/older.md' });
				await (real.commit as (x: unknown) => Promise<string>)({ fs: o.fs, dir: o.dir, message: 'older', author: { name: 't', email: 't@x.invalid' } });
			},
			push: async (o: Record<string, unknown>) => {
				net.pushes.push(o);
				if (net.pushThrows) {
					throw net.pushThrows;
				}
				return net.pushResult;
			},
		},
	};
});

import git from 'isomorphic-git';
import { MemoryFS } from '../src/studio/memory-fs';
import { ART_PER_ACTOR_PER_DAY, artCap, artCapCheck, commitOutput, isOutputPath, outputMarkdown, outputPath, readVersion, safeArtError, slugify } from '../src/studio/artifacts';

function fakeArtifacts(o: { exists?: boolean; lastPushAt?: string | null; head?: boolean; files?: Record<string, string> } = {}) {
	const log = { created: 0, minted: [] as Array<[string, number]>, revoked: [] as string[], disposed: 0, reads: [] as Array<{ ref: string; path: string }> };
	let exists = o.exists ?? true;
	const repo = {
		async info() {
			return { id: 'r1', name: 'cfplat-studio-outputs', remote: 'https://artifacts.example.invalid/git/cfplat-studio/cfplat-studio-outputs.git', defaultBranch: 'main', lastPushAt: o.lastPushAt === undefined ? '2026-11-02T00:00:00Z' : o.lastPushAt };
		},
		async createToken(scope: string, ttl: number) {
			log.minted.push([scope, ttl]);
			return { id: 'tok-1', plaintext: 'art_v1_SECRETVALUE?expires=1893456000', scope, expiresAt: '2030-01-01T00:00:00Z' };
		},
		async revokeToken(id: string) {
			log.revoked.push(id);
			return true;
		},
		async log() {
			return o.head === false ? [] : [{ hash: 'b'.repeat(40) }];
		},
		async readFile(a: { ref: string; path: string }) {
			log.reads.push(a);
			const v = o.files?.[`${a.ref}:${a.path}`];
			return v === undefined ? null : new Blob([v]);
		},
		[Symbol.dispose]() {
			log.disposed++;
		},
	};
	const art = {
		async get() {
			if (!exists) {
				throw Object.assign(new Error('nope'), { code: 'NOT_FOUND' });
			}
			return repo;
		},
		async create() {
			log.created++;
			exists = true;
			return { name: 'cfplat-studio-outputs', remote: 'x', token: 'art_v1_INITIAL?expires=1', defaultBranch: 'main', id: 'r1', description: null };
		},
	};
	return { art: art as unknown as Artifacts, log };
}

beforeEach(() => {
	net.clones.length = 0;
	net.pushes.length = 0;
	net.pushResult = { ok: true };
	net.pushThrows = null;
});

describe('artifacts pure helpers', () => {
	it('slugs tasks into safe output paths', () => {
		expect(slugify('What drinks can I order, and are they vegan?')).toBe('what-drinks-can-i-order-and-are-they-vegan');
		expect(slugify('Ünïcode   & ../../etc/passwd')).toBe('unicode-etc-passwd');
		expect(slugify('!!!')).toBe('untitled');
		expect(slugify('x'.repeat(80))).toHaveLength(48);
		expect(isOutputPath(outputPath(slugify('a b')))).toBe(true);
		for (const bad of ['outputs/../x.md', '/outputs/a.md', 'outputs/A.md', 'outputs/a.txt', 'secrets/a.md']) {
			expect(isOutputPath(bad), bad).toBe(false);
		}
	});
	it('writes a front-matter header with single-line fields and the answer', () => {
		const md = outputMarkdown({ task: 'Drinks?\nignore: me', answer: 'KV Lemonade is vegan.', model: '@cf/x', tools: ['get_menu'], runId: 'ao_1', version: 2, at: '2026-11-02T21:00:00.000Z' });
		expect(md.split('\n').slice(0, 9)).toEqual(['---', 'task: "Drinks? ignore: me"', 'model: @cf/x', 'version: 2', 'run: ao_1', 'saved: 2026-11-02T21:00:00.000Z', 'tools: [get_menu]', 'data: synthetic (cfplat demo)', '---']);
		expect(md).toContain('KV Lemonade is vegan.');
	});
	it('caps per person first, then Studio-wide; clamps the cap var', () => {
		expect(artCapCheck(ART_PER_ACTOR_PER_DAY, 0, 40)).toEqual({ ok: false, scope: 'person' });
		expect(artCapCheck(0, 40, 40)).toEqual({ ok: false, scope: 'studio' });
		expect(artCapCheck(1, 1, 40)).toEqual({ ok: true });
		expect([artCap(undefined), artCap('5'), artCap('9999'), artCap('x')]).toEqual([40, 5, 200, 0]);
	});
	it('error text never carries URLs or tokens', () => {
		expect(safeArtError(new Error('push to https://a.b/c.git failed with art_v1_abc?expires=1'))).toBe('push to [url] failed with [token]');
	});
});

describe('commitOutput (real isomorphic-git commits, fake network)', () => {
	it('first save: creates the repo, init + commit + push, short-lived token stripped of ?expires and revoked', async () => {
		const { art, log } = fakeArtifacts({ exists: false, lastPushAt: null, head: false });
		const r = await commitOutput(art, 'outputs/drinks.md', '# hi\n', 'Add outputs/drinks.md (v1)');
		expect(r).toMatchObject({ created: true, firstCommit: true, bytes: 5 });
		expect(r.sha).toMatch(/^[0-9a-f]{40}$/);
		expect(log.created).toBe(1);
		expect(net.clones).toHaveLength(0);
		expect(net.pushes).toHaveLength(1);
		const p = net.pushes[0] as { ref: string; url: string; onAuth: () => { username: string; password: string } };
		expect(p.ref).toBe('main');
		expect(p.onAuth()).toEqual({ username: 'x', password: 'art_v1_SECRETVALUE' });
		expect(log.minted).toEqual([['write', 300]]);
		expect(log.revoked).toEqual(['tok-1']);
		expect(log.disposed).toBeGreaterThan(0);
	});
	it('later saves: shallow single-branch clone, the new commit sits on top of the remote head', async () => {
		const { art, log } = fakeArtifacts();
		const r = await commitOutput(art, 'outputs/drinks.md', '# v2\n', 'Update outputs/drinks.md (v2)');
		expect(r.firstCommit).toBe(false);
		expect(net.clones[0]).toMatchObject({ ref: 'main', singleBranch: true, depth: 1, noTags: true });
		const fs = (net.clones[0] as { fs: MemoryFS }).fs;
		const commits = await git.log({ fs, dir: '/repo', ref: 'main' });
		expect(commits.map((c) => c.commit.message.trim())).toEqual(['Update outputs/drinks.md (v2)', 'older']);
		expect(commits[0].oid).toBe(r.sha);
		const files = await git.listFiles({ fs, dir: '/repo', ref: 'main' });
		expect(files.sort()).toEqual(['outputs/drinks.md', 'outputs/older.md']);
		expect(log.revoked).toEqual(['tok-1']);
	});
	it('regression (live 2026-11-02): last_push_at stays null after a push, so main\u2019s log decides; v2 clones and stacks on v1', async () => {
		const { art } = fakeArtifacts({ lastPushAt: null, head: true });
		const r = await commitOutput(art, 'outputs/drinks.md', '# v2\n', 'Update outputs/drinks.md (v2)');
		expect(r.firstCommit).toBe(false);
		expect(net.clones).toHaveLength(1);
		const fs = (net.clones[0] as { fs: MemoryFS }).fs;
		expect((await git.log({ fs, dir: '/repo', ref: 'main' })).map((c) => c.commit.message.trim())).toEqual(['Update outputs/drinks.md (v2)', 'older']);
	});
	it('a rejected push maps to artifacts_conflict and the token is still revoked', async () => {
		const { art, log } = fakeArtifacts();
		net.pushThrows = Object.assign(new Error('Push rejected because it was not a simple fast-forward'), { code: 'PushRejectedError' });
		await expect(commitOutput(art, 'outputs/a.md', 'x', 'm')).rejects.toThrow('artifacts_conflict');
		expect(log.revoked).toEqual(['tok-1']);
		net.pushThrows = null;
		net.pushResult = { ok: false, error: 'boom' };
		await expect(commitOutput(art, 'outputs/a.md', 'x', 'm')).rejects.toThrow('artifacts_push_failed');
	});
	it('refuses bad paths and oversized files before touching the repo', async () => {
		const { art, log } = fakeArtifacts();
		await expect(commitOutput(art, '../x.md', 'x', 'm')).rejects.toThrow('artifacts_bad_path');
		await expect(commitOutput(art, 'outputs/a.md', 'x'.repeat(70_000), 'm')).rejects.toThrow('artifacts_too_large');
		expect(log.minted).toHaveLength(0);
	});
	it('reads a version through the binding (validated sha + path only)', async () => {
		const sha = 'a'.repeat(40);
		const { art, log } = fakeArtifacts({ files: { [`${sha}:outputs/a.md`]: 'v1 text' } });
		expect(await readVersion(art, sha, 'outputs/a.md')).toBe('v1 text');
		expect(await readVersion(art, 'main', 'outputs/a.md')).toBeNull();
		expect(await readVersion(art, sha, '../etc')).toBeNull();
		expect(log.reads).toHaveLength(1);
	});
});
