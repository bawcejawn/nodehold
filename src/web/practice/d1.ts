// A tiny stand-in for Cloudflare D1, built on SQLite running in the browser
// (sql.js). Practice mode only: it lets the real game server code run in the page.
import type { Database, SqlValue } from 'sql.js';

type Row = Record<string, unknown>;

function toSql(v: unknown): SqlValue {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
  return String(v);
}

class Statement {
  constructor(
    private db: Database,
    private onWrite: () => void,
    readonly sql: string,
    readonly params: SqlValue[] = [],
  ) {}

  bind(...values: unknown[]): Statement {
    return new Statement(this.db, this.onWrite, this.sql, values.map(toSql));
  }

  rows(): Row[] {
    const stmt = this.db.prepare(this.sql);
    try {
      stmt.bind(this.params);
      const out: Row[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as Row);
      return out;
    } finally {
      stmt.free();
    }
  }

  async first<T = Row>(col?: string): Promise<T | null> {
    const row = this.rows()[0];
    if (!row) return null;
    return (col ? row[col] : row) as T;
  }

  async all<T = Row>(): Promise<{ results: T[]; success: true; meta: { changes: number } }> {
    const results = this.rows() as T[];
    return { results, success: true, meta: { changes: this.db.getRowsModified() } };
  }

  async run(): Promise<{ results: Row[]; success: true; meta: { changes: number } }> {
    const results = this.rows();
    const changes = this.db.getRowsModified();
    this.onWrite();
    return { results, success: true, meta: { changes } };
  }

  /** Used inside batch: run without saving after each statement. */
  runRaw(): { results: Row[]; success: true; meta: { changes: number } } {
    const results = this.rows();
    return { results, success: true, meta: { changes: this.db.getRowsModified() } };
  }
}

export function makeD1(db: Database, onWrite: () => void): D1Database {
  const d1 = {
    prepare(sql: string) {
      return new Statement(db, onWrite, sql);
    },
    async batch(statements: Statement[]) {
      db.exec('BEGIN');
      try {
        const out = statements.map((s) => s.runRaw());
        db.exec('COMMIT');
        onWrite();
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
      onWrite();
      return { count: 1, duration: 0 };
    },
  };
  return d1 as unknown as D1Database;
}
