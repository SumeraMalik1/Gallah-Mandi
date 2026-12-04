import { Engine } from './engine';
import { UserError, J } from './db';
import { kg3 } from './units';
import { pendingFarmers, summariseDeds } from './docs';

const SIGN: Record<string, 1 | -1> = { asset: 1, expense: 1, liability: -1, equity: -1, income: -1 };

/** Raw Dr-positive balances per leaf account up to a date (inclusive) */
function balances(e: Engine, asOf?: string, from?: string) {
  const w: string[] = [], p: any[] = [];
  if (from) { w.push('j.date>=?'); p.push(from); }
  if (asOf) { w.push('j.date<=?'); p.push(asOf); }
  const rows = e.db.all<any>(`SELECT account_id, SUM(dr) AS dr, SUM(cr) AS cr FROM journal j ${w.length ? 'WHERE ' + w.join(' AND ') : ''} GROUP BY account_id`, p);
  return new Map(rows.map((r) => [r.account_id, { dr: r.dr, cr: r.cr, bal: r.dr - r.cr }]));
}

function accountTree(e: Engine) {
  return e.db.all<any>('SELECT * FROM accounts ORDER BY code');
}

// ------------------------------------------------------------ ledger / khata
export function ledger(e: Engine, a: { accountId?: number; partyId?: number; from?: string; to?: string; showCancelled?: boolean }) {
  const accId = a.partyId ? e.partyAcc(a.partyId) : a.accountId;
  if (!accId) throw new UserError('Choose an account.');
  const acc = e.db.get<any>('SELECT * FROM accounts WHERE id=?', [accId]);
  if (acc.is_group) {
    // group: one row per child with totals in the period
    const kids = e.db.all<any>(`SELECT a.id,a.code,a.name,a.name_ur,
      COALESCE((SELECT SUM(dr) FROM journal j WHERE j.account_id=a.id ${a.from ? 'AND j.date>=?' : ''} ${a.to ? 'AND j.date<=?' : ''}),0) AS dr,
      COALESCE((SELECT SUM(cr) FROM journal j WHERE j.account_id=a.id ${a.from ? 'AND j.date>=?' : ''} ${a.to ? 'AND j.date<=?' : ''}),0) AS cr
      FROM accounts a WHERE a.parent_id=? ORDER BY a.code`,
      [...(a.from ? [a.from] : []), ...(a.to ? [a.to] : []), ...(a.from ? [a.from] : []), ...(a.to ? [a.to] : []), accId]);
    return { account: acc, group: true, children: kids };
  }
  const hide = a.showCancelled ? '' : `AND v.status='posted'`;
  const opening = a.from ? Number(e.db.val(`SELECT COALESCE(SUM(j.dr)-SUM(j.cr),0) FROM journal j JOIN vouchers v ON v.id=j.voucher_id
     WHERE j.account_id=? AND j.date<? ${hide}`, [accId, a.from])) : 0;
  const w: string[] = ['j.account_id=?'], p: any[] = [accId];
  if (a.from) { w.push('j.date>=?'); p.push(a.from); }
  if (a.to) { w.push('j.date<=?'); p.push(a.to); }
  const rows = e.db.all<any>(`SELECT j.id, j.date, j.dr, j.cr, j.memo, v.id AS voucher_id, v.no, v.kind, v.narration, v.status, v.doc_kind, v.doc_id
     FROM journal j JOIN vouchers v ON v.id=j.voucher_id WHERE ${w.join(' AND ')} ${hide}
     ORDER BY j.date, v.id, j.line_no`, p);
  let run = opening;
  for (const r of rows) { run += r.dr - r.cr; r.balance = run; }
  const party = acc.party_id ? e.party(acc.party_id) : null;
  return {
    account: acc, party, opening, rows,
    totalDr: rows.reduce((t, r) => t + r.dr, 0), totalCr: rows.reduce((t, r) => t + r.cr, 0), closing: run,
  };
}

// ------------------------------------------------------------ rokar (cash/bank day book)
export function dayBook(e: Engine, a: { date: string; accountId?: number }) {
  const cashIds = a.accountId ? [a.accountId] : e.db.all<any>(`SELECT id FROM accounts WHERE is_group=0 AND (role='cash' OR role='bank' OR parent_id=(SELECT id FROM accounts WHERE role='banks'))`).map((r) => r.id);
  const inList = cashIds.join(',') || '0';
  const opening = Number(e.db.val(`SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal WHERE account_id IN (${inList}) AND date<?`, [a.date]));
  const moves = e.db.all<any>(`SELECT j.dr, j.cr, j.memo, a.name AS account, v.no, v.kind, v.narration, v.id AS voucher_id, v.status,
      (SELECT GROUP_CONCAT(a2.name, ', ') FROM journal j2 JOIN accounts a2 ON a2.id=j2.account_id
        WHERE j2.voucher_id=j.voucher_id AND j2.account_id NOT IN (${inList})) AS other
     FROM journal j JOIN accounts a ON a.id=j.account_id JOIN vouchers v ON v.id=j.voucher_id
     WHERE j.account_id IN (${inList}) AND j.date=? AND v.status='posted' ORDER BY v.id, j.line_no`, [a.date]);
  const received = moves.reduce((t, m) => t + m.dr, 0), paid = moves.reduce((t, m) => t + m.cr, 0);
  const vouchers = e.db.all<any>(`SELECT v.id,v.no,v.kind,v.narration,v.amount,v.status FROM vouchers v WHERE v.date=? ORDER BY v.id`, [a.date]);
  return { date: a.date, opening, received, paid, closing: opening + received - paid, moves, vouchers };
}

