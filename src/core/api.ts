// One list of operations shared by every platform. The Windows app calls these
// over Electron IPC, phones on the shop Wi-Fi call them over HTTP, and the
// Android/browser stand-alone mode calls them directly.
import { Engine } from './engine';
import { UserError } from './db';
import * as D from './docs';
import * as R from './reports';
import { pickRule, ruleMatches, SCOPE_RANK, scopeLabel } from './charges';
import { loadDemo } from './demo';

type Fn = (e: Engine, a: any) => any;

export const API: Record<string, { fn: Fn; write?: boolean }> = {
  'settings.get': { fn: (e) => e.settings() },
  'settings.save': { fn: (e, a) => e.saveSettings(a), write: true },
  'meta.lookups': { fn: (e) => lookups(e) },

  'parties.list': { fn: (e, a) => e.partiesList(a) },
  'parties.get': { fn: (e, a) => ({ ...e.party(a.id), group_name: e.db.val('SELECT name FROM party_groups WHERE id=(SELECT group_id FROM parties WHERE id=?)', [a.id]) }) },
  'parties.save': { fn: (e, a) => e.saveParty(a), write: true },
  'groups.list': { fn: (e) => e.groupsList() },
  'groups.save': { fn: (e, a) => e.saveGroup(a), write: true },
  'crops.list': { fn: (e, a) => e.cropsList(a?.all) },
  'crops.save': { fn: (e, a) => e.saveCrop(a), write: true },
  'accounts.list': { fn: (e, a) => e.accountsList(a) },
  'accounts.save': { fn: (e, a) => e.saveAccount(a), write: true },

  'charges.list': { fn: (e, a) => e.chargeTypes(a?.all) },
  'charges.save': { fn: (e, a) => e.saveChargeType(a), write: true },
  'rules.list': { fn: (e, a) => e.rules(a?.target) },
  'rules.save': { fn: (e, a) => e.saveRule(a), write: true },
  'rules.delete': { fn: (e, a) => e.deleteRule(a.id), write: true },
  'charges.test': { fn: (e, a) => testCharges(e, a) },
  'deductions.list': { fn: (e) => e.deductionTypes(true) },
  'deductions.save': { fn: (e, a) => e.saveDeductionType(a), write: true },
  'terms.get': { fn: (e) => e.terms() },
  'terms.save': { fn: (e, a) => e.saveTerms(a), write: true },

  'sales.calc': { fn: (e, a) => D.calcSale(e, a) },
  'sales.save': { fn: (e, a) => D.saveSale(e, a), write: true },
  'sales.get': { fn: (e, a) => D.getSale(e, a.id) },
  'sales.list': { fn: (e, a) => D.listSales(e, a) },
  'sales.cancel': { fn: (e, a) => D.cancelSale(e, a.id, a.reason), write: true },

  'bills.pendingFarmers': { fn: (e) => D.pendingFarmers(e) },
  'bills.pendingLines': { fn: (e, a) => D.pendingLines(e, a.farmerId) },
  'bills.calc': { fn: (e, a) => D.calcBill(e, a) },
  'bills.save': { fn: (e, a) => D.saveBill(e, a), write: true },
  'bills.get': { fn: (e, a) => D.getBill(e, a.id) },
  'bills.list': { fn: (e, a) => D.listBills(e, a) },
  'bills.cancel': { fn: (e, a) => D.cancelBill(e, a.id, a.reason), write: true },

  'money.save': { fn: (e, a) => D.saveMoney(e, a), write: true },
  'vouchers.get': { fn: (e, a) => e.ledger.voucher(a.id) },
  'vouchers.list': { fn: (e, a) => R.vouchersList(e, a) },
  'vouchers.cancel': { fn: (e, a) => D.cancelVoucher(e, a.id, a.reason), write: true },

  'reports.ledger': { fn: (e, a) => R.ledger(e, a) },
  'reports.dayBook': { fn: (e, a) => R.dayBook(e, a) },
  'reports.trialBalance': { fn: (e, a) => R.trialBalance(e, a) },
  'reports.profitLoss': { fn: (e, a) => R.profitLoss(e, a) },
  'reports.balanceSheet': { fn: (e, a) => R.balanceSheet(e, a) },
  'reports.partyBalances': { fn: (e, a) => R.partyBalances(e, a) },
  'reports.charges': { fn: (e, a) => R.chargesReport(e, a) },
  'reports.dashboard': { fn: (e, a) => R.dashboard(e, a) },
  'reports.accountsCheck': { fn: (e) => R.accountsCheck(e) },
  'reports.audit': { fn: (e, a) => R.auditLog(e, a) },
  'reports.saleRegister': { fn: (e, a) => R.saleRegister(e, a) },
  'reports.purchaseRegister': { fn: (e, a) => R.purchaseRegister(e, a) },
  'reports.deductionRegister': { fn: (e, a) => R.deductionRegister(e, a) },
  'reports.commissionRegister': { fn: (e, a) => R.commissionRegister(e, a) },
  'reports.voucherRegister': { fn: (e, a) => R.voucherRegister(e, a) },
  'reports.advanceRegister': { fn: (e, a) => R.advanceRegister(e, a) },
  'reports.dailyTransactions': { fn: (e, a) => R.dailyTransactionRegister(e, a) },
  'reports.dailySummary': { fn: (e, a) => R.dailySummary(e, a) },
  'search': { fn: (e, a) => R.search(e, a.q) },

  'demo.load': { fn: (e) => loadDemo(e), write: true },
};

