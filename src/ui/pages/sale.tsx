import React, { useEffect, useMemo, useState } from 'react';
import {
  useApp, useLoad, useFmt, Page, Btn, Field, PartyPicker, CropSel, NumIn, TextIn, DateIn, SourceChip, Rs, Empty, fmtRate,
  useHotkeys, Toggle, METHOD_LABEL,
} from '../kit';
import { DED_METHOD_LABEL } from '../../core/deductions';
import { t, nm } from '../i18n';
import { fmtDate, today } from '../../core/units';
import { usePrint, ParchiPrint } from '../print';
import { Posting } from './money';

interface LineState { key: number; farmerId: number | null; cropId: number | null; brokerId: number | null; bags: string; grossKg: string; rate: string; extraKattKg: string; open?: boolean;
  w: { tarePerBag?: string }; ded: Record<string, { value?: string; enabled?: boolean }>; ch: Record<string, { value?: string; enabled?: boolean }> }
let K = 1;
const blank = (prev?: LineState): LineState => ({ key: K++, farmerId: null, cropId: prev?.cropId ?? null, brokerId: null, bags: '', grossKg: '', rate: prev?.rate ?? '', extraKattKg: '', w: {}, ded: {}, ch: {} });

function toOverride(ch: Record<string, { value?: string; enabled?: boolean }>) {
  const o: Record<string, any> = {};
  for (const [id, v] of Object.entries(ch)) {
    const x: any = {};
    if (v.enabled === false) x.enabled = false;
    if (v.value !== undefined && v.value !== '') { x.value = Number(v.value); x.enabled = v.enabled ?? true; }
    if (Object.keys(x).length) o[id] = x;
  }
  return o;
}

