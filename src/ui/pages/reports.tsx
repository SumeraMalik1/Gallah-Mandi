import React, { useState } from 'react';
import { useApp, useLoad, useFmt, Btn, DateIn, AccountSel, Empty, Page, PartyPicker, Bal, fmtRate } from '../kit';
import { DED_METHOD_LABEL } from '../../core/deductions';
import { t, tm, nm } from '../i18n';
import { fmtDate, today } from '../../core/units';
import { usePrint, ReportPrint, KhataPrint } from '../print';

// Canonical report names (terms r.*) grouped for finding them quickly
const GROUPS: { title: string; items: [string, string][] }[] = [
  { title: 'Daily', items: [['daily-summary', 'r.daily_summary'], ['cashbook', 'r.cashbook'], ['roznamcha', 'r.daybook']] },
  { title: 'Ledgers & balances', items: [['farmer-ledger', 'r.farmer_ledger'], ['buyer-ledger', 'r.buyer_ledger'], ['party-balance', 'r.party_balance'], ['account-ledger', '']] },
  { title: 'Registers', items: [['sale-register', 'r.sale_register'], ['purchase-register', 'r.purchase_register'], ['deduction-register', 'r.deduction_register'],
    ['commission-register', 'r.commission_register'], ['advance-register', 'r.advance_register'], ['receipt-register', 'r.receipt_register'],
    ['payment-register', 'r.payment_register'], ['expense-register', 'r.expense_register']] },
  { title: 'Statements', items: [['farmer-statements', 'r.farmer_statement'], ['buyer-statements', 'r.buyer_statement']] },
  { title: 'Financial', items: [['trial-balance', 'r.trial_balance'], ['pnl', 'r.pnl'], ['balance-sheet', 'r.balance_sheet'], ['charges-summary', ''], ['accounts-check', 'r.accounts_check']] },
];
const EXTRA_NAME: Record<string, string> = { 'account-ledger': 'Account ledger', 'charges-summary': 'Charges by head & commodity' };
// links from older versions
const ALIAS: Record<string, string> = { rokar: 'cashbook', parties: 'party-balance', charges: 'charges-summary', pl: 'pnl', bs: 'balance-sheet', tb: 'trial-balance', ledger: 'account-ledger', check: 'accounts-check' };
const titleOf = (id: string) => { for (const g of GROUPS) for (const [k, term] of g.items) if (k === id) return term ? tm(term) : EXTRA_NAME[k]; return id; };

export function Reports({ tab }: { tab: string }) {
  const { go } = useApp();
  const id = ALIAS[tab.split('?')[0]] || tab.split('?')[0];
  return (
    <Page title={t('Reports')}>
      <div className="report-layout">
        <nav className="report-nav" aria-label={t('Reports')}>
          <select className="in report-pick" value={id} onChange={(e) => go(`reports/${e.target.value}`)} aria-label={t('Reports')}>
            {GROUPS.map((g) => <optgroup key={g.title} label={g.title}>{g.items.map(([k]) => <option key={k} value={k}>{titleOf(k)}</option>)}</optgroup>)}
          </select>
          {GROUPS.map((g) => (
            <div key={g.title} className="rn-group">
              <h3>{g.title}</h3>
              {g.items.map(([k]) => <a key={k} href={`#/reports/${k}`} className={id === k ? 'on' : ''}>{titleOf(k)}</a>)}
            </div>
          ))}
        </nav>
        <div className="report">
          <h2 className="report-title">{titleOf(id)}</h2>
          {id === 'daily-summary' && <DailySummary />}
          {id === 'cashbook' && <Rokar />}
          {id === 'roznamcha' && <Roznamcha />}
          {id === 'farmer-ledger' && <PartyLedger kind="farmer" />}
          {id === 'buyer-ledger' && <PartyLedger kind="buyer" />}
          {id === 'party-balance' && <PartiesReport />}
          {id === 'account-ledger' && <AccLedger />}
          {id === 'sale-register' && <SaleRegister />}
          {id === 'purchase-register' && <PurchaseRegister />}
          {id === 'deduction-register' && <DeductionRegister />}
          {id === 'commission-register' && <CommissionRegister />}
          {id === 'advance-register' && <AdvanceRegister />}
          {id === 'receipt-register' && <VoucherRegister kind="receipt" />}
          {id === 'payment-register' && <VoucherRegister kind="payment" />}
          {id === 'expense-register' && <VoucherRegister kind="expense" />}
          {id === 'farmer-statements' && <Statements kind="farmer" />}
          {id === 'buyer-statements' && <Statements kind="buyer" />}
          {id === 'trial-balance' && <TB />}
          {id === 'pnl' && <PL />}
          {id === 'balance-sheet' && <BS />}
          {id === 'charges-summary' && <ChargesReport />}
          {id === 'accounts-check' && <Check />}
        </div>
      </div>
    </Page>
  );
}