// ------------------------------------------------------------ trial balance
export function trialBalance(e: Engine, a: { asOf?: string; detail?: boolean } = {}) {
  const b = balances(e, a.asOf);
  const accs = accountTree(e);
  const byId = new Map(accs.map((x) => [x.id, { ...x, bal: b.get(x.id)?.bal || 0, children: [] as any[] }]));
  // roll leaf balances up to groups
  for (const x of byId.values()) {
    if (x.is_group) continue;
    let p = x.parent_id;
    while (p) { const g = byId.get(p)!; g.bal += x.bal; p = g.parent_id; }
  }
  const rows: any[] = [];
  for (const x of accs) {
    const r = byId.get(x.id)!;
    if (!r.bal && !r.is_group) continue;
    if (r.party_id && !a.detail) continue;            // party accounts roll into their control group
    const depth = depthOf(byId, r);
    rows.push({ id: r.id, code: r.code, name: r.name, name_ur: r.name_ur, type: r.type, is_group: r.is_group, depth,
      dr: r.bal > 0 ? r.bal : 0, cr: r.bal < 0 ? -r.bal : 0 });
  }
  const leaves = accs.filter((x) => !x.is_group);
  const totalDr = leaves.reduce((t, x) => t + Math.max(0, b.get(x.id)?.bal || 0), 0);
  const totalCr = leaves.reduce((t, x) => t + Math.max(0, -(b.get(x.id)?.bal || 0)), 0);
  return { asOf: a.asOf || '', rows, totalDr, totalCr, balanced: totalDr === totalCr };
}
function depthOf(m: Map<number, any>, r: any) { let d = 0, p = r.parent_id; while (p) { d++; p = m.get(p)?.parent_id; } return d; }

// ------------------------------------------------------------ profit & loss
export function profitLoss(e: Engine, a: { from?: string; to?: string } = {}) {
  const b = balances(e, a.to, a.from);
  const accs = accountTree(e).filter((x) => !x.is_group && (x.type === 'income' || x.type === 'expense'));
  const income = accs.filter((x) => x.type === 'income').map((x) => ({ id: x.id, code: x.code, name: x.name, name_ur: x.name_ur, amount: -(b.get(x.id)?.bal || 0) })).filter((x) => x.amount);
  const expense = accs.filter((x) => x.type === 'expense').map((x) => ({ id: x.id, code: x.code, name: x.name, name_ur: x.name_ur, amount: b.get(x.id)?.bal || 0 })).filter((x) => x.amount);
  const ti = income.reduce((t, x) => t + x.amount, 0), te = expense.reduce((t, x) => t + x.amount, 0);
  return { from: a.from || '', to: a.to || '', income, expense, totalIncome: ti, totalExpense: te, profit: ti - te };
}

// ------------------------------------------------------------ balance sheet
export function balanceSheet(e: Engine, a: { asOf?: string } = {}) {
  const b = balances(e, a.asOf);
  const accs = accountTree(e);
  const section = (type: string) => {
    const groups = accs.filter((x) => x.type === type && x.parent_id && x.is_group);
    const top = accs.filter((x) => x.type === type && !x.parent_id)[0];
    const items: any[] = [];
    const sumUnder = (id: number): number => accs.filter((x) => x.parent_id === id)
      .reduce((t, x) => t + (x.is_group ? sumUnder(x.id) : (b.get(x.id)?.bal || 0)), 0);
    for (const x of accs.filter((y) => y.parent_id === top?.id)) {
      const amt = (x.is_group ? sumUnder(x.id) : (b.get(x.id)?.bal || 0)) * SIGN[type];
      if (amt) items.push({ id: x.id, code: x.code, name: x.name, name_ur: x.name_ur, amount: amt, is_group: x.is_group });
    }
    void groups;
    return { items, total: items.reduce((t, x) => t + x.amount, 0) };
  };
  // party control groups can hold both sides: split them so receivables/payables show correctly
  const split = (role: string) => {
    const g = e.groupByRole(role);
    const kids = accs.filter((x) => x.parent_id === g);
    let pos = 0, neg = 0;
    for (const k of kids) { const v = b.get(k.id)?.bal || 0; if (v > 0) pos += v; else neg += -v; }
    return { pos, neg };
  };
  const assets = section('asset'), liabilities = section('liability'), equity = section('equity');
  const pl = profitLoss(e, { to: a.asOf });
  const farmersSplit = split('farmers'), buyersSplit = split('buyers');
  const totalAssets = assets.total, totalLiab = liabilities.total, totalEquity = equity.total + pl.profit;
  return {
    asOf: a.asOf || '', assets, liabilities, equity, profit: pl.profit,
    totalAssets, totalLiabilities: totalLiab, totalEquity,
    difference: totalAssets - totalLiab - totalEquity,
    notes: { farmersInDebit: farmersSplit.pos, buyersInCredit: buyersSplit.neg },
  };
}

