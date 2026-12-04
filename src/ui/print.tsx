import React from 'react';
import { createRoot } from 'react-dom/client';
import { fmtMoney, fmtNum, fmtMaund, fmtDate } from '../core/units';
import { t } from './i18n';

/**
 * Print on Windows / browsers; on Android (no print in the WebView) the page is
 * turned into an image and handed to the share sheet (WhatsApp, Print, Drive …).
 */
export function usePrint() {
  return async (node: React.ReactNode) => {
    let host = document.getElementById('print-root');
    if (!host) { host = document.createElement('div'); host.id = 'print-root'; document.body.appendChild(host); }
    const root = createRoot(host);
    root.render(<div className="print-sheet">{node}</div>);
    await new Promise((r) => setTimeout(r, 80));
    try {
      const { Capacitor } = await import('@capacitor/core');
      if (Capacitor.isNativePlatform()) {
        host.classList.add('capture');
        const { toPng } = await import('html-to-image');
        const png = await toPng(host.firstElementChild as HTMLElement, { pixelRatio: 2, backgroundColor: '#ffffff' });
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        const { Share } = await import('@capacitor/share');
        const name = `mandi-${Date.now()}.png`;
        const w = await Filesystem.writeFile({ path: name, directory: Directory.Cache, data: png.split(',')[1] });
        await Share.share({ files: [w.uri], dialogTitle: 'Send or print' });
        return;
      }
      window.print();
    } finally {
      host.classList.remove('capture');
      setTimeout(() => { root.unmount(); }, 300);
    }
  };
}

const rs = (p: number, s: any) => fmtMoney(p || 0, s.moneyDecimals ?? 0);

function Letterhead({ s, title, no, date }: { s: any; title: string; no?: string; date?: string }) {
  return (
    <header className="ph">
      <div>
        <h1>{s.shopName}</h1>
        {s.shopNameUr && <div className="ur" dir="rtl">{s.shopNameUr}</div>}
        <div className="small">{[s.address, s.phone].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="ph-doc">
        <b>{title}</b>
        {no && <div>No. {no}</div>}
        {date && <div>{fmtDate(date)}</div>}
      </div>
    </header>
  );
}

function sideDeds(lines: any[], key: 'farmerDeductions' | 'buyerDeductions') {
  const m = new Map<string, { name: string; code: string; kg: number; amount: number }>();
  for (const l of lines) for (const d of l.calc?.[key] || []) {
    if (!d.kg && !d.amount) continue;
    const x = m.get(d.name) || { name: d.name, code: d.code, kg: 0, amount: 0 };
    x.kg += d.kg || 0; x.amount += d.amount || 0; m.set(d.name, x);
  }
  return [...m.values()];
}

/** Buyer Purchase Statement (Kharid Bill) */
export function ParchiPrint({ s, settings }: { s: any; settings: any }) {
  const charges = new Map<string, number>();
  for (const l of s.lines) for (const c of l.calc.buyerCharges || []) if (c.amount) charges.set(c.name, (charges.get(c.name) || 0) + c.amount);
  for (const c of s.charges || []) if (c.amount) charges.set(c.name, (charges.get(c.name) || 0) + c.amount);
  const deds = sideDeds(s.lines, 'buyerDeductions');
  return (
    <div>
      <Letterhead s={settings} title={`${t('Buyer Purchase Statement')}${s.status === 'posted' ? '' : ' — CANCELLED'}`} no={s.no} date={s.date} />
      <p><b>{t('Buyer')}:</b> {s.buyer_name} ({s.buyer_code}){s.vehicle ? ` · Vehicle ${s.vehicle}` : ''}</p>
      <table>
        <thead><tr><th>#</th><th>{t('Commodity')}</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Gross Weight')}</th><th className="r">{t('Tare Weight')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Maund')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>{s.lines.map((l: any) => (
          <tr key={l.id}><td>{l.line_no}</td><td>{l.crop_name}</td><td className="r">{fmtNum(l.bags)}</td><td className="r">{fmtNum(l.gross_kg, 3)}</td><td className="r">{fmtNum(l.tare_kg, 3)}</td><td className="r">{fmtNum(l.net_kg, 3)}</td><td className="r">{fmtMaund(l.net_kg, settings.maundKg)}</td><td className="r">{fmtNum(l.rate, 2)}</td><td className="r">{rs(l.gross_amount, settings)}</td></tr>
        ))}</tbody>
        <tfoot>
          <tr><td colSpan={8}>{t('Gross Purchase Amount')}</td><td className="r">{rs(s.gross, settings)}</td></tr>
          {deds.map((d) => <tr key={d.name}><td colSpan={8}>− {d.name}{d.kg ? ` (${fmtNum(d.kg, 3)} kg)` : ''}</td><td className="r">{rs(d.amount, settings)}</td></tr>)}
          {[...charges].map(([n, a]) => <tr key={n}><td colSpan={8}>+ {n}</td><td className="r">{rs(a, settings)}</td></tr>)}
          <tr className="total"><td colSpan={8}>{t('Net Buyer Payable')}</td><td className="r">{rs(s.total, settings)}</td></tr>
        </tfoot>
      </table>
      <footer className="pf"><span>Received the above goods in good order.</span><span>{t('Buyer')}’s signature ____________</span></footer>
    </div>
  );
}

