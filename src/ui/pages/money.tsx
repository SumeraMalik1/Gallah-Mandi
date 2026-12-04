import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useLoad, useFmt, Page, Btn, Field, PartyPicker, NumIn, TextIn, DateIn, AccountSel, isCashBank, Bal, Seg, Empty, useHotkeys, Sel } from '../kit';
import { t, nm } from '../i18n';
import { fmtDate, today } from '../../core/units';

type Kind = 'receipt' | 'payment' | 'expense' | 'transfer' | 'journal';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'receipt', label: 'Receipt' }, { value: 'payment', label: 'Payment' }, { value: 'expense', label: 'Expense' },
  { value: 'transfer', label: 'Transfer' }, { value: 'journal', label: 'Journal Voucher' },
];

export function MoneyEntry({ kind, partyId: p0 }: { kind: Kind; partyId?: number }) {
  const { lk, run, go, toast, help } = useApp();
  const f = useFmt();
  const cash = lk.accounts.find((a: any) => a.role === 'cash')?.id;
  const [date, setDate] = useState(today());
  const [who, setWho] = useState<'party' | 'account'>('party');
  const [partyId, setParty] = useState<number | null>(p0 || null);
  const [other, setOther] = useState<number | null>(null);
  const [acc, setAcc] = useState<number>(cash);
  const [amount, setAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [narr, setNarr] = useState('');
  const [advance, setAdvance] = useState(false);
  const [jl, setJl] = useState<{ k: number; kind: 'party' | 'account'; partyId?: number | null; accountId?: number | null; dr: string; cr: string; memo: string }[]>(
    [{ k: 1, kind: 'account', dr: '', cr: '', memo: '' }, { k: 2, kind: 'account', dr: '', cr: '', memo: '' }]);
  const [bal, setBal] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!partyId || who !== 'party') { setBal(null); return; }
    run<any>('reports.ledger', { partyId }, { quiet: true }).then((l) => setBal(l ? l.closing : null));
  }, [partyId, who]);

  const jDr = jl.reduce((t2, l) => t2 + Math.round((Number(l.dr) || 0) * 100), 0);
  const jCr = jl.reduce((t2, l) => t2 + Math.round((Number(l.cr) || 0) * 100), 0);

  const args = useMemo(() => kind === 'journal'
    ? { kind, date, narration: narr, lines: jl.map((l) => ({ partyId: l.kind === 'party' ? l.partyId : undefined, accountId: l.kind === 'account' ? l.accountId : undefined, dr: Number(l.dr) || 0, cr: Number(l.cr) || 0, memo: l.memo })) }
    : { kind, date, narration: narr, amount: Number(amount) || 0, discount: Number(discount) || 0, advance: (kind === 'receipt' || kind === 'payment') && advance,
      partyId: (kind === 'receipt' || kind === 'payment') && who === 'party' ? partyId : undefined,
      otherAccountId: kind === 'expense' || kind === 'transfer' || who === 'account' ? other : undefined,
      accountId: acc },
  [kind, date, narr, jl, amount, discount, who, partyId, other, acc, advance]);

  const save = async (again = false) => {
    if (saving) return;
    setSaving(true);
    const r = await run<{ id: number; no: string }>('money.save', args);
    setSaving(false);
    if (!r) return;
    toast(`${r.no} saved`);
    if (again) { setAdvance(false); setAmount(''); setDiscount(''); setNarr(''); setParty(null); setOther(null); setJl([{ k: 1, kind: 'account', dr: '', cr: '', memo: '' }, { k: 2, kind: 'account', dr: '', cr: '', memo: '' }]); }
    else go(`voucher/${r.id}`);
  };
  useHotkeys({ 'Ctrl+S': () => save(), F10: () => save(), 'Ctrl+Enter': () => save(true) }, [args, saving]);

  const amt = Math.round((Number(amount) || 0) * 100) + Math.round((Number(discount) || 0) * 100);
  const after = bal === null ? null : kind === 'receipt' ? bal - amt : bal + amt;
  const expenseFilter = (a: any) => a.type === 'expense';
  const nonCash = (a: any) => !isCashBank(lk)(a);

  return (
    <Page title={t('Money')} actions={<Btn onClick={() => go('money')}>All vouchers</Btn>}>
      <div className="kind-tabs"><Seg value={kind} onChange={(k) => go(`money/${k}`)} options={KINDS.map((k) => ({ value: k.value, label: t(k.label) }))} /></div>
      {help && <p className="lead">{{
        receipt: 'Money that came into the shop: a buyer paying for his purchases, a farmer returning an advance, the owner adding cash.',
        payment: 'Money that went out to someone: paying a farmer, an advance, paying a broker or the labour team.',
        expense: 'Shop running costs: rent, electricity, tea, salaries. These reduce profit.',
        transfer: 'Moving money between your own cash and bank accounts. Nobody’s khata changes.',
        journal: 'For accountants: any entry with debits and credits, e.g. opening balances, corrections, adjustments. Debits must equal credits.',
      }[kind]}</p>}

      {kind !== 'journal' && (
        <div className="form-grid">
          {(kind === 'receipt' || kind === 'payment') && (
            <Field label={kind === 'receipt' ? 'Received from' : 'Paid to'} help={who === 'party' ? <button type="button" className="link" onClick={() => setWho('account')}>Not a party? Use an account (capital, loan …)</button> : <button type="button" className="link" onClick={() => setWho('party')}>Use a party instead</button>}>
              {who === 'party' ? <PartyPicker value={partyId} onChange={setParty} autoFocus={!p0} kinds={kind === 'receipt' ? ['buyer', 'farmer', 'broker', 'labour', 'supplier', 'other'] : ['farmer', 'broker', 'labour', 'supplier', 'buyer', 'other']} allowNew={false} />
                : <AccountSel value={other} onChange={setOther} filter={nonCash} />}
            </Field>
          )}
          {kind === 'expense' && <Field label="Expense head" help={<a href="#/settings/accounts">Add a new head</a>}><AccountSel value={other} onChange={setOther} filter={expenseFilter} /></Field>}
          {kind === 'transfer' && <Field label="From"><AccountSel value={other} onChange={setOther} filter={isCashBank(lk)} /></Field>}
          <Field label="Amount"><NumIn value={amount} onChange={setAmount} placeholder="0" autoFocus={!!p0} /></Field>
          {(kind === 'receipt' || kind === 'payment') && who === 'party' && (
            <Field label={t('Advance')} help={kind === 'payment' ? `Money given before the sale. Listed in the ${t('Advance Register')} and shown as ${t('Advance Adjustment')} on his statement.` : `An advance returned, or an advance received from a ${t('Buyer').toLowerCase()}.`}>
              <label className="check"><input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} /> This is an {t('Advance').toLowerCase()}</label>
            </Field>
          )}
          {(kind === 'receipt' || kind === 'payment') && who === 'party' && <Field label="Discount" help={kind === 'receipt' ? 'Amount you let go (rounding off, chukta). Booked as discount allowed.' : 'Amount they let go. Booked as other income.'}><NumIn value={discount} onChange={setDiscount} placeholder="0" /></Field>}
          <Field label={kind === 'transfer' ? 'To' : kind === 'receipt' ? 'Into' : 'Paid from'}><AccountSel value={acc} onChange={setAcc} filter={isCashBank(lk)} /></Field>
          <Field label="Date"><DateIn value={date} onChange={setDate} /></Field>
          <Field label="Narration" wide><TextIn value={narr} onChange={(e) => setNarr(e.target.value)} placeholder={kind === 'receipt' ? 'e.g. cheque no., online transfer' : ''} /></Field>
          {bal !== null && (
            <div className="bal-preview wide">
              <span>{t('Khata')} now: <Bal p={bal} /></span>
              {amt > 0 && <span>after: <Bal p={after!} /></span>}
              <a href={`#/party/${partyId}`}>Open khata</a>
            </div>
          )}
        </div>
      )}

      {kind === 'journal' && (
        <>
          <div className="form-grid">
            <Field label="Date"><DateIn value={date} onChange={setDate} /></Field>
            <Field label="Narration" wide><TextIn value={narr} onChange={(e) => setNarr(e.target.value)} /></Field>
          </div>
          <table className="grid jv">
            <thead><tr><th>{t('Account')}</th><th className="r">{t('Debit')} (Dr)</th><th className="r">{t('Credit')} (Cr)</th><th>Memo</th><th /></tr></thead>
            <tbody>
              {jl.map((l) => {
                const set = (p: any) => setJl(jl.map((x) => (x.k === l.k ? { ...x, ...p } : x)));
                return (
                  <tr key={l.k}>
                    <td className="jv-acc">
                      <Sel value={l.kind} onChange={(v) => set({ kind: v })} options={[{ value: 'account', label: 'Account' }, { value: 'party', label: 'Party' }]} />
                      {l.kind === 'party' ? <PartyPicker value={l.partyId} onChange={(v) => set({ partyId: v })} allowNew={false} /> : <AccountSel value={l.accountId} onChange={(v) => set({ accountId: v })} />}
                    </td>
                    <td><NumIn value={l.dr} onChange={(v) => set({ dr: v, cr: v ? '' : l.cr })} /></td>
                    <td><NumIn value={l.cr} onChange={(v) => set({ cr: v, dr: v ? '' : l.dr })} /></td>
                    <td><TextIn value={l.memo} onChange={(e) => set({ memo: e.target.value })} /></td>
                    <td><button type="button" className="icon" disabled={jl.length <= 2} onClick={() => setJl(jl.filter((x) => x.k !== l.k))} aria-label="Remove">×</button></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr><td><Btn onClick={() => setJl([...jl, { k: Date.now(), kind: 'account', dr: '', cr: '', memo: '' }])}>+ {t('Add line')}</Btn></td>
                <td className="r num">{f.rs(jDr)}</td><td className="r num">{f.rs(jCr)}</td>
                <td colSpan={2}>{jDr === jCr ? (jDr ? <span className="ok">Balanced</span> : '') : <span className="bad">Difference Rs {f.rs(Math.abs(jDr - jCr))}: debits must equal credits</span>}</td></tr>
            </tfoot>
          </table>
        </>
      )}

      <div className="savebar">
        <Btn onClick={() => save(true)} disabled={saving} keys="Ctrl ↵">Save & another</Btn>
        <Btn kind="primary" onClick={() => save()} disabled={saving || (kind === 'journal' && (jDr !== jCr || !jDr))} keys="F10">{t('Save')}</Btn>
      </div>
    </Page>
  );
}

/** The ledger entry behind any document, shown as Dr/Cr with a one-line explanation */
export function Posting({ v, open }: { v: any; open?: boolean }) {
  const f = useFmt();
  const dr = v.lines.reduce((t2: number, l: any) => t2 + l.dr, 0);
  return (
    <details className="posting" open={open}>
      <summary>Ledger entry {v.no} <small>— how this is recorded: {t('Debit')} and {t('Credit')}</small></summary>
      <table className="grid compact">
        <thead><tr><th>{t('Account')}</th><th>Memo</th><th className="r">{t('Debit')}</th><th className="r">{t('Credit')}</th></tr></thead>
        <tbody>
          {v.lines.map((l: any) => (
            <tr key={l.id}><td><span className="code">{l.code}</span> {nm(l)}</td><td className="muted">{l.memo}</td><td className="r num">{l.dr ? f.rs(l.dr) : ''}</td><td className="r num">{l.cr ? f.rs(l.cr) : ''}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="total"><td colSpan={2}>Debits equal credits</td><td className="r num">{f.rs(dr)}</td><td className="r num">{f.rs(dr)}</td></tr></tfoot>
      </table>
      {v.status === 'cancelled' && <p className="muted small">This entry was cancelled; a reversing entry with the same amounts on the opposite sides was posted on the same date.</p>}
    </details>
  );
}

const KIND_NAME: Record<string, string> = { receipt: 'Receipt Voucher', payment: 'Payment Voucher', expense: 'Expense', transfer: 'Transfer', journal: 'Journal Voucher', opening: 'Opening Balance', sale: 'Sale', fbill: 'Farmer Sale Statement', reversal: 'Reversal' };

export function VoucherView({ id }: { id: number }) {
  const { run, ask, toast, go } = useApp();
  const f = useFmt();
  const [v, reload] = useLoad<any>('vouchers.get', { id });
  if (!v) return null;
  if (v.doc_kind === 'sale' && v.kind === 'sale') { go(`sale/${v.doc_id}`); return null; }
  if (v.doc_kind === 'fbill' && v.kind === 'fbill') { go(`bill/${v.doc_id}`); return null; }
  const cancel = async () => {
    const reason = await ask({ title: `Cancel ${v.no}?`, body: <p>A reversing entry is posted on {fmtDate(v.date)}. Both stay in the records.</p>, ok: 'Cancel voucher', danger: true, input: '' });
    if (reason === null) return;
    if (await run('vouchers.cancel', { id, reason })) { toast(`${v.no} cancelled`); reload(); }
  };
  return (
    <Page title={`${t(KIND_NAME[v.kind] || v.kind)} ${v.no}`} back="money"
      sub={<>{fmtDate(v.date)} · Rs {f.rs(v.amount)}{v.status === 'cancelled' && <span className="tag bad">{t('Cancelled')}</span>}{v.status === 'reversal' && <span className="tag">reverses <a href={`#/voucher/${v.reversal_of}`}>an entry</a></span>}</>}
      actions={v.status === 'posted' && v.kind !== 'reversal' ? <Btn kind="danger" onClick={cancel}>{t('Cancel')}</Btn> : undefined}>
      <p className="lead">{v.narration}</p>
      <Posting v={v} open />
    </Page>
  );
}

export function VouchersList() {
  const { go } = useApp();
  const f = useFmt();
  const [kind, setKind] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows] = useLoad<any[]>('vouchers.list', { kind: kind || undefined, from: from || undefined, to: to || undefined });
  return (
    <Page title={t('Money')}>
      <div className="jobs small">
        {KINDS.map((k) => <button type="button" key={k.value} className="job" onClick={() => go(`money/${k.value}`)}><b>{t(k.label)}</b></button>)}
      </div>
      <div className="filters">
        <Sel value={kind} onChange={setKind} placeholder="All entries" options={Object.entries(KIND_NAME).filter(([k]) => k !== 'reversal').map(([value, label]) => ({ value, label: t(label) }))} />
        <label>{t('From')} <DateIn value={from} onChange={setFrom} /></label>
        <label>{t('To')} <DateIn value={to} onChange={setTo} /></label>
      </div>
      {!rows?.length ? <Empty title="No entries">Money in and out will be listed here.</Empty> : (
        <table className="grid click">
          <thead><tr><th>No.</th><th>{t('Date')}</th><th>Type</th><th>{t('Who')}</th><th>{t('Narration')}</th><th className="r">{t('Amount')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className={r.status !== 'posted' ? 'cancelled' : ''} onClick={() => go(r.doc_kind === 'sale' ? `sale/${r.doc_id}` : r.doc_kind === 'fbill' ? `bill/${r.doc_id}` : `voucher/${r.id}`)}>
              <td>{r.no}</td><td>{fmtDate(r.date)}</td><td>{t(KIND_NAME[r.kind] || r.kind)}</td><td>{r.party_name || ''}</td><td className="muted">{r.narration}</td><td className="r num">{f.rs(r.amount)}</td>
            </tr>))}
          </tbody>
        </table>
      )}
    </Page>
  );
}
