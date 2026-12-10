/**
 * Minimal D1-compatible shim over node:sqlite (test-only). Same SQLite engine family as D1, so CHECK constraints,
 * INSERT … SELECT … WHERE guards, RETURNING and batch-as-transaction semantics are exercised for real.
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

type Row = Record<string, unknown>;

class Stmt {
	constructor(
		private db: DatabaseSync,
		readonly sql: string,
		readonly params: unknown[] = [],
	) {}
	bind(...p: unknown[]): Stmt {
		return new Stmt(this.db, this.sql, p);
	}
	private norm(): Array<string | number | null> {
		return this.params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v as string | number | null)));
	}
	exec(): { results: Row[]; changes: number } {
		const st = this.db.prepare(this.sql);
		if (/^\s*(SELECT|WITH)/i.test(this.sql) || /RETURNING/i.test(this.sql)) {
			const rows = st.all(...this.norm()) as Row[];
			return { results: rows.map((r) => ({ ...r })), changes: /RETURNING/i.test(this.sql) ? rows.length : 0 };
		}
		const r = st.run(...this.norm());
		return { results: [], changes: Number(r.changes) };
	}
	async first<T = Row>(): Promise<T | null> {
		return (this.exec().results[0] as T) ?? null;
	}
	async all<T = Row>(): Promise<{ results: T[] }> {
		return { results: this.exec().results as T[] };
	}
	async run(): Promise<{ meta: { changes: number } }> {
		return { meta: { changes: this.exec().changes } };
	}
}

export class SqliteD1 {
	readonly db = new DatabaseSync(':memory:');
	constructor(schemaFile?: string) {
		if (schemaFile) {
			this.db.exec(readFileSync(schemaFile, 'utf8'));
		}
	}
	prepare(sql: string): Stmt {
		return new Stmt(this.db, sql);
	}
	/** D1 batch(): one transaction; any failure rolls back the whole batch and rejects. */
	async batch(stmts: Stmt[]): Promise<Array<{ results: Row[]; meta: { changes: number } }>> {
		this.db.exec('BEGIN');
		try {
			const out = stmts.map((s) => {
				const r = s.exec();
				return { results: r.results, meta: { changes: r.changes } };
			});
			this.db.exec('COMMIT');
			return out;
		} catch (e) {
			this.db.exec('ROLLBACK');
			throw e;
		}
	}
	q<T = Row>(sql: string, ...p: Array<string | number | null>): T[] {
		return (this.db.prepare(sql).all(...p) as Row[]).map((r) => ({ ...r })) as T[];
	}
}
