// Documents that move money: Sale (Bikri), Farmer Sale Statement (Bikri Patti),
// receipts/payments, journal. The Buyer Purchase Statement (Kharid Bill) is the
// buyer's view of a Sale.
//
// One Sale = one buyer, one or more lots. Each lot is settled TWICE from the same
// weighing — once for the farmer, once for the buyer — each with its own approved
// deductions (Katt, Watta …), so the two settlements may differ.
//
// Accounting of a Sale (posted when saved):
//   Dr Buyer ................ Net Buyer Payable (buyer settlement + buyer charges)
//     Cr Farmer(s) ........... farmer settlement of each lot (Gross Sale Amount − farmer weight/quality deductions)
//     Cr Charge accounts ..... each buyer-side charge
//     Cr/Dr Deduction diff ... buyer settlement − farmer settlement (0 when both sides deduct the same)
// Accounting of a Farmer Sale Statement (posted when the farmer is settled):
//   Dr Farmer ............... commission and other charges (+ cash paid on the statement)
//     Cr Charge accounts ..... or the broker / labour / transporter party
//     Cr Cash / Bank ......... amount paid now (optional)
import { Engine } from './engine';
import { UserError, J } from './db';
import {
  ChargeLine, ChargeType, Override, Rule, computeCharge, lineAmount, resolveCharge, resolveTare, Source,
} from './charges';
import { applyDeductions, DedOverride, DedType, SideResult } from './deductions';
import { toPaisa, unitsFor, RateUnit, kg3 } from './units';
import type { PostLine } from './ledger';

// ================================================================ shared

interface ChargeData {
  types: ChargeType[]; deds: DedType[]; rules: Rule[]; names: ReturnType<Engine['names']>;
  crops: Map<number, any>; maundKg: number;
}
function chargeData(e: Engine): ChargeData {
  return {
    types: e.chargeTypes(), deds: e.deductionTypes(false), rules: e.rules(), names: e.names(),
    crops: new Map(e.cropsList(true).map((c: any) => [c.id, c])), maundKg: e.settings().maundKg,
  };
}

/** Which ledger account a computed charge is credited to */
function payeeAccount(e: Engine, ct: ChargeType, brokerId?: number | null): number {
  if (ct.payee_kind === 'party') return e.partyAcc(ct.payee_party_id!);
  if (ct.payee_kind === 'line_broker') {
    if (!brokerId) throw new UserError(`${ct.name} needs a broker on the line.`);
    return e.partyAcc(brokerId);
  }
  if (!ct.account_id) throw new UserError(`Charge "${ct.name}" has no account. Fix it in Settings → Charges.`);
  return ct.account_id;
}

function balanceOf(e: Engine, accountId: number): number {
  return Number(e.db.val('SELECT COALESCE(SUM(dr)-SUM(cr),0) FROM journal WHERE account_id=?', [accountId]));
}

function needConfirm(warnings: string[], confirm?: boolean) {
  if (warnings.length && !confirm) throw new UserError(warnings.join('\n'), 'CONFIRM', { warnings });
}

// ================================================================ sale parchi

export interface SaleLineIn {
  id?: number;
  farmerId: number; cropId: number; brokerId?: number | null;
  bags: number; grossKg: number; rate: number; extraKattKg?: number;
  overrides?: {
    weights?: { tarePerBag?: number };
    deductions?: Record<string, DedOverride>;
    charges?: Record<string, Override>;
  };
}
export interface SaleIn {
  id?: number; date: string; buyerId: number; vehicle?: string; note?: string;
  overrides?: Record<string, Override>; lines: SaleLineIn[]; confirm?: boolean;
}

/** Which amount/weight a charge is worked out on */
function chargeBasis(ct: ChargeType, grossAmount: number, netKg: number, side: SideResult, bags: number, hasBroker: boolean) {
  return (ct as any).base === 'gross'
    ? { amount: grossAmount, netKg, bags, hasBroker }
    : { amount: side.amount, netKg: side.kg, bags, hasBroker };
}