/** From / To filter used by every register; defaults to this month */
function useRange(): [{ from: string; to: string }, React.ReactNode] {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  return [{ from, to }, <><label>{t('From')} <DateIn value={from} onChange={setFrom} /></label><label>{t('To')} <DateIn value={to} onChange={setTo} /></label></>];
}

function DailySummary() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.dailySummary', r);
  const body = () => d && (
    <table className="grid">
      <thead><tr><th>{t('Date')}</th><th className="r">{t('Sale')}s</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">{t('Farmer Sale Statement')}s</th><th className="r">{t('Income')}</th><th className="r">{t('Expense')}</th><th className="r">Cash in</th><th className="r">Cash out</th><th className="r">{t('Closing Balance')}</th></tr></thead>
      <tbody>{d.days.map((x: any) => (
        <tr key={x.date}><td><a href={`#/reports/cashbook`}>{fmtDate(x.date)}</a></td><td className="r">{x.sales}</td><td className="r num">{f.num(x.bags)}</td><td className="r num">{f.maund(x.net_kg)}</td><td className="r num">{f.rs(x.gross)}</td><td className="r">{x.statements}</td><td className="r num">{f.rs(x.income)}</td><td className="r num">{f.rs(x.expense)}</td><td className="r num">{f.rs(x.cashIn)}</td><td className="r num">{f.rs(x.cashOut)}</td><td className="r num">{f.rs(x.closing)}</td></tr>
      ))}</tbody>
      <tfoot><tr className="total"><td>Total</td><td className="r">{d.totals.sales}</td><td className="r num">{f.num(d.totals.bags)}</td><td className="r num">{f.maund(d.totals.net_kg)}</td><td className="r num">{f.rs(d.totals.gross)}</td><td className="r">{d.totals.statements}</td><td className="r num">{f.rs(d.totals.income)}</td><td className="r num">{f.rs(d.totals.expense)}</td><td className="r num">{f.rs(d.totals.cashIn)}</td><td className="r num">{f.rs(d.totals.cashOut)}</td><td /></tr></tfoot>
    </table>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.daily_summary')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{d && !d.days.length ? <Empty title="Nothing in these dates" /> : body()}</>;
}