export interface CallResult { ok: boolean; data?: any; error?: string; code?: string; extra?: any }

export function dispatch(e: Engine, fn: string, args: any): CallResult {
  const h = API[fn];
  if (!h) return { ok: false, error: `Unknown operation ${fn}`, code: 'NOFN' };
  try {
    const data = h.fn(e, args || {});
    if (h.write && e.onChange) e.onChange();
    return { ok: true, data };
  } catch (err: any) {
    if (err instanceof UserError) return { ok: false, error: err.message, code: err.code, extra: err.data };
    const msg = String(err?.message || err);
    // database safety nets speak plainly too
    if (/permanent/.test(msg)) return { ok: false, error: msg, code: 'IMMUTABLE' };
    return { ok: false, error: 'Something went wrong: ' + msg, code: 'ERROR' };
  }
}

function lookups(e: Engine) {
  return {
    settings: e.settings(),
    crops: e.cropsList(true),
    groups: e.groupsList(),
    parties: e.db.all<any>('SELECT id,code,kind,name,name_ur,phone,city,group_id,active FROM parties ORDER BY name'),
    accounts: e.db.all<any>('SELECT id,code,name,name_ur,type,parent_id,is_group,party_id,role,active FROM accounts WHERE party_id IS NULL ORDER BY code'),
    charges: e.chargeTypes(true),
    deductions: e.deductionTypes(true),
    terms: e.terms(),
  };
}

/**
 * Rule tester: for an example lot, show for every charge and every deduction which
 * rules could apply, which one won and why, and the result. Uses the real sale
 * calculation, so what it shows is exactly what a sale would post.
 */
function testCharges(e: Engine, a: any) {
  const n = e.names();
  const date = a.date || e.today();
  const rules = e.rules();
  const c = D.calcSale(e, { date, buyerId: a.buyerId || 0, lines: [{
    farmerId: a.farmerId || 0, cropId: a.cropId || 0, brokerId: a.brokerId || null,
    bags: Number(a.bags) || 0, grossKg: Number(a.grossKg) || 0, rate: Number(a.rate) || 0,
  }] });
  const l = c.lines[0];
  const fctx = { partyId: a.farmerId || null, groupId: a.farmerId ? n.groupOf(a.farmerId) : null, cropId: a.cropId || null, date };
  const bctx = { partyId: a.buyerId || null, groupId: a.buyerId ? n.groupOf(a.buyerId) : null, cropId: a.cropId || null, date };
  const candidates = (target: string, ctx: any) => rules.filter((r) => r.target === target)
    .map((r) => ({ id: r.id, label: scopeLabel(r, n), rank: SCOPE_RANK[r.scope], matches: ruleMatches(r, ctx), enabled: !!r.enabled,
      value: r.value, method: r.method, validFrom: r.valid_from, validTo: r.valid_to }))
    .sort((x, y) => y.rank - x.rank);
  const all = [...l.farmerCharges, ...l.buyerCharges, ...c.docCharges];
  const rows = e.chargeTypes().map((ct) => {
    const ctx = ct.side === 'buyer' ? bctx : fctx;
    const result = all.find((x) => x.chargeTypeId === ct.id) || { chargeTypeId: ct.id, amount: 0, enabled: false, method: ct.method, value: ct.value, source: { level: 'shop', label: 'Shop default' } };
    return { chargeTypeId: ct.id, name: ct.name, side: ct.side, winnerId: pickRule(rules, `charge:${ct.id}`, ctx)?.id || null,
      candidates: candidates(`charge:${ct.id}`, ctx), result };
  });
  const deds = e.deductionTypes(false).map((t) => ({
    dedTypeId: t.id, name: t.name, kind: t.kind,
    farmer: l.farmer.deductions.find((d) => d.dedTypeId === t.id) || null,
    buyer: l.buyer.deductions.find((d) => d.dedTypeId === t.id) || null,
    farmerCandidates: candidates(`ded:${t.id}`, fctx), buyerCandidates: candidates(`ded:${t.id}`, bctx),
    farmerWinner: pickRule(rules, `ded:${t.id}`, fctx)?.id || null, buyerWinner: pickRule(rules, `ded:${t.id}`, bctx)?.id || null,
  }));
  const farmerCharges = rows.filter((r) => r.side === 'farmer').reduce((t, r) => t + r.result.amount, 0);
  const buyerCharges = rows.filter((r) => r.side === 'buyer').reduce((t, r) => t + r.result.amount, 0);
  return {
    weights: { grossKg: Number(a.grossKg) || 0, tarePerBag: l.tarePerBag, tareSrc: l.tareSrc, tareKg: l.tareKg, netKg: l.netKg, farmerKg: l.farmerKg, buyerKg: l.buyerKg },
    amount: l.grossAmount, farmerAmount: l.amount, buyerAmount: l.buyerAmount, rows, deds,
    farmerTotal: farmerCharges, buyerTotal: buyerCharges,
    netFarmer: l.amount - farmerCharges, netBuyer: l.buyerAmount + buyerCharges,
  };
}