export function calcSale(e: Engine, s: SaleIn, cd = chargeData(e)) {
  const st = e.settings();
  const buyerGroup = s.buyerId ? cd.names.groupOf(s.buyerId) : null;
  const lines = (s.lines || []).map((l, i) => {
    const crop = cd.crops.get(Number(l.cropId));
    const fctx = { partyId: l.farmerId, groupId: l.farmerId ? cd.names.groupOf(l.farmerId) : null, cropId: l.cropId, date: s.date };
    const bctx = { partyId: s.buyerId, groupId: buyerGroup, cropId: l.cropId, date: s.date };
    // Gross Weight − Tare Weight = Net Weight
    const tare = resolveTare(cd.rules, fctx, cd.names, st.defaultTareKg, l.overrides?.weights?.tarePerBag);
    const bags = Number(l.bags) || 0, grossKg = Number(l.grossKg) || 0, rate = Number(l.rate) || 0;
    const tareKg = kg3(bags * tare.value);
    const netKg = Math.max(0, kg3(grossKg - tareKg));
    const rateUnit: RateUnit = crop?.rate_unit || 'maund';
    const bagKg = crop?.bag_kg || 0;
    // Gross Sale Amount = Net Weight × Auction Rate
    const grossAmount = lineAmount(netKg, bags, rate, rateUnit, cd.maundKg, bagKg, st.lineRoundStep);
    const lot = { bags, netKg, grossAmount, rate, rateUnit, bagKg, extraKattKg: Number(l.extraKattKg) || 0 };
    const dOv = l.overrides?.deductions || {};
    const farmer = applyDeductions(cd.deds, 'farmer', lot, cd.rules, fctx, cd.names, cd.maundKg, st.lineRoundStep, dOv);
    const buyer = applyDeductions(cd.deds, 'buyer', lot, cd.rules, bctx, cd.names, cd.maundKg, st.lineRoundStep, dOv);
    const hasBroker = !!l.brokerId;
    const lineOv = l.overrides?.charges || {};
    const buyerCharges: ChargeLine[] = [], farmerCharges: ChargeLine[] = [];
    for (const ct of cd.types) {
      if (ct.method === 'fixed_per_doc') continue;
      if (ct.side === 'buyer') {
        const r = resolveCharge(ct, cd.rules, bctx, cd.names, s.overrides?.[ct.id], lineOv[ct.id]);
        if (r.method === 'fixed_per_doc') continue;
        buyerCharges.push(computeCharge(ct, r, chargeBasis(ct, grossAmount, netKg, buyer, bags, hasBroker), cd.maundKg));
      } else {
        const r = resolveCharge(ct, cd.rules, fctx, cd.names, undefined, lineOv[ct.id]);
        if (r.method === 'fixed_per_doc') continue;
        farmerCharges.push(computeCharge(ct, r, chargeBasis(ct, grossAmount, netKg, farmer, bags, hasBroker), cd.maundKg));
      }
    }
    return {
      ...l, lineNo: i + 1, rateUnit, bagKg, units: kg3(unitsFor(rateUnit, netKg, bags, cd.maundKg, bagKg)),
      tarePerBag: tare.value, tareSrc: tare.src, tareKg, netKg, grossAmount,
      farmer, buyer, farmerKg: farmer.kg, buyerKg: buyer.kg,
      amount: farmer.amount, buyerAmount: buyer.amount,
      buyerCharges, farmerCharges,
      farmerDeductions: farmerCharges.reduce((t, c) => t + c.amount, 0),
      buyerChargeTotal: buyerCharges.reduce((t, c) => t + c.amount, 0),
    };
  });
  // document-level (once per sale) buyer charges
  const crops = [...new Set(lines.map((l) => Number(l.cropId)))];
  const docCharges: ChargeLine[] = [];
  for (const ct of cd.types) {
    if (ct.side !== 'buyer') continue;
    const r = resolveCharge(ct, cd.rules, { partyId: s.buyerId, groupId: buyerGroup, cropId: crops.length === 1 ? crops[0] : null, date: s.date },
      cd.names, s.overrides?.[ct.id]);
    if (r.method !== 'fixed_per_doc') continue;
    if (!lines.length) continue;
    docCharges.push(computeCharge(ct, r, { amount: 0, netKg: 0, bags: 0, hasBroker: true }, cd.maundKg));
  }
  const sum = (f: (l: (typeof lines)[number]) => number) => lines.reduce((t, l) => t + f(l), 0);
  const gross = sum((l) => l.grossAmount);                       // Gross Sale / Purchase Amount
  const buyerAmount = sum((l) => l.buyerAmount);
  const farmerAmount = sum((l) => l.amount);
  const buyerCharges = sum((l) => l.buyerChargeTotal) + docCharges.reduce((t, c) => t + c.amount, 0);
  // per-farmer summary (charges are an estimate until the Farmer Sale Statement is made)
  const farmers: Record<number, { farmerId: number; gross: number; weightDed: number; deductions: number; net: number }> = {};
  for (const l of lines) {
    const f = (farmers[l.farmerId] ||= { farmerId: l.farmerId, gross: 0, weightDed: 0, deductions: 0, net: 0 });
    f.gross += l.grossAmount; f.weightDed += l.farmer.dedAmount; f.deductions += l.farmerDeductions;
    f.net = f.gross - f.weightDed - f.deductions;
  }
  const byHead: Record<string, { name: string; side: string; amount: number }> = {};
  for (const l of lines) for (const c of [...l.buyerCharges, ...l.farmerCharges]) {
    const h = (byHead[c.chargeTypeId] ||= { name: c.name, side: c.side, amount: 0 }); h.amount += c.amount;
  }
  for (const c of docCharges) { const h = (byHead[c.chargeTypeId] ||= { name: c.name, side: c.side, amount: 0 }); h.amount += c.amount; }
  // weight/quality deductions by type, both sides
  const dedHeads: Record<string, { name: string; kind: string; farmerKg: number; farmerAmount: number; buyerKg: number; buyerAmount: number }> = {};
  for (const l of lines) for (const [side, r] of [['farmer', l.farmer], ['buyer', l.buyer]] as const) for (const d of r.deductions) {
    if (!d.kg && !d.amount) continue;
    const h = (dedHeads[d.dedTypeId] ||= { name: d.name, kind: d.kind, farmerKg: 0, farmerAmount: 0, buyerKg: 0, buyerAmount: 0 });
    if (side === 'farmer') { h.farmerKg = kg3(h.farmerKg + d.kg); h.farmerAmount += d.amount; } else { h.buyerKg = kg3(h.buyerKg + d.kg); h.buyerAmount += d.amount; }
  }
  return {
    lines, docCharges, gross, buyerDeductions: gross - buyerAmount, buyerAmount, buyerCharges, total: buyerAmount + buyerCharges,
    farmerAmount, farmerWeightDed: gross - farmerAmount, dedDiff: buyerAmount - farmerAmount,
    grossKg: kg3(sum((l) => Number(l.grossKg) || 0)), tareKg: kg3(sum((l) => l.tareKg)), netKg: kg3(sum((l) => l.netKg)),
    bags: sum((l) => Number(l.bags) || 0),
    farmers: Object.values(farmers), byHead, dedHeads,
  };
}

