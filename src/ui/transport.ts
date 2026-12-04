// How the screens reach the books.
//   • Windows app  → Electron IPC to the engine in the main process (file on disk)
//   • Phone/tablet → "This device" (engine in the app, saved on the phone)
//                    or "Shop computer" (HTTP to the Windows app over shop Wi-Fi)
//   • Browser      → engine in the page, saved in the browser (preview / trial)
import type { CallResult } from '../core/api';

export class ApiError extends Error {
  constructor(message: string, public code = 'ERROR', public extra?: any) { super(message); }
}

export interface Api {
  kind: 'local' | 'ipc' | 'remote';
  call<T = any>(fn: string, args?: any): Promise<T>;
  exportDb?(): Promise<Uint8Array>;
  importDb?(bytes: Uint8Array): Promise<void>;
  resetDb?(): Promise<void>;
  info?(): Promise<any>;
}

function unwrap(r: CallResult) {
  if (!r.ok) throw new ApiError(r.error || 'Error', r.code, r.extra);
  return r.data;
}

// ------------------------------------------------------------ local (engine in this page)
type Persist = { load(): Promise<Uint8Array | null>; save(b: Uint8Array): Promise<void>; label: string };

function idbPersist(): Persist {
  const open = () => new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('mandi-khata', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return {
    label: 'this browser',
    async load() {
      const db = await open();
      return new Promise((res) => {
        const q = db.transaction('files').objectStore('files').get('shop.db');
        q.onsuccess = () => res(q.result ? new Uint8Array(q.result) : null); q.onerror = () => res(null);
      });
    },
    async save(b) {
      const db = await open();
      await new Promise<void>((res, rej) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(b, 'shop.db');
        tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
      });
    },
  };
}

function memoryPersist(): Persist {
  return { label: 'this page only (not saved — browser storage is blocked)', async load() { return null; }, async save() { /* nothing */ } };
}

async function capacitorPersist(): Promise<Persist | null> {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return null;
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  let lastBackupDay = '';
  return {
    label: 'this phone',
    async load() {
      try { const r = await Filesystem.readFile({ path: 'shop.db', directory: Directory.Data }); return un64(r.data as string); }
      catch { return null; }
    },
    async save(b) {
      const data = b64(b);
      await Filesystem.writeFile({ path: 'shop.db.tmp', directory: Directory.Data, data });
      await Filesystem.rename({ from: 'shop.db.tmp', to: 'shop.db', directory: Directory.Data, toDirectory: Directory.Data });
      const day = new Date().toISOString().slice(0, 10);
      if (day !== lastBackupDay) {           // one copy per day, keep the newest 14
        lastBackupDay = day;
        await Filesystem.writeFile({ path: `backups/shop-${day}.db`, directory: Directory.Data, data, recursive: true });
        try {
          const list = await Filesystem.readdir({ path: 'backups', directory: Directory.Data });
          const old = list.files.map((f: any) => f.name).sort().slice(0, -14);
          for (const n of old) await Filesystem.deleteFile({ path: `backups/${n}`, directory: Directory.Data });
        } catch { /* ignore */ }
      }
    },
  };
}

export async function localApi(): Promise<Api> {
  const [{ default: initSqlJs }, { default: wasmUrl }, { Engine }, { dispatch }] = await Promise.all([
    import('sql.js'), import('sql.js/dist/sql-wasm-browser.wasm?url'), import('../core/engine'), import('../core/api'),
  ]);
  let SQL: any;
  try {
    SQL = await initSqlJs({ locateFile: () => wasmUrl });
  } catch {
    // WebAssembly blocked (locked-down browsers / embedded previews): use the pure-JS build
    const asm: any = await import('sql.js/dist/sql-asm.js');
    SQL = await (asm.default || asm)();
  }
  let persist = (await capacitorPersist().catch(() => null)) || idbPersist();
  let saved: Uint8Array | null = null;
  try { saved = await persist.load(); } catch { persist = memoryPersist(); }
  let engine = new Engine(SQL, saved);
  let timer: any = null;
  const saveNow = async () => { timer = null; try { await persist.save(engine.db.export()); } catch { persist = memoryPersist(); } };
  const attach = () => { engine.onChange = () => { clearTimeout(timer); timer = setTimeout(saveNow, 150); }; };
  attach();
  window.addEventListener('beforeunload', () => { if (timer) { clearTimeout(timer); void saveNow(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) { clearTimeout(timer); void saveNow(); } });
  return {
    kind: 'local',
    async call(fn, args) { return unwrap(dispatch(engine, fn, args)); },
    async exportDb() { return engine.db.export(); },
    async importDb(bytes) {
      const test = new Engine(SQL, bytes);        // throws if not a valid shop file
      if (!test.db.val(`SELECT value FROM meta WHERE key='schema'`)) throw new ApiError('This is not a Mandi Khata backup file.');
      engine = test; attach(); await saveNow();
    },
    async resetDb() { engine = new Engine(SQL, null); attach(); await saveNow(); },
    async info() { return { where: persist.label }; },
  };
}

// ------------------------------------------------------------ Windows app (Electron preload exposes window.mandi)
declare global { interface Window { mandi?: { call(fn: string, args: any): Promise<CallResult>; exportDb(): Promise<Uint8Array>; importDb(b: Uint8Array): Promise<CallResult>; info(): Promise<any>; } } }

export function ipcApi(): Api | null {
  const m = window.mandi;
  if (!m) return null;
  return {
    kind: 'ipc',
    async call(fn, args) { return unwrap(await m.call(fn, args ?? {})); },
    exportDb: () => m.exportDb(),
    async importDb(b) { unwrap(await m.importDb(b)); },
    info: () => m.info(),
  };
}

// ------------------------------------------------------------ phone → shop computer over Wi-Fi
export function remoteApi(base: string, pin: string): Api {
  const url = base.replace(/\/+$/, '');
  return {
    kind: 'remote',
    async call(fn, args) {
      let r: Response;
      try {
        r = await fetch(`${url}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pin': pin }, body: JSON.stringify({ fn, args: args ?? {} }) });
      } catch {
        throw new ApiError(`Cannot reach the shop computer at ${url}. Check that it is on, the app is open, and this phone is on the shop Wi-Fi.`, 'OFFLINE');
      }
      if (r.status === 401) throw new ApiError('Wrong PIN for the shop computer.', 'PIN');
      return unwrap(await r.json());
    },
    async info() { return { where: url }; },
  };
}

export interface DeviceMode { mode: 'local' | 'remote'; url?: string; pin?: string }
export const getDeviceMode = (): DeviceMode => { try { return JSON.parse(localStorage.getItem('mk.device') || '') || { mode: 'local' }; } catch { return { mode: 'local' }; } };
export const setDeviceMode = (m: DeviceMode) => localStorage.setItem('mk.device', JSON.stringify(m));

export async function connect(): Promise<Api> {
  const ipc = ipcApi();
  if (ipc) return ipc;
  // a page served by the shop computer itself (phone browser on shop Wi-Fi)
  if ((window as any).__MANDI_SERVED__) return remoteApi(location.origin, getDeviceMode().pin || '');
  const m = getDeviceMode();
  if (m.mode === 'remote' && m.url) return remoteApi(m.url, m.pin || '');
  return localApi();
}
