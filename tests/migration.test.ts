import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { newEngine, call } from './helpers';

// tests/fixtures/v1-demo.db was written by Mandi Khata 1.0 (sample books + a shop katt of 0.5 kg/maund)
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures');

test('1.0 books open in 2.0 with every posted figure unchanged and the old katt moved to the Katt deduction', async () => {
  const before = JSON.parse(fs.readFileSync(path.join(dir, 'v1-demo.json'), 'utf8'));
  const e = await newEngine(new Uint8Array(fs.readFileSync(path.join(dir, 'v1-demo.db'))));
  assert.equal(e.db.val(`SELECT value FROM meta WHERE key='schema'`), '2');
  // ledger untouched
  assert.equal(call(e, 'reports.trialBalance').totalDr, before.totalDr);
  const rafiq = Number(e.db.val(`SELECT id FROM parties WHERE name LIKE 'Rafiq%'`));
  assert.equal(call(e, 'reports.ledger', { partyId: rafiq }).closing, before.rafiqClosing);
  // lots: Net Weight is now Gross − Tare; the old katt stays as the difference to the farmer's weight
  for (const old of before.lines) {
    const l = e.db.get<any>('SELECT * FROM sale_lines WHERE id=?', [old.id]);
    assert.equal(Math.round((l.net_kg - (old.net_kg + old.katt_kg)) * 1000), 0);
    assert.equal(Math.round((l.gross_kg - l.tare_kg - l.net_kg) * 1000), 0);
    assert.equal(l.farmer_kg, old.net_kg);
    assert.equal(l.amount, old.amount);
    assert.equal(l.gross_amount, old.amount);
  }
  // old shop katt + paddy katt rule now belong to the Katt deduction type
  const katt = e.deductionTypes().find((d) => d.code === 'KATT')!;
  assert.equal(katt.value, 0.5);
  assert.equal(katt.method, 'kg_per_maund');
  assert.equal(Number(e.db.val(`SELECT COUNT(*) FROM rules WHERE target='weight:katt'`)), 0);
  assert.equal(Number(e.db.val(`SELECT COUNT(*) FROM rules WHERE target=?`, [`ded:${katt.id}`])), 1);
  // new kinds, accounts and charges arrived; old checks still all pass
  assert.ok(e.db.val(`SELECT 1 FROM accounts WHERE role='ded_diff'`));
  assert.ok(e.db.val(`SELECT 1 FROM charge_types WHERE code='DHARMADA'`));
  assert.equal(e.db.val(`SELECT category FROM charge_types WHERE code='ARHAT'`), 'commission');
  call(e, 'parties.save', { kind: 'transporter', name: 'New transporter' });
  const chk = call(e, 'reports.accountsCheck');
  assert.ok(chk.ok, JSON.stringify(chk.checks.filter((c: any) => !c.ok)));
  // and a new sale + statement work on the upgraded books
  const ids = call(e, 'bills.pendingLines', {}).filter((l: any) => l.farmer_id === Number(e.db.val(`SELECT id FROM parties WHERE name LIKE 'Aslam%' OR name LIKE 'Muhammad Aslam%'`)));
  if (ids.length) call(e, 'bills.save', { farmerId: ids[0].farmer_id, date: e.today(), lineIds: ids.map((l: any) => l.id), confirm: true });
  assert.ok(call(e, 'reports.accountsCheck').ok);
  // reopening does not convert twice
  const again = await newEngine(e.db.export());
  const l1 = before.lines[0];
  assert.equal(Math.round(again.db.val('SELECT net_kg FROM sale_lines WHERE id=?', [l1.id]) * 1000), Math.round((l1.net_kg + l1.katt_kg) * 1000));
});

test('registers: every canonical register returns rows on sample books', async () => {
  const e = await newEngine();
  call(e, 'demo.load');
  assert.ok(call(e, 'reports.saleRegister', {}).rows.length >= 9);
  assert.ok(call(e, 'reports.purchaseRegister', {}).rows.length >= 5);
  assert.ok(call(e, 'reports.deductionRegister', {}).rows.some((r: any) => r.name.includes('Katt')));
  const comm = call(e, 'reports.commissionRegister', {});
  assert.ok(comm.farmerTotal > 0 && comm.buyerTotal > 0);
  assert.ok(call(e, 'reports.voucherRegister', { kind: 'receipt' }).rows.length >= 2);
  assert.ok(call(e, 'reports.voucherRegister', { kind: 'expense' }).byHead.length >= 2);
  const adv = call(e, 'reports.advanceRegister', {});
  assert.equal(adv.rows.length, 1);
  assert.ok(call(e, 'reports.dailyTransactions', {}).rows.length > 5);
  const from = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10);
  const ds = call(e, 'reports.dailySummary', { from });
  assert.ok(ds.days.length >= 4);
  const last = ds.days[ds.days.length - 1];
  assert.equal(last.closing, last.opening + last.cashIn - last.cashOut);
});