function validateSale(e: Engine, s: SaleIn) {
  const buyer = e.party(s.buyerId);
  if (!buyer) throw new UserError('Choose the buyer (beopari).');
  if (!['buyer', 'other', 'supplier'].includes(buyer.kind)) throw new UserError(`${buyer.name} is not set up as a buyer.`);
  if (!s.lines?.length) throw new UserError('Add at least one lot (line).');
  s.lines.forEach((l, i) => {
    const n = `Line ${i + 1}`;
    const f = e.party(l.farmerId);
    if (!f) throw new UserError(`${n}: choose the farmer.`);
    if (f.kind !== 'farmer') throw new UserError(`${n}: ${f.name} is not a farmer.`);
    if (!l.cropId) throw new UserError(`${n}: choose the crop.`);
    if (!(Number(l.grossKg) > 0)) throw new UserError(`${n}: enter the weight.`);
    if (!(Number(l.rate) > 0)) throw new UserError(`${n}: enter the rate.`);
    if (Number(l.bags) < 0) throw new UserError(`${n}: bags cannot be negative.`);
    if (l.brokerId && e.party(l.brokerId)?.kind !== 'broker') throw new UserError(`${n}: the broker must be a Dalal party.`);
  });
}

export function saveSale(e: Engine, s: SaleIn) {
  validateSale(e, s);
  e.ledger.checkDate(s.date);
  const cd = chargeData(e);
  const c = calcSale(e, s, cd);
  if (c.lines.some((l) => l.netKg <= 0)) throw new UserError('A line has no Net Weight after the tare weight is taken off.');
  if (c.lines.some((l) => l.amount <= 0 || l.buyerAmount <= 0)) throw new UserError('A line has nothing left after deductions. Check its Katt / Watta.');
  const buyer = e.party(s.buyerId);
  // warnings that need a yes from the person
  const warnings: string[] = [];
  if (buyer.credit_limit > 0) {
    let bal = balanceOf(e, buyer.account_id) + c.total;
    if (s.id) bal -= Number(e.db.val('SELECT total FROM sales WHERE id=?', [s.id]) || 0);
    if (bal > buyer.credit_limit) warnings.push(`${buyer.name} will owe Rs ${Math.round(bal / 100).toLocaleString('en-IN')}, above the credit limit of Rs ${Math.round(buyer.credit_limit / 100).toLocaleString('en-IN')}.`);
  }
  needConfirm(warnings, s.confirm);

  return e.db.tx(() => {
    let saleId = s.id, no: string;
    const now = new Date().toISOString();
    if (saleId) {
      const old = e.db.get<any>('SELECT * FROM sales WHERE id=?', [saleId]);
      if (!old || old.status !== 'posted') throw new UserError('This parchi is cancelled and cannot be edited.');
      const billed = e.db.get<any>(`SELECT b.no FROM sale_lines l JOIN farmer_bills b ON b.id=l.bill_id WHERE l.sale_id=? AND b.status='posted'`, [saleId]);
      if (billed) throw new UserError(`Lots on this parchi are already on farmer bill ${billed.no}. Cancel that bill first, then edit.`);
      e.ledger.reverse(old.voucher_id, 'edited');
      e.db.run('DELETE FROM sale_lines WHERE sale_id=?', [saleId]);
      no = old.no;
      e.db.run(`UPDATE sales SET date=?,buyer_id=?,overrides=?,charges=?,gross=?,buyer_deductions=?,buyer_charges=?,total=?,farmer_total=?,ded_diff=?,vehicle=?,note=?,updated_at=? WHERE id=?`,
        [s.date, s.buyerId, s.overrides || {}, c.docCharges, c.gross, c.buyerDeductions, c.buyerCharges, c.total, c.farmerAmount, c.dedDiff, s.vehicle || '', s.note || '', now, saleId]);
    } else {
      no = e.ledger.nextNo('sale');
      saleId = e.db.insert(`INSERT INTO sales(no,date,buyer_id,overrides,charges,gross,buyer_deductions,buyer_charges,total,farmer_total,ded_diff,vehicle,note,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [no, s.date, s.buyerId, s.overrides || {}, c.docCharges, c.gross, c.buyerDeductions, c.buyerCharges, c.total, c.farmerAmount, c.dedDiff, s.vehicle || '', s.note || '', now]);
    }
    for (const l of c.lines) {
      e.db.run(`INSERT INTO sale_lines(sale_id,line_no,farmer_id,crop_id,broker_id,bags,gross_kg,tare_kg,katt_kg,net_kg,rate,rate_unit,amount,
          gross_amount,farmer_kg,buyer_kg,buyer_amount,overrides,calc)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [saleId, l.lineNo, l.farmerId, l.cropId, l.brokerId || null, Number(l.bags) || 0, Number(l.grossKg), l.tareKg, kg3(l.netKg - l.farmerKg), l.netKg,
          Number(l.rate), l.rateUnit, l.amount, l.grossAmount, l.farmerKg, l.buyerKg, l.buyerAmount,
          { ...(l.overrides || {}), extraKattKg: Number(l.extraKattKg) || 0 },
          { tarePerBag: l.tarePerBag, tareSrc: l.tareSrc, units: l.units,
            farmerDeductions: l.farmer.deductions, buyerDeductions: l.buyer.deductions,
            buyerCharges: l.buyerCharges, farmerEstimate: l.farmerCharges }]);
    }
    // ---- posting
    const names = cd.names;
    const pl: PostLine[] = [{ accountId: buyer.account_id, dr: c.total, memo: `Sale ${no}: ${c.lines.length} lot(s)` }];
    for (const l of c.lines) {
      pl.push({ accountId: e.partyAcc(l.farmerId), cr: l.amount,
        memo: `${names.crop(l.cropId)} ${l.farmerKg} kg @ ${l.rate}/${l.rateUnit} → ${buyer.name}` });
      for (const ch of l.buyerCharges) if (ch.amount) {
        const ct = cd.types.find((t) => t.id === ch.chargeTypeId)!;
        pl.push({ accountId: payeeAccount(e, ct, l.brokerId), cr: ch.amount, memo: `${ch.name} — ${no}` });
      }
    }
    for (const ch of c.docCharges) if (ch.amount) {
      const ct = cd.types.find((t) => t.id === ch.chargeTypeId)!;
      pl.push({ accountId: payeeAccount(e, ct, null), cr: ch.amount, memo: `${ch.name} — ${no}` });
    }
    if (c.dedDiff) pl.push({ accountId: e.accByRole('ded_diff'), cr: c.dedDiff, memo: `Deduction difference, buyer vs farmer — ${no}` });
    const vid = e.ledger.post({ kind: 'sale', no, date: s.date, partyId: s.buyerId, narration: `Sale ${no} — ${buyer.name}`,
      docKind: 'sale', docId: saleId, lines: pl });
    e.db.run(`UPDATE sales SET voucher_id=?, status='posted' WHERE id=?`, [vid, saleId]);
    e.audit(s.id ? 'sale.edit' : 'sale.new', `sale:${saleId}`, `${no} ${buyer.name} Rs ${c.total / 100}`);
    // optional: farmer bills straight away
    if (e.settings().autoFarmerBill) {
      const byFarmer = new Map<number, number[]>();
      for (const l of e.db.all<any>('SELECT id,farmer_id FROM sale_lines WHERE sale_id=?', [saleId]))
        byFarmer.set(l.farmer_id, [...(byFarmer.get(l.farmer_id) || []), l.id]);
      for (const [farmerId, lineIds] of byFarmer) saveBill(e, { farmerId, date: s.date, lineIds, confirm: true });
    }
    return { id: saleId, no };
  });
}