// ------------------------------------------------------------ parties: who owes whom
export function partyBalances(e: Engine, a: { kind?: string; asOf?: string; nonZero?: boolean } = {}) {
  const rows = e.db.all<any>(`SELECT p.id,p.code,p.name,p.name_ur,p.kind,p.phone,p.city,p.credit_limit,
      COALESCE((SELECT SUM(dr)-SUM(cr) FROM journal j WHERE j.account_id=p.account_id ${a.asOf ? 'AND j.date<=?' : ''}),0) AS bal,
      (SELECT MAX(j.date) FROM journal j WHERE j.account_id=p.account_id) AS last_date
     FROM parties p WHERE p.active=1 ${a.kind ? 'AND p.kind=?' : ''} ORDER BY p.name`,
    [...(a.asOf ? [a.asOf] : []), ...(a.kind ? [a.kind] : [])]);
  const list = a.nonZero ? rows.filter((r) => r.bal) : rows;
  return {
    rows: list,
    lena: list.filter((r) => r.bal > 0).reduce((t, r) => t + r.bal, 0),
    dena: list.filter((r) => r.bal < 0).reduce((t, r) => t - r.bal, 0),
  };
}

// ------------------------------------------------------------ charges collected (by head, by crop)
export function chargesReport(e: Engine, a: { from?: string; to?: string } = {}) {
  const w: string[] = [`s.status='posted'`], p: any[] = [];
  if (a.from) { w.push('s.date>=?'); p.push(a.from); }
  if (a.to) { w.push('s.date<=?'); p.push(a.to); }
  const lines = e.db.all<any>(`SELECT l.*, c.name AS crop_name, s.date FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN crops c ON c.id=l.crop_id WHERE ${w.join(' AND ')}`, p);
  const heads: Record<string, any> = {};
  const crops: Record<string, any> = {};
  for (const l of lines) {
    const cr = (crops[l.crop_name] ||= { crop: l.crop_name, lots: 0, bags: 0, netKg: 0, gross: 0 });
    cr.lots++; cr.bags += l.bags; cr.netKg += l.net_kg; cr.gross += l.gross_amount;
    for (const c of J<any>(l.calc, {}).buyerCharges || []) {
      if (!c.amount) continue;
      const h = (heads[c.chargeTypeId] ||= { name: c.name, side: 'buyer', amount: 0, count: 0 }); h.amount += c.amount; h.count++;
    }
  }
  const sw: string[] = [`s.status='posted'`], sp: any[] = [];
  if (a.from) { sw.push('s.date>=?'); sp.push(a.from); }
  if (a.to) { sw.push('s.date<=?'); sp.push(a.to); }
  for (const s of e.db.all<any>(`SELECT charges FROM sales s WHERE ${sw.join(' AND ')}`, sp))
    for (const c of J<any[]>(s.charges, [])) if (c.amount) { const h = (heads[c.chargeTypeId] ||= { name: c.name, side: 'buyer', amount: 0, count: 0 }); h.amount += c.amount; h.count++; }
  const bw: string[] = [`b.status='posted'`], bp: any[] = [];
  if (a.from) { bw.push('b.date>=?'); bp.push(a.from); }
  if (a.to) { bw.push('b.date<=?'); bp.push(a.to); }
  for (const b of e.db.all<any>(`SELECT charges FROM farmer_bills b WHERE ${bw.join(' AND ')}`, bp)) {
    const snap = J<any>(b.charges, { lines: [], doc: [] });
    for (const c of [...snap.lines.flatMap((x: any) => x.charges), ...snap.doc]) if (c.amount) {
      const h = (heads[c.chargeTypeId] ||= { name: c.name, side: 'farmer', amount: 0, count: 0 }); h.amount += c.amount; h.count++;
    }
  }
  return { heads: Object.values(heads), crops: Object.values(crops) };
}

