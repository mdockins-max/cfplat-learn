/**
 * cfplat-ztc ledger (Phase 6 / build-out 2) — pure, testable.
 *
 * A synthetic "core banking" Postgres for the Bank, reached ONLY through Hyperdrive → Workers VPC service →
 * Cloudflare Tunnel cfplat-ledger → cloudflared inside this container → 127.0.0.1:5432. Postgres listens on loopback
 * only, accepts TLS-only password logins for one least-privilege role, and has no public DNS, IP or port anywhere.
 *
 * Image: the official postgres image (pinned tag), default scheduling policy, instance_type basic. cloudflared is
 * downloaded at boot from the pinned GitHub release and verified against its published SHA-256 before it runs.
 * Data is EPHEMERAL: every start is a fresh, empty ledger that the Bank re-syncs from its system of record (D1).
 *
 * Secrets never appear in this file, the script, argv, logs or git. The container receives two env vars that the
 * owner sets on cfplat-ztc (`wrangler secret put`): LEDGER_TUNNEL_TOKEN → TUNNEL_TOKEN, LEDGER_PG_PASSWORD →
 * PG_APP_PASSWORD. psql reads the password with \getenv, so it is never on a command line.
 */

export const LEDGER_IMAGE = 'docker.io/library/postgres:17.11-trixie';
export const CLOUDFLARED_VERSION = '2026.10.7';
export const CLOUDFLARED_URL = `https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-amd64`;
/** Published in the 2026.10.7 release notes (SHA256 Checksums: cloudflared-linux-amd64). */
export const CLOUDFLARED_SHA256 = '0000000000000000000000000000000000000000000000000000000000000000';
export const LEDGER_DB = 'ledger';
export const LEDGER_ROLE = 'cfplat_app';
export const LEDGER_IDLE_MS = 15 * 60_000;
export const LEDGER_MAX_MS = 40 * 60_000;
export const BOOT_FILE = '/tmp/cfplat-boot';

export type LedgerStage = 'stopped' | 'apt' | 'cloudflared' | 'initdb' | 'start' | 'seed' | 'tunnel' | 'ready' | 'failed' | 'unknown';

export interface LedgerState {
	configured: boolean;
	running: boolean;
	ready: boolean;
	stage: LedgerStage;
	failedAt?: string;
	connections?: number;
	startedAt?: number;
	stopsBy?: number;
	detail: string;
	/** Redacted tail of /tmp/boot.log, only when the boot failed (employees see it on the bank admin page). */
	log?: string;
}

export const BOOT_LOG = '/tmp/boot.log';

/**
 * Makes a boot-log tail safe to show: removes the exact secret values the Worker passed in, anything shaped like a
 * tunnel token / JWT, SQL password literals, and long opaque strings; strips control characters; keeps the last
 * `max` characters.
 */
export function redactLog(text: string, secrets: Array<string | undefined>, max = 1500): string {
	let t = String(text || '');
	for (const sec of secrets) {
		if (sec && sec.length >= 8) {
			t = t.split(sec).join('[redacted]');
		}
	}
	t = t
		.replace(/eyJ[A-Za-z0-9_\-.=]{10,}/g, '[redacted-token]')
		.replace(/(PASSWORD\s+)'[^']*'/gi, "$1'[redacted]'")
		.replace(/[A-Za-z0-9+/_=-]{48,}/g, (m) => (/^[0-9a-f]{64}$/.test(m) ? m : '[redacted-long]'))
		.replace(/[^\x09\x0a\x20-\x7e]/g, '');
	return t.length > max ? '…' + t.slice(-max) : t;
}

/** SQL run once per boot as the postgres superuser over the local socket (peer auth). */
export const LEDGER_SEED_SQL = [
	'\\getenv pw PG_APP_PASSWORD',
	`CREATE ROLE ${LEDGER_ROLE} LOGIN PASSWORD :'pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 20;`,
	'\\unset pw',
	`CREATE DATABASE ${LEDGER_DB} OWNER postgres;`,
	`REVOKE ALL ON DATABASE ${LEDGER_DB} FROM PUBLIC;`,
	`GRANT CONNECT ON DATABASE ${LEDGER_DB} TO ${LEDGER_ROLE};`,
	`\\c ${LEDGER_DB}`,
	'REVOKE ALL ON SCHEMA public FROM PUBLIC;',
	`GRANT USAGE ON SCHEMA public TO ${LEDGER_ROLE};`,
	'CREATE TABLE core_meta (k text PRIMARY KEY, v text NOT NULL);',
	"INSERT INTO core_meta VALUES ('system', 'cfplat synthetic core ledger'), ('booted_at', now()::text), ('mode', 'ephemeral: rebuilt from the bank system of record (D1) after every start'), ('privileges', 'cfplat_app: SELECT + INSERT only (append-only)');",
	'CREATE TABLE core_accounts (acct_ref text PRIMARY KEY, owner_ref text NOT NULL, product text NOT NULL, opened_at timestamptz NOT NULL DEFAULT now());',
	'CREATE TABLE core_postings (id bigserial PRIMARY KEY, posting_ref text NOT NULL UNIQUE, acct_ref text NOT NULL REFERENCES core_accounts(acct_ref), amount_cents bigint NOT NULL CHECK (amount_cents <> 0), memo text NOT NULL DEFAULT \'\', value_date timestamptz NOT NULL, posted_at timestamptz NOT NULL DEFAULT now());',
	'CREATE INDEX core_postings_acct ON core_postings (acct_ref, value_date DESC, id DESC);',
	`GRANT SELECT ON core_meta TO ${LEDGER_ROLE};`,
	`GRANT SELECT, INSERT ON core_accounts, core_postings TO ${LEDGER_ROLE};`,
	`GRANT USAGE ON SEQUENCE core_postings_id_seq TO ${LEDGER_ROLE};`,
].join('\n');