export function getSale(e: Engine, id: number) {
  const s = e.db.get<any>(`SELECT s.*, p.name AS buyer_name, p.name_ur AS buyer_name_ur, p.code AS buyer_code
    FROM sales s JOIN parties p ON p.id=s.buyer_id WHERE s.id=?`, [id]);
  if (!s) throw new UserError('Parchi not found.');
  const lines = e.db.all<any>(`SELECT l.*, f.name AS farmer_name, f.name_ur AS farmer_name_ur, c.name AS crop_name, c.name_ur AS crop_name_ur,
      b.name AS broker_name, fb.no AS bill_no
    FROM sale_lines l JOIN parties f ON f.id=l.farmer_id JOIN crops c ON c.id=l.crop_id
    LEFT JOIN parties b ON b.id=l.broker_id LEFT JOIN farmer_bills fb ON fb.id=l.bill_id AND fb.status='posted'
    WHERE l.sale_id=? ORDER BY l.line_no`, [id]).map((l) => ({ ...l, overrides: J(l.overrides, {}), calc: J(l.calc, {}) }));
  return { ...s, overrides: J(s.overrides, {}), charges: J(s.charges, []), lines, voucher: s.voucher_id ? e.ledger.voucher(s.voucher_id) : null };
}

export function listSales(e: Engine, a: { from?: string; to?: string; buyerId?: number; q?: string; limit?: number } = {}) {
  const w: string[] = [], p: any[] = [];
  if (a.from) { w.push('s.date>=?'); p.push(a.from); }
  if (a.to) { w.push('s.date<=?'); p.push(a.to); }
  if (a.buyerId) { w.push('s.buyer_id=?'); p.push(a.buyerId); }
  if (a.q) { w.push('(s.no LIKE ? OR p.name LIKE ?)'); p.push(`%${a.q}%`, `%${a.q}%`); }
  return e.db.all<any>(`SELECT s.id,s.no,s.date,s.status,s.gross,s.buyer_charges,s.total,p.name AS buyer_name,
      (SELECT COUNT(*) FROM sale_lines l WHERE l.sale_id=s.id) AS lines,
      (SELECT SUM(net_kg) FROM sale_lines l WHERE l.sale_id=s.id) AS net_kg,
      (SELECT SUM(bags) FROM sale_lines l WHERE l.sale_id=s.id) AS bags
    FROM sales s JOIN parties p ON p.id=s.buyer_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
    ORDER BY s.date DESC, s.id DESC LIMIT ?`, [...p, a.limit || 300]);
}

export function cancelSale(e: Engine, id: number, reason = '') {
  const s = e.db.get<any>('SELECT * FROM sales WHERE id=?', [id]);
  if (!s || s.status !== 'posted') throw new UserError('This parchi is already cancelled.');
  const billed = e.db.get<any>(`SELECT b.no FROM sale_lines l JOIN farmer_bills b ON b.id=l.bill_id WHERE l.sale_id=? AND b.status='posted'`, [id]);
  if (billed) throw new UserError(`Lots on this parchi are on farmer bill ${billed.no}. Cancel that bill first.`);
  return e.db.tx(() => {
    e.ledger.reverse(s.voucher_id, reason);
    e.db.run(`UPDATE sales SET status='cancelled' WHERE id=?`, [id]);
    e.db.run('UPDATE sale_lines SET active=0 WHERE sale_id=?', [id]);
    e.audit('sale.cancel', `sale:${id}`, `${s.no} ${reason}`);
    return true;
  });
}

