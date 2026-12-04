import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newEngine, call } from './helpers';
import { roundStep, fmtMoney, fmtMaund } from '../src/core/units';

const D = '2026-11-20';

async function setup() {
  const e = await newEngine();
  const ct = (code: string) => Number(e.db.val('SELECT id FROM charge_types WHERE code=?', [code]));
  const crop = (n: string) => Number(e.db.val('SELECT id FROM crops WHERE name LIKE ?', [n + '%']));
  const farmer = call(e, 'parties.save', { kind: 'farmer', name: 'Aslam' });
  const farmer2 = call(e, 'parties.save', { kind: 'farmer', name: 'Rafiq' });
  const buyer = call(e, 'parties.save', { kind: 'buyer', name: 'Mill' });
  const broker = call(e, 'parties.save', { kind: 'broker', name: 'Dalal' });
  return { e, ct, crop, farmer, farmer2, buyer, broker, wheat: crop('Wheat'), rice: crop('Rice') };
}

test('units: rounding and formatting', () => {
  assert.equal(roundStep(1249, 100), 1200);
  assert.equal(roundStep(1250, 100), 1300);
  assert.equal(roundStep(1201, 100, 'up'), 1300);
  assert.equal(roundStep(1299, 500, 'down'), 1000);
  assert.equal(fmtMoney(123456700), '12,34,567');
  assert.equal(fmtMoney(-5050, 2), '-50.50');
  assert.equal(fmtMaund(1012.5), '25 M 12.5 Kg');
});

test('fresh books: chart of accounts, charges, crops seeded and empty ledger checks pass', async () => {
  const { e } = await setup();
  assert.ok(Number(e.db.val('SELECT COUNT(*) FROM accounts')) > 25);
  assert.ok(Number(e.db.val('SELECT COUNT(*) FROM charge_types')) >= 10);
  const chk = call(e, 'reports.accountsCheck');
  assert.ok(chk.ok, JSON.stringify(chk.checks.filter((c: any) => !c.ok)));
});

test('weights: Gross − Tare = Net; Gross Sale Amount = Net × rate; Katt is a separate deduction', async () => {
  const { e, farmer, buyer, wheat } = await setup();
  const katt = e.deductionTypes().find((d) => d.code === 'KATT')!;
  call(e, 'settings.save', { defaultTareKg: 1 });
  call(e, 'deductions.save', { ...katt, value: 0.5, method: 'kg_per_maund', enabled: 1 });
  const c = call(e, 'sales.calc', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 10, grossKg: 410, rate: 4000 }] });
  const l = c.lines[0];
  assert.equal(l.tareKg, 10);              // Tare Weight: 10 bags × 1 kg
  assert.equal(l.netKg, 400);              // Net Weight (Saaf Wazan) = Gross − Tare only
  assert.equal(l.grossAmount, 4000000);    // Gross Sale Amount = 10 maund × Rs 4,000
  const k = l.farmer.deductions.find((d: any) => d.code === 'KATT');
  assert.equal(k.kg, 5);                   // 0.5 kg in each of 10 maunds
  assert.equal(k.amount, 50000);           // valued at the auction rate: 5 kg = Rs 500
  assert.equal(l.farmerKg, 395);
  assert.equal(l.amount, 3950000);
  assert.equal(l.buyerAmount, 3950000);    // Katt applies to both settlements by default
  assert.equal(c.dedDiff, 0);
});