// ------------------------------------------------------------ dashboard
export function dashboard(e: Engine, a: { date?: string } = {}) {
  const d = a.date || e.today();
  const sales = e.db.get<any>(`SELECT COUNT(*) AS n, COALESCE(SUM(gross),0) AS gross FROM sales WHERE date=? AND status='posted'`, [d]);
  const kg = Number(e.db.val(`SELECT COALESCE(SUM(l.net_kg),0) FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE s.date=? AND s.status='posted'`, [d]));
  const income = Number(e.db.val(`SELECT COALESCE(SUM(cr)-SUM(dr),0) FROM journal j JOIN accounts a ON a.id=j.account_id WHERE a.type='income' AND j.date=?`, [d]));
  const cashId = e.accByRole('cash');
  const cash = Number(e.db.val('SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal WHERE account_id=?', [cashId]));
  const bank = Number(e.db.val(`SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal j JOIN accounts a ON a.id=j.account_id WHERE a.parent_id=(SELECT id FROM accounts WHERE role='banks')`));
  const buyers = partyBalances(e, { kind: 'buyer' });
  const farmers = partyBalances(e, { kind: 'farmer' });
  const pending = pendingFarmers(e);
  const recent = e.db.all<any>(`SELECT v.id,v.no,v.kind,v.date,v.narration,v.amount,v.status,v.doc_kind,v.doc_id FROM vouchers v WHERE v.status<>'reversal' ORDER BY v.id DESC LIMIT 8`);
  const week = e.db.all<any>(`SELECT date, SUM(gross) AS gross FROM sales WHERE status='posted' AND date>date(?, '-13 day') AND date<=? GROUP BY date ORDER BY date`, [d, d]);
  return {
    date: d, salesCount: sales.n, salesGross: sales.gross, netKg: kg, income, cash, bank,
    toReceive: buyers.lena, toPay: farmers.dena, pendingBills: pending.length,
    pendingAmount: pending.reduce((t, p) => t + p.gross - p.estDeductions, 0), recent, week,
  };
}

// ------------------------------------------------------------ accounts check
export function accountsCheck(e: Engine) {
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  const add = (name: string, ok: boolean, detail = '') => checks.push({ name, ok, detail });

  const t = e.db.get<any>('SELECT COALESCE(SUM(dr),0) AS dr, COALESCE(SUM(cr),0) AS cr FROM journal');
  add('Total debits equal total credits', t.dr === t.cr, `Dr ${t.dr / 100} · Cr ${t.cr / 100}`);

  const unbal = e.db.all<any>(`SELECT v.no FROM vouchers v JOIN journal j ON j.voucher_id=v.id GROUP BY v.id HAVING SUM(j.dr)<>SUM(j.cr)`);
  add('Every voucher balances', !unbal.length, unbal.map((x) => x.no).join(', '));

  const short = e.db.all<any>(`SELECT v.no FROM vouchers v LEFT JOIN journal j ON j.voucher_id=v.id GROUP BY v.id HAVING COUNT(j.id)<2`);
  add('Every voucher has two or more lines', !short.length, short.map((x) => x.no).join(', '));

  const grp = Number(e.db.val('SELECT COUNT(*) FROM journal j JOIN accounts a ON a.id=j.account_id WHERE a.is_group=1'));
  add('No entries on group headings', grp === 0, grp ? `${grp} line(s)` : '');

  const badRev = e.db.all<any>(`SELECT v.no FROM vouchers v WHERE v.status='cancelled' AND (v.reversed_by IS NULL OR EXISTS (
    SELECT 1 FROM journal j WHERE j.voucher_id IN (v.id, v.reversed_by) GROUP BY j.account_id HAVING SUM(j.dr)<>SUM(j.cr)))`);
  add('Every cancelled voucher is fully reversed', !badRev.length, badRev.map((x) => x.no).join(', '));

  const salesBad = e.db.all<any>(`SELECT s.no FROM sales s JOIN vouchers v ON v.id=s.voucher_id
    WHERE s.status='posted' AND (v.status<>'posted'
      OR (SELECT SUM(dr) FROM journal j WHERE j.voucher_id=v.id AND j.account_id=(SELECT account_id FROM parties WHERE id=s.buyer_id))<>s.total
      OR (SELECT SUM(gross_amount) FROM sale_lines l WHERE l.sale_id=s.id)<>s.gross
      OR (SELECT SUM(buyer_amount) FROM sale_lines l WHERE l.sale_id=s.id)+s.buyer_charges<>s.total
      OR (SELECT SUM(amount) FROM sale_lines l WHERE l.sale_id=s.id)<>s.farmer_total)`);
  const salesNoV = e.db.all<any>(`SELECT no FROM sales WHERE status='posted' AND voucher_id IS NULL`);
  add('Every sale matches its ledger entry', !salesBad.length && !salesNoV.length, [...salesBad, ...salesNoV].map((x) => x.no).join(', '));

  const diffBad = e.db.all<any>(`SELECT s.no FROM sales s WHERE s.status='posted' AND (s.total-s.buyer_charges-s.farmer_total<>s.ded_diff
      OR COALESCE((SELECT SUM(cr)-SUM(dr) FROM journal j WHERE j.voucher_id=s.voucher_id AND j.account_id=(SELECT id FROM accounts WHERE role='ded_diff')),0)<>s.ded_diff)`);
  add('Farmer and buyer settlements of each sale reconcile', !diffBad.length, diffBad.map((x) => x.no).join(', '));

  const lotBad = Number(e.db.val(`SELECT COUNT(*) FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE s.status='posted'
      AND (ABS(l.gross_kg - l.tare_kg - l.net_kg) > 0.0015 OR l.farmer_kg > l.net_kg + 0.0005 OR l.buyer_kg > l.net_kg + 0.0005
        OR l.amount > l.gross_amount OR l.buyer_amount > l.gross_amount)`));
  add('Every lot: Gross − Tare = Net, and no deduction adds weight or money', lotBad === 0, lotBad ? `${lotBad} lot(s)` : '');

  const billsBad = e.db.all<any>(`SELECT b.no FROM farmer_bills b LEFT JOIN vouchers v ON v.id=b.voucher_id
    WHERE b.status='posted' AND ((b.deductions+b.paid)>0 AND (v.id IS NULL OR v.status<>'posted' OR
      (SELECT SUM(dr) FROM journal j WHERE j.voucher_id=v.id AND j.account_id=(SELECT account_id FROM parties WHERE id=b.farmer_id))<>b.deductions+b.paid))`);
  add('Every farmer sale statement matches its ledger entry', !billsBad.length, billsBad.map((x) => x.no).join(', '));

  const grossBad = e.db.all<any>(`SELECT b.no FROM farmer_bills b WHERE b.status='posted' AND (b.gross<>(SELECT COALESCE(SUM(gross_amount),0) FROM sale_lines WHERE bill_id=b.id)
      OR b.gross-b.weight_deductions<>(SELECT COALESCE(SUM(amount),0) FROM sale_lines WHERE bill_id=b.id)
      OR b.net<>b.gross-b.weight_deductions-b.deductions)`);
  add('Farmer sale statement totals equal the lots on them', !grossBad.length, grossBad.map((x) => x.no).join(', '));

  const orphan = Number(e.db.val(`SELECT COUNT(*) FROM sale_lines l JOIN farmer_bills b ON b.id=l.bill_id WHERE b.status<>'posted'`));
  add('No lot is stuck on a cancelled statement', orphan === 0, orphan ? `${orphan} lot(s)` : '');

  const deadLines = Number(e.db.val(`SELECT COUNT(*) FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE s.status<>'posted' AND l.bill_id IS NOT NULL`));
  add('No cancelled sale has settled lots', deadLines === 0, deadLines ? `${deadLines}` : '');

  const pAcc = e.db.all<any>(`SELECT p.code FROM parties p JOIN accounts a ON a.id=p.account_id
    WHERE a.party_id<>p.id OR a.is_group=1 OR a.parent_id<>(SELECT id FROM accounts WHERE role=(CASE p.kind
      WHEN 'farmer' THEN 'farmers' WHEN 'buyer' THEN 'buyers' WHEN 'broker' THEN 'brokers' WHEN 'labour' THEN 'labour'
      WHEN 'transporter' THEN 'transporters' WHEN 'employee' THEN 'employees'
      WHEN 'supplier' THEN 'suppliers' ELSE 'others' END))`);
  add('Every party has its own account under the right control', !pAcc.length, pAcc.map((x) => x.code).join(', '));

  const tb = trialBalance(e);
  add('Trial balance agrees', tb.balanced, `Dr ${tb.totalDr / 100} · Cr ${tb.totalCr / 100}`);
  const bs = balanceSheet(e);
  add('Balance sheet balances (Assets = Liabilities + Equity)', bs.difference === 0, bs.difference ? `difference ${bs.difference / 100}` : '');

  // the database itself refuses to change posted lines
  const trig = Number(e.db.val(`SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('journal_no_update','journal_no_delete')`));
  add('Posted entries cannot be edited or deleted', trig === 2);

  return { ok: checks.every((c) => c.ok), checks };
}