function Roznamcha() {
  const f = useFmt();
  const { go } = useApp();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.dailyTransactions', r);
  const body = () => d && (
    <table className="grid compact">
      <thead><tr><th>{t('Date')}</th><th>No.</th><th>{t('Account')}</th><th>Details</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th></tr></thead>
      <tbody>{d.rows.map((v: any) => (
        <React.Fragment key={v.id}>
          <tr className={'group' + (v.status !== 'posted' ? ' cancelled' : '')} onClick={() => go(v.doc_kind === 'sale' ? `sale/${v.doc_id}` : v.doc_kind === 'fbill' ? `bill/${v.doc_id}` : `voucher/${v.id}`)}><td>{fmtDate(v.date)}</td><td>{v.no}</td><td colSpan={4}>{v.narration}</td></tr>
          {v.lines.map((l: any, i: number) => <tr key={i} className={v.status !== 'posted' ? 'cancelled' : ''}><td /><td /><td><span className="code">{l.code}</span> {l.name}</td><td className="muted">{l.memo}</td><td className="r num">{l.dr ? f.rs(l.dr) : ''}</td><td className="r num">{l.cr ? f.rs(l.cr) : ''}</td></tr>)}
        </React.Fragment>
      ))}</tbody>
    </table>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.daybook')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{body()}</>;
}

function PartyLedger({ kind }: { kind: 'farmer' | 'buyer' }) {
  const f = useFmt();
  const { go, lk } = useApp();
  const [partyId, setParty] = useState<number | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [d] = useLoad<any>('reports.ledger', partyId ? { partyId, from: from || undefined, to: to || undefined } : { accountId: -1 }, [partyId]);
  const print = usePrint();
  return (
    <>
      <div className="filters">
        <div style={{ minWidth: 260 }}><PartyPicker kind={kind} value={partyId} onChange={setParty} allowNew={false} placeholder={`Choose a ${t(kind === 'farmer' ? 'Farmer' : 'Buyer').toLowerCase()}…`} /></div>
        <label>{t('From')} <DateIn value={from} onChange={setFrom} /></label><label>{t('To')} <DateIn value={to} onChange={setTo} /></label>
        <span className="grow" />
        {d?.party && <Btn onClick={() => print(<KhataPrint led={d} settings={lk.settings} from={from} to={to} />)}>{t('Print')}</Btn>}
      </div>
      {!partyId || !d?.party ? <Empty title={`Choose a ${t(kind === 'farmer' ? 'Farmer' : 'Buyer').toLowerCase()}`} /> : (
        <table className="grid click">
          <thead><tr><th>{t('Date')}</th><th>No.</th><th>Details</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th><th className="r">{t('Outstanding Balance')}</th></tr></thead>
          <tbody>
            {from && <tr className="opening"><td>{fmtDate(from)}</td><td /><td>{t('Opening Balance')}</td><td /><td /><td className="r"><Bal p={d.opening} short /></td></tr>}
            {d.rows.map((r: any) => <tr key={r.id} onClick={() => go(r.doc_kind === 'sale' ? `sale/${r.doc_id}` : r.doc_kind === 'fbill' ? `bill/${r.doc_id}` : `voucher/${r.voucher_id}`)}><td>{fmtDate(r.date)}</td><td>{r.no}</td><td>{r.memo || r.narration}</td><td className="r num">{r.dr ? f.rs(r.dr) : ''}</td><td className="r num">{r.cr ? f.rs(r.cr) : ''}</td><td className="r"><Bal p={r.balance} short /></td></tr>)}
          </tbody>
          <tfoot><tr className="total"><td colSpan={3}>{t('Closing Balance')}</td><td className="r num">{f.rs(d.totalDr)}</td><td className="r num">{f.rs(d.totalCr)}</td><td className="r"><Bal p={d.closing} short /></td></tr></tfoot>
        </table>
      )}
    </>
  );
}

function SaleRegister() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.saleRegister', r);
  const body = () => d && (
    <table className="grid compact">
      <thead><tr><th>{t('Date')}</th><th>{t('Sale')}</th><th>{t('Farmer')}</th><th>{t('Buyer')}</th><th>{t('Commodity')}</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Gross Weight')}</th><th className="r">{t('Tare Weight')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">{t('Farmer')} settled</th><th>{t('Farmer Sale Statement')}</th></tr></thead>
      <tbody>{d.rows.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td><a href={`#/sale/${x.sale_id}`}>{x.no}</a></td><td>{x.farmer}</td><td>{x.buyer}</td><td>{x.crop}</td><td className="r num">{f.num(x.bags)}</td><td className="r num">{f.num(x.gross_kg, 3)}</td><td className="r num">{f.num(x.tare_kg, 3)}</td><td className="r num">{f.num(x.net_kg, 3)}</td><td className="r num">{f.num(x.rate, 2)}</td><td className="r num">{f.rs(x.gross_amount)}</td><td className="r num">{f.rs(x.farmer_amount)}</td><td>{x.statement_no ? <a href={`#/bill/${x.bill_id}`}>{x.statement_no}</a> : <span className="tag">{t('Pending')}</span>}</td></tr>)}</tbody>
      <tfoot><tr className="total"><td colSpan={5}>{d.rows.length} {t('Lot').toLowerCase()}s</td><td className="r num">{f.num(d.totals.bags)}</td><td className="r num">{f.num(d.totals.gross_kg, 3)}</td><td className="r num">{f.num(d.totals.tare_kg, 3)}</td><td className="r num">{f.num(d.totals.net_kg, 3)}</td><td /><td className="r num">{f.rs(d.totals.gross_amount)}</td><td className="r num">{f.rs(d.totals.farmer_amount)}</td><td /></tr></tfoot>
    </table>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.sale_register')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{body()}</>;
}

function PurchaseRegister() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.purchaseRegister', r);
  const body = () => d && (
    <table className="grid">
      <thead><tr><th>{t('Date')}</th><th>{t('Sale')}</th><th>{t('Buyer')}</th><th className="r">{t('Lot')}s</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Gross Purchase Amount')}</th><th className="r">Deductions</th><th className="r">Charges</th><th className="r">{t('Net Buyer Payable')}</th></tr></thead>
      <tbody>{d.rows.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td><a href={`#/sale/${x.id}`}>{x.no}</a></td><td>{x.buyer}</td><td className="r">{x.lots}</td><td className="r num">{f.num(x.bags)}</td><td className="r num">{f.num(x.net_kg, 3)}</td><td className="r num">{f.rs(x.gross)}</td><td className="r num">{f.rs(x.buyer_deductions)}</td><td className="r num">{f.rs(x.buyer_charges)}</td><td className="r num">{f.rs(x.total)}</td></tr>)}</tbody>
      <tfoot><tr className="total"><td colSpan={3}>Total</td><td className="r">{d.totals.lots}</td><td className="r num">{f.num(d.totals.bags)}</td><td className="r num">{f.num(d.totals.net_kg, 3)}</td><td className="r num">{f.rs(d.totals.gross)}</td><td className="r num">{f.rs(d.totals.buyer_deductions)}</td><td className="r num">{f.rs(d.totals.buyer_charges)}</td><td className="r num">{f.rs(d.totals.total)}</td></tr></tfoot>
    </table>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.purchase_register')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{body()}</>;
}