test('Katt and Watta are separate: own unit, sides, order and base; farmer-only Watta posts a balanced difference', async () => {
  const { e, farmer, buyer, wheat } = await setup();
  const t = (code: string) => e.deductionTypes().find((d) => d.code === code)!;
  call(e, 'deductions.save', { ...t('KATT'), kind: 'weight', method: 'pct_weight', value: 1, base: 'net', seq: 1, enabled: 1, applies_farmer: 1, applies_buyer: 1 });
  // Watta: 1 kg per maund on what is left after Katt, farmer side only
  call(e, 'deductions.save', { ...t('WATTA'), kind: 'weight', method: 'kg_per_maund', value: 1, base: 'running', seq: 2, enabled: 1, applies_farmer: 1, applies_buyer: 0 });
  const c = call(e, 'sales.calc', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 0, grossKg: 4000, rate: 4000 }] });
  const l = c.lines[0];
  const f = Object.fromEntries(l.farmer.deductions.map((d: any) => [d.code, d]));
  const b = Object.fromEntries(l.buyer.deductions.map((d: any) => [d.code, d]));
  assert.equal(f.KATT.kg, 40);             // 1% of 4,000 kg
  assert.equal(f.WATTA.kg, 3960 / 40);     // 1 kg per maund of the 3,960 kg left after Katt
  assert.equal(b.WATTA, undefined);        // not on the buyer's side
  assert.equal(l.farmerKg, 3960 - 99);
  assert.equal(l.buyerKg, 3960);
  assert.ok(c.dedDiff > 0);                // buyer pays for more weight than the farmer is credited
  // swapping the order changes the result: Watta first on full net, then Katt on the rest
  call(e, 'deductions.save', { ...t('WATTA'), kind: 'weight', method: 'kg_per_maund', value: 1, base: 'running', seq: 0, enabled: 1, applies_farmer: 1, applies_buyer: 0 });
  const c2 = call(e, 'sales.calc', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 0, grossKg: 4000, rate: 4000 }] });
  assert.equal(c2.lines[0].farmer.deductions.find((d: any) => d.code === 'WATTA').kg, 100);
  // post it: the difference goes to its own account and every check passes
  const s = call(e, 'sales.save', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 0, grossKg: 4000, rate: 4000 }] });
  const sale = call(e, 'sales.get', { id: s.id });
  const diffLine = sale.voucher.lines.find((x: any) => x.code === '4130');
  assert.equal(diffLine.cr, sale.ded_diff);
  assert.ok(call(e, 'reports.accountsCheck').ok);
  // the farmer's statement shows Gross Sale Amount, then the weight deductions, then charges
  const ids = call(e, 'bills.pendingLines', { farmerId: farmer }).map((x: any) => x.id);
  const bill = call(e, 'bills.calc', { farmerId: farmer, date: D, lineIds: ids });
  assert.equal(bill.gross, sale.gross);
  assert.equal(bill.weightDeductions, sale.gross - sale.farmer_total);
  assert.equal(bill.net, bill.gross - bill.weightDeductions - bill.deductions);
  assert.deepEqual(bill.dedHeads.map((h: any) => h.code).sort(), ['KATT', 'WATTA']);
});

test('amount-type deduction (Other Katt) and charge base: gross vs after deductions; level rule on a deduction', async () => {
  const { e, farmer, buyer, wheat, rice } = await setup();
  const t = (code: string) => e.deductionTypes().find((d) => d.code === code)!;
  call(e, 'deductions.save', { ...t('OTHER_KATT'), kind: 'amount', method: 'rs_per_maund', value: 10, enabled: 1, applies_farmer: 1, applies_buyer: 1 });
  call(e, 'deductions.save', { ...t('KATT'), method: 'kg_per_maund', value: 1, enabled: 1 });
  const line = (cropId: number) => call(e, 'sales.calc', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId, bags: 0, grossKg: 400, rate: 4000 }] }).lines[0];
  const l = line(wheat);
  const o = l.farmer.deductions.find((d: any) => d.code === 'OTHER_KATT');
  assert.equal(o.kg, 0);                  // money only, no weight
  assert.equal(o.amount, 9800);           // Rs 10 per maund on 390 kg left after Katt = Rs 97.50, rounded to Rs 98
  // crop rule exempts rice from Katt
  call(e, 'rules.save', { target: `ded:${t('KATT').id}`, scope: 'crop', crop_id: rice, enabled: 0 });
  assert.equal(line(rice).farmer.deductions.find((d: any) => d.code === 'KATT').kg, 0);
  // Commission on gross vs after deductions
  const arhat = call(e, 'charges.list', { all: true }).find((c: any) => c.code === 'ARHAT');
  assert.equal(line(wheat).farmerCharges.find((c: any) => c.code === 'ARHAT').amount, Math.round(l.amount * 0.02 / 100) * 100);
  call(e, 'charges.save', { ...arhat, base: 'gross' });
  assert.equal(line(wheat).farmerCharges.find((c: any) => c.code === 'ARHAT').amount, Math.round(l.grossAmount * 0.02 / 100) * 100);
});

test('terminology: one key per concept, aliases only change labels', async () => {
  const { termLabel, TERMS, TERM_BY_EN } = await import('../src/core/terms');
  assert.equal(new Set(TERMS.map((x) => x.key)).size, TERMS.length);
  assert.equal(termLabel('party.farmer', 'en'), 'Farmer');
  assert.equal(termLabel('party.farmer', 'en', { style: 'local', labels: {} }), 'Zamindar');
  assert.equal(termLabel('party.farmer', 'en', { style: 'both', labels: {} }), 'Farmer (Zamindar)');
  assert.equal(termLabel('party.farmer', 'en', { style: 'both', labels: { 'party.farmer': { en: 'Kashtkar' } } }), 'Kashtkar');
  assert.equal(termLabel('d.katt', 'ur'), 'کاٹ');
  assert.equal(TERM_BY_EN['Rokar'], 'a.cashbook');
  const { e } = await setup();
  call(e, 'terms.save', { style: 'both' });
  assert.equal(call(e, 'terms.get').style, 'both');
  // names in the books are untouched: parties keep their kind id
  assert.equal(e.db.val(`SELECT kind FROM parties WHERE name='Aslam'`), 'farmer');
});

