import { describe, expect, it } from 'vitest';
import { CLOUDFLARED_SHA256, CLOUDFLARED_URL, LEDGER_IMAGE, LEDGER_SEED_SQL, ledgerBootScript, parseBootFile, redactLog } from '../src/ledger';
import { readFileSync } from 'node:fs';

describe('ledger container boot script', () => {
	const s = ledgerBootScript();
	it('pins the image and verifies cloudflared before running it', () => {
		expect(LEDGER_IMAGE).toMatch(/^docker\.io\/library\/postgres:17\.\d+-trixie$/);
		expect(CLOUDFLARED_SHA256).toMatch(/^[0-9a-f]{64}$/);
		expect(s).toContain(CLOUDFLARED_URL);
		expect(s.indexOf('sha256sum -c')).toBeGreaterThan(s.indexOf('curl -fsSL'));
		expect(s.indexOf('sha256sum -c')).toBeLessThan(s.indexOf('exec /usr/local/bin/cloudflared'));
		expect(s).toContain('set -euo pipefail');
	});
	it('Postgres is loopback-only, TLS-only for the app role, and rejects everything else', () => {
		expect(s).toContain("listen_addresses = '\"'\"'127.0.0.1'\"'\"'");
		expect(s).toContain('ssl = on');
		expect(s).toContain("'hostssl ledger cfplat_app 127.0.0.1/32 scram-sha-256'");
		expect(s).toContain("'host all all 0.0.0.0/0 reject'");
		expect(s).not.toMatch(/\btrust\b/);
	});
	it('never carries a secret: the password comes from the env via \\getenv and is unset before cloudflared runs', () => {
		expect(s).not.toMatch(/PASSWORD\s*=|TUNNEL_TOKEN\s*=|eyJ[A-Za-z0-9_-]{10,}/);
		expect(LEDGER_SEED_SQL).toContain('\\getenv pw PG_APP_PASSWORD');
		expect(LEDGER_SEED_SQL).toContain("PASSWORD :'pw'");
		expect(s.indexOf('unset PG_APP_PASSWORD')).toBeLessThan(s.indexOf('exec /usr/local/bin/cloudflared'));
		expect(s).toContain("log_statement = '\"'\"'none'\"'\"'");
	});
	it('the app role is append-only and least-privilege', () => {
		expect(LEDGER_SEED_SQL).toContain('NOSUPERUSER NOCREATEDB NOCREATEROLE');
		expect(LEDGER_SEED_SQL).toContain('GRANT SELECT, INSERT ON core_accounts, core_postings TO cfplat_app;');
		expect(LEDGER_SEED_SQL).not.toMatch(/GRANT[^;]*(UPDATE|DELETE|TRUNCATE|ALL PRIVILEGES)[^;]*cfplat_app/);
		expect(LEDGER_SEED_SQL).toContain('REVOKE ALL ON SCHEMA public FROM PUBLIC;');
	});
	it('the wrangler config matches the pinned image and cost guards', () => {
		// whitespace-insensitive: `wrangler hyperdrive create` reformats this file
		const cfg = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/\s+/g, ' ').replace(/\[ /g, '[').replace(/ \]/g, ']');
		expect(cfg).toContain(`"class_name": "CfplatLedger", "image": "${LEDGER_IMAGE}", "instance_type": "basic", "max_instances": 1`);
		expect(cfg).toContain('"new_sqlite_classes": ["CfplatLedger"]');
		// least privilege: only cfplat-bank binds the ledger's Hyperdrive config (wrangler offers to add it here; it must not)
		expect(cfg).not.toContain('"hyperdrive"');
	});
});

describe('boot log redaction', () => {
	it('removes secret values, token-shaped strings and SQL password literals; keeps the SHA-256 and the tail', () => {
		const pw = 'a3f9c1d2e4b5a6978877665544332211aabbccddeeff0011';
		const tok = 'eyJhIjoiMjdlMzQ1NjIyZTFmNTBkYjRkOTViNjMyNTViNzcxOWQiLCJ0IjoiNGQ4MzkifQ==';
		const log = `== apt\nE: failed\nLINE 1: CREATE ROLE cfplat_app LOGIN PASSWORD '${pw}' NOSUPERUSER\nerr ${pw}\ntoken ${tok}\n${CLOUDFLARED_SHA256}  /usr/local/bin/cloudflared: FAILED\n\u001b[31mred\u001b[0m`;
		const out = redactLog(log, [pw, tok]);
		expect(out).not.toContain(pw);
		expect(out).not.toContain(tok);
		expect(out).not.toMatch(/eyJ[A-Za-z0-9]{10,}/);
		expect(out).toContain("PASSWORD '[redacted]'");
		expect(out).toContain(CLOUDFLARED_SHA256);
		expect(out).not.toMatch(/\u001b/);
		expect(redactLog('x'.repeat(10) + 'y'.repeat(3000), [], 100).length).toBeLessThanOrEqual(101);
		expect(redactLog('ok', [undefined, 'short'])).toBe('ok');
	});
	it('the boot script writes stage markers and failure context to the log', () => {
		const s = ledgerBootScript();
		expect(s).toContain('export PATH=/usr/lib/postgresql/17/bin:');
		expect(s).toContain("printf '== %s\\n' \"$1\" >> /tmp/boot.log");
		expect(s).toContain('tail -n 25 /tmp/pg.log >> /tmp/boot.log');
		expect(s.indexOf('install -d -o postgres -g postgres -m 2775 /var/run/postgresql')).toBeLessThan(s.indexOf('pg_ctl -D'));
	});
});

describe('boot stage parsing', () => {
	it('reads stages and failures, rejects junk', () => {
		expect(parseBootFile('1730000000 seed\n')).toEqual({ stage: 'seed' });
		expect(parseBootFile('1730000000 tunnel')).toEqual({ stage: 'tunnel' });
		expect(parseBootFile('1730000000 failed:cloudflared')).toEqual({ stage: 'failed', failedAt: 'cloudflared' });
		expect(parseBootFile('')).toEqual({ stage: 'unknown' });
		expect(parseBootFile('rm -rf /')).toEqual({ stage: 'unknown' });
		expect(parseBootFile('1 failed:evil')).toEqual({ stage: 'failed', failedAt: 'unknown' });
	});
});