// ================================================================ farmer bill

export function pendingLines(e: Engine, farmerId?: number) {
  return e.db.all<any>(`SELECT l.*, s.no AS sale_no, s.date AS sale_date, s.buyer_id, b.name AS buyer_name,
      f.name AS farmer_name, c.name AS crop_name, c.name_ur AS crop_name_ur, br.name AS broker_name
    FROM sale_lines l JOIN sales s ON s.id=l.sale_id AND s.status='posted'
    JOIN parties b ON b.id=s.buyer_id JOIN parties f ON f.id=l.farmer_id JOIN crops c ON c.id=l.crop_id
    LEFT JOIN parties br ON br.id=l.broker_id
    WHERE l.active=1 AND (l.bill_id IS NULL OR l.bill_id IN (SELECT id FROM farmer_bills WHERE status<>'posted'))
    ${farmerId ? 'AND l.farmer_id=?' : ''} ORDER BY s.date, s.id, l.line_no`, farmerId ? [farmerId] : [])
    .map((l) => ({ ...l, overrides: J(l.overrides, {}), calc: J(l.calc, {}) }));
}

/** Farmers with lots waiting for a bill, with estimated deductions */
export function pendingFarmers(e: Engine) {
  const m = new Map<number, any>();
  for (const l of pendingLines(e)) {
    const f = m.get(l.farmer_id) || { farmerId: l.farmer_id, name: l.farmer_name, lots: 0, gross: 0, estDeductions: 0, firstDate: l.sale_date };
    f.lots++; f.gross += l.gross_amount;
    f.estDeductions += (l.gross_amount - l.amount) + (l.calc.farmerEstimate || []).reduce((t: number, c: any) => t + (c.amount || 0), 0);
    m.set(l.farmer_id, f);
  }
  return [...m.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate));
}

export interface BillIn {
  id?: number; farmerId: number; date: string; lineIds: number[];
  overrides?: Record<string, Override>; lineOverrides?: Record<string, Record<string, Override>>;
  paid?: number; payAccountId?: number; note?: string; confirm?: boolean;
}

export function calcBill(e: Engine, b: BillIn, cd = chargeData(e)) {
  const farmer = e.party(b.farmerId);
  if (!farmer) throw new UserError('Choose the farmer.');
  const group = cd.names.groupOf(b.farmerId);
  const all = pendingLines(e, b.farmerId);
  // when re-calculating an existing bill, its own lines count as available
  const own = b.id ? e.db.all<any>(`SELECT l.*, s.no AS sale_no, s.date AS sale_date, p.name AS buyer_name, c.name AS crop_name, br.name AS broker_name
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN parties p ON p.id=s.buyer_id JOIN crops c ON c.id=l.crop_id
      LEFT JOIN parties br ON br.id=l.broker_id WHERE l.bill_id=?`, [b.id]).map((l) => ({ ...l, overrides: J(l.overrides, {}), calc: J(l.calc, {}) })) : [];
  const pool = new Map([...all, ...own].map((l) => [l.id, l]));
  const ids = b.lineIds || [];
  const lines = ids.map((id) => {
    const l = pool.get(Number(id));
    if (!l) throw new UserError('A selected lot is no longer waiting for a bill. Refresh and try again.');
    if (l.farmer_id !== b.farmerId) throw new UserError('A selected lot belongs to another farmer.');
    const ctx = { partyId: b.farmerId, groupId: group, cropId: l.crop_id, date: l.sale_date };
    const side = { amount: l.amount, kg: l.farmer_kg, deductions: [], dedAmount: 0 };
    const saved = l.overrides?.charges || {};
    const now = b.lineOverrides?.[l.id] || {};
    const charges: ChargeLine[] = [];
    for (const ct of cd.types) {
      if (ct.side !== 'farmer') continue;
      const r = resolveCharge(ct, cd.rules, ctx, cd.names, b.overrides?.[ct.id], { ...(saved[ct.id] || {}), ...(now[ct.id] || {}) });
      if (r.method === 'fixed_per_doc') continue;
      charges.push(computeCharge(ct, r, chargeBasis(ct, l.gross_amount, l.net_kg, side, l.bags, !!l.broker_id), cd.maundKg));
    }
    return { ...l, charges, weightDed: l.gross_amount - l.amount, deductions: charges.reduce((t, c) => t + c.amount, 0) };
  });
  const crops = [...new Set(lines.map((l) => l.crop_id))];
  const docCharges: ChargeLine[] = [];
  if (lines.length) for (const ct of cd.types) {
    if (ct.side !== 'farmer') continue;
    const r = resolveCharge(ct, cd.rules, { partyId: b.farmerId, groupId: group, cropId: crops.length === 1 ? crops[0] : null, date: b.date },
      cd.names, b.overrides?.[ct.id]);
    if (r.method !== 'fixed_per_doc') continue;
    docCharges.push(computeCharge(ct, r, { amount: 0, netKg: 0, bags: 0, hasBroker: true }, cd.maundKg));
  }
  const gross = lines.reduce((t, l) => t + l.gross_amount, 0);          // Gross Sale Amount
  const weightDeductions = lines.reduce((t, l) => t + l.weightDed, 0);  // Katt / Watta / other (fixed at the sale)
  const deductions = lines.reduce((t, l) => t + l.deductions, 0) + docCharges.reduce((t, c) => t + c.amount, 0); // charges
  const catOf = new Map(cd.types.map((t) => [t.id, (t as any).category || 'other']));
  const byHead: Record<string, { chargeTypeId: number; name: string; category: string; amount: number; sources: string[] }> = {};
  for (const c of [...lines.flatMap((l) => l.charges), ...docCharges]) {
    if (!c.enabled && !c.amount) continue;
    const h = (byHead[c.chargeTypeId] ||= { chargeTypeId: c.chargeTypeId, name: c.name, category: catOf.get(c.chargeTypeId) || 'other', amount: 0, sources: [] });
    h.amount += c.amount;
    if (!h.sources.includes(c.source.label)) h.sources.push(c.source.label);
  }
  const paid = toPaisa(Number(b.paid || 0));
  let balBefore = balanceOf(e, farmer.account_id);
  if (b.id) {
    const old = e.db.get<any>('SELECT deductions, paid, status FROM farmer_bills WHERE id=?', [b.id]);
    if (old?.status === 'posted') balBefore -= old.deductions + old.paid;
  }
  // balance is Dr-positive; a farmer we owe has a negative balance
  const balanceAfter = balBefore + deductions + paid;
  // Previous Balance = khata before these lots were credited (advances show here as a positive figure)
  const previousBalance = balBefore + lines.reduce((t, l) => t + l.amount, 0);
  const dedHeads = summariseDeds(lines.map((l) => l.calc?.farmerDeductions || []));
  return {
    farmer: { id: farmer.id, name: farmer.name, name_ur: farmer.name_ur, code: farmer.code, phone: farmer.phone },
    lines, docCharges, gross, weightDeductions, deductions, net: gross - weightDeductions - deductions, paid,
    byHead: Object.values(byHead), dedHeads,
    balanceBefore: balBefore, previousBalance, balanceAfter,
    netKg: kg3(lines.reduce((t, l) => t + l.net_kg, 0)), settledKg: kg3(lines.reduce((t, l) => t + l.farmer_kg, 0)),
    bags: lines.reduce((t, l) => t + l.bags, 0),
  };
}