test('charge hierarchy: shop < crop < group < party < party+crop < document < line', async () => {
  const { e, ct, farmer, buyer, wheat, rice } = await setup();
  const arhat = `charge:${ct('ARHAT')}`;
  const g = call(e, 'groups.save', { name: 'VIP', kind: 'farmer' });
  call(e, 'parties.save', { id: farmer, kind: 'farmer', name: 'Aslam', groupId: g });
  const pct = (cropId: number, lineOv?: any, docOv?: any) => {
    const c = call(e, 'bills.calc', { farmerId: farmer, date: D, lineIds: [], overrides: docOv });
    void c;
    const t = call(e, 'charges.test', { farmerId: farmer, buyerId: buyer, cropId, date: D, bags: 10, grossKg: 400, rate: 4000 });
    const row = t.rows.find((r: any) => r.chargeTypeId === ct('ARHAT'));
    void lineOv;
    return { value: row.result.value, label: row.result.source.label, amount: row.result.amount };
  };
  assert.equal(pct(wheat).value, 2);                    // shop default 2%
  assert.equal(pct(wheat).label, 'Shop default');
  call(e, 'rules.save', { target: arhat, scope: 'crop', crop_id: wheat, enabled: 1, method: 'pct', value: 2.25 });
  assert.equal(pct(wheat).value, 2.25);
  assert.equal(pct(rice).value, 2);                     // other crop unaffected
  call(e, 'rules.save', { target: arhat, scope: 'group', group_id: g, enabled: 1, method: 'pct', value: 1.5 });
  assert.equal(pct(wheat).value, 1.5);
  assert.equal(pct(rice).value, 1.5);
  call(e, 'rules.save', { target: arhat, scope: 'party', party_id: farmer, enabled: 1, method: 'pct', value: 1.25 });
  assert.equal(pct(rice).value, 1.25);
  call(e, 'rules.save', { target: arhat, scope: 'party_crop', party_id: farmer, crop_id: wheat, enabled: 1, method: 'pct', value: 1 });
  assert.equal(pct(wheat).value, 1);
  assert.equal(pct(wheat).label, 'Party + crop: Aslam · Wheat');
  assert.equal(pct(rice).value, 1.25);
  // date validity: a newer rate from a future date does not apply today
  call(e, 'rules.save', { target: arhat, scope: 'party_crop', party_id: farmer, crop_id: wheat, enabled: 1, method: 'pct', value: 0.9, valid_from: '2026-12-01' });
  assert.equal(pct(wheat).value, 1);
  // exempt
  call(e, 'rules.save', { target: arhat, scope: 'party', party_id: farmer, enabled: 0 });
  assert.equal(pct(rice).amount, 0);

  // document + line overrides on a real sale and bill
  const s = call(e, 'sales.save', { date: D, buyerId: buyer, lines: [
    { farmerId: farmer, cropId: wheat, bags: 10, grossKg: 400, rate: 4000 },
    { farmerId: farmer, cropId: wheat, bags: 10, grossKg: 400, rate: 4000, overrides: { charges: { [ct('ARHAT')]: { value: 3 } } } },
  ] });
  const lines = call(e, 'bills.pendingLines', { farmerId: farmer }).map((l: any) => l.id);
  const b1 = call(e, 'bills.calc', { farmerId: farmer, date: D, lineIds: lines });
  const arh = (bl: any) => bl.charges.find((c: any) => c.code === 'ARHAT');
  assert.equal(arh(b1.lines[0]).value, 1);
  assert.equal(arh(b1.lines[1]).value, 3);
  assert.equal(arh(b1.lines[1]).source.level, 'line');
  const b2 = call(e, 'bills.calc', { farmerId: farmer, date: D, lineIds: lines, overrides: { [ct('ARHAT')]: { value: 2 } } });
  assert.equal(arh(b2.lines[0]).value, 2);              // document beats rules
  assert.equal(arh(b2.lines[1]).value, 3);              // line beats document
  assert.ok(s.no.startsWith('P-'));
});

