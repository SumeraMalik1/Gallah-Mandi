import React, { useState } from 'react';
import { useApp, useLoad, useFmt, Page, Btn, Field, TextIn, NumIn, Sel, Modal, Bal, Empty, Seg, DateIn, kindLabel, Toggle } from '../kit';
import { t, nm } from '../i18n';
import { fmtDate } from '../../core/units';
import { usePrint, KhataPrint } from '../print';
import { RuleForm, ruleSummary } from './settings';

const KINDS = ['farmer', 'buyer', 'broker', 'labour', 'transporter', 'employee', 'supplier', 'other'];

export function PartiesList({ kind }: { kind?: string }) {
  const { go } = useApp();
  const f = useFmt();
  const k = kind && KINDS.includes(kind) ? kind : '';
  const [q, setQ] = useState('');
  const [nonZero, setNonZero] = useState(false);
  const [data, reload] = useLoad<any>('reports.partyBalances', { kind: k || undefined });
  const [edit, setEdit] = useState<any>(null);
  const rows = (data?.rows || []).filter((r: any) => (!nonZero || r.bal) && (!q || (r.name + ' ' + (r.name_ur || '') + ' ' + r.code + ' ' + (r.phone || '') + ' ' + (r.city || '')).toLowerCase().includes(q.toLowerCase())));
  return (
    <Page title={t('Party Ledger')} actions={<Btn kind="primary" onClick={() => setEdit({ kind: k || 'farmer' })}>+ {t('New party')}</Btn>}>
      <div className="kind-tabs">
        <Seg value={k as any} onChange={(v) => go('parties' + (v ? '/' + v : ''))} options={[{ value: '', label: t('All') }, ...KINDS.map((x) => ({ value: x, label: kindLabel(x) }))]} />
      </div>
      <div className="filters">
        <TextIn placeholder={t('Search') + ': name, code, phone, city'} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={nonZero} onChange={(e) => setNonZero(e.target.checked)} /> Only with a balance</label>
      </div>
      {data && (
        <div className="totals-line">
          <span>{t('Receivable')} (they owe you): <b className="lena num">{f.rs(data.lena)}</b></span>
          <span>{t('Payable')} (you owe them): <b className="dena num">{f.rs(data.dena)}</b></span>
        </div>
      )}
      {!rows.length ? <Empty title={q ? 'No match' : 'No parties yet'} action={<Btn onClick={() => setEdit({ kind: k || 'farmer', name: q })}>+ {t('New party')}</Btn>}>Parties can also be added by typing a new name on the sale or money screens.</Empty> : (
        <table className="grid click">
          <thead><tr><th>Code</th><th>{t('Name')}</th>{!k && <th>{t('Kind')}</th>}<th>{t('City')}</th><th>{t('Phone')}</th><th>Last entry</th><th className="r">{t('Balance')}</th></tr></thead>
          <tbody>{rows.map((r: any) => (
            <tr key={r.id} onClick={() => go(`party/${r.id}`)}>
              <td className="code">{r.code}</td><td><a href={`#/party/${r.id}`}>{nm(r)}</a></td>{!k && <td>{kindLabel(r.kind)}</td>}
              <td>{r.city}</td><td>{r.phone}</td><td>{r.last_date ? fmtDate(r.last_date) : ''}</td><td className="r"><Bal p={r.bal} short /></td>
            </tr>))}
          </tbody>
        </table>
      )}
      {edit && <PartyForm p={edit} onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); reload(); if (!edit.id) go(`party/${id}`); }} />}
    </Page>
  );
}