/** Farmer Sale Statement (Bikri Patti) — settlement in the standard order */
export function BillPrint({ b, settings, copy }: { b: any; settings: any; copy: 'farmer' | 'office' }) {
  const deds = sideDeds(b.lines, 'farmerDeductions');
  const comm = b.byHead.filter((h: any) => h.category === 'commission');
  const other = b.byHead.filter((h: any) => h.category !== 'commission');
  const label = (d: any) => (d.code === 'KATT' ? t('Quality Deduction Amount') : d.code === 'WATTA' ? t('Weight Adjustment') : d.name);
  const due = b.net - b.previous_balance;
  const after = b.previous_balance - b.net + b.paid;
  return (
    <div>
      <Letterhead s={settings} title={`${t('Farmer Sale Statement')} — ${copy === 'farmer' ? 'farmer copy' : 'office copy'}${b.status !== 'posted' ? ' (CANCELLED)' : ''}`} no={b.no} date={b.date} />
      <p><b>{t('Farmer')}:</b> {b.farmer_name} ({b.farmer_code}){b.farmer_phone ? ` · ${b.farmer_phone}` : ''}</p>
      <table>
        <thead><tr><th>{t('Date')}</th><th>{t('Commodity')}</th>{copy === 'office' && <th>{t('Buyer')}</th>}<th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Gross Sale Amount')}</th>{copy === 'office' && <th className="r">Deductions</th>}</tr></thead>
        <tbody>{b.lines.map((l: any) => (
          <tr key={l.id}><td>{fmtDate(l.sale_date)}</td><td>{l.crop_name}</td>{copy === 'office' && <td>{l.buyer_name} ({l.sale_no})</td>}<td className="r">{fmtNum(l.bags)}</td><td className="r">{fmtNum(l.net_kg, 3)}</td><td className="r">{fmtNum(l.rate, 2)}</td><td className="r">{rs(l.gross_amount, settings)}</td>{copy === 'office' && <td className="r">{rs(l.weightDed + l.deductions, settings)}</td>}</tr>
        ))}</tbody>
      </table>
      <table className="sum">
        <tbody>
          <tr><td>{t('Gross Sale Amount')}</td><td className="r">{rs(b.gross, settings)}</td></tr>
          {deds.map((d) => <tr key={d.name}><td>− {label(d)}{d.kg ? ` (${fmtNum(d.kg, 3)} kg)` : ''}</td><td className="r">{rs(d.amount, settings)}</td></tr>)}
          {other.map((h: any) => <tr key={h.chargeTypeId}><td>− {h.name}</td><td className="r">{rs(h.amount, settings)}</td></tr>)}
          {comm.map((h: any) => <tr key={h.chargeTypeId}><td>− {t('Commission Amount')}</td><td className="r">{rs(h.amount, settings)}</td></tr>)}
          <tr className="total"><td>{t('Net Farmer Payable')}</td><td className="r">{rs(b.net, settings)}</td></tr>
          {!!b.previous_balance && <tr><td>{b.previous_balance > 0 ? `− ${t('Advance Adjustment')} / ${t('Previous Balance')}` : `+ ${t('Previous Balance')}`}</td><td className="r">{rs(Math.abs(b.previous_balance), settings)}</td></tr>}
          {!!b.previous_balance && <tr><td>Amount due</td><td className="r">{rs(due, settings)}</td></tr>}
          {!!b.paid && <tr><td>{t('Payment')} with this statement</td><td className="r">{rs(b.paid, settings)}</td></tr>}
          <tr className="total"><td>{t('Final Settlement')}</td><td className="r">{rs(Math.abs(after), settings)} {after < 0 ? (copy === 'farmer' ? '(payable to you)' : '(payable to farmer)') : after > 0 ? (copy === 'farmer' ? '(you owe)' : '(farmer owes)') : ''}</td></tr>
        </tbody>
      </table>
      <footer className="pf"><span>{copy === 'farmer' ? 'Please check and keep this statement.' : 'Office record'}</span><span>Signature ____________</span></footer>
    </div>
  );
}

export function KhataPrint({ led, settings, from, to }: { led: any; settings: any; from: string; to: string }) {
  const p = led.party;
  const bal = (x: number) => (x ? `${rs(Math.abs(x), settings)} ${x > 0 ? 'Dr' : 'Cr'}` : '0');
  return (
    <div>
      <Letterhead s={settings} title={p.kind === 'farmer' ? t('Farmer Ledger') : p.kind === 'buyer' ? t('Buyer Ledger') : t('Party Ledger')} date={to || undefined} />
      <p><b>{p.name}</b> ({p.code}){p.city ? ` · ${p.city}` : ''}{from || to ? ` · ${from ? fmtDate(from) : 'start'} to ${to ? fmtDate(to) : 'today'}` : ''}</p>
      <table>
        <thead><tr><th>Date</th><th>No.</th><th>Details</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th><th className="r">{t('Outstanding Balance')}</th></tr></thead>
        <tbody>
          {from && <tr><td>{fmtDate(from)}</td><td /><td>{t('Opening Balance')}</td><td /><td /><td className="r">{bal(led.opening)}</td></tr>}
          {led.rows.map((r: any) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>{r.no}</td><td>{r.memo || r.narration}</td><td className="r">{r.dr ? rs(r.dr, settings) : ''}</td><td className="r">{r.cr ? rs(r.cr, settings) : ''}</td><td className="r">{bal(r.balance)}</td></tr>)}
        </tbody>
        <tfoot><tr className="total"><td colSpan={3}>{t('Closing Balance')}</td><td className="r">{rs(led.totalDr, settings)}</td><td className="r">{rs(led.totalCr, settings)}</td><td className="r">{bal(led.closing)}</td></tr></tfoot>
      </table>
      <p className="small">A Dr balance means the party owes the shop ({t('Receivable')}); a Cr balance means the shop owes the party ({t('Payable')}).</p>
    </div>
  );
}

export function ReportPrint({ title, settings, children }: { title: string; settings: any; children: React.ReactNode }) {
  return <div><Letterhead s={settings} title={title} /><div className="pr-body">{children}</div></div>;
}