/** Total each deduction type (Katt, Watta …) over many lots */
export function summariseDeds(perLine: any[][]) {
  const m = new Map<number, { dedTypeId: number; code: string; name: string; kind: string; kg: number; amount: number }>();
  for (const ds of perLine) for (const d of ds || []) {
    if (!d.kg && !d.amount) continue;
    const h = m.get(d.dedTypeId) || { dedTypeId: d.dedTypeId, code: d.code, name: d.name, kind: d.kind, kg: 0, amount: 0 };
    h.kg = kg3(h.kg + (d.kg || 0)); h.amount += d.amount || 0; m.set(d.dedTypeId, h);
  }
  return [...m.values()];
}

export function saveBill(e: Engine, b: BillIn) {
  e.ledger.checkDate(b.date);
  if (!b.lineIds?.length) throw new UserError('Tick at least one lot to put on the statement.');
  const cd = chargeData(e);
  const c = calcBill(e, b, cd);
  const tooEarly = c.lines.find((l) => l.sale_date > b.date);
  if (tooEarly) throw new UserError(`Bill date is before the sale of lot ${tooEarly.sale_no}.`);
  const payAcc = b.payAccountId || e.accByRole('cash');
  const warnings: string[] = [];
  if (c.paid > 0 && e.settings().warnNegativeCash) {
    const cashBal = balanceOf(e, payAcc);
    if (cashBal - c.paid < 0) warnings.push(`Cash/bank will go below zero (Rs ${Math.round((cashBal - c.paid) / 100).toLocaleString('en-IN')}).`);
  }
  if (c.paid > 0 && c.balanceAfter > 0) warnings.push(`You are paying more than the farmer's balance; he will owe Rs ${Math.round(c.balanceAfter / 100).toLocaleString('en-IN')}.`);
  needConfirm(warnings, b.confirm);

  return e.db.tx(() => {
    let id = b.id, no: string;
    const now = new Date().toISOString();
    if (id) {
      const old = e.db.get<any>('SELECT * FROM farmer_bills WHERE id=?', [id]);
      if (!old || old.status !== 'posted') throw new UserError('This bill is cancelled and cannot be edited.');
      if (old.voucher_id) e.ledger.reverse(old.voucher_id, 'edited');
      e.db.run('UPDATE sale_lines SET bill_id=NULL WHERE bill_id=?', [id]);
      no = old.no;
    } else {
      no = e.ledger.nextNo('fbill');
      id = e.db.insert(`INSERT INTO farmer_bills(no,date,farmer_id,created_at) VALUES(?,?,?,?)`, [no, b.date, b.farmerId, now]);
    }
    const snapshot = { lines: c.lines.map((l) => ({ lineId: l.id, charges: l.charges })), doc: c.docCharges, lineOverrides: b.lineOverrides || {} };
    e.db.run(`UPDATE farmer_bills SET date=?,farmer_id=?,overrides=?,charges=?,gross=?,weight_deductions=?,deductions=?,net=?,paid=?,pay_account_id=?,
      previous_balance=?,note=?,status='posted' WHERE id=?`,
      [b.date, b.farmerId, b.overrides || {}, snapshot, c.gross, c.weightDeductions, c.deductions, c.net, c.paid, c.paid ? payAcc : null,
        c.previousBalance, b.note || '', id]);
    for (const l of c.lines) e.db.run('UPDATE sale_lines SET bill_id=? WHERE id=?', [id, l.id]);
    // ---- posting
    const fAcc = e.partyAcc(b.farmerId);
    const credits = new Map<string, { accountId: number; amount: number; memo: string }>();
    const add = (accountId: number, amount: number, memo: string) => {
      if (!amount) return;
      const k = `${accountId}|${memo}`;
      const x = credits.get(k) || { accountId, amount: 0, memo };
      x.amount += amount; credits.set(k, x);
    };
    for (const l of c.lines) for (const ch of l.charges) if (ch.amount) {
      const ct = cd.types.find((t) => t.id === ch.chargeTypeId)!;
      add(payeeAccount(e, ct, l.broker_id), ch.amount, `${ch.name} — ${no}`);
    }
    for (const ch of c.docCharges) if (ch.amount) {
      const ct = cd.types.find((t) => t.id === ch.chargeTypeId)!;
      add(payeeAccount(e, ct, null), ch.amount, `${ch.name} — ${no}`);
    }
    const pl: PostLine[] = [];
    if (c.deductions) pl.push({ accountId: fAcc, dr: c.deductions, memo: `Sale statement ${no}: commission & charges on ${c.lines.length} lot(s)` });
    for (const x of credits.values()) pl.push({ accountId: x.accountId, cr: x.amount, memo: x.memo });
    if (c.paid) { pl.push({ accountId: fAcc, dr: c.paid, memo: `Paid with sale statement ${no}` }); pl.push({ accountId: payAcc, cr: c.paid, memo: `Paid to ${c.farmer.name} with ${no}` }); }
    let vid: number | null = null;
    if (pl.length >= 2) vid = e.ledger.post({ kind: 'fbill', no, date: b.date, partyId: b.farmerId, narration: `Farmer sale statement ${no} — ${c.farmer.name}`, docKind: 'fbill', docId: id, lines: pl });
    e.db.run('UPDATE farmer_bills SET voucher_id=? WHERE id=?', [vid, id]);
    e.audit(b.id ? 'bill.edit' : 'bill.new', `fbill:${id}`, `${no} ${c.farmer.name} net Rs ${c.net / 100}`);
    return { id, no };
  });
}