export function SaleEditor({ id }: { id?: number }) {
  const { run, go, lk, help, toast } = useApp();
  const f = useFmt();
  const [date, setDate] = useState(today());
  const [buyerId, setBuyer] = useState<number | null>(null);
  const [vehicle, setVehicle] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<LineState[]>([blank()]);
  const [docOv, setDocOv] = useState<Record<string, { value?: string; enabled?: boolean }>>({});
  const [calc, setCalc] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [no, setNo] = useState('');

  useEffect(() => {
    if (!id) return;
    run('sales.get', { id }).then((s: any) => {
      if (!s) return;
      setNo(s.no); setDate(s.date); setBuyer(s.buyer_id); setVehicle(s.vehicle || ''); setNote(s.note || '');
      setDocOv(Object.fromEntries(Object.entries(s.overrides || {}).map(([k, v]: any) => [k, { value: v.value !== undefined ? String(v.value) : undefined, enabled: v.enabled }])));
      setLines(s.lines.map((l: any) => ({
        key: K++, farmerId: l.farmer_id, cropId: l.crop_id, brokerId: l.broker_id, bags: String(l.bags), grossKg: String(l.gross_kg), rate: String(l.rate),
        extraKattKg: l.overrides?.extraKattKg ? String(l.overrides.extraKattKg) : '',
        w: { tarePerBag: l.overrides?.weights?.tarePerBag?.toString() },
        ded: Object.fromEntries(Object.entries(l.overrides?.deductions || {}).map(([k, v]: any) => [k, { value: v.value !== undefined ? String(v.value) : undefined, enabled: v.enabled }])),
        ch: Object.fromEntries(Object.entries(l.overrides?.charges || {}).map(([k, v]: any) => [k, { value: v.value !== undefined ? String(v.value) : undefined, enabled: v.enabled }])),
      })));
      setLoaded(true);
    });
  }, [id]);

  const doc = useMemo(() => ({
    id, date, buyerId, vehicle, note, overrides: toOverride(docOv),
    lines: lines.filter((l) => l.farmerId || Number(l.grossKg) > 0).map((l) => ({
      farmerId: l.farmerId, cropId: l.cropId, brokerId: l.brokerId, bags: Number(l.bags) || 0, grossKg: Number(l.grossKg) || 0, rate: Number(l.rate) || 0,
      extraKattKg: Number(l.extraKattKg) || 0,
      overrides: {
        weights: l.w.tarePerBag !== undefined && l.w.tarePerBag !== '' ? { tarePerBag: Number(l.w.tarePerBag) } : {},
        deductions: toOverride(l.ded),
        charges: toOverride(l.ch),
      },
    })),
  }), [id, date, buyerId, vehicle, note, docOv, lines]);

  useEffect(() => {
    if (!loaded) return;
    const h = setTimeout(async () => setCalc(await run('sales.calc', { ...doc, lines: doc.lines.map((l: any) => ({ ...l, cropId: l.cropId || 0 })) }, { quiet: true })), 120);
    return () => clearTimeout(h);
  }, [doc, loaded]);

  const upd = (key: number, p: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const addLine = () => { setLines((ls) => [...ls, blank(ls[ls.length - 1])]); setTimeout(() => { const rows = document.querySelectorAll('.sale-lines .sl:not(.sl-head)'); (rows[rows.length - 1]?.querySelector('.picker input') as HTMLElement)?.focus(); }, 30); };

  const save = async (andNew = false) => {
    if (saving) return;
    setSaving(true);
    const r = await run<{ id: number; no: string }>('sales.save', doc);
    setSaving(false);
    if (!r) return;
    toast(`${t('Sale')} ${r.no} saved`);
    if (andNew) { setLines([blank()]); setBuyer(null); setVehicle(''); setNote(''); setDocOv({}); setTimeout(() => document.querySelector<HTMLInputElement>('.sale-head .picker input')?.focus(), 30); }
    else go(`sale/${r.id}`);
  };
  useHotkeys({ 'Ctrl+S': () => save(false), F10: () => save(false), 'Ctrl+Enter': () => save(true), 'Ctrl+L': addLine }, [doc, saving]);

  const buyerCts = lk.charges.filter((c: any) => c.side === 'buyer' && c.active);
  const farmerCts = lk.charges.filter((c: any) => c.side === 'farmer' && c.active);
  const cl = (i: number) => calc?.lines?.[i];

  return (
    <Page title={id ? `${t('Edit')} ${t('Sale')} ${no}` : t('New sale')} back={id ? `sale/${id}` : undefined}
      sub={help ? `One ${t('Sale').toLowerCase()} per ${t('Buyer').toLowerCase()}; each line is one ${t('Farmer').toLowerCase()}’s ${t('Lot').toLowerCase()}. ${t('Net Weight')} = ${t('Gross Weight')} − ${t('Tare Weight')}. Enter moves to the next box; Ctrl+Enter saves and starts the next one.` : undefined}
      actions={<><Btn onClick={() => go('sales')}>{t('Sale Register')}</Btn></>}>
      <div className="sale-head form-grid">
        <Field label="Buyer" help="Type to find. A new name is added as a buyer."><PartyPicker kind="buyer" value={buyerId} onChange={setBuyer} autoFocus={!id} name="buyer" /></Field>
        <Field label="Date"><DateIn value={date} onChange={setDate} /></Field>
        <Field label="Vehicle"><TextIn value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="LES-1234" /></Field>
      </div>

      <div className="sale-lines" role="table" aria-label={t('Lines')}>
        <div className="sl sl-head" role="row">
          <span>#</span><span>{t('Farmer')}</span><span>{t('Commodity')}</span><span>{t('Bag Count')}</span><span>{t('Gross Weight')} <small>kg</small></span>
          <span>{t('Auction Rate')} <small>/ {lk.settings.maundKg} kg</small></span><span>{t('Net Weight')} <small>kg</small></span><span>{t('Gross Sale Amount')}</span><span />
        </div>
        {lines.map((l, i) => {
          const c = cl(i);
          const crop = lk.crops.find((x: any) => x.id === l.cropId);
          return (
            <div key={l.key} className={'sl' + (l.open ? ' open' : '')} role="row">
              <span className="sl-no">{i + 1}</span>
              <span data-l={t('Farmer')}><PartyPicker kind="farmer" value={l.farmerId} onChange={(v) => upd(l.key, { farmerId: v })} name={`farmer${i}`} /></span>
              <span data-l={t('Commodity')}><CropSel value={l.cropId} onChange={(v) => upd(l.key, { cropId: v })} /></span>
              <span data-l={t('Bag Count')}><NumIn value={l.bags} onChange={(v) => upd(l.key, { bags: v })} aria-label={t('Bag Count')} /></span>
              <span data-l={`${t('Gross Weight')}, kg`}><NumIn value={l.grossKg} onChange={(v) => upd(l.key, { grossKg: v })} aria-label={t('Gross Weight')} /></span>
              <span data-l={`${t('Auction Rate')} / ${crop?.rate_unit === 'maund' || !crop ? t('Maund').toLowerCase() : crop.rate_unit}`}>
                <input className="in num" inputMode="decimal" value={l.rate} aria-label={t('Auction Rate')}
                  onFocus={(e) => e.currentTarget.select()} onChange={(e) => upd(l.key, { rate: e.target.value.replace(/[^0-9.]/g, '') })}
                  onKeyDown={(e) => { if (e.key === 'Enter' && i === lines.length - 1 && l.farmerId && l.grossKg && l.rate) { e.preventDefault(); addLine(); } else if (e.key === 'Enter') { e.preventDefault(); (document.querySelectorAll('.sale-lines .sl:not(.sl-head)')[i + 1]?.querySelector('.picker input') as HTMLElement)?.focus(); } }} />
              </span>
              <span data-l={`${t('Net Weight')}, kg`} className="calc">
                {c ? <><b className="num">{f.num(c.netKg, 3)}</b><small>{f.maund(c.netKg)}</small></> : '—'}
              </span>
              <span data-l={t('Gross Sale Amount')} className="calc"><b className="num">{c ? f.rs(c.grossAmount) : '—'}</b></span>
              <span className="sl-act">
                <button type="button" className="icon" onClick={() => upd(l.key, { open: !l.open })} aria-expanded={!!l.open} title="Tare, deductions, broker and charges for this lot">{l.open ? '▴' : '▾'}</button>
                <button type="button" className="icon" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove line">×</button>
              </span>
              {c && !l.open && <LotCuts c={c} />}
              {l.open && (
                <div className="sl-more">
                  <div className="form-grid tight">
                    <Field label={`${t('Broker')}`} help={`${t('Brokerage')} is only charged on lots with a ${t('Broker').toLowerCase()}.`}><PartyPicker kind="broker" value={l.brokerId} onChange={(v) => upd(l.key, { brokerId: v })} /></Field>
                    <Field label={`${t('Tare Weight')} per ${t('Bag').toLowerCase()}, kg`} help={c && <SourceChip src={c.tareSrc}>{f.num(c.tarePerBag, 3)} kg</SourceChip>}>
                      <NumIn value={l.w.tarePerBag} placeholder={c ? String(c.tarePerBag) : ''} onChange={(v) => upd(l.key, { w: { ...l.w, tarePerBag: v } })} />
                    </Field>
                    <Field label={`Extra ${t('Quality Deduction')}, kg`} help="A one-off weight cut on this lot (wet or dirty grain), added to its Quality Deduction."><NumIn value={l.extraKattKg} onChange={(v) => upd(l.key, { extraKattKg: v })} /></Field>
                  </div>
                  {c && <WeightSteps c={c} />}
                  <DedOverrides c={c} value={l.ded} onChange={(ded) => upd(l.key, { ded })} />
                  <ChargeOverrides title="Charges on this lot" cts={[...buyerCts, ...farmerCts]} computed={c ? [...c.buyerCharges, ...c.farmerCharges] : []} value={l.ch} onChange={(ch) => upd(l.key, { ch })} />
                </div>
              )}
            </div>
          );
        })}
        <div className="sl-add"><Btn onClick={addLine} keys="Ctrl L">+ {t('Add line')}</Btn></div>
      </div>

      {calc && calc.lines.length > 0 && (
        <MoneyFlow calc={calc} buyerName={nm(lk.parties.find((p: any) => p.id === buyerId)) || t('Buyer')} />
      )}

      <details className="doc-charges">
        <summary>{t('Charges for this whole sale')} <small>— change a rate for this {t('Buyer').toLowerCase()}’s sale only</small></summary>
        <ChargeOverrides cts={buyerCts} computed={calc ? [...(calc.lines[0]?.buyerCharges || []), ...calc.docCharges] : []} value={docOv} onChange={setDocOv} level="doc" />
      </details>
      <Field label="Note" wide><TextIn value={note} onChange={(e) => setNote(e.target.value)} /></Field>

      <div className="savebar">
        <div className="savebar-sum">{calc ? <>{calc.lines.length} {t('Lot').toLowerCase()}(s) · {t('Net Weight')} {f.maund(calc.netKg)} · <b>{t('Net Buyer Payable')} Rs {f.rs(calc.total)}</b></> : null}</div>
        <Btn onClick={() => save(true)} disabled={saving} keys="Ctrl ↵">{t('Save & next sale')}</Btn>
        <Btn kind="primary" onClick={() => save(false)} disabled={saving} keys="F10">{t('Save')}</Btn>
      </div>
    </Page>
  );
}

/** Per-charge override list: shows the computed rate + its source; typing a value overrides at this level */
export function ChargeOverrides({ title, cts, computed, value, onChange, level = 'line' }: {
  title?: string; cts: any[]; computed: any[]; value: Record<string, { value?: string; enabled?: boolean }>; onChange(v: any): void; level?: 'line' | 'doc';
}) {
  const f = useFmt();
  return (
    <div className="ch-ov">
      {title && <h4>{title}</h4>}
      <table className="grid compact">
        <thead><tr><th>Charge</th><th>{t('Who pays')}</th><th>Rate now</th><th>Change for {level === 'doc' ? 'this statement' : 'this lot'}</th><th className="r">{t('Amount')}</th></tr></thead>
        <tbody>
          {cts.map((ct) => {
            const c = computed.find((x) => x.chargeTypeId === ct.id);
            const v = value[ct.id] || {};
            const on = v.enabled !== false;
            const set = (p: any) => onChange({ ...value, [ct.id]: { ...v, ...p } });
            return (
              <tr key={ct.id} className={on ? '' : 'off'}>
                <td>{nm(ct)}</td>
                <td><span className={'side ' + ct.side}>{ct.side === 'farmer' ? t('Farmer') : t('Buyer')}</span></td>
                <td>{c ? <SourceChip src={c.source}>{c.enabled ? fmtRate(c.method, c.value) : c.skipped === 'no broker' ? 'needs broker' : t('Off')}</SourceChip> : <span className="muted">{METHOD_LABEL[ct.method]}</span>}</td>
                <td className="ov-cell">
                  <Toggle on={on} onChange={(b) => set({ enabled: b })} />
                  <NumIn value={v.value} disabled={!on} placeholder={c && c.enabled ? String(c.value) : ''} onChange={(x) => set({ value: x })} aria-label={`${ct.name} rate`} />
                  {(v.value || v.enabled === false) && <button type="button" className="link" onClick={() => { const n = { ...value }; delete n[ct.id]; onChange(n); }}>reset</button>}
                </td>
                <td className="r num">{c ? f.rs(c.amount) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Gross → Tare → Net, then each side's deductions in their order */
function WeightSteps({ c }: { c: any }) {
  const f = useFmt();
  const row = (side: 'farmer' | 'buyer') => {
    const r = c[side];
    const ds = r.deductions.filter((d: any) => d.kg || d.amount);
    return (
      <div className="steps-row">
        <b>{t(side === 'farmer' ? 'Farmer' : 'Buyer')}:</b>
        <span className="num">{f.num(c.netKg, 3)} kg · Rs {f.rs(c.grossAmount)}</span>
        {ds.map((d: any) => <span key={d.dedTypeId} className="num">− {d.name}{d.kg ? ` ${f.num(d.kg, 3)} kg` : ''} (Rs {f.rs(d.amount)})</span>)}
        <span className="num">= <b>{f.num(r.kg, 3)} kg · Rs {f.rs(r.amount)}</b></span>
      </div>
    );
  };
  return (
    <div className="steps" aria-label="Weight working">
      <div className="steps-row"><b>{t('Gross Weight')}</b> <span className="num">{f.num(Number(c.grossKg) || 0, 3)} kg</span>
        <span className="num">− {t('Tare Weight')} {f.num(c.tareKg, 3)} kg ({f.num(c.tarePerBag, 3)} × {f.num(Number(c.bags) || 0)})</span>
        <span className="num">= <b>{t('Net Weight')} {f.num(c.netKg, 3)} kg</b> ({f.maund(c.netKg)})</span></div>
      {row('farmer')}
      {row('buyer')}
    </div>
  );
}

/** Short line under a lot: tare and the deductions actually taken */
function LotCuts({ c }: { c: any }) {
  const f = useFmt();
  const fd = c.farmer.deductions.filter((d: any) => d.kg || d.amount);
  const bd = c.buyer.deductions.filter((d: any) => d.kg || d.amount);
  const same = JSON.stringify(fd.map((d: any) => [d.dedTypeId, d.kg, d.amount])) === JSON.stringify(bd.map((d: any) => [d.dedTypeId, d.kg, d.amount]));
  const txt = (ds: any[]) => ds.map((d) => `${d.name} ${d.kg ? f.num(d.kg, 3) + ' kg' : 'Rs ' + f.rs(d.amount)}`).join(' · ');
  if (!c.tareKg && !fd.length && !bd.length) return null;
  return (
    <span className="sl-cuts">
      {c.tareKg > 0 && <>{t('Tare Weight')} {f.num(c.tareKg, 3)} kg · </>}
      {same ? txt(fd) : <>{t('Farmer')}: {txt(fd) || '—'} · {t('Buyer')}: {txt(bd) || '—'}</>}
    </span>
  );
}

/** Per-lot deduction overrides (Katt, Watta …) with the rate now in force and where it came from */
function DedOverrides({ c, value, onChange }: { c: any; value: Record<string, { value?: string; enabled?: boolean }>; onChange(v: any): void }) {
  const { lk } = useApp();
  const f = useFmt();
  const types = lk.deductions.filter((d: any) => d.active);
  if (!types.length) return null;
  return (
    <div className="ch-ov">
      <h4>{t('Deductions on this lot')}</h4>
      <table className="grid compact">
        <thead><tr><th>Deduction</th><th>Applies to</th><th>Rate now</th><th>Change for this lot</th><th className="r">{t('Farmer')}</th><th className="r">{t('Buyer')}</th></tr></thead>
        <tbody>
          {types.map((d: any) => {
            const fd = c?.farmer.deductions.find((x: any) => x.dedTypeId === d.id);
            const bd = c?.buyer.deductions.find((x: any) => x.dedTypeId === d.id);
            const r = fd || bd;
            const v = value[d.id] || {};
            const on = v.enabled !== false;
            const set = (p: any) => onChange({ ...value, [d.id]: { ...v, ...p } });
            const cell = (x: any) => (x ? (x.kg ? `${f.num(x.kg, 3)} kg · Rs ${f.rs(x.amount)}` : x.amount ? `Rs ${f.rs(x.amount)}` : '—') : 'n/a');
            return (
              <tr key={d.id} className={on ? '' : 'off'}>
                <td>{nm(d)}</td>
                <td>{[d.applies_farmer && t('Farmer'), d.applies_buyer && t('Buyer')].filter(Boolean).join(' + ')}</td>
                <td>{r ? <SourceChip src={r.source}>{r.enabled ? `${f.num(r.value, 3)} ${DED_METHOD_LABEL[r.method as keyof typeof DED_METHOD_LABEL]}` : t('Off')}</SourceChip> : ''}</td>
                <td className="ov-cell">
                  <Toggle on={on} onChange={(b) => set({ enabled: b })} />
                  <NumIn value={v.value} disabled={!on} placeholder={r && r.enabled ? String(r.value) : ''} onChange={(x) => set({ value: x })} aria-label={`${d.name} value`} />
                  {(v.value || v.enabled === false) && <button type="button" className="link" onClick={() => { const n = { ...value }; delete n[d.id]; onChange(n); }}>reset</button>}
                </td>
                <td className="r num">{cell(fd)}</td>
                <td className="r num">{cell(bd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The live "who pays, who gets, what the shop earns" strip */
export function MoneyFlow({ calc, buyerName }: { calc: any; buyerName: string }) {
  const f = useFmt();
  const { lk } = useApp();
  const heads = Object.values(calc.byHead) as any[];
  const buyerHeads = heads.filter((h) => h.side === 'buyer' && h.amount);
  const farmerHeads = heads.filter((h) => h.side === 'farmer' && h.amount);
  const farmerCharges = calc.farmers.reduce((t2: number, x: any) => t2 + x.deductions, 0);
  const srcOf = (name: string) => {
    const s = new Map<string, any>();
    for (const l of calc.lines) for (const c of [...l.buyerCharges, ...l.farmerCharges]) if (c.name === name && c.amount) s.set(c.source.label, c.source);
    for (const c of calc.docCharges) if (c.name === name && c.amount) s.set(c.source.label, c.source);
    return [...s.values()];
  };
  const earns = buyerHeads.concat(farmerHeads).reduce((t2, h) => t2 + h.amount, 0) + calc.dedDiff;
  return (
    <div className="flow" aria-label={t('Money flow')}>
      <div className="flow-col">
        <h3>{t('Net Buyer Payable')}</h3>
        <div className="flow-big num">Rs {f.rs(calc.total)}</div>
        <p>{buyerName}: {t('Gross Purchase Amount')} {f.rs(calc.gross)}{calc.buyerDeductions ? ` − deductions ${f.rs(calc.buyerDeductions)}` : ''}{buyerHeads.length ? ' + ' : ''}{buyerHeads.map((h) => `${h.name} ${f.rs(h.amount)}`).join(' + ')}</p>
        <div className="chips">{buyerHeads.flatMap((h) => srcOf(h.name).map((s) => <SourceChip key={h.name + s.label} src={s}>{h.name}</SourceChip>))}</div>
      </div>
      <div className="flow-arrow" aria-hidden>→</div>
      <div className="flow-col">
        <h3>{t('Net Farmer Payable')}</h3>
        <div className="flow-big num">Rs {f.rs(calc.farmerAmount - farmerCharges)}</div>
        <p>{calc.farmers.map((x: any) => `${nm(lk.parties.find((p: any) => p.id === x.farmerId)) || '—'} ${f.rs(x.net)}`).join(' · ')}</p>
        <p className="muted small">{t('Gross Sale Amount')} {f.rs(calc.gross)}{calc.farmerWeightDed ? ` − deductions ${f.rs(calc.farmerWeightDed)}` : ''} is credited now; commission and charges ≈ {f.rs(farmerCharges)} ({farmerHeads.map((h) => h.name).join(', ') || 'none'}) are taken on the {t('Farmer Sale Statement')}.</p>
      </div>
      <div className="flow-arrow" aria-hidden>→</div>
      <div className="flow-col earn">
        <h3>{t('Shop earns')}</h3>
        <div className="flow-big num">Rs {f.rs(earns)}</div>
        <p className="muted small">{t('Commission')} and charges{calc.dedDiff ? `, plus Rs ${f.rs(calc.dedDiff)} difference between the buyer’s and the farmer’s deductions` : ''}. Some (market fee, brokerage, tax) are held for others.</p>
      </div>
    </div>
  );
}

// ================================================================ view
export function SaleView({ id }: { id: number }) {
  const { go, run, ask, toast, lk } = useApp();
  const f = useFmt();
  const [s, reload] = useLoad<any>('sales.get', { id });
  const print = usePrint();
  if (!s) return null;
  const cancelled = s.status !== 'posted';
  const billed = s.lines.some((l: any) => l.bill_no);
  const farmers = [...new Map(s.lines.map((l: any) => [l.farmer_id, l])).values()] as any[];
  const doCancel = async () => {
    const reason = await ask({ title: `Cancel ${t('Sale').toLowerCase()} ${s.no}?`, body: <p>The ledger entry is reversed on the same date ({fmtDate(s.date)}). The sale stays in the records, marked cancelled.</p>, ok: 'Cancel sale', danger: true, input: '' });
    if (reason === null) return;
    if (await run('sales.cancel', { id, reason })) { toast(`${s.no} cancelled`); reload(); }
  };
  return (
    <Page title={`${t('Sale')} ${s.no}`} back="sales"
      sub={<>{fmtDate(s.date)} · <a href={`#/party/${s.buyer_id}`}>{nm(s, 'buyer_name')}</a>{s.vehicle ? ` · ${s.vehicle}` : ''}{cancelled && <span className="tag bad">{t('Cancelled')}</span>}</>}
      actions={<>
        <Btn onClick={() => print(<ParchiPrint s={s} settings={lk.settings} />)} keys="Ctrl P">{t('Print')} {t('Buyer Purchase Statement')}</Btn>
        {!cancelled && <Btn onClick={() => go(`sale/${id}/edit`)} disabled={billed} title={billed ? `Cancel the ${t('Farmer Sale Statement')} first` : ''}>{t('Edit')}</Btn>}
        {!cancelled && <Btn kind="danger" onClick={doCancel} disabled={billed}>{t('Cancel')}</Btn>}
      </>}>
      {billed && !cancelled && <p className="note">Some lots are on a {t('Farmer Sale Statement')}, so this sale can’t be edited. Cancel that statement first if a correction is needed.</p>}
      <table className="grid">
        <thead><tr><th>#</th><th>{t('Farmer')}</th><th>{t('Commodity')}</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Gross Weight')}</th><th className="r">{t('Tare Weight')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Auction Rate')}</th><th className="r">{t('Gross Sale Amount')}</th><th>{t('Farmer Sale Statement')}</th></tr></thead>
        <tbody>
          {s.lines.map((l: any) => (
            <tr key={l.id}>
              <td>{l.line_no}</td>
              <td><a href={`#/party/${l.farmer_id}`}>{nm(l, 'farmer_name')}</a>{l.broker_name && <small className="block muted">via {l.broker_name}</small>}</td>
              <td>{nm(l, 'crop_name')}</td>
              <td className="r num">{f.num(l.bags)}</td>
              <td className="r num">{f.num(l.gross_kg, 3)}</td>
              <td className="r num">{f.num(l.tare_kg, 3)}</td>
              <td className="r num">{f.num(l.net_kg, 3)}<small className="block muted">{f.maund(l.net_kg)}</small></td>
              <td className="r num">{f.num(l.rate, 2)}</td>
              <td className="r num">{f.rs(l.gross_amount)}<DedChips l={l} /></td>
              <td>{l.bill_no ? <a href={`#/bill/${l.bill_id}`}>{l.bill_no}</a> : cancelled ? '' : <a href={`#/bill/new?farmer=${l.farmer_id}`} className="tag">{t('Pending')}</a>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={8}>{t('Gross Purchase Amount')}</td><td className="r num">{f.rs(s.gross)}</td><td /></tr>
          {dedRows(s, 'buyer').map((d) => <tr key={d.name}><td colSpan={8}>− {d.name}{d.kg ? ` (${f.num(d.kg, 3)} kg)` : ''}</td><td className="r num">{f.rs(d.amount)}</td><td /></tr>)}
          {chargeRows(s).map((c) => <tr key={c.name}><td colSpan={8}>+ {c.name} <span className="chips">{c.sources.map((x: any) => <SourceChip key={x.label} src={x}>{fmtRate(x.method, x.value)}</SourceChip>)}</span></td><td className="r num">{f.rs(c.amount)}</td><td /></tr>)}
          <tr className="total"><td colSpan={8}>{t('Net Buyer Payable')}</td><td className="r num">{f.rs(s.total)}</td><td /></tr>
          {!!s.ded_diff && <tr><td colSpan={8} className="muted">Farmers are credited Rs {f.rs(s.farmer_total)} after their own deductions; the Rs {f.rs(s.ded_diff)} difference is booked to “Deduction difference”.</td><td /><td /></tr>}
        </tfoot>
      </table>
      {!cancelled && farmers.some((l) => !l.bill_no) && (
        <div className="next-step">
          <span>Next: make the {t('Farmer Sale Statement')}{farmers.length > 1 ? 's' : ''} when the {t('Farmer').toLowerCase()} asks.</span>
          {farmers.filter((l) => !l.bill_no).map((l) => <Btn key={l.farmer_id} onClick={() => go(`bill/new?farmer=${l.farmer_id}`)}>{t('Make statement')}: {nm(l, 'farmer_name')}</Btn>)}
        </div>
      )}
      {s.voucher && <Posting v={s.voucher} />}
      {s.note && <p className="muted">{t('Note')}: {s.note}</p>}
    </Page>
  );
}

function DedChips({ l }: { l: any }) {
  const f = useFmt();
  const ds = [...(l.calc?.farmerDeductions || []).map((d: any) => ({ ...d, side: 'farmer' })), ...(l.calc?.buyerDeductions || []).map((d: any) => ({ ...d, side: 'buyer' }))].filter((d) => d.kg || d.amount);
  if (!ds.length) return null;
  return <small className="block muted">{ds.map((d) => `${d.side === 'farmer' ? 'F' : 'B'}: −${d.name.replace(/ \(.*\)/, '')} ${d.kg ? f.num(d.kg, 3) + ' kg' : 'Rs ' + f.rs(d.amount)}`).join(' · ')}</small>;
}

/** Totals of one side's deductions over all lots of a sale */
function dedRows(s: any, side: 'farmer' | 'buyer') {
  const m = new Map<string, { name: string; kg: number; amount: number }>();
  for (const l of s.lines) for (const d of l.calc?.[side === 'farmer' ? 'farmerDeductions' : 'buyerDeductions'] || []) {
    if (!d.kg && !d.amount) continue;
    const x = m.get(d.name) || { name: d.name, kg: 0, amount: 0 };
    x.kg += d.kg; x.amount += d.amount; m.set(d.name, x);
  }
  return [...m.values()];
}

function chargeRows(s: any) {
  const m = new Map<string, any>();
  for (const l of s.lines) for (const c of l.calc.buyerCharges || []) {
    if (!c.amount) continue;
    const x = m.get(c.name) || { name: c.name, amount: 0, sources: [] as any[] };
    x.amount += c.amount;
    if (!x.sources.find((y: any) => y.label === c.source.label && y.value === c.value)) x.sources.push({ ...c.source, method: c.method, value: c.value });
    m.set(c.name, x);
  }
  for (const c of s.charges || []) if (c.amount) { const x = m.get(c.name) || { name: c.name, amount: 0, sources: [] }; x.amount += c.amount; x.sources.push({ ...c.source, method: c.method, value: c.value }); m.set(c.name, x); }
  return [...m.values()];
}

// ================================================================ list
export function SalesList() {
  const { go } = useApp();
  const f = useFmt();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [rows] = useLoad<any[]>('sales.list', { from: from || undefined, to: to || undefined, q: q || undefined });
  const live = (rows || []).filter((r) => r.status === 'posted');
  return (
    <Page title={t('Sales')} actions={<Btn kind="primary" onClick={() => go('sale/new')} keys="F2">{t('New sale')}</Btn>}>
      <div className="filters">
        <TextIn placeholder={`${t('Sale')} no. or ${t('Buyer').toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        <label>{t('From')} <DateIn value={from} onChange={setFrom} /></label>
        <label>{t('To')} <DateIn value={to} onChange={setTo} /></label>
      </div>
      {!rows?.length ? <Empty title="No sales yet" action={<Btn kind="primary" onClick={() => go('sale/new')}>{t('New sale')}</Btn>}>A sale records one {t('Buyer').toLowerCase()}’s purchase of lots from one or more {t('Farmer').toLowerCase()}s.</Empty> : (
        <table className="grid click">
          <thead><tr><th>No.</th><th>{t('Date')}</th><th>{t('Buyer')}</th><th className="r">{t('Lot')}s</th><th className="r">{t('Bag Count')}</th><th className="r">{t('Net Weight')}</th><th className="r">{t('Gross Purchase Amount')}</th><th className="r">{t('Net Buyer Payable')}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={() => go(`sale/${r.id}`)} className={r.status !== 'posted' ? 'cancelled' : ''}>
                <td><a href={`#/sale/${r.id}`}>{r.no}</a></td><td>{fmtDate(r.date)}</td><td>{r.buyer_name}</td>
                <td className="r">{r.lines}</td><td className="r num">{f.num(r.bags)}</td><td className="r num">{f.num(r.net_kg, 3)}</td>
                <td className="r num">{f.rs(r.gross)}</td><td className="r num">{f.rs(r.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="total"><td colSpan={4}>{live.length} {t('Sale').toLowerCase()}(s)</td><td className="r num">{f.num(live.reduce((t2, r) => t2 + r.bags, 0))}</td><td className="r num">{f.num(live.reduce((t2, r) => t2 + r.net_kg, 0), 3)}</td><td className="r num">{f.rs(live.reduce((t2, r) => t2 + r.gross, 0))}</td><td className="r num">{f.rs(live.reduce((t2, r) => t2 + r.total, 0))}</td></tr></tfoot>
        </table>
      )}
    </Page>
  );
}