export function PartyForm({ p, onClose, onSaved }: { p: any; onClose(): void; onSaved(id: number): void }) {
  const { lk, run, reload } = useApp();
  const [x, setX] = useState<any>({ ...p, groupId: p.group_id ?? p.groupId, creditLimit: p.credit_limit ? p.credit_limit / 100 : p.creditLimit });
  const up = (o: any) => setX((y: any) => ({ ...y, ...o }));
  const save = async () => {
    const id = await run<number>('parties.save', x);
    if (id) { await reload(); onSaved(id); }
  };
  return (
    <Modal title={x.id ? `${t('Edit')}: ${x.name}` : t('New party')} onClose={onClose} wide
      actions={<><Btn kind="ghost" onClick={onClose}>{t('Cancel')}</Btn><Btn kind="primary" onClick={save}>{t('Save')}</Btn></>}>
      <div className="form-grid">
        <Field label="Kind"><Sel value={x.kind} onChange={(v) => up({ kind: v })} options={KINDS.map((k) => ({ value: k, label: kindLabel(k) }))} /></Field>
        <Field label="Name"><TextIn autoFocus value={x.name || ''} onChange={(e) => up({ name: e.target.value })} /></Field>
        <Field label="Name in Urdu"><TextIn dir="rtl" value={x.name_ur || ''} onChange={(e) => up({ name_ur: e.target.value })} /></Field>
        <Field label="Phone"><TextIn inputMode="tel" value={x.phone || ''} onChange={(e) => up({ phone: e.target.value })} /></Field>
        <Field label="City / village"><TextIn value={x.city || ''} onChange={(e) => up({ city: e.target.value })} /></Field>
        <Field label="CNIC"><TextIn value={x.cnic || ''} onChange={(e) => up({ cnic: e.target.value })} /></Field>
        <Field label="Group" help="Groups share special rates, e.g. “Big farmers” or “Flour mills”. Make groups in Settings → Groups.">
          <Sel value={x.groupId || ''} onChange={(v) => up({ groupId: v ? Number(v) : null })} placeholder="No group" options={lk.groups.map((g: any) => ({ value: g.id, label: g.name }))} />
        </Field>
        {x.kind === 'buyer' && <Field label="Credit limit (Rs)" help="You’ll be asked to confirm a sale that takes him above this. 0 = no limit."><NumIn value={x.creditLimit} onChange={(v) => up({ creditLimit: v })} /></Field>}
        {!x.id && (
          <Field label={`${t('Opening Balance')} (Rs)`} help="Old balance from your previous books. Choose whether he owes you or you owe him.">
            <div className="row">
              <NumIn value={x.ob} onChange={(v) => up({ ob: v, openingBalance: (x.obSide === 'dena' ? -1 : 1) * Number(v || 0) })} placeholder="0" />
              <Seg value={x.obSide || 'lena'} onChange={(s) => up({ obSide: s, openingBalance: (s === 'dena' ? -1 : 1) * Number(x.ob || 0) })} options={[{ value: 'lena', label: `He owes (${t('Receivable').toLowerCase()})` }, { value: 'dena', label: `We owe (${t('Payable').toLowerCase()})` }]} />
            </div>
          </Field>
        )}
        <Field label="Address" wide><TextIn value={x.address || ''} onChange={(e) => up({ address: e.target.value })} /></Field>
        <Field label="Note" wide><TextIn value={x.note || ''} onChange={(e) => up({ note: e.target.value })} /></Field>
        {x.id && <Field label="Active"><Toggle on={x.active !== 0 && x.active !== false} onChange={(v) => up({ active: v })} label={x.active === 0 || x.active === false ? 'Hidden from pickers' : 'In use'} /></Field>}
      </div>
    </Modal>
  );
}