export function getBill(e: Engine, id: number) {
  const b = e.db.get<any>(`SELECT b.*, p.name AS farmer_name, p.name_ur AS farmer_name_ur, p.code AS farmer_code, p.phone AS farmer_phone, p.address AS farmer_address
    FROM farmer_bills b JOIN parties p ON p.id=b.farmer_id WHERE b.id=?`, [id]);
  if (!b) throw new UserError('Bill not found.');
  const snap = J<any>(b.charges, { lines: [], doc: [] });
  const chargesOf = new Map<number, any[]>(snap.lines.map((x: any) => [x.lineId, x.charges]));
  const lines = e.db.all<any>(`SELECT l.*, s.no AS sale_no, s.date AS sale_date, p.name AS buyer_name, c.name AS crop_name, c.name_ur AS crop_name_ur, br.name AS broker_name
    FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN parties p ON p.id=s.buyer_id JOIN crops c ON c.id=l.crop_id LEFT JOIN parties br ON br.id=l.broker_id
    WHERE l.id IN (${snap.lines.map((x: any) => Number(x.lineId)).join(',') || 0}) ORDER BY s.date, l.id`)
    .map((l) => ({ ...l, calc: J(l.calc, {}), charges: chargesOf.get(l.id) || [], weightDed: l.gross_amount - l.amount,
      deductions: (chargesOf.get(l.id) || []).reduce((t: number, c: any) => t + c.amount, 0) }));
  const cat = new Map(e.db.all<any>('SELECT id, category FROM charge_types').map((x) => [x.id, x.category]));
  const byHead: Record<string, any> = {};
  for (const c of [...lines.flatMap((l) => l.charges), ...snap.doc]) {
    if (!c.amount) continue;
    const h = (byHead[c.chargeTypeId] ||= { chargeTypeId: c.chargeTypeId, name: c.name, category: cat.get(c.chargeTypeId) || 'other', amount: 0 }); h.amount += c.amount;
  }
  return { ...b, overrides: J(b.overrides, {}), snapshot: snap, lines, docCharges: snap.doc, byHead: Object.values(byHead),
    dedHeads: summariseDeds(lines.map((l) => l.calc?.farmerDeductions || [])),
    voucher: b.voucher_id ? e.ledger.voucher(b.voucher_id) : null,
    balanceNow: balanceOf(e, e.partyAcc(b.farmer_id)) };
}

export function listBills(e: Engine, a: { from?: string; to?: string; farmerId?: number; limit?: number } = {}) {
  const w: string[] = [], p: any[] = [];
  if (a.from) { w.push('b.date>=?'); p.push(a.from); }
  if (a.to) { w.push('b.date<=?'); p.push(a.to); }
  if (a.farmerId) { w.push('b.farmer_id=?'); p.push(a.farmerId); }
  return e.db.all<any>(`SELECT b.id,b.no,b.date,b.status,b.gross,b.weight_deductions,b.deductions,b.net,b.paid,p.name AS farmer_name
    FROM farmer_bills b JOIN parties p ON p.id=b.farmer_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
    ORDER BY b.date DESC, b.id DESC LIMIT ?`, [...p, a.limit || 300]);
}

export function cancelBill(e: Engine, id: number, reason = '') {
  const b = e.db.get<any>('SELECT * FROM farmer_bills WHERE id=?', [id]);
  if (!b || b.status !== 'posted') throw new UserError('This bill is already cancelled.');
  return e.db.tx(() => {
    if (b.voucher_id) e.ledger.reverse(b.voucher_id, reason);
    e.db.run(`UPDATE farmer_bills SET status='cancelled' WHERE id=?`, [id]);
    e.db.run('UPDATE sale_lines SET bill_id=NULL WHERE bill_id=?', [id]);
    e.audit('bill.cancel', `fbill:${id}`, `${b.no} ${reason}`);
    return true;
  });
}