// ------------------------------------------------------------ search & history
export function search(e: Engine, q: string) {
  q = (q || '').trim();
  if (!q) return [];
  const like = `%${q}%`;
  const out: any[] = [];
  for (const p of e.db.all<any>(`SELECT id,code,name,name_ur,kind,phone FROM parties WHERE name LIKE ? OR name_ur LIKE ? OR code LIKE ? OR phone LIKE ? LIMIT 8`, [like, like, like, like]))
    out.push({ type: 'party', id: p.id, title: p.name, sub: `${p.code} · ${p.kind}${p.phone ? ' · ' + p.phone : ''}` });
  for (const s of e.db.all<any>(`SELECT s.id,s.no,s.date,p.name FROM sales s JOIN parties p ON p.id=s.buyer_id WHERE s.no LIKE ? LIMIT 5`, [like]))
    out.push({ type: 'sale', id: s.id, title: `Parchi ${s.no}`, sub: `${s.date} · ${s.name}` });
  for (const b of e.db.all<any>(`SELECT b.id,b.no,b.date,p.name FROM farmer_bills b JOIN parties p ON p.id=b.farmer_id WHERE b.no LIKE ? LIMIT 5`, [like]))
    out.push({ type: 'bill', id: b.id, title: `Bill ${b.no}`, sub: `${b.date} · ${b.name}` });
  for (const v of e.db.all<any>(`SELECT id,no,date,narration FROM vouchers WHERE (no LIKE ? OR narration LIKE ?) AND kind NOT IN ('sale','fbill') LIMIT 5`, [like, like]))
    out.push({ type: 'voucher', id: v.id, title: v.no, sub: `${v.date} · ${v.narration}` });
  return out;
}

export function auditLog(e: Engine, a: { limit?: number } = {}) {
  return e.db.all<any>('SELECT * FROM audit ORDER BY id DESC LIMIT ?', [a.limit || 200]);
}