function DeductionRegister() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.deductionRegister', r);
  const body = () => d && (
    <>
      <table className="grid compact">
        <thead><tr><th>Deduction</th><th>Side</th><th className="r">Times</th><th className="r">Weight (kg)</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>{d.summary.map((x: any) => <tr key={x.name + x.side}><td>{x.name}</td><td>{t(x.side === 'farmer' ? 'Farmer' : 'Buyer')}</td><td className="r">{x.count}</td><td className="r num">{x.kind === 'weight' ? f.num(x.kg, 3) : '—'}</td><td className="r num">{f.rs(x.amount)}</td></tr>)}</tbody>
      </table>
      <table className="grid compact">
        <thead><tr><th>{t('Date')}</th><th>{t('Sale')}</th><th>{t('Farmer')}</th><th>{t('Buyer')}</th><th>{t('Commodity')}</th><th>Deduction</th><th>Side</th><th>Rate · from</th><th className="r">kg</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>{d.rows.map((x: any, i: number) => <tr key={i}><td>{fmtDate(x.date)}</td><td><a href={`#/sale/${x.sale_id}`}>{x.no}</a></td><td>{x.farmer}</td><td>{x.buyer}</td><td>{x.crop}</td><td>{x.name}</td><td>{t(x.side === 'farmer' ? 'Farmer' : 'Buyer')}</td><td className="muted">{f.num(x.value, 3)} {DED_METHOD_LABEL[x.method as keyof typeof DED_METHOD_LABEL]} · {x.source}</td><td className="r num">{x.kg ? f.num(x.kg, 3) : ''}</td><td className="r num">{f.rs(x.amount)}</td></tr>)}</tbody>
      </table>
    </>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.deduction_register')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{d && !d.rows.length ? <Empty title="No deductions in these dates" /> : body()}</>;
}

function CommissionRegister() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.commissionRegister', r);
  const body = () => d && (
    <table className="grid compact">
      <thead><tr><th>{t('Date')}</th><th>No.</th><th>Party</th><th>From</th><th>Charge</th><th>Rate · from</th><th className="r">{t('Amount')}</th></tr></thead>
      <tbody>{d.rows.map((x: any, i: number) => <tr key={i}><td>{fmtDate(x.date)}</td><td>{x.doc === 'statement' ? <a href={`#/bill/${x.id}`}>{x.no}</a> : x.no}</td><td>{x.party}</td><td>{t(x.side === 'farmer' ? 'Farmer' : 'Buyer')}</td><td>{x.name}</td><td className="muted">{fmtRate(x.method, x.value)} · {x.source}</td><td className="r num">{f.rs(x.amount)}</td></tr>)}</tbody>
      <tfoot>
        <tr><td colSpan={6}>From {t('Farmer').toLowerCase()}s</td><td className="r num">{f.rs(d.farmerTotal)}</td></tr>
        <tr><td colSpan={6}>From {t('Buyer').toLowerCase()}s</td><td className="r num">{f.rs(d.buyerTotal)}</td></tr>
        <tr className="total"><td colSpan={6}>Total {t('Commission').toLowerCase()}</td><td className="r num">{f.rs(d.farmerTotal + d.buyerTotal)}</td></tr>
      </tfoot>
    </table>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.commission_register')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{body()}</>;
}

