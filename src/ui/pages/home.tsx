import React from 'react';
import { useApp, useLoad, Rs, useFmt, Empty } from '../kit';
import { t } from '../i18n';
import { fmtDate } from '../../core/units';

const KIND: Record<string, string> = { sale: 'Sale', fbill: 'Farmer Sale Statement', receipt: 'Receipt', payment: 'Payment', expense: 'Expense', transfer: 'Transfer', journal: 'Journal Voucher', opening: 'Opening Balance' };

export function Home() {
  const { go, lk } = useApp();
  const f = useFmt();
  const [d] = useLoad<any>('reports.dashboard', {});
  const [pend] = useLoad<any[]>('bills.pendingFarmers', {});
  if (!d) return null;
  const max = Math.max(1, ...d.week.map((w: any) => w.gross));
  return (
    <section className="page home">
      <header className="home-head">
        <div>
          <h1>{t('Today')}, {fmtDate(d.date)}</h1>
          <p className="page-sub">{d.salesCount ? `${d.salesCount} ${t('Sale').toLowerCase()}(s) · ${t('Net Weight')} ${f.maund(d.netKg)}` : t('No sales entered yet today.')}</p>
        </div>
      </header>

      <div className="jobs">
        <button type="button" className="job main" onClick={() => go('sale/new')}><b>{t('New sale')}</b><span>{t('Auction')} → {t('Weighing')} → {t('Buyer Purchase Statement')}</span><kbd>F2</kbd></button>
        <button type="button" className="job" onClick={() => go('bills')}><b>{t('Farmer Sale Statement')}</b><span>{d.pendingBills ? `${d.pendingBills} ${t('farmer(s) waiting')}` : t('Nobody waiting')}</span><kbd>F3</kbd></button>
        <button type="button" className="job" onClick={() => go('money/receipt')}><b>{t('Receive money')}</b><span>{t('From a buyer or anyone')}</span><kbd>F4</kbd></button>
        <button type="button" className="job" onClick={() => go('money/payment')}><b>{t('Pay money')}</b><span>{t('To a farmer or anyone')}</span></button>
      </div>

      <div className="home-grid">
        <div className="ledger-sum">
          <h2>{t('Where the money stands')}</h2>
          <dl>
            <div><dt>{t('Buyers owe you')} <small>({t('Receivable')})</small></dt><dd className="lena"><Rs p={d.toReceive} /></dd></div>
            <div><dt>{t('You owe farmers')} <small>({t('Payable')})</small></dt><dd className="dena"><Rs p={d.toPay} /></dd></div>
            <div><dt>{t('Cash in hand')}</dt><dd><Rs p={d.cash} /></dd></div>
            {!!d.bank && <div><dt>Bank</dt><dd><Rs p={d.bank} /></dd></div>}
            <div className="earn"><dt>{t('Shop earned today')} <small>({t('commission & charges')})</small></dt><dd><Rs p={d.income} /></dd></div>
          </dl>
          {!!d.week.length && (
            <figure className="spark" aria-label="Sales value, last 14 days">
              {d.week.map((w: any) => <i key={w.date} style={{ height: `${Math.max(4, (w.gross / max) * 100)}%` }} title={`${fmtDate(w.date)}: Rs ${f.rs(w.gross)}`} />)}
              <figcaption>{t('Sales value, last 14 days')}</figcaption>
            </figure>
          )}
        </div>

        <div className="panel">
          <h2>{t('Lots waiting for a statement')}</h2>
          {!pend?.length ? <Empty title={t('All farmers are billed')}>New sales will show up here until the farmer’s bill is made.</Empty> : (
            <ul className="list">
              {pend.slice(0, 7).map((p) => (
                <li key={p.farmerId}>
                  <button type="button" onClick={() => go(`bill/new?farmer=${p.farmerId}`)}>
                    <span><b>{lk.parties.find((x) => x.id === p.farmerId)?.name || p.name}</b><small>{p.lots} lot(s) since {fmtDate(p.firstDate)}</small></span>
                    <span className="num">≈ <Rs p={p.gross - p.estDeductions} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <h2>{t('Recent')}</h2>
          {!d.recent.length ? <Empty title={t('Nothing entered yet')}>Start with a new sale (F2).</Empty> : (
            <ul className="list">
              {d.recent.map((v: any) => (
                <li key={v.id} className={v.status === 'cancelled' ? 'cancelled' : ''}>
                  <button type="button" onClick={() => go(v.doc_kind === 'sale' ? `sale/${v.doc_id}` : v.doc_kind === 'fbill' ? `bill/${v.doc_id}` : `voucher/${v.id}`)}>
                    <span><b>{v.no}</b> {t(KIND[v.kind] || v.kind)}<small>{v.narration}</small></span>
                    <span className="num"><Rs p={v.amount} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
