import initSqlJs from 'sql.js';
import { Engine } from '../src/core/engine';
import { dispatch } from '../src/core/api';

export async function newEngine(bytes?: Uint8Array) {
  const SQL = await initSqlJs();
  return new Engine(SQL, bytes);
}
export function call(e: Engine, fn: string, args: any = {}) {
  const r = dispatch(e, fn, args);
  if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code });
  return r.data;
}
