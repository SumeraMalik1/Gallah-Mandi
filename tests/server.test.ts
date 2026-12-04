import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { ShopStore } from '../electron/store';
import { startServer } from '../electron/server';

test('Windows store: saves to disk, keeps a daily backup, survives restart; Wi-Fi API needs the PIN', async () => {
  const SQL = await initSqlJs();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-'));
  const web = fs.mkdtempSync(path.join(os.tmpdir(), 'mkweb-'));
  fs.writeFileSync(path.join(web, 'index.html'), '<html><head></head><body>app</body></html>');
  const store = new ShopStore(SQL, dir);
  assert.ok(store.call('demo.load', {}).ok);
  store.saveNow();
  assert.ok(fs.existsSync(path.join(dir, 'shop.db')));
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).some((f) => f.startsWith('shop-')));

  const tb1 = store.call('reports.trialBalance', {}).data.totalDr;
  const again = new ShopStore(SQL, dir);
  assert.equal(again.call('reports.trialBalance', {}).data.totalDr, tb1);

  const server = startServer(store, web, 0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const port = (server.address() as any).port;
  const api = (body: any, pin?: string) => fetch(`http://127.0.0.1:${port}/api`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(pin ? { 'X-Pin': pin } : {}) }, body: JSON.stringify(body),
  });
  try {
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    assert.match(html, /__MANDI_SERVED__/);
    assert.equal((await api({ fn: 'reports.dashboard', args: {} })).status, 401);      // no PIN set yet
    store.call('settings.save', { lanPin: '4321' });
    assert.equal((await api({ fn: 'reports.dashboard', args: {} }, '0000')).status, 401);
    const ok = await (await api({ fn: 'reports.dashboard', args: {} }, '4321')).json();
    assert.ok(ok.ok && ok.data.salesCount >= 1);
    const denied = await (await api({ fn: 'settings.save', args: { lanPin: '1' } }, '4321')).json();
    assert.equal(denied.code, 'DENIED');
    // a phone's entry lands in the same books
    const ittefaq = store.engine.db.val(`SELECT id FROM parties WHERE name LIKE 'Ittefaq%'`);
    const r = await (await api({ fn: 'money.save', args: { kind: 'receipt', date: store.engine.today(), partyId: ittefaq, amount: 1000 } }, '4321')).json();
    assert.ok(r.ok, r.error);
    assert.equal(store.engine.db.val(`SELECT created_by FROM vouchers WHERE id=?`, [r.data.id]), 'phone');
  } finally {
    server.close();
  }
  // restore rejects junk, accepts a real backup
  assert.equal(store.importDb(new Uint8Array([1, 2, 3])).ok, false);
  assert.ok(store.importDb(again.exportDb()).ok);
  assert.ok(store.call('reports.accountsCheck', {}).data.ok);
});