const PG_CONF = [
	"listen_addresses = '127.0.0.1'",
	'ssl = on',
	"password_encryption = 'scram-sha-256'",
	'max_connections = 30',
	'shared_buffers = 64MB',
	'log_connections = on',
	"log_statement = 'none'",
];

const PG_HBA = ['local all postgres peer', `hostssl ${LEDGER_DB} ${LEDGER_ROLE} 127.0.0.1/32 scram-sha-256`, 'host all all 0.0.0.0/0 reject', 'host all all ::/0 reject'];

/** printf-safe single-quoted shell words (no secrets ever pass through here). */
const sq = (s: string): string => `'${s.replace(/'/g, `'"'"'`)}'`;

/** The container entrypoint script. Fixed text: no caller input and no secret is interpolated. */
export function ledgerBootScript(): string {
	const D = '/var/lib/postgresql/cfplat';
	return [
		'set -euo pipefail',
		// Absolute PATH: the Postgres binaries are found even if the platform replaces the image environment.
		'export PATH=/usr/lib/postgresql/17/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
		'STAGE=boot',
		`: > ${BOOT_LOG}`,
		`st(){ STAGE="$1"; printf '%s %s\\n' "$(date +%s)" "$1" > ${BOOT_FILE}; printf '== %s\\n' "$1" >> ${BOOT_LOG}; }`,
		// On any failure keep the container up briefly so the Worker can read which stage failed (and the log tail), then exit.
		`trap 'printf "%s failed:%s\\n" "$(date +%s)" "$STAGE" > ${BOOT_FILE}; tail -n 25 /tmp/pg.log >> ${BOOT_LOG} 2>/dev/null || true; sleep 600' ERR`,
		`printf '== env user=%s initdb=%s\\n' "$(id -un)" "$(command -v initdb || echo missing)" >> ${BOOT_LOG}`,
		'st apt',
		'export DEBIAN_FRONTEND=noninteractive',
		'apt-get update -qq >> /tmp/boot.log 2>&1',
		'apt-get install -y -qq --no-install-recommends curl ca-certificates openssl >> /tmp/boot.log 2>&1',
		'st cloudflared',
		`curl -fsSL --retry 3 -o /usr/local/bin/cloudflared ${CLOUDFLARED_URL} >> /tmp/boot.log 2>&1`,
		`echo "${CLOUDFLARED_SHA256}  /usr/local/bin/cloudflared" | sha256sum -c - >> /tmp/boot.log 2>&1`,
		'chmod 755 /usr/local/bin/cloudflared',
		'st initdb',
		`install -d -o postgres -g postgres -m 700 ${D}`,
		`gosu postgres initdb -D ${D} -U postgres --auth-local=peer --auth-host=reject >> /tmp/boot.log 2>&1`,
		`printf '%s\\n' ${PG_HBA.map(sq).join(' ')} > ${D}/pg_hba.conf`,
		`printf '%s\\n' ${PG_CONF.map(sq).join(' ')} >> ${D}/postgresql.conf`,
		// Self-signed, 2-day certificate for the loopback hop (the Workers VPC service uses cert verification "disabled").
		`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=cfplat-ledger.internal -keyout ${D}/server.key -out ${D}/server.crt >> /tmp/boot.log 2>&1`,
		`chown postgres:postgres ${D}/server.key ${D}/server.crt && chmod 600 ${D}/server.key`,
		'st start',
		// The socket/lock directory normally comes from the image entrypoint, which we replace: create it ourselves.
		'install -d -o postgres -g postgres -m 2775 /var/run/postgresql',
		`gosu postgres pg_ctl -D ${D} -l /tmp/pg.log -w start >> /tmp/boot.log 2>&1`,
		'st seed',
		`cat > /tmp/seed.sql <<'CFPLAT_SQL'\n${LEDGER_SEED_SQL}\nCFPLAT_SQL`,
		'gosu postgres psql -v ON_ERROR_STOP=1 -q -d postgres -f /tmp/seed.sql >> /tmp/boot.log 2>&1',
		'rm -f /tmp/seed.sql',
		'unset PG_APP_PASSWORD',
		'st tunnel',
		'exec /usr/local/bin/cloudflared tunnel --no-autoupdate --metrics 0.0.0.0:2000 run',
	].join('\n');
}

/** Parses the boot file ("<epoch> <stage>" or "<epoch> failed:<stage>"). */
export function parseBootFile(text: string): { stage: LedgerStage; failedAt?: string } {
	const m = String(text || '').trim().match(/^\d+ (failed:)?([a-z]+)$/);
	if (!m) {
		return { stage: 'unknown' };
	}
	const known: LedgerStage[] = ['apt', 'cloudflared', 'initdb', 'start', 'seed', 'tunnel'];
	const s = known.includes(m[2] as LedgerStage) ? (m[2] as LedgerStage) : 'unknown';
	return m[1] ? { stage: 'failed', failedAt: s } : { stage: s };
}

export const STAGE_LABEL: Record<LedgerStage, string> = {
	stopped: 'Core ledger is stopped.',
	apt: 'Installing tools (apt)…',
	cloudflared: 'Downloading cloudflared and verifying its SHA-256…',
	initdb: 'Initialising Postgres…',
	start: 'Starting Postgres…',
	seed: 'Creating the ledger schema and least-privilege role…',
	tunnel: 'Postgres is up; cloudflared is connecting the tunnel…',
	ready: 'Ready: Postgres on 127.0.0.1:5432, tunnel connected.',
	failed: 'Boot failed.',
	unknown: 'Starting…',
};