export function vouchersList(e: Engine, a: { from?: string; to?: string; kind?: string; limit?: number } = {}) {
  const w: string[] = [`status<>'reversal'`], p: any[] = [];
  if (a.from) { w.push('date>=?'); p.push(a.from); }
  if (a.to) { w.push('date<=?'); p.push(a.to); }
  if (a.kind) { w.push('kind=?'); p.push(a.kind); }
  return e.db.all<any>(`SELECT v.*, p.name AS party_name FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id WHERE ${w.join(' AND ')} ORDER BY date DESC, id DESC LIMIT ?`, [...p, a.limit || 300]);
}

// ================================================================ registers (canonical report names)

const range = (col: string, a: { from?: string; to?: string }, w: string[], p: any[]) => {
  if (a.from) { w.push(`${col}>=?`); p.push(a.from); }
  if (a.to) { w.push(`${col}<=?`); p.push(a.to); }
};
const total = (rows: any[], k: string) => rows.reduce((t, r) => t + (Number(r[k]) || 0), 0);

/** Sale Register (Bikri Register): one row per lot */
export function saleRegister(e: Engine, a: { from?: string; to?: string; farmerId?: number; buyerId?: number; cropId?: number } = {}) {
  const w = [`s.status='posted'`], p: any[] = [];
  range('s.date', a, w, p);
  if (a.farmerId) { w.push('l.farmer_id=?'); p.push(a.farmerId); }
  if (a.buyerId) { w.push('s.buyer_id=?'); p.push(a.buyerId); }
  if (a.cropId) { w.push('l.crop_id=?'); p.push(a.cropId); }
  const rows = e.db.all<any>(`SELECT l.id, s.id AS sale_id, s.no, s.date, f.name AS farmer, b.name AS buyer, c.name AS crop, l.bags, l.gross_kg, l.tare_kg,
      l.net_kg, l.farmer_kg, l.buyer_kg, l.rate, l.rate_unit, l.gross_amount, l.amount AS farmer_amount, l.buyer_amount, fb.no AS statement_no, l.bill_id
    FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN parties f ON f.id=l.farmer_id JOIN parties b ON b.id=s.buyer_id JOIN crops c ON c.id=l.crop_id
    LEFT JOIN farmer_bills fb ON fb.id=l.bill_id AND fb.status='posted'
    WHERE ${w.join(' AND ')} ORDER BY s.date, s.id, l.line_no`, p);
  return { rows, totals: Object.fromEntries(['bags', 'gross_kg', 'tare_kg', 'net_kg', 'farmer_kg', 'buyer_kg', 'gross_amount', 'farmer_amount', 'buyer_amount'].map((k) => [k, total(rows, k)])) };
}

/** Purchase Register (Kharid Register): one row per buyer purchase (sale document) */
export function purchaseRegister(e: Engine, a: { from?: string; to?: string; buyerId?: number } = {}) {
  const w = [`s.status='posted'`], p: any[] = [];
  range('s.date', a, w, p);
  if (a.buyerId) { w.push('s.buyer_id=?'); p.push(a.buyerId); }
  const rows = e.db.all<any>(`SELECT s.id, s.no, s.date, b.name AS buyer, s.vehicle,
      (SELECT COUNT(*) FROM sale_lines l WHERE l.sale_id=s.id) AS lots, (SELECT SUM(bags) FROM sale_lines l WHERE l.sale_id=s.id) AS bags,
      (SELECT SUM(net_kg) FROM sale_lines l WHERE l.sale_id=s.id) AS net_kg, (SELECT SUM(buyer_kg) FROM sale_lines l WHERE l.sale_id=s.id) AS buyer_kg,
      s.gross, s.buyer_deductions, s.buyer_charges, s.total
    FROM sales s JOIN parties b ON b.id=s.buyer_id WHERE ${w.join(' AND ')} ORDER BY s.date, s.id`, p);
  return { rows, totals: Object.fromEntries(['lots', 'bags', 'net_kg', 'buyer_kg', 'gross', 'buyer_deductions', 'buyer_charges', 'total'].map((k) => [k, total(rows, k)])) };
}

/** Deduction Register (Katt Register): every weight / quality deduction, both settlements */
export function deductionRegister(e: Engine, a: { from?: string; to?: string; dedTypeId?: number } = {}) {
  const w = [`s.status='posted'`], p: any[] = [];
  range('s.date', a, w, p);
  const lines = e.db.all<any>(`SELECT l.id, l.calc, l.net_kg, s.id AS sale_id, s.no, s.date, f.name AS farmer, b.name AS buyer, c.name AS crop
    FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN parties f ON f.id=l.farmer_id JOIN parties b ON b.id=s.buyer_id JOIN crops c ON c.id=l.crop_id
    WHERE ${w.join(' AND ')} ORDER BY s.date, s.id, l.line_no`, p);
  const rows: any[] = [];
  for (const l of lines) {
    const calc = J<any>(l.calc, {});
    for (const [side, list] of [['farmer', calc.farmerDeductions || []], ['buyer', calc.buyerDeductions || []]] as const)
      for (const d of list) {
        if (!d.kg && !d.amount) continue;
        if (a.dedTypeId && d.dedTypeId !== a.dedTypeId) continue;
        rows.push({ sale_id: l.sale_id, no: l.no, date: l.date, farmer: l.farmer, buyer: l.buyer, crop: l.crop, net_kg: l.net_kg, side,
          name: d.name, kind: d.kind, method: d.method, value: d.value, kg: d.kg, amount: d.amount, source: d.source?.label || '' });
      }
  }
  const byType = new Map<string, any>();
  for (const r of rows) {
    const k = `${r.name}|${r.side}`;
    const x = byType.get(k) || { name: r.name, side: r.side, kind: r.kind, kg: 0, amount: 0, count: 0 };
    x.kg = kg3(x.kg + r.kg); x.amount += r.amount; x.count++; byType.set(k, x);
  }
  return { rows, summary: [...byType.values()] };
}