export function PartyKhata({ id }: { id: number }) {
  const { go, lk } = useApp();
  const f = useFmt();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [led, reloadLed] = useLoad<any>('reports.ledger', { partyId: id, from: from || undefined, to: to || undefined, showCancelled });
  const [rules, reloadRules] = useLoad<any[]>('rules.list', {});
  const [edit, setEdit] = useState<any>(null);
  const [rule, setRule] = useState<any>(null);
  const print = usePrint();
  const p = led?.party;
  if (!led || !p) return null;
  const mine = (rules || []).filter((r) => r.party_id === id || (p.group_id && r.group_id === p.group_id));
  const kind = p.kind;
  return (
    <Page title={nm(p)} back={`parties/${kind}`}
      sub={<>{p.code} · {kindLabel(kind)}{p.city ? ` · ${p.city}` : ''}{p.phone ? <> · <a href={`tel:${p.phone}`}>{p.phone}</a></> : ''}{p.group_id ? ` · ${t('Group')}: ${lk.groups.find((g: any) => g.id === p.group_id)?.name}` : ''}</>}
      actions={<>
        <Btn onClick={() => setEdit(p)}>{t('Edit')}</Btn>
        <Btn onClick={() => print(<KhataPrint led={led} settings={lk.settings} from={from} to={to} />)}>{t('Print')}</Btn>
      </>}>
      <div className="khata-head">
        <div className="khata-bal"><span>{t('Balance')}</span><Bal p={led.closing} /></div>
        <div className="khata-actions">
          {kind === 'buyer' && <Btn kind="primary" onClick={() => go(`money/receipt?party=${id}`)}>{t('Receive money')}</Btn>}
          {kind === 'farmer' && <Btn kind="primary" onClick={() => go(`bill/new?farmer=${id}`)}>{t('Make statement')}</Btn>}
          {kind !== 'buyer' && <Btn onClick={() => go(`money/payment?party=${id}`)}>{t('Pay money')}</Btn>}
          {kind !== 'buyer' && <Btn onClick={() => go(`money/receipt?party=${id}`)}>{t('Receive money')}</Btn>}
          {kind === 'buyer' && <Btn onClick={() => go(`money/payment?party=${id}`)}>{t('Pay money')}</Btn>}
        </div>
      </div>

      <div className="filters">
        <label>{t('From')} <DateIn value={from} onChange={setFrom} /></label>
        <label>{t('To')} <DateIn value={to} onChange={setTo} /></label>
        <label className="check"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Show cancelled entries</label>
      </div>
      {!led.rows.length && !led.opening ? <Empty title="No entries yet">Sales, bills and payments for this party will appear here.</Empty> : (
        <table className="grid khata click">
          <thead><tr><th>{t('Date')}</th><th>No.</th><th>Details</th><th className="r">{t('Debit')} <small>(banam)</small></th><th className="r">{t('Credit')} <small>(jama)</small></th><th className="r">{t('Balance')}</th></tr></thead>
          <tbody>
            {from && <tr className="opening"><td>{fmtDate(from)}</td><td /><td>{t('Opening')}</td><td /><td /><td className="r"><Bal p={led.opening} short /></td></tr>}
            {led.rows.map((r: any) => (
              <tr key={r.id} className={r.status !== 'posted' ? 'cancelled' : ''} onClick={() => go(r.doc_kind === 'sale' ? `sale/${r.doc_id}` : r.doc_kind === 'fbill' ? `bill/${r.doc_id}` : `voucher/${r.voucher_id}`)}>
                <td>{fmtDate(r.date)}</td><td>{r.no}</td><td>{r.memo || r.narration}</td>
                <td className="r num">{r.dr ? f.rs(r.dr) : ''}</td><td className="r num">{r.cr ? f.rs(r.cr) : ''}</td><td className="r"><Bal p={r.balance} short /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="total"><td colSpan={3}>Total</td><td className="r num">{f.rs(led.totalDr)}</td><td className="r num">{f.rs(led.totalCr)}</td><td className="r"><Bal p={led.closing} short /></td></tr></tfoot>
        </table>
      )}
      {(kind === 'farmer' || kind === 'buyer') && (
        <div className="panel special-rates">
          <header><h2>Special rates</h2><Btn onClick={() => setRule({ scope: 'party', party_id: id, enabled: 1 })}>+ {t('Add rule')}</Btn></header>
          <p className="muted small">Rates here beat crop and shop rates for {nm(p)}. Group rates apply to everyone in the group.</p>
          {!mine.length ? <p className="muted">None — shop, crop and group rates apply.</p> : (
            <ul className="rules">{mine.map((r) => <li key={r.id}><button type="button" onClick={() => setRule(r)}>{ruleSummary(r, lk)}</button></li>)}</ul>
          )}
        </div>
      )}
      {edit && <PartyForm p={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reloadLed(); }} />}
      {rule && <RuleForm r={rule} onClose={() => setRule(null)} onSaved={() => { setRule(null); reloadRules(); }} side={kind === 'buyer' ? 'buyer' : 'farmer'} />}
    </Page>
  );
}

