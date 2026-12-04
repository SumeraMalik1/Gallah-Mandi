// The shop's books on disk, owned by one Engine. Electron-free so it can be
// tested in plain Node. Saves atomically after every change and keeps one copy
// per day (newest 30) in the backups folder.
import fs from 'node:fs';
import path from 'node:path';
import type { SqlJsStatic } from 'sql.js';
import { Engine } from '../src/core/engine';
import { dispatch, CallResult } from '../src/core/api';

export class ShopStore {
  engine: Engine;
  dbPath: string;
  backupDir: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(private SQL: SqlJsStatic, public dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, 'shop.db');
    this.backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(this.backupDir, { recursive: true });
    const bytes = fs.existsSync(this.dbPath) ? fs.readFileSync(this.dbPath) : null;
    this.engine = this.open(bytes ? new Uint8Array(bytes) : null);
    if (!bytes) this.saveNow();
  }

  private open(bytes: Uint8Array | null) {
    const e = new Engine(this.SQL, bytes);
    e.onChange = () => this.scheduleSave();
    return e;
  }

  call(fn: string, args: any): CallResult {
    return dispatch(this.engine, fn, args);
  }

  scheduleSave() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveNow(), 120);
  }

  saveNow() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const bytes = this.engine.db.export();
    const tmp = this.dbPath + '.tmp';
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, this.dbPath);
    this.dailyBackup(bytes);
  }

  private dailyBackup(bytes: Uint8Array) {
    const day = new Date().toISOString().slice(0, 10);
    const file = path.join(this.backupDir, `shop-${day}.db`);
    fs.writeFileSync(file, bytes);  // the day's copy always holds that day's latest state
    const all = fs.readdirSync(this.backupDir).filter((f) => /^shop-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    for (const old of all.slice(0, -30)) fs.rmSync(path.join(this.backupDir, old), { force: true });
  }

  exportDb(): Uint8Array {
    return this.engine.db.export();
  }

  importDb(bytes: Uint8Array): CallResult {
    try {
      const test = new Engine(this.SQL, bytes);
      if (!test.db.val(`SELECT value FROM meta WHERE key='schema'`)) return { ok: false, error: 'This is not a Mandi Khata backup file.' };
      // keep the current books before replacing them
      fs.writeFileSync(path.join(this.backupDir, `before-restore-${Date.now()}.db`), this.engine.db.export());
      this.engine = this.open(bytes);
      this.saveNow();
      return { ok: true, data: true };
    } catch (e: any) {
      return { ok: false, error: 'Could not open that file: ' + e.message };
    }
  }
}