/** Commission Register (Arhat Register): commission charged, farmer side (statements) and buyer side (sales) */
export function commissionRegister(e: Engine, a: { from?: string; to?: string } = {}) {
  const cats = new Map(e.db.all<any>('SELECT id, category FROM charge_types').map((x) => [x.id, x.category]));
  const isComm = (id: number) => ['commission', 'buyer_commission'].includes(cats.get(id));
  const rows: any[] = [];
  const bw = [`b.status='posted'`], bp: any[] = [];
  range('b.date', a, bw, bp);
  for (const b of e.db.all<any>(`SELECT b.id, b.no, b.date, b.charges, p.name AS party FROM farmer_bills b JOIN parties p ON p.id=b.farmer_id WHERE ${bw.join(' AND ')} ORDER BY b.date, b.id`, bp)) {
    const snap = J<any>(b.charges, { lines: [], doc: [] });
    for (const c of [...snap.lines.flatMap((x: any) => x.charges), ...snap.doc]) if (c.amount && isComm(c.chargeTypeId))
      rows.push({ doc: 'statement', id: b.id, no: b.no, date: b.date, party: b.party, side: 'farmer', name: c.name, method: c.method, value: c.value, amount: c.amount, source: c.source?.label });
  }
  const sw = [`s.status='posted'`], sp: any[] = [];
  range('s.date', a, sw, sp);
  for (const l of e.db.all<any>(`SELECT l.calc, s.id, s.no, s.date, p.name AS party FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN parties p ON p.id=s.buyer_id WHERE ${sw.join(' AND ')} ORDER BY s.date, s.id`, sp))
    for (const c of J<any>(l.calc, {}).buyerCharges || []) if (c.amount && isComm(c.chargeTypeId))
      rows.push({ doc: 'sale', id: l.id, no: l.no, date: l.date, party: l.party, side: 'buyer', name: c.name, method: c.method, value: c.value, amount: c.amount, source: c.source?.label });
  rows.sort((x, y) => x.date.localeCompare(y.date));
  return { rows, farmerTotal: total(rows.filter((r) => r.side === 'farmer'), 'amount'), buyerTotal: total(rows.filter((r) => r.side === 'buyer'), 'amount') };
}

function vouchersOf(e: Engine, kinds: string[], a: { from?: string; to?: string; partyId?: number }) {
  const w = [`v.status='posted'`, `v.kind IN (${kinds.map(() => '?').join(',')})`], p: any[] = [...kinds];
  range('v.date', a, w, p);
  if (a.partyId) { w.push('v.party_id=?'); p.push(a.partyId); }
  return e.db.all<any>(`SELECT v.*, p.name AS party, p.kind AS party_kind FROM vouchers v LEFT JOIN parties p ON p.id=v.party_id
    WHERE ${w.join(' AND ')} ORDER BY v.date, v.id`, p).map((v) => ({ ...v, data: J<any>(v.data, {}) }));
}
function cashLeg(e: Engine, voucherId: number) {
  return e.db.get<any>(`SELECT a.name, j.dr, j.cr FROM journal j JOIN accounts a ON a.id=j.account_id WHERE j.voucher_id=?
    AND (a.role IN ('cash','bank') OR a.parent_id=(SELECT id FROM accounts WHERE role='banks')) LIMIT 1`, [voucherId]);
}

/** Receipt (Wasooli), Payment (Adaigi) and Expense (Akhrajat) registers */
export function voucherRegister(e: Engine, a: { kind: 'receipt' | 'payment' | 'expense'; from?: string; to?: string; partyId?: number }) {
  const rows = vouchersOf(e, [a.kind], a).map((v) => {
    const cash = cashLeg(e, v.id);
    const head = a.kind === 'expense' ? e.db.val(`SELECT a.name FROM journal j JOIN accounts a ON a.id=j.account_id WHERE j.voucher_id=? AND j.dr>0 LIMIT 1`, [v.id]) : null;
    const amount = cash ? (cash.dr || cash.cr) : v.amount;
    return { id: v.id, no: v.no, date: v.date, party: v.party || (v.data.otherAccountId ? e.db.val('SELECT name FROM accounts WHERE id=?', [v.data.otherAccountId]) : ''),
      head, via: cash?.name || '', narration: v.narration, amount, discount: Math.round((Number(v.data.discount) || 0) * 100), advance: !!v.data.advance };
  });
  const byHead = new Map<string, number>();
  for (const r of rows) if (r.head) byHead.set(r.head, (byHead.get(r.head) || 0) + r.amount);
  return { rows, total: total(rows, 'amount'), discount: total(rows, 'discount'), byHead: [...byHead].map(([name, amount]) => ({ name, amount })) };
}