// ================================================================ money vouchers

export interface MoneyIn {
  kind: 'receipt' | 'payment' | 'expense' | 'transfer' | 'journal';
  date: string; narration?: string; confirm?: boolean;
  partyId?: number;          // receipt (from) / payment (to)
  accountId?: number;        // cash/bank used; for transfer: the "to" account
  otherAccountId?: number;   // receipt/payment against a non-party account; expense head; transfer "from"
  amount?: number;           // rupees
  discount?: number;         // rupees, receipt (allowed) or payment (received)
  advance?: boolean;         // Peshgi: listed in the Advance Register
  lines?: { accountId?: number; partyId?: number; dr?: number; cr?: number; memo?: string }[]; // journal, rupees
}

export function saveMoney(e: Engine, m: MoneyIn) {
  e.ledger.checkDate(m.date);
  const amt = toPaisa(Number(m.amount || 0));
  const disc = toPaisa(Number(m.discount || 0));
  const cash = m.accountId || e.accByRole('cash');
  const party = m.partyId ? e.party(m.partyId) : null;
  const other = party ? party.account_id : m.otherAccountId;
  const who = party?.name || (other ? e.db.val('SELECT name FROM accounts WHERE id=?', [other]) : '');
  let lines: PostLine[] = [];
  let narration = m.narration || '';
  const warnings: string[] = [];
  const cashCheck = (acc: number, out: number) => {
    if (!e.settings().warnNegativeCash) return;
    const a = e.db.get<any>('SELECT role,parent_id FROM accounts WHERE id=?', [acc]);
    const isCash = a && (a.role === 'cash' || a.role === 'bank' || a.parent_id === e.groupByRole('banks'));
    if (isCash && balanceOf(e, acc) - out < 0) warnings.push(`This takes the cash/bank balance below zero (Rs ${Math.round((balanceOf(e, acc) - out) / 100).toLocaleString('en-IN')}).`);
  };
  switch (m.kind) {
    case 'receipt':
      if (!other) throw new UserError('Choose who the money came from.');
      if (amt <= 0 && disc <= 0) throw new UserError('Enter the amount received.');
      lines = [{ accountId: cash, dr: amt, memo: `Received from ${who}` }, { accountId: other, cr: amt + disc, memo: narration || 'Received' }];
      if (disc) lines.push({ accountId: e.accByRole('discount'), dr: disc, memo: `Discount allowed to ${who}` });
      narration ||= `Received from ${who}`;
      break;
    case 'payment':
      if (!other) throw new UserError('Choose who the money was paid to.');
      if (amt <= 0 && disc <= 0) throw new UserError('Enter the amount paid.');
      cashCheck(cash, amt);
      lines = [{ accountId: other, dr: amt + disc, memo: narration || 'Paid' }, { accountId: cash, cr: amt, memo: `Paid to ${who}` }];
      if (disc) lines.push({ accountId: e.accByRole('other_income'), cr: disc, memo: `Discount received from ${who}` });
      narration ||= `Paid to ${who}`;
      break;
    case 'expense':
      if (!m.otherAccountId) throw new UserError('Choose the expense head.');
      if (amt <= 0) throw new UserError('Enter the amount.');
      cashCheck(cash, amt);
      lines = [{ accountId: m.otherAccountId, dr: amt, memo: narration }, { accountId: cash, cr: amt, memo: narration || `Expense: ${who}` }];
      narration ||= `Expense: ${who}`;
      break;
    case 'transfer':
      if (!m.otherAccountId || !m.accountId) throw new UserError('Choose both accounts.');
      if (m.otherAccountId === m.accountId) throw new UserError('Choose two different accounts.');
      if (amt <= 0) throw new UserError('Enter the amount.');
      cashCheck(m.otherAccountId, amt);
      lines = [{ accountId: m.accountId, dr: amt, memo: narration }, { accountId: m.otherAccountId, cr: amt, memo: narration }];
      narration ||= 'Transfer';
      break;
    case 'journal':
      lines = (m.lines || []).map((l) => ({
        accountId: l.partyId ? e.partyAcc(l.partyId) : Number(l.accountId),
        dr: toPaisa(Number(l.dr || 0)), cr: toPaisa(Number(l.cr || 0)), memo: l.memo || narration,
      }));
      if (lines.some((l) => !l.accountId)) throw new UserError('Every journal line needs an account.');
      narration ||= 'Journal entry';
      break;
    default:
      throw new UserError('Unknown voucher type.');
  }
  needConfirm(warnings, m.confirm);
  const vid = e.ledger.post({ kind: m.kind, date: m.date, partyId: party?.id ?? null, narration, data: { ...m, confirm: undefined }, lines });
  const v = e.db.get<any>('SELECT no FROM vouchers WHERE id=?', [vid]);
  e.audit(`${m.kind}.new`, `v:${vid}`, `${v.no} ${narration}`);
  return { id: vid, no: v.no };
}

export function cancelVoucher(e: Engine, id: number, reason = '') {
  const v = e.db.get<any>('SELECT * FROM vouchers WHERE id=?', [id]);
  if (!v) throw new UserError('Voucher not found.');
  if (v.doc_kind === 'sale') return cancelSale(e, v.doc_id, reason);
  if (v.doc_kind === 'fbill') return cancelBill(e, v.doc_id, reason);
  e.ledger.reverse(id, reason);
  e.audit('voucher.cancel', `v:${id}`, `${v.no} ${reason}`);
  return true;
}
