import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useLoad, useFmt, Page, Btn, Field, PartyPicker, NumIn, TextIn, DateIn, SourceChip, Empty, fmtRate, useHotkeys, AccountSel, isCashBank, Bal, Seg } from '../kit';
import { t, nm } from '../i18n';
import { fmtDate, today } from '../../core/units';
import { ChargeOverrides } from './sale';
import { usePrint, BillPrint } from '../print';
import { Posting } from './money';

type Ov = Record<string, { value?: string; enabled?: boolean }>;
const toOv = (ch: Ov) => {
  const o: Record<string, any> = {};
  for (const [id, v] of Object.entries(ch)) {
    const x: any = {};
    if (v.enabled === false) x.enabled = false;
    if (v.value !== undefined && v.value !== '') { x.value = Number(v.value); x.enabled = v.enabled ?? true; }
    if (Object.keys(x).length) o[id] = x;
  }
  return o;
};

export function BillEditor({ id, farmerId: initialFarmer }: { id?: number; farmerId?: number }) {
  const { run, go, lk, help, toast } = useApp();
  const f = useFmt();
  const [farmerId, setFarmer] = useState<number | null>(initialFarmer || null);
  const [date, setDate] = useState(today());
  const [pool, setPool] = useState<any[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [docOv, setDocOv] = useState<Ov>({});
  const [lineOv, setLineOv] = useState<Record<number, Ov>>({});
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [paid, setPaid] = useState('');
  const [payAcc, setPayAcc] = useState<number>(lk.accounts.find((a: any) => a.role === 'cash')?.id);
  const [note, setNote] = useState('');
  const [calc, setCalc] = useState<any>(null);
  const [no, setNo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    run('bills.get', { id }).then((b: any) => {
      if (!b) return;
      setNo(b.no); setFarmer(b.farmer_id); setDate(b.date); setNote(b.note || ''); setPaid(b.paid ? String(b.paid / 100) : '');
      if (b.pay_account_id) setPayAcc(b.pay_account_id);
      setDocOv(Object.fromEntries(Object.entries(b.overrides || {}).map(([k, v]: any) => [k, { value: v.value?.toString(), enabled: v.enabled }])));
      setLineOv(Object.fromEntries(Object.entries(b.snapshot.lineOverrides || {}).map(([lid, o]: any) => [lid, Object.fromEntries(Object.entries(o).map(([k, v]: any) => [k, { value: v.value?.toString(), enabled: v.enabled }]))])));
      setPool(b.lines.map((l: any) => ({ ...l })));
      setPicked(new Set(b.lines.map((l: any) => l.id)));
    });
  }, [id]);

  useEffect(() => {
    if (!farmerId) { setPool([]); return; }
    run<any[]>('bills.pendingLines', { farmerId }).then((ls) => {
      if (!ls) return;
      setPool((old) => {
        const m = new Map([...(id ? old : []), ...ls].map((l) => [l.id, l]));
        return [...m.values()].sort((a, b) => (a.sale_date + a.id).localeCompare(b.sale_date + b.id));
      });
      if (!id) setPicked(new Set(ls.map((l) => l.id)));
    });
  }, [farmerId]);

  const args = useMemo(() => ({
    id, farmerId, date, lineIds: [...picked], overrides: toOv(docOv),
    lineOverrides: Object.fromEntries(Object.entries(lineOv).map(([k, v]) => [k, toOv(v)])),
    paid: Number(paid) || 0, payAccountId: payAcc, note,
  }), [id, farmerId, date, picked, docOv, lineOv, paid, payAcc, note]);

  useEffect(() => {
    if (!farmerId) { setCalc(null); return; }
    const h = setTimeout(async () => setCalc(await run('bills.calc', args, { quiet: true })), 120);
    return () => clearTimeout(h);
  }, [args]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const r = await run<{ id: number; no: string }>('bills.save', args);
    setSaving(false);
    if (r) { toast(`${t('Farmer Sale Statement')} ${r.no} saved`); go(`bill/${r.id}`); }
  };
  useHotkeys({ 'Ctrl+S': save, F10: save }, [args, saving]);

  const farmerCts = lk.charges.filter((c: any) => c.side === 'farmer' && c.active);
  const lc = (lid: number) => calc?.lines?.find((x: any) => x.id === lid);
  const allOn = pool.length > 0 && pool.every((l) => picked.has(l.id));

  return (
    <Page title={id ? `${t('Edit')} ${t('Farmer Sale Statement')} ${no}` : t('Farmer Sale Statement')} back={id ? `bill/${id}` : 'bills'}
      sub={help ? `The ${t('Farmer').toLowerCase()}’s settlement for the lots he has sold: ${t('Gross Sale Amount')}, less deductions and ${t('Commission').toLowerCase()}, then his ${t('Previous Balance').toLowerCase()}. Tick the lots to include.` : undefined}>
      <div className="form-grid">
        <Field label="Farmer"><PartyPicker kind="farmer" value={farmerId} onChange={(v) => { setFarmer(v); setLineOv({}); setDocOv({}); }} autoFocus={!farmerId} allowNew={false} /></Field>
        <Field label="Date"><DateIn value={date} onChange={setDate} /></Field>
        {calc && <Field label={t('Previous Balance')}><div className="static"><Bal p={calc.previousBalance} /></div></Field>}
      </div>

      {!farmerId ? <Empty title={`Choose a ${t('Farmer').toLowerCase()}`}>Those with lots waiting are listed on the {t('Farmer Sale Statement')}s page.</Empty> :
        !pool.length ? <Empty title="No lots waiting">This {t('Farmer').toLowerCase()} has no sold lots without a statement.</Empty> : (
          <>
            <table className="grid bill-lines">
              <thead><tr>
                <th><input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(pool.map((l) => l.id)))} aria-label="All lots" /></th>
                <th>{t('Date')}</th><th>{t('Sale')}</th><th>{t('Buyer')}</th><th>{t('Commodity')}</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">{t('Deductions')}</th><th />
              </tr></thead>
              <tbody>
                {pool.map((l) => {
                  const c = lc(l.id);
                  const on = picked.has(l.id);
                  return (
                    <React.Fragment key={l.id}>
                      <tr className={on ? '' : 'off'}>
                        <td><input type="checkbox" checked={on} onChange={() => { const s = new Set(picked); on ? s.delete(l.id) : s.add(l.id); setPicked(s); }} aria-label={`Lot ${l.sale_no}`} /></td>
                        <td>{fmtDate(l.sale_date)}</td><td><a href={`#/sale/${l.sale_id}`}>{l.sale_no}</a></td><td>{l.buyer_name}</td><td>{l.crop_name}</td>
                        <td className="r num">{f.num(l.bags)}</td><td className="r num">{f.num(l.net_kg, 3)}</td><td className="r num">{f.num(l.rate, 2)}</td>
                        <td className="r num">{f.rs(l.gross_amount)}</td>
                        <td className="r num">{c ? f.rs(c.weightDed + c.deductions) : on ? '…' : ''}</td>
                        <td>{on && <button type="button" className="icon" onClick={() => setOpenLine(openLine === l.id ? null : l.id)} aria-expanded={openLine === l.id} title="Deductions on this lot">{openLine === l.id ? '▴' : '▾'}</button>}</td>
                      </tr>
                      {on && c && openLine !== l.id && (
                        <tr className="sub"><td /><td colSpan={10}><span className="chips">
                          {(l.calc?.farmerDeductions || []).filter((x: any) => x.kg || x.amount).map((x: any) => <SourceChip key={'d' + x.dedTypeId} src={x.source}>{x.name} {x.kg ? `${f.num(x.kg, 3)} kg` : ''} = {f.rs(x.amount)}</SourceChip>)}
                          {c.charges.filter((x: any) => x.amount).map((x: any) => <SourceChip key={x.chargeTypeId} src={x.source}>{x.name} {fmtRate(x.method, x.value)} = {f.rs(x.amount)}</SourceChip>)}</span></td></tr>
                      )}
                      {on && c && openLine === l.id && (
                        <tr className="sub"><td /><td colSpan={10}>
                          <ChargeOverrides title={`${t('Commission')} and charges on lot ${l.sale_no}`} cts={farmerCts.filter((x: any) => x.method !== 'fixed_per_doc')} computed={c.charges} value={lineOv[l.id] || {}} onChange={(v) => setLineOv({ ...lineOv, [l.id]: v })} />
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            <details className="doc-charges">
              <summary>{t('Rates for this whole statement')} <small>— e.g. lower {t('Commission').toLowerCase()} for this {t('Farmer').toLowerCase()} this time</small></summary>
              <ChargeOverrides cts={farmerCts} computed={calc ? [...(calc.lines[0]?.charges || []), ...calc.docCharges] : []} value={docOv} onChange={setDocOv} level="doc" />
            </details>

            {calc && (
              <div className="bill-sum">
                <SettlementMath s={{ gross: calc.gross, lots: calc.lines.length, netKg: calc.netKg, dedHeads: calc.dedHeads, byHead: calc.byHead, net: calc.net,
                  previous: calc.previousBalance, paid: calc.paid, after: calc.balanceAfter }} />
                <div className="bill-pay">
                  <Field label="Pay now" help={`Leave empty if nothing is paid today; the amount stays in his ${t('Party Ledger').toLowerCase()}.`}>
                    <div className="row">
                      <NumIn value={paid} onChange={setPaid} placeholder="0" />
                      <Btn kind="ghost" onClick={() => setPaid(String(Math.max(0, calc.net - calc.previousBalance) / 100))}>Pay all due</Btn>
                    </div>
                  </Field>
                  {Number(paid) > 0 && <Field label="Paid from"><AccountSel value={payAcc} onChange={setPayAcc} filter={isCashBank(lk)} /></Field>}
                  <div className="after">{t('Final Settlement')}: <Bal p={calc.balanceAfter} /></div>
                </div>
              </div>
            )}
            <Field label="Note" wide><TextIn value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="savebar">
              <div className="savebar-sum">{calc && <>{t('Gross Sale Amount')} Rs {f.rs(calc.gross)} · <b>{t('Net Farmer Payable')} Rs {f.rs(calc.net)}</b></>}</div>
              <Btn kind="primary" onClick={save} disabled={saving || !picked.size} keys="F10">{t('Save')}</Btn>
            </div>
          </>
        )}
    </Page>
  );
}

export function BillView({ id }: { id: number }) {
  const { go, run, ask, toast, lk } = useApp();
  const f = useFmt();
  const [b, reload] = useLoad<any>('bills.get', { id });
  const [copy, setCopy] = useState<'farmer' | 'office'>('farmer');
  const print = usePrint();
  if (!b) return null;
  const cancelled = b.status !== 'posted';
  const doCancel = async () => {
    const reason = await ask({ title: `Cancel ${b.no}?`, body: <p>Its {t('Commission').toLowerCase()} and charges{b.paid ? ' and the payment' : ''} are reversed, and the lots go back to “waiting for a statement”.</p>, ok: 'Cancel statement', danger: true, input: '' });
    if (reason === null) return;
    if (await run('bills.cancel', { id, reason })) { toast(`${b.no} cancelled`); reload(); }
  };
  return (
    <Page title={`${t('Farmer Sale Statement')} ${b.no}`} back="bills"
      sub={<>{fmtDate(b.date)} · <a href={`#/party/${b.farmer_id}`}>{nm(b, 'farmer_name')}</a>{cancelled && <span className="tag bad">{t('Cancelled')}</span>}</>}
      actions={<>
        <Seg value={copy} onChange={setCopy} options={[{ value: 'farmer', label: 'Farmer copy' }, { value: 'office', label: 'Office copy' }]} />
        <Btn onClick={() => print(<BillPrint b={b} settings={lk.settings} copy={copy} />)}>{t('Print')}</Btn>
        {!cancelled && <Btn onClick={() => go(`bill/${id}/edit`)}>{t('Edit')}</Btn>}
        {!cancelled && <Btn kind="danger" onClick={doCancel}>{t('Cancel')}</Btn>}
      </>}>
      <table className="grid">
        <thead><tr><th>{t('Date')}</th><th>{t('Sale')}</th><th>{t('Buyer')}</th><th>{t('Commodity')}</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">{t('Deductions')}</th></tr></thead>
        <tbody>
          {b.lines.map((l: any) => (
            <React.Fragment key={l.id}>
              <tr>
                <td>{fmtDate(l.sale_date)}</td><td><a href={`#/sale/${l.sale_id}`}>{l.sale_no}</a></td><td>{l.buyer_name}</td><td>{nm(l, 'crop_name')}</td>
                <td className="r num">{f.num(l.bags)}</td><td className="r num">{f.num(l.net_kg, 3)}</td><td className="r num">{f.num(l.rate, 2)}</td>
                <td className="r num">{f.rs(l.gross_amount)}</td><td className="r num">{f.rs(l.weightDed + l.deductions)}</td>
              </tr>
              <tr className="sub"><td colSpan={9}><span className="chips">{(l.calc?.farmerDeductions || []).filter((x: any) => x.kg || x.amount).map((x: any) => <SourceChip key={'d' + x.dedTypeId} src={x.source}>{x.name} {x.kg ? `${f.num(x.kg, 3)} kg` : ''} = {f.rs(x.amount)}</SourceChip>)}{l.charges.filter((x: any) => x.amount).map((x: any) => <SourceChip key={x.chargeTypeId} src={x.source}>{x.name} {fmtRate(x.method, x.value)} = {f.rs(x.amount)}</SourceChip>)}</span></td></tr>
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <div className="bill-sum">
        <SettlementMath s={{ gross: b.gross, lots: b.lines.length, netKg: b.lines.reduce((x: number, l: any) => x + l.net_kg, 0), dedHeads: b.dedHeads, byHead: b.byHead,
          net: b.net, previous: b.previous_balance, paid: b.paid, after: b.previous_balance - b.net + b.paid }} />
        <div className="bill-pay">
          <div className="after">{t('Party Ledger')} {t('Outstanding Balance').toLowerCase()} now: <Bal p={b.balanceNow} /></div>
          {!cancelled && b.balanceNow < 0 && <Btn onClick={() => go(`money/payment?party=${b.farmer_id}`)}>{t('Pay money')}</Btn>}
        </div>
      </div>
      {b.voucher && <Posting v={b.voucher} />}
    </Page>
  );
}

export function BillsList() {
  const { go, lk } = useApp();
  const f = useFmt();
  const [pend] = useLoad<any[]>('bills.pendingFarmers', {});
  const [rows] = useLoad<any[]>('bills.list', {});
  return (
    <Page title={`${t('Farmer Sale Statement')}s`} actions={<Btn kind="primary" onClick={() => go('bill/new')}>{t('Make statement')}</Btn>}>
      <h2>{t('Lots waiting for a statement')}</h2>
      {!pend?.length ? <p className="muted">Every sold lot is on a bill.</p> : (
        <table className="grid click">
          <thead><tr><th>{t('Farmer')}</th><th>Since</th><th className="r">{t('Lot')}s</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">≈ {t('Deductions')}</th><th className="r">≈ {t('Net Farmer Payable')}</th><th /></tr></thead>
          <tbody>{pend.map((p) => (
            <tr key={p.farmerId} onClick={() => go(`bill/new?farmer=${p.farmerId}`)}>
              <td>{nm(lk.parties.find((x: any) => x.id === p.farmerId)) || p.name}</td><td>{fmtDate(p.firstDate)}</td><td className="r">{p.lots}</td>
              <td className="r num">{f.rs(p.gross)}</td><td className="r num">{f.rs(p.estDeductions)}</td><td className="r num">{f.rs(p.gross - p.estDeductions)}</td>
              <td><Btn kind="ghost">{t('Make statement')}</Btn></td>
            </tr>))}
          </tbody>
        </table>
      )}
      <h2>Statements made</h2>
      {!rows?.length ? <p className="muted">No bills yet.</p> : (
        <table className="grid click">
          <thead><tr><th>No.</th><th>{t('Date')}</th><th>{t('Farmer')}</th><th className="r">{t('Gross Sale Amount')}</th><th className="r">{t('Deductions')}</th><th className="r">{t('Net Farmer Payable')}</th><th className="r">{t('Paid')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} onClick={() => go(`bill/${r.id}`)} className={r.status !== 'posted' ? 'cancelled' : ''}>
              <td><a href={`#/bill/${r.id}`}>{r.no}</a></td><td>{fmtDate(r.date)}</td><td>{r.farmer_name}</td>
              <td className="r num">{f.rs(r.gross)}</td><td className="r num">{f.rs((r.weight_deductions || 0) + r.deductions)}</td><td className="r num">{f.rs(r.net)}</td><td className="r num">{r.paid ? f.rs(r.paid) : ''}</td>
            </tr>))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

/**
 * Settlement in the standard order:
 * Gross Sale Amount − Quality Deduction − Weight Adjustment − Other Deductions − Commission
 * = Net Farmer Payable; then Previous Balance / Advance Adjustment, payment, Final Settlement.
 */
export function SettlementMath({ s }: { s: { gross: number; lots: number; netKg: number; dedHeads: any[]; byHead: any[]; net: number; previous: number; paid: number; after: number } }) {
  const f = useFmt();
  const ded = (code: string) => (s.dedHeads || []).filter((d) => d.code === code);
  const otherDeds = (s.dedHeads || []).filter((d) => d.code !== 'KATT' && d.code !== 'WATTA');
  const comm = (s.byHead || []).filter((h) => h.category === 'commission');
  const otherCh = (s.byHead || []).filter((h) => h.category !== 'commission');
  const row = (label: React.ReactNode, amount: number, cls = 'ded', sign = '−') => (
    <div className={cls}><span>{sign} {label}</span><b className="num">{f.rs(amount)}</b></div>
  );
  const due = s.net - s.previous;     // previous is Dr-positive: an advance (farmer owes) reduces what is due
  return (
    <div className="bill-math">
      <div><span>{t('Gross Sale Amount')} <small className="muted">({s.lots} {t('Lot').toLowerCase()}s, {t('Net Weight')} {f.maund(s.netKg)})</small></span><b className="num">{f.rs(s.gross)}</b></div>
      {ded('KATT').map((d) => row(<>{t('Quality Deduction Amount')} <small className="muted">{d.kg ? `${f.num(d.kg, 3)} kg` : ''}</small></>, d.amount))}
      {ded('WATTA').map((d) => row(<>{t('Weight Adjustment')} <small className="muted">{d.kg ? `${f.num(d.kg, 3)} kg` : ''}</small></>, d.amount))}
      {otherDeds.map((d) => row(<>{d.name} <small className="muted">{d.kg ? `${f.num(d.kg, 3)} kg` : ''}</small></>, d.amount))}
      {otherCh.map((h) => row(<>{h.name} {h.sources && <small className="muted">{h.sources.join(', ')}</small>}</>, h.amount))}
      {comm.map((h) => row(<>{t('Commission Amount')} <small className="muted">{h.name}{h.sources ? ' · ' + h.sources.join(', ') : ''}</small></>, h.amount))}
      <div className="total"><span>{t('Net Farmer Payable')}</span><b className="num">{f.rs(s.net)}</b></div>
      {!!s.previous && (s.previous > 0
        ? row(<>{t('Advance Adjustment')} / {t('Previous Balance')}</>, s.previous)
        : row(t('Previous Balance'), -s.previous, '', '+'))}
      {!!s.previous && <div><span>Due to the {t('Farmer').toLowerCase()}</span><b className="num">{f.rs(due)}</b></div>}
      {!!s.paid && row(`${t('Payment')} now`, s.paid)}
      <div className="final"><span>{t('Final Settlement')}</span><Bal p={s.after} /></div>
    </div>
  );
}