/** Advance Register (Peshgi Register): money given or received as an advance */
export function advanceRegister(e: Engine, a: { from?: string; to?: string; partyId?: number } = {}) {
  const rows = vouchersOf(e, ['payment', 'receipt'], a).filter((v) => v.data.advance).map((v) => {
    const cash = cashLeg(e, v.id);
    const amount = cash ? (cash.dr || cash.cr) : v.amount;
    return { id: v.id, no: v.no, date: v.date, partyId: v.party_id, party: v.party, kind: v.party_kind,
      given: v.kind === 'payment' ? amount : 0, received: v.kind === 'receipt' ? amount : 0, narration: v.narration };
  });
  const byParty = new Map<number, any>();
  for (const r of rows) {
    const x = byParty.get(r.partyId) || { partyId: r.partyId, party: r.party, kind: r.kind, given: 0, received: 0, balance: 0 };
    x.given += r.given; x.received += r.received; byParty.set(r.partyId, x);
  }
  for (const x of byParty.values()) x.balance = Number(e.db.val('SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal WHERE account_id=?', [e.partyAcc(x.partyId)]));
  return { rows, parties: [...byParty.values()], given: total(rows, 'given'), received: total(rows, 'received') };
}

/** Daily Transaction Register (Roznamcha): every entry with its debit and credit lines */
export function dailyTransactionRegister(e: Engine, a: { from?: string; to?: string } = {}) {
  const w = [`v.status<>'reversal'`], p: any[] = [];
  range('v.date', a, w, p);
  const vs = e.db.all<any>(`SELECT v.id, v.no, v.kind, v.date, v.narration, v.amount, v.status, v.doc_kind, v.doc_id FROM vouchers v WHERE ${w.join(' AND ')} ORDER BY v.date, v.id`, p);
  return {
    rows: vs.map((v) => ({ ...v, lines: e.db.all<any>(`SELECT a.code, a.name, j.dr, j.cr, j.memo FROM journal j JOIN accounts a ON a.id=j.account_id WHERE j.voucher_id=? ORDER BY j.line_no`, [v.id]) })),
    total: total(vs.filter((v) => v.status === 'posted'), 'amount'),
  };
}

/** Daily Business Summary (Daily Hisab): one row per day */
export function dailySummary(e: Engine, a: { from?: string; to?: string } = {}) {
  const from = a.from || e.today().slice(0, 8) + '01', to = a.to || e.today();
  const days: any[] = [];
  const cashIds = e.db.all<any>(`SELECT id FROM accounts WHERE is_group=0 AND (role IN ('cash','bank') OR parent_id=(SELECT id FROM accounts WHERE role='banks'))`).map((r) => r.id).join(',') || '0';
  let cash = Number(e.db.val(`SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal WHERE account_id IN (${cashIds}) AND date<?`, [from]));
  for (let d = from; d <= to; d = nextDay(d)) {
    const s = e.db.get<any>(`SELECT COUNT(*) AS n, COALESCE(SUM(gross),0) AS gross, COALESCE(SUM(total),0) AS total FROM sales WHERE date=? AND status='posted'`, [d]);
    const l = e.db.get<any>(`SELECT COALESCE(SUM(l.bags),0) AS bags, COALESCE(SUM(l.net_kg),0) AS net_kg FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE s.date=? AND s.status='posted'`, [d]);
    const st = Number(e.db.val(`SELECT COUNT(*) FROM farmer_bills WHERE date=? AND status='posted'`, [d]));
    const income = Number(e.db.val(`SELECT COALESCE(SUM(cr)-SUM(dr),0) FROM journal j JOIN accounts a ON a.id=j.account_id WHERE a.type='income' AND j.date=?`, [d]));
    const expense = Number(e.db.val(`SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal j JOIN accounts a ON a.id=j.account_id WHERE a.type='expense' AND j.date=?`, [d]));
    const m = e.db.get<any>(`SELECT COALESCE(SUM(dr),0) AS cin, COALESCE(SUM(cr),0) AS cout FROM journal WHERE account_id IN (${cashIds}) AND date=?`, [d]);
    const opening = cash; cash += m.cin - m.cout;
    if (s.n || st || income || expense || m.cin || m.cout) days.push({ date: d, sales: s.n, bags: l.bags, net_kg: l.net_kg, gross: s.gross, statements: st, income, expense, opening, cashIn: m.cin, cashOut: m.cout, closing: cash });
  }
  return { from, to, days, totals: Object.fromEntries(['sales', 'bags', 'net_kg', 'gross', 'statements', 'income', 'expense', 'cashIn', 'cashOut'].map((k) => [k, total(days, k)])) };
}
const nextDay = (d: string) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
