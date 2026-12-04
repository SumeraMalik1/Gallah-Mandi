// Thin wrapper over a sql.js Database. The same SQLite engine (WebAssembly)
// runs in the Windows app, the Android app, the browser preview and the tests,
// so every platform keeps identical books.
import type { Database, SqlValue } from 'sql.js';

export type Row = Record<string, any>;

export class Db {
  private depth = 0;
  dirty = false;
  constructor(public raw: Database) {
    raw.run('PRAGMA foreign_keys = ON');
  }

  run(sql: string, params: any[] = []): void {
    this.raw.run(sql, params.map(norm));
    this.dirty = true;
  }

  insert(sql: string, params: any[] = []): number {
    this.run(sql, params);
    return Number(this.get('SELECT last_insert_rowid() AS id')!.id);
  }

  all<T = Row>(sql: string, params: SqlValue[] = []): T[] {
    const st = this.raw.prepare(sql);
    try {
      st.bind(params.map(norm));
      const out: T[] = [];
      while (st.step()) out.push(st.getAsObject() as T);
      return out;
    } finally {
      st.free();
    }
  }

  get<T = Row>(sql: string, params: SqlValue[] = []): T | undefined {
    return this.all<T>(sql, params)[0];
  }

  val(sql: string, params: SqlValue[] = []): any {
    const r = this.get(sql, params);
    return r ? Object.values(r)[0] : undefined;
  }

  /** Run fn inside a transaction (nested calls use savepoints). Any throw rolls back. */
  tx<T>(fn: () => T): T {
    const sp = `sp${this.depth}`;
    if (this.depth === 0) this.raw.run('BEGIN');
    else this.raw.run(`SAVEPOINT ${sp}`);
    this.depth++;
    try {
      const r = fn();
      this.depth--;
      if (this.depth === 0) this.raw.run('COMMIT');
      else this.raw.run(`RELEASE ${sp}`);
      this.dirty = true;
      return r;
    } catch (e) {
      this.depth--;
      if (this.depth === 0) this.raw.run('ROLLBACK');
      else { this.raw.run(`ROLLBACK TO ${sp}`); this.raw.run(`RELEASE ${sp}`); }
      throw e;
    }
  }

  export(): Uint8Array {
    return this.raw.export();
  }
}

function norm(v: any): SqlValue {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v !== null && typeof v === 'object' && !(v instanceof Uint8Array)) return JSON.stringify(v);
  return v;
}

/** A user-facing error: shown to the person as-is (already in plain words). */
export class UserError extends Error {
  constructor(message: string, public code = 'USER', public data?: any) {
    super(message);
  }
}

export const J = <T = any>(s: any, d: T): T => {
  if (s === null || s === undefined || s === '') return d;
  if (typeof s !== 'string') return s as T;
  try { return JSON.parse(s); } catch { return d; }
};