function AdvanceRegister() {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.advanceRegister', r);
  const body = () => d && (
    <>
      <table className="grid">
        <thead><tr><th>{t('Date')}</th><th>No.</th><th>Party</th><th>{t('Narration')}</th><th className="r">Given</th><th className="r">Returned / received</th></tr></thead>
        <tbody>{d.rows.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td><a href={`#/voucher/${x.id}`}>{x.no}</a></td><td><a href={`#/party/${x.partyId}`}>{x.party}</a></td><td className="muted">{x.narration}</td><td className="r num">{x.given ? f.rs(x.given) : ''}</td><td className="r num">{x.received ? f.rs(x.received) : ''}</td></tr>)}</tbody>
        <tfoot><tr className="total"><td colSpan={4}>Total</td><td className="r num">{f.rs(d.given)}</td><td className="r num">{f.rs(d.received)}</td></tr></tfoot>
      </table>
      {!!d.parties.length && <>
        <h3>By party, with {t('Party Ledger').toLowerCase()} {t('Outstanding Balance').toLowerCase()} now</h3>
        <table className="grid compact"><tbody>{d.parties.map((x: any) => <tr key={x.partyId}><td><a href={`#/party/${x.partyId}`}>{x.party}</a></td><td className="r num">{f.rs(x.given - x.received)}</td><td className="r"><Bal p={x.balance} /></td></tr>)}</tbody></table>
      </>}
    </>
  );
  return <><p className="muted small">Lists payments and receipts ticked as “{t('Advance')}”. On the {t('Farmer Sale Statement')} an open advance shows as {t('Advance Adjustment')}.</p>
    <div className="filters">{filters}<span className="grow" /><PrintBtn title={`${tm('r.advance_register')} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{d && !d.rows.length ? <Empty title={`No ${t('Advance').toLowerCase()}s in these dates`} /> : body()}</>;
}

function VoucherRegister({ kind }: { kind: 'receipt' | 'payment' | 'expense' }) {
  const f = useFmt();
  const [r, filters] = useRange();
  const [d] = useLoad<any>('reports.voucherRegister', { ...r, kind });
  const title = tm(kind === 'receipt' ? 'r.receipt_register' : kind === 'payment' ? 'r.payment_register' : 'r.expense_register');
  const body = () => d && (
    <>
      <table className="grid">
        <thead><tr><th>{t('Date')}</th><th>No.</th><th>{kind === 'expense' ? 'Head' : 'Party / account'}</th><th>Via</th><th>{t('Narration')}</th><th className="r">{t('Amount')}</th>{kind !== 'expense' && <th className="r">Discount</th>}</tr></thead>
        <tbody>{d.rows.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td><a href={`#/voucher/${x.id}`}>{x.no}</a>{x.advance && <span className="tag">{t('Advance')}</span>}</td><td>{x.head || x.party}</td><td>{x.via}</td><td className="muted">{x.narration}</td><td className="r num">{f.rs(x.amount)}</td>{kind !== 'expense' && <td className="r num">{x.discount ? f.rs(x.discount) : ''}</td>}</tr>)}</tbody>
        <tfoot><tr className="total"><td colSpan={5}>Total</td><td className="r num">{f.rs(d.total)}</td>{kind !== 'expense' && <td className="r num">{d.discount ? f.rs(d.discount) : ''}</td>}</tr></tfoot>
      </table>
      {kind === 'expense' && !!d.byHead.length && <table className="grid compact statement"><tbody>{d.byHead.map((h: any) => <tr key={h.name}><td>{h.name}</td><td className="r num">{f.rs(h.amount)}</td></tr>)}</tbody></table>}
    </>
  );
  return <><div className="filters">{filters}<span className="grow" /><PrintBtn title={`${title} ${fmtDate(r.from)} – ${fmtDate(r.to)}`}>{body}</PrintBtn></div>{d && !d.rows.length ? <Empty title="Nothing in these dates" /> : body()}</>;
}