test('slabs, minimum, maximum and rounding', async () => {
  const { e, ct, farmer, buyer, wheat } = await setup();
  const mf = ct('MARKET_FEE');
  call(e, 'rules.save', { target: `charge:${mf}`, scope: 'crop', crop_id: wheat, enabled: 1, method: 'pct', value: 0,
    slabs: [{ upTo: 50000, value: 1 }, { upTo: null, value: 0.5 }] });
  const t = (grossKg: number) => call(e, 'charges.test', { farmerId: farmer, buyerId: buyer, cropId: wheat, date: D, bags: 0, grossKg, rate: 4000 })
    .rows.find((r: any) => r.chargeTypeId === mf).result;
  assert.equal(t(400).value, 1);      // Rs 40,000 → 1%
  assert.equal(t(400).amount, 40000); // Rs 400
  assert.equal(t(800).value, 0.5);    // Rs 80,000 → 0.5%
  // min / max on the charge type itself (paisa)
  const all = call(e, 'charges.list', { all: true });
  const tul = all.find((c: any) => c.code === 'TULAI');
  call(e, 'charges.save', { ...tul, enabled: 1, value: 1, min_amt: 5000, max_amt: 0 });
  const tt = call(e, 'charges.test', { farmerId: farmer, buyerId: buyer, cropId: wheat, date: D, bags: 3, grossKg: 150, rate: 4000 })
    .rows.find((r: any) => r.chargeTypeId === tul.id).result;
  assert.equal(tt.amount, 5000);      // 3 bags × Rs 1 = Rs 3, raised to minimum Rs 50
  call(e, 'charges.save', { ...tul, enabled: 1, value: 1, min_amt: 0, max_amt: 200 });
  const tm = call(e, 'charges.test', { farmerId: farmer, buyerId: buyer, cropId: wheat, date: D, bags: 30, grossKg: 1500, rate: 4000 })
    .rows.find((r: any) => r.chargeTypeId === tul.id).result;
  assert.equal(tm.amount, 200);       // capped at Rs 2
});

test('sale posting is double-entry and balanced; farmer bill posts deductions', async () => {
  const { e, farmer, farmer2, buyer, broker, wheat } = await setup();
  const s = call(e, 'sales.save', { date: D, buyerId: buyer, lines: [
    { farmerId: farmer, cropId: wheat, bags: 10, grossKg: 400, rate: 4000 },
    { farmerId: farmer2, cropId: wheat, bags: 20, grossKg: 800, rate: 4000, brokerId: broker },
  ] });
  const sale = call(e, 'sales.get', { id: s.id });
  assert.equal(sale.gross, 400 / 40 * 4000 * 100 + 800 / 40 * 4000 * 100);
  // dami 1% + loading Rs 5/bag × 30
  assert.equal(sale.buyer_charges, sale.gross * 0.01 + 30 * 500);
  const v = sale.voucher;
  assert.equal(v.lines.reduce((t: number, l: any) => t + l.dr, 0), v.lines.reduce((t: number, l: any) => t + l.cr, 0));
  const buyerBal = call(e, 'reports.ledger', { partyId: buyer }).closing;
  assert.equal(buyerBal, sale.total);
  assert.equal(call(e, 'reports.ledger', { partyId: farmer }).closing, -4000000);

  // bill farmer2 (with broker) and pay part
  call(e, 'money.save', { kind: 'journal', date: D, lines: [{ accountId: e.accByRole('cash'), dr: 100000 }, { accountId: e.accByRole('capital'), cr: 100000 }] });
  const ids = call(e, 'bills.pendingLines', { farmerId: farmer2 }).map((l: any) => l.id);
  const calc = call(e, 'bills.calc', { farmerId: farmer2, date: D, lineIds: ids, paid: 50000 });
  // arhat 2% of 80,000 = 1600; mazdoori 10/bag × 20 = 200; dalali 0.5% = 400
  assert.equal(calc.deductions, (1600 + 200 + 400) * 100);
  const bill = call(e, 'bills.save', { farmerId: farmer2, date: D, lineIds: ids, paid: 50000 });
  assert.equal(call(e, 'reports.ledger', { partyId: farmer2 }).closing, -(8000000 - 220000 - 5000000));
  assert.equal(call(e, 'reports.ledger', { partyId: broker }).closing, -40000);
  // can't cancel sale while billed
  assert.throws(() => call(e, 'sales.cancel', { id: s.id }), /farmer bill/);
  call(e, 'bills.cancel', { id: bill.id, reason: 'test' });
  assert.equal(call(e, 'reports.ledger', { partyId: farmer2 }).closing, -8000000);
  call(e, 'sales.cancel', { id: s.id, reason: 'test' });
  assert.equal(call(e, 'reports.ledger', { partyId: buyer }).closing, 0);
  const chk = call(e, 'reports.accountsCheck');
  assert.ok(chk.ok, JSON.stringify(chk.checks.filter((c: any) => !c.ok)));
});

test('editing a parchi reverses and re-posts; numbers keep', async () => {
  const { e, farmer, buyer, wheat } = await setup();
  const s = call(e, 'sales.save', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 10, grossKg: 400, rate: 4000 }] });
  call(e, 'sales.save', { id: s.id, date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 10, grossKg: 400, rate: 4100 }] });
  const sale = call(e, 'sales.get', { id: s.id });
  assert.equal(sale.no, s.no);
  assert.equal(sale.gross, 4100000);
  assert.equal(Number(e.db.val(`SELECT COUNT(*) FROM vouchers WHERE status='cancelled'`)), 1);
  assert.equal(call(e, 'reports.ledger', { partyId: farmer }).closing, -4100000);
  assert.ok(call(e, 'reports.accountsCheck').ok);
});

test('accounting rules: unbalanced, group accounts, immutability, lock date', async () => {
  const { e, buyer, farmer, wheat } = await setup();
  const cash = e.accByRole('cash'), cap = e.accByRole('capital');
  assert.throws(() => call(e, 'money.save', { kind: 'journal', date: D, lines: [{ accountId: cash, dr: 100 }, { accountId: cap, cr: 90 }] }), /does not balance/);
  const grp = e.groupByRole('buyers');
  assert.throws(() => call(e, 'money.save', { kind: 'journal', date: D, lines: [{ accountId: grp, dr: 100 }, { accountId: cap, cr: 100 }] }), /group heading/);
  call(e, 'money.save', { kind: 'journal', date: D, lines: [{ accountId: cash, dr: 100 }, { accountId: cap, cr: 100 }] });
  assert.throws(() => e.db.run('UPDATE journal SET dr=1 WHERE id=1'), /permanent/);
  assert.throws(() => e.db.run('DELETE FROM journal'), /permanent/);
  call(e, 'settings.save', { lockDate: '2026-11-25' });
  assert.throws(() => call(e, 'sales.save', { date: D, buyerId: buyer, lines: [{ farmerId: farmer, cropId: wheat, bags: 1, grossKg: 40, rate: 100 }] }), /locked/);
});

test('warnings ask for confirmation: buyer credit limit and cash below zero', async () => {
  const { e, farmer, wheat } = await setup();
  const b = call(e, 'parties.save', { kind: 'buyer', name: 'Small buyer', creditLimit: 1000 });
  const sale = { date: D, buyerId: b, lines: [{ farmerId: farmer, cropId: wheat, bags: 1, grossKg: 40, rate: 4000 }] };
  assert.throws(() => call(e, 'sales.save', sale), (err: any) => err.code === 'CONFIRM');
  call(e, 'sales.save', { ...sale, confirm: true });
  assert.throws(() => call(e, 'money.save', { kind: 'payment', date: D, partyId: farmer, amount: 10 }), (err: any) => err.code === 'CONFIRM');
});

test('sample data: every accounts check passes, TB and balance sheet agree, data survives export', async () => {
  const { e } = await (async () => ({ e: await newEngine() }))();
  call(e, 'demo.load');
  const chk = call(e, 'reports.accountsCheck');
  assert.ok(chk.ok, JSON.stringify(chk.checks.filter((c: any) => !c.ok)));
  const tb = call(e, 'reports.trialBalance');
  assert.ok(tb.balanced);
  assert.equal(call(e, 'reports.balanceSheet').difference, 0);
  const pl = call(e, 'reports.profitLoss');
  assert.ok(pl.totalIncome > 0);
  const dash = call(e, 'reports.dashboard');
  assert.ok(dash.salesCount >= 1);
  const e2 = await newEngine(e.db.export());
  assert.equal(call(e2, 'reports.trialBalance').totalDr, tb.totalDr);
  // the demo's slab and exemption rules took effect
  const ittefaq = Number(e.db.val(`SELECT id FROM parties WHERE name LIKE 'Ittefaq%'`));
  const sales = call(e, 'sales.list', { buyerId: ittefaq });
  const first = call(e, 'sales.get', { id: sales[sales.length - 1].id });
  assert.ok(!first.lines[0].calc.buyerCharges.find((c: any) => c.code === 'LOADING').amount);
  assert.equal(first.lines[0].calc.buyerCharges.find((c: any) => c.code === 'DAMI').value, 0.75);
});