function Statements({ kind }: { kind: 'farmer' | 'buyer' }) {
  const f = useFmt();
  const { go } = useApp();
  const [r, filters] = useRange();
  const [d] = useLoad<any[]>(kind === 'farmer' ? 'bills.list' : 'sales.list', r);
  return (
    <>
      <div className="filters">{filters}</div>
      {!d?.length ? <Empty title="None in these dates" /> : kind === 'farmer' ? (
        <table className="grid click">
          <thead><tr><th>No.</th><th>{t('Date')}</th><th>{t('Farmer')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">Deductions</th><th className="r">{t('Net Farmer Payable')}</th><th className="r">{t('Payment')}</th></tr></thead>
          <tbody>{d.map((x) => <tr key={x.id} className={x.status !== 'posted' ? 'cancelled' : ''} onClick={() => go(`bill/${x.id}`)}><td>{x.no}</td><td>{fmtDate(x.date)}</td><td>{x.farmer_name}</td><td className="r num">{f.rs(x.gross)}</td><td className="r num">{f.rs((x.weight_deductions || 0) + x.deductions)}</td><td className="r num">{f.rs(x.net)}</td><td className="r num">{x.paid ? f.rs(x.paid) : ''}</td></tr>)}</tbody>
        </table>
      ) : (
        <table className="grid click">
          <thead><tr><th>No.</th><th>{t('Date')}</th><th>{t('Buyer')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Gross Purchase Amount')}</th><th className="r">{t('Net Buyer Payable')}</th></tr></thead>
          <tbody>{d.map((x) => <tr key={x.id} className={x.status !== 'posted' ? 'cancelled' : ''} onClick={() => go(`sale/${x.id}`)}><td>{x.no}</td><td>{fmtDate(x.date)}</td><td>{x.buyer_name}</td><td className="r num">{f.num(x.net_kg, 3)}</td><td className="r num">{f.rs(x.gross)}</td><td className="r num">{f.rs(x.total)}</td></tr>)}</tbody>
        </table>
      )}
      <p className="muted small">Open one to see or print it ({kind === 'farmer' ? 'farmer or office copy' : t('Buyer Purchase Statement')}).</p>
    </>
  );
}

function PrintBtn({ title, children }: { title: string; children: () => React.ReactNode }) {
  const { lk } = useApp();
  const print = usePrint();
  return <Btn onClick={() => print(<ReportPrint title={title} settings={lk.settings}>{children()}</ReportPrint>)}>{t('Print')}</Btn>;
}

function Rokar() {
  const f = useFmt();
  const { go } = useApp();
  const [date, setDate] = useState(today());
  const [d] = useLoad<any>('reports.dayBook', { date });
  const body = () => d && (
    <>
      <table className="grid">
        <thead><tr><th>No.</th><th>Details</th><th>Account</th><th className="r">{t('Received')}</th><th className="r">{t('Paid')}</th></tr></thead>
        <tbody>
          <tr className="opening"><td /><td>{t('Opening Balance')} (cash + bank)</td><td /><td className="r num">{f.rs(d.opening)}</td><td /></tr>
          {d.moves.map((m: any, i: number) => (
            <tr key={i} className="click" onClick={() => go(`voucher/${m.voucher_id}`)}><td>{m.no}</td><td>{m.memo || m.narration}<small className="block muted">{m.other}</small></td><td>{m.account}</td>
              <td className="r num">{m.dr ? f.rs(m.dr) : ''}</td><td className="r num">{m.cr ? f.rs(m.cr) : ''}</td></tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={3}>Day total</td><td className="r num">{f.rs(d.received)}</td><td className="r num">{f.rs(d.paid)}</td></tr>
          <tr className="total"><td colSpan={3}>{t('Closing Balance')} (cash + bank)</td><td className="r num" colSpan={2}>{f.rs(d.closing)}</td></tr>
        </tfoot>
      </table>
      {d.vouchers.filter((v: any) => !['receipt', 'payment', 'expense', 'transfer'].includes(v.kind)).length > 0 && (
        <>
          <h3>Other entries on this day (no cash)</h3>
          <ul className="list">{d.vouchers.filter((v: any) => !['receipt', 'payment', 'expense', 'transfer', 'reversal'].includes(v.kind)).map((v: any) => <li key={v.id} className={v.status !== 'posted' ? 'cancelled' : ''}><a href={`#/voucher/${v.id}`}><span><b>{v.no}</b> {v.narration}</span><span className="num">{f.rs(v.amount)}</span></a></li>)}</ul>
        </>
      )}
    </>
  );
  return (
    <>
      <div className="filters">
        <Btn onClick={() => setDate(shift(date, -1))}>‹</Btn><DateIn value={date} onChange={setDate} /><Btn onClick={() => setDate(shift(date, 1))}>›</Btn>
        <span className="grow" /><PrintBtn title={`${tm('r.cashbook')} ${fmtDate(date)}`}>{body}</PrintBtn>
      </div>
      {body()}
    </>
  );
}
const shift = (d: string, n: number) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

function PartiesReport() {
  const f = useFmt();
  const [kind, setKind] = useState('buyer');
  const [asOf, setAsOf] = useState('');
  const [d] = useLoad<any>('reports.partyBalances', { kind, asOf: asOf || undefined, nonZero: true });
  const body = () => d && (
    <table className="grid">
      <thead><tr><th>Code</th><th>{t('Name')}</th><th>{t('City')}</th><th>{t('Phone')}</th><th className="r">{t('Receivable')}</th><th className="r">{t('Payable')}</th></tr></thead>
      <tbody>{d.rows.map((r: any) => <tr key={r.id}><td className="code">{r.code}</td><td><a href={`#/party/${r.id}`}>{nm(r)}</a></td><td>{r.city}</td><td>{r.phone}</td><td className="r num lena">{r.bal > 0 ? f.rs(r.bal) : ''}</td><td className="r num dena">{r.bal < 0 ? f.rs(-r.bal) : ''}</td></tr>)}</tbody>
      <tfoot><tr className="total"><td colSpan={4}>Total</td><td className="r num">{f.rs(d.lena)}</td><td className="r num">{f.rs(d.dena)}</td></tr></tfoot>
    </table>
  );
  return (
    <>
      <div className="filters">
        <select className="in" value={kind} onChange={(e) => setKind(e.target.value)}>
          {['buyer', 'farmer', 'broker', 'labour', 'supplier', 'other'].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}s</option>)}
        </select>
        <label>As on <DateIn value={asOf} onChange={setAsOf} /></label>
        <span className="grow" /><PrintBtn title={`Balances — ${kind}s`}>{body}</PrintBtn>
      </div>
      {!d?.rows.length ? <Empty title="Nobody has a balance" /> : body()}
    </>
  );
}

function ChargesReport() {
  const f = useFmt();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [d] = useLoad<any>('reports.charges', { from, to });
  const body = () => d && (
    <div className="two-col">
      <table className="grid">
        <thead><tr><th>Charge</th><th>From</th><th className="r">Times</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>{d.heads.map((h: any) => <tr key={h.name}><td>{h.name}</td><td>{h.side}</td><td className="r">{h.count}</td><td className="r num">{f.rs(h.amount)}</td></tr>)}</tbody>
        <tfoot><tr className="total"><td colSpan={3}>Total</td><td className="r num">{f.rs(d.heads.reduce((t2: number, h: any) => t2 + h.amount, 0))}</td></tr></tfoot>
      </table>
      <table className="grid">
        <thead><tr><th>{t('Crop')}</th><th className="r">Lots</th><th className="r">{t('Bags')}</th><th className="r">Maunds</th><th className="r">Value</th><th className="r">Avg rate</th></tr></thead>
        <tbody>{d.crops.map((c: any) => <tr key={c.crop}><td>{c.crop}</td><td className="r">{c.lots}</td><td className="r num">{f.num(c.bags)}</td><td className="r num">{f.num(c.netKg / f.maundKg, 2)}</td><td className="r num">{f.rs(c.gross)}</td><td className="r num">{f.num(c.gross / 100 / (c.netKg / f.maundKg), 0)}</td></tr>)}</tbody>
      </table>
    </div>
  );
  return (
    <>
      <p className="muted small">Farmer charges count once the Farmer Sale Statement is made; buyer charges count on the sale date.</p>
      <div className="filters"><label>{t('From')} <DateIn value={from} onChange={setFrom} /></label><label>{t('To')} <DateIn value={to} onChange={setTo} /></label><span className="grow" /><PrintBtn title={`Commission & charges ${fmtDate(from)} – ${fmtDate(to)}`}>{body}</PrintBtn></div>
      {body()}
    </>
  );
}
const monthStart = () => today().slice(0, 8) + '01';

function PL() {
  const f = useFmt();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [d] = useLoad<any>('reports.profitLoss', { from, to });
  const body = () => d && (
    <table className="grid statement">
      <tbody>
        <tr className="group"><td colSpan={2}>{t('Income')}</td></tr>
        {d.income.map((x: any) => <tr key={x.id}><td><a href={`#/reports/ledger?acc=${x.id}`}>{nm(x)}</a></td><td className="r num">{f.rs(x.amount)}</td></tr>)}
        <tr className="sub-total"><td>Total income</td><td className="r num">{f.rs(d.totalIncome)}</td></tr>
        <tr className="group"><td colSpan={2}>{t('Expenses')}</td></tr>
        {d.expense.map((x: any) => <tr key={x.id}><td><a href={`#/reports/ledger?acc=${x.id}`}>{nm(x)}</a></td><td className="r num">{f.rs(x.amount)}</td></tr>)}
        <tr className="sub-total"><td>Total expenses</td><td className="r num">{f.rs(d.totalExpense)}</td></tr>
        <tr className="total"><td>{d.profit >= 0 ? 'Profit' : 'Loss'}</td><td className="r num">{f.rs(Math.abs(d.profit))}</td></tr>
      </tbody>
    </table>
  );
  return (<>
    <div className="filters"><label>{t('From')} <DateIn value={from} onChange={setFrom} /></label><label>{t('To')} <DateIn value={to} onChange={setTo} /></label><span className="grow" /><PrintBtn title={`Profit & loss ${fmtDate(from)} – ${fmtDate(to)}`}>{body}</PrintBtn></div>
    {body()}
  </>);
}

function BS() {
  const f = useFmt();
  const [asOf, setAsOf] = useState(today());
  const [d] = useLoad<any>('reports.balanceSheet', { asOf });
  const sec = (title: string, s: any, extra?: React.ReactNode) => (
    <>
      <tr className="group"><td colSpan={2}>{title}</td></tr>
      {s.items.map((x: any) => <tr key={x.id}><td><a href={`#/reports/ledger?acc=${x.id}`}>{nm(x)}</a></td><td className="r num">{f.rs(x.amount)}</td></tr>)}
      {extra}
    </>
  );
  const body = () => d && (
    <>
      <table className="grid statement">
        <tbody>
          {sec(t('Assets'), d.assets)}
          <tr className="sub-total"><td>Total assets</td><td className="r num">{f.rs(d.totalAssets)}</td></tr>
          {sec(t('Liabilities'), d.liabilities)}
          <tr className="sub-total"><td>Total liabilities</td><td className="r num">{f.rs(d.totalLiabilities)}</td></tr>
          {sec(t('Equity'), d.equity, <tr><td>Profit to date (not yet closed)</td><td className="r num">{f.rs(d.profit)}</td></tr>)}
          <tr className="sub-total"><td>Total equity</td><td className="r num">{f.rs(d.totalEquity)}</td></tr>
          <tr className="total"><td>Liabilities + equity</td><td className="r num">{f.rs(d.totalLiabilities + d.totalEquity)}</td></tr>
        </tbody>
      </table>
      <p className={d.difference === 0 ? 'ok' : 'bad'}>{d.difference === 0 ? '✓ Assets equal liabilities plus equity.' : `Difference: Rs ${f.rs(d.difference)} — run Accounts check.`}</p>
      {(d.notes.farmersInDebit > 0 || d.notes.buyersInCredit > 0) && <p className="muted small">Party groups are shown net. Inside them: farmers who owe the shop Rs {f.rs(d.notes.farmersInDebit)}; buyers with advance credit Rs {f.rs(d.notes.buyersInCredit)}.</p>}
    </>
  );
  return (<>
    <div className="filters"><label>As on <DateIn value={asOf} onChange={setAsOf} /></label><span className="grow" /><PrintBtn title={`Balance sheet as on ${fmtDate(asOf)}`}>{body}</PrintBtn></div>
    {body()}
  </>);
}

function TB() {
  const f = useFmt();
  const [asOf, setAsOf] = useState(today());
  const [detail, setDetail] = useState(false);
  const [d] = useLoad<any>('reports.trialBalance', { asOf, detail });
  const body = () => d && (
    <table className="grid compact">
      <thead><tr><th>Code</th><th>{t('Account')}</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th></tr></thead>
      <tbody>{d.rows.map((r: any) => (
        <tr key={r.id} className={r.is_group ? 'group' : ''}><td className="code">{r.code}</td><td style={{ paddingInlineStart: 8 + r.depth * 16 }}>{nm(r)}</td>
          <td className="r num">{r.dr ? f.rs(r.dr) : ''}</td><td className="r num">{r.cr ? f.rs(r.cr) : ''}</td></tr>
      ))}</tbody>
      <tfoot><tr className="total"><td colSpan={2}>{d.balanced ? '✓ Totals agree' : '✗ Totals differ'}</td><td className="r num">{f.rs(d.totalDr)}</td><td className="r num">{f.rs(d.totalCr)}</td></tr></tfoot>
    </table>
  );
  return (<>
    <div className="filters"><label>As on <DateIn value={asOf} onChange={setAsOf} /></label><label className="check"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Show every party</label><span className="grow" /><PrintBtn title={`Trial balance as on ${fmtDate(asOf)}`}>{body}</PrintBtn></div>
    {body()}
  </>);
}

function AccLedger() {
  const f = useFmt();
  const { lk, go } = useApp();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const [acc, setAcc] = useState<number>(Number(qs.get('acc')) || lk.accounts.find((a: any) => a.role === 'cash')?.id);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [d] = useLoad<any>('reports.ledger', { accountId: acc, from: from || undefined, to: to || undefined });
  return (
    <>
      <div className="filters"><AccountSel value={acc} onChange={setAcc} /><label>{t('From')} <DateIn value={from} onChange={setFrom} /></label><label>{t('To')} <DateIn value={to} onChange={setTo} /></label></div>
      {d && !d.group && (
        <table className="grid click">
          <thead><tr><th>{t('Date')}</th><th>No.</th><th>Details</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th><th className="r">{t('Balance')} (Dr+)</th></tr></thead>
          <tbody>
            {from && <tr className="opening"><td>{fmtDate(from)}</td><td /><td>{t('Opening')}</td><td /><td /><td className="r num">{f.rs(d.opening)}</td></tr>}
            {d.rows.map((r: any) => <tr key={r.id} onClick={() => go(`voucher/${r.voucher_id}`)}><td>{fmtDate(r.date)}</td><td>{r.no}</td><td>{r.memo || r.narration}</td><td className="r num">{r.dr ? f.rs(r.dr) : ''}</td><td className="r num">{r.cr ? f.rs(r.cr) : ''}</td><td className="r num">{f.rs(r.balance)}</td></tr>)}
          </tbody>
          <tfoot><tr className="total"><td colSpan={3}>Total</td><td className="r num">{f.rs(d.totalDr)}</td><td className="r num">{f.rs(d.totalCr)}</td><td className="r num">{f.rs(d.closing)}</td></tr></tfoot>
        </table>
      )}
    </>
  );
}

function Check() {
  const [d, reload] = useLoad<any>('reports.accountsCheck', {});
  if (!d) return null;
  return (
    <>
      <p className={'check-head ' + (d.ok ? 'ok' : 'bad')}>{d.ok ? '✓ All checks passed. The books are in balance.' : '✗ Some checks failed. Details below.'} <Btn onClick={reload}>Run again</Btn></p>
      <ul className="checks">{d.checks.map((c: any) => <li key={c.name} className={c.ok ? 'ok' : 'bad'}><span aria-hidden>{c.ok ? '✓' : '✗'}</span> {c.name}{c.detail && <small> — {c.detail}</small>}</li>)}</ul>
    </>
  );
}

