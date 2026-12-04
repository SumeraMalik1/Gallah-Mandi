import React, { useEffect, useState } from 'react';
import {
  useApp, useLoad, useFmt, Page, Btn, Field, TextIn, NumIn, Sel, Modal, Seg, Toggle, DateIn, PartyPicker, CropSel, AccountSel,
  SourceChip, METHOD_LABEL, fmtRate, Empty, Lookups,
} from '../kit';
import { t, tm, nm } from '../i18n';
import { DED_METHOD_LABEL, WEIGHT_METHODS, AMOUNT_METHODS } from '../../core/deductions';
import { TERMS, SECTIONS, termLabel, CHARGE_CATEGORIES } from '../../core/terms';
import { fmtDate, today } from '../../core/units';
import { getDeviceMode, setDeviceMode } from '../transport';

const TABS = [
  ['charges', 'Charges'], ['weights', 'Weight & deductions'], ['tester', 'Rule tester'], ['terms', 'Terminology'], ['crops', 'Crops'], ['groups', 'Groups'],
  ['accounts', 'Accounts'], ['shop', 'Shop'], ['data', 'Backup'], ['devices', 'Devices'], ['log', 'Activity'],
];

export function Settings({ tab }: { tab: string }) {
  const { go } = useApp();
  return (
    <Page title={t('Settings')}>
      <nav className="subtabs">{TABS.map(([k, l]) => <a key={k} href={`#/settings/${k}`} className={tab === k ? 'on' : ''}>{t(l)}</a>)}</nav>
      {tab === 'charges' && <ChargesTab />}
      {tab === 'tester' && <TesterTab />}
      {tab === 'weights' && <WeightsTab />}
      {tab === 'terms' && <TermsTab />}
      {tab === 'crops' && <CropsTab />}
      {tab === 'groups' && <GroupsTab />}
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'shop' && <ShopTab />}
      {tab === 'data' && <DataTab />}
      {tab === 'devices' && <DevicesTab />}
      {tab === 'log' && <LogTab />}
      {!TABS.find(([k]) => k === tab) && <Empty title="Not found" action={<Btn onClick={() => go('settings')}>Settings</Btn>} />}
    </Page>
  );
}

// ------------------------------------------------------------ rule helpers
export const SCOPES: { value: string; label: string; needs: string[] }[] = [
  { value: 'crop', label: 'Crop', needs: ['crop'] },
  { value: 'group', label: 'Group', needs: ['group'] },
  { value: 'group_crop', label: 'Group + crop', needs: ['group', 'crop'] },
  { value: 'party', label: 'Party', needs: ['party'] },
  { value: 'party_crop', label: 'Party + crop', needs: ['party', 'crop'] },
];
const LADDER = ['This line', 'This bill', 'Party + crop', 'Party', 'Group + crop', 'Group', 'Crop', 'Shop default'];

export function ruleSummary(r: any, lk: Lookups) {
  const ded = r.target.startsWith('ded:') ? lk.deductions.find((d: any) => d.id === Number(r.target.slice(4))) : null;
  const target = r.target.startsWith('charge:') ? nm(lk.charges.find((c: any) => c.id === Number(r.target.slice(7)))) : r.target === 'weight:tare' ? `${t('Tare Weight')} per ${t('Bag').toLowerCase()}` : nm(ded) || r.target;
  const who = [r.party_id && nm(lk.parties.find((p: any) => p.id === r.party_id)), r.group_id && lk.groups.find((g: any) => g.id === r.group_id)?.name, r.crop_id && nm(lk.crops.find((c: any) => c.id === r.crop_id))].filter(Boolean).join(' · ');
  const val = !r.enabled ? 'Off (exempt)' : r.slabs?.length ? `slabs ${r.slabs.map((s: any) => `${s.value}${r.method === 'pct' ? '%' : ''} ≤ ${s.upTo ?? '∞'}`).join(', ')}`
    : r.target === 'weight:tare' ? `${r.value} kg/bag` : ded ? `${r.value} ${DED_METHOD_LABEL[(r.method || ded.method) as keyof typeof DED_METHOD_LABEL]}` : fmtRate(r.method, r.value);
  const dates = r.valid_from || r.valid_to ? ` (${r.valid_from ? 'from ' + fmtDate(r.valid_from) : ''}${r.valid_to ? ' to ' + fmtDate(r.valid_to) : ''})` : '';
  return `${target} — ${who}: ${val}${dates}`;
}

export function RuleForm({ r, onClose, onSaved, side, fixedTarget }: { r: any; onClose(): void; onSaved(): void; side?: 'farmer' | 'buyer'; fixedTarget?: string }) {
  const { lk, run, ask } = useApp();
  const [x, setX] = useState<any>({ enabled: 1, ...r, target: r.target || fixedTarget || '',
    min_amt: r.min_amt != null ? r.min_amt / 100 : '', max_amt: r.max_amt != null ? r.max_amt / 100 : '' });
  const up = (o: any) => setX((y: any) => ({ ...y, ...o }));
  const isCharge = x.target?.startsWith('charge:');
  const ct = isCharge ? lk.charges.find((c: any) => c.id === Number(x.target.slice(7))) : null;
  const ded = x.target?.startsWith('ded:') ? lk.deductions.find((d: any) => d.id === Number(x.target.slice(4))) : null;
  const sc = SCOPES.find((s) => s.value === x.scope);
  const partyKinds = ct ? (ct.side === 'buyer' ? ['buyer'] : ['farmer']) : ded ? [...(ded.applies_farmer ? ['farmer'] : []), ...(ded.applies_buyer ? ['buyer'] : [])] : side ? [side] : ['farmer'];
  useEffect(() => { if (ct && !x.method) up({ method: ct.method }); if (ded && !x.method) up({ method: ded.method }); }, [x.target]);
  const save = async () => {
    const ok = await run('rules.save', { ...x, value: x.value === '' ? null : x.value, min_amt: x.min_amt !== undefined && x.min_amt !== '' && x.min_amt !== null ? Math.round(Number(x.min_amt) * 100) : null, max_amt: x.max_amt !== undefined && x.max_amt !== '' && x.max_amt !== null ? Math.round(Number(x.max_amt) * 100) : null });
    if (ok) onSaved();
  };
  const del = async () => {
    if (await ask({ title: 'Delete this rule?', body: <p>Bills already saved keep the rate they used. New entries will use the next level’s rate.</p>, ok: t('Delete'), danger: true }) === null) return;
    if (await run('rules.delete', { id: x.id })) onSaved();
  };
  return (
    <Modal title={x.id ? 'Edit rule' : 'New rule'} onClose={onClose} wide
      actions={<>{x.id && <Btn kind="danger" onClick={del}>{t('Delete')}</Btn>}<span className="grow" /><Btn kind="ghost" onClick={onClose}>{t('Cancel')}</Btn><Btn kind="primary" onClick={save}>{t('Save')}</Btn></>}>
      <div className="form-grid">
        {!fixedTarget && (
          <Field label="Applies to">
            <Sel value={x.target} onChange={(v) => up({ target: v, method: undefined })} placeholder="Choose…" options={[
              ...lk.charges.filter((c: any) => c.active && (!side || c.side === side)).map((c: any) => ({ value: `charge:${c.id}`, label: `${nm(c)} (${c.side === 'farmer' ? 'farmer' : 'buyer'})` })),
              ...lk.deductions.filter((d: any) => d.active).map((d: any) => ({ value: `ded:${d.id}`, label: `${nm(d)} (${d.kind === 'weight' ? 'weight' : 'amount'})` })),
              ...(!side || side === 'farmer' ? [{ value: 'weight:tare', label: `${t('Tare Weight')} per ${t('Bag').toLowerCase()}` }] : []),
            ]} />
          </Field>
        )}
        <Field label="Level" help="Which entries this rule is for. More specific levels win.">
          <Sel value={x.scope} onChange={(v) => up({ scope: v })} placeholder="Choose…" options={SCOPES.map((s) => ({ value: s.value, label: s.label }))} />
        </Field>
        {sc?.needs.includes('party') && <Field label="Party"><PartyPicker kinds={partyKinds} value={x.party_id} onChange={(v) => up({ party_id: v })} allowNew={false} /></Field>}
        {sc?.needs.includes('group') && <Field label="Group"><Sel value={x.group_id || ''} onChange={(v) => up({ group_id: Number(v) })} placeholder="Choose…" options={lk.groups.map((g: any) => ({ value: g.id, label: g.name }))} /></Field>}
        {sc?.needs.includes('crop') && <Field label="Crop"><CropSel value={x.crop_id} onChange={(v) => up({ crop_id: v })} /></Field>}
        <Field label="Charge it?" help="Off = this party / crop / group is exempt at this level.">
          <Seg value={x.enabled ? 'on' : 'off'} onChange={(v) => up({ enabled: v === 'on' ? 1 : 0 })} options={[{ value: 'on', label: 'Yes, at this rate' }, { value: 'off', label: 'No (exempt)' }]} />
        </Field>
        {!!x.enabled && (
          <>
            {isCharge && <Field label="Method"><Sel value={x.method || ct?.method} onChange={(v) => up({ method: v })} options={Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label }))} /></Field>}
            {ded && <Field label="Unit"><Sel value={x.method || ded.method} onChange={(v) => up({ method: v })} options={(ded.kind === 'weight' ? WEIGHT_METHODS : AMOUNT_METHODS).map((m) => ({ value: m, label: DED_METHOD_LABEL[m] }))} /></Field>}
            <Field label={x.target === 'weight:tare' ? 'kg per bag' : 'Value'} help={isCharge ? METHOD_LABEL[x.method || ct?.method] : ded ? DED_METHOD_LABEL[(x.method || ded.method) as keyof typeof DED_METHOD_LABEL] : undefined}><NumIn value={x.value} onChange={(v) => up({ value: v })} /></Field>
            {isCharge && <Field label="Minimum (Rs)" help="Leave empty to use the charge’s own"><NumIn value={x.min_amt} onChange={(v) => up({ min_amt: v })} /></Field>}
            {isCharge && <Field label="Maximum (Rs)"><NumIn value={x.max_amt} onChange={(v) => up({ max_amt: v })} /></Field>}
          </>
        )}
        <Field label="Valid from" help="Leave empty for always. A rate change from a date keeps old bills right."><DateIn value={x.valid_from || ''} onChange={(v) => up({ valid_from: v })} /></Field>
        <Field label="Valid to"><DateIn value={x.valid_to || ''} onChange={(v) => up({ valid_to: v })} /></Field>
        {isCharge && !!x.enabled && <Field label="Slabs (optional)" wide help={'Different value by size: e.g. 1% up to Rs 1,00,000, then 0.5%. The size is measured in the method’s unit (rupees for %, maunds for per-maund, bags for per-bag).'}>
          <SlabEditor slabs={x.slabs || []} onChange={(s) => up({ slabs: s })} unit={(x.method || ct?.method) === 'pct' ? 'Rs' : METHOD_LABEL[x.method || ct?.method]?.replace('Rs per ', '') || ''} />
        </Field>}
        <Field label="Note" wide><TextIn value={x.note || ''} onChange={(e) => up({ note: e.target.value })} placeholder="Why this rate, e.g. agreed with Haji sahib for this season" /></Field>
      </div>
    </Modal>
  );
}

function SlabEditor({ slabs, onChange, unit }: { slabs: { upTo: number | null; value: number }[]; onChange(s: any[]): void; unit: string }) {
  return (
    <div className="slabs">
      {slabs.map((s, i) => (
        <div key={i} className="row">
          <span>Up to</span>
          <NumIn value={s.upTo ?? ''} placeholder="no limit" onChange={(v) => onChange(slabs.map((y, j) => j === i ? { ...y, upTo: v === '' ? null : Number(v) } : y))} />
          <span className="muted">{unit}</span><span>→</span>
          <NumIn value={s.value} onChange={(v) => onChange(slabs.map((y, j) => j === i ? { ...y, value: Number(v) } : y))} />
          <button type="button" className="icon" onClick={() => onChange(slabs.filter((_, j) => j !== i))} aria-label="Remove slab">×</button>
        </div>
      ))}
      <Btn kind="ghost" onClick={() => onChange([...slabs, { upTo: null, value: 0 }])}>+ Add slab</Btn>
    </div>
  );
}

// ------------------------------------------------------------ charges
function ChargesTab() {
  const { lk, reload, help } = useApp();
  const [rules, reloadRules] = useLoad<any[]>('rules.list', {});
  const [sel, setSel] = useState<number | null>(lk.charges[0]?.id ?? null);
  const [editing, setEditing] = useState<any>(null);
  const [rule, setRule] = useState<any>(null);
  const ct = lk.charges.find((c: any) => c.id === sel);
  const ctRules = (rules || []).filter((r) => r.target === `charge:${sel}`);
  const count = (id: number) => (rules || []).filter((r) => r.target === `charge:${id}`).length;
  return (
    <div className="charges-tab">
      {help && (
        <div className="ladder" aria-label="How a rate is chosen">
          <b>How a rate is chosen</b>
          <ol>{LADDER.map((l) => <li key={l}>{l}</li>)}</ol>
          <p>The first level that has a rule wins. Most shops only need the shop default and a few crop or party rules. Use <a href="#/settings/tester">Rule tester</a> to check.</p>
        </div>
      )}
      <div className="split">
        <div className="split-list">
          {(['farmer', 'buyer'] as const).map((side) => (
            <div key={side}>
              <h3>{side === 'farmer' ? 'From the farmer' : 'From the buyer'}</h3>
              <ul className="pick-list">
                {lk.charges.filter((c: any) => c.side === side).map((c: any) => (
                  <li key={c.id}>
                    <button type="button" className={(sel === c.id ? 'on ' : '') + (c.enabled && c.active ? '' : 'off')} onClick={() => setSel(c.id)}>
                      <span>{nm(c)}</span>
                      <small>{c.active ? (c.enabled ? fmtRate(c.method, c.value) : 'Off by default') : 'hidden'}{count(c.id) ? ` · ${count(c.id)} rule${count(c.id) > 1 ? 's' : ''}` : ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <Btn onClick={() => setEditing({ side: 'farmer', method: 'pct', value: 0, enabled: 1, payee_kind: 'account', round_step: 100, round_mode: 'nearest', account_id: lk.accounts.find((a: any) => a.role === 'charges_income')?.id })}>+ New charge</Btn>
        </div>
        {ct && (
          <div className="split-main">
            <header className="row between">
              <div><h2>{nm(ct)}</h2><p className="muted">{ct.help}</p></div>
              <Btn onClick={() => setEditing({ ...ct, min_amt: ct.min_amt / 100, max_amt: ct.max_amt / 100 })}>{t('Edit')}</Btn>
            </header>
            <dl className="facts">
              <div><dt>Shop default</dt><dd>{ct.enabled ? fmtRate(ct.method, ct.value) : 'Off'}{ct.slabs?.length ? ' (slabs)' : ''}</dd></div>
              <div><dt>{t('Who pays')}</dt><dd>{ct.side === 'farmer' ? `${t('Farmer')} — deducted on his ${t('Farmer Sale Statement')}` : `${t('Buyer')} — added to his ${t('Buyer Purchase Statement')}`}</dd></div>
              <div><dt>Goes to</dt><dd>{ct.payee_kind === 'line_broker' ? 'The broker on each lot' : ct.payee_kind === 'party' ? nm(lk.parties.find((p: any) => p.id === ct.payee_party_id)) : nm(lk.accounts.find((a: any) => a.id === ct.account_id))}</dd></div>
              <div><dt>Rounding</dt><dd>{ct.round_step <= 1 ? 'To the paisa' : `To Rs ${ct.round_step / 100}`} ({ct.round_mode}){ct.min_amt ? ` · min Rs ${ct.min_amt / 100}` : ''}{ct.max_amt ? ` · max Rs ${ct.max_amt / 100}` : ''}</dd></div>
            </dl>
            <header className="row between"><h3>{t('Rules for this charge')}</h3><Btn kind="primary" onClick={() => setRule({ target: `charge:${ct.id}`, scope: 'crop', enabled: 1, method: ct.method })}>+ {t('Add rule')}</Btn></header>
            {!ctRules.length ? <p className="muted">No rules. Everyone pays the shop default. Add a rule for a crop, group or party that pays a different rate or is exempt.</p> : (
              <table className="grid click">
                <thead><tr><th>{t('Level')}</th><th>For</th><th>Rate</th><th>Valid</th><th>{t('Note')}</th></tr></thead>
                <tbody>
                  {[...ctRules].sort((a, b) => SCOPES.findIndex((s) => s.value === b.scope) - SCOPES.findIndex((s) => s.value === a.scope)).map((r) => (
                    <tr key={r.id} onClick={() => setRule(r)}>
                      <td>{SCOPES.find((s) => s.value === r.scope)?.label}</td>
                      <td>{[r.party_id && nm(lk.parties.find((p: any) => p.id === r.party_id)), r.group_id && lk.groups.find((g: any) => g.id === r.group_id)?.name, r.crop_id && nm(lk.crops.find((c: any) => c.id === r.crop_id))].filter(Boolean).join(' · ')}</td>
                      <td>{!r.enabled ? <span className="tag">Exempt</span> : r.slabs?.length ? 'Slabs: ' + r.slabs.map((s: any) => `${s.value}${(r.method || ct.method) === 'pct' ? '%' : ''} to ${s.upTo ?? '∞'}`).join(', ') : fmtRate(r.method || ct.method, r.value)}</td>
                      <td>{r.valid_from || r.valid_to ? `${r.valid_from ? fmtDate(r.valid_from) : '…'} – ${r.valid_to ? fmtDate(r.valid_to) : '…'}` : 'Always'}</td>
                      <td className="muted">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted small">Also changeable when entering: per sale or statement (“Charges for this whole sale”), and per lot (▾ on a line).</p>
          </div>
        )}
      </div>
      {editing && <ChargeForm c={editing} onClose={() => setEditing(null)} onSaved={async (id) => { setEditing(null); await reload(); setSel(id); }} />}
      {rule && <RuleForm r={rule} fixedTarget={rule.target} onClose={() => setRule(null)} onSaved={() => { setRule(null); reloadRules(); }} />}
    </div>
  );
}

function ChargeForm({ c, onClose, onSaved }: { c: any; onClose(): void; onSaved(id: number): void }) {
  const { lk, run } = useApp();
  const [x, setX] = useState<any>({ ...c });
  const up = (o: any) => setX((y: any) => ({ ...y, ...o }));
  const save = async () => {
    const id = await run<number>('charges.save', { ...x, value: Number(x.value) || 0, min_amt: Math.round((Number(x.min_amt) || 0) * 100), max_amt: Math.round((Number(x.max_amt) || 0) * 100) });
    if (id) onSaved(id);
  };
  return (
    <Modal title={x.id ? `${t('Edit')}: ${x.name}` : 'New charge'} onClose={onClose} wide
      actions={<><Btn kind="ghost" onClick={onClose}>{t('Cancel')}</Btn><Btn kind="primary" onClick={save}>{t('Save')}</Btn></>}>
      <div className="form-grid">
        <Field label="Name"><TextIn autoFocus value={x.name || ''} onChange={(e) => up({ name: e.target.value })} /></Field>
        <Field label="Name in Urdu"><TextIn dir="rtl" value={x.name_ur || ''} onChange={(e) => up({ name_ur: e.target.value })} /></Field>
        <Field label="Who pays"><Seg value={x.side} onChange={(v) => up({ side: v })} options={[{ value: 'farmer', label: `${t('Farmer')} (deduction)` }, { value: 'buyer', label: `${t('Buyer')} (added)` }]} /></Field>
        <Field label="Standard category" help={`Links this charge to the standard term, so it lands in the right register (e.g. ${t('Commission Register')}).`}>
          <Sel value={x.category || 'other'} onChange={(v) => up({ category: v })} options={Object.entries(CHARGE_CATEGORIES).map(([value, key]) => ({ value, label: tm(key) }))} />
        </Field>
        <Field label="Worked out on" help={`${t('Gross Sale Amount')} (before Katt / Watta) or the amount left after them. Applies to % and per-weight methods.`}>
          <Seg value={x.base || 'after_deductions'} onChange={(v) => up({ base: v })} options={[{ value: 'after_deductions', label: 'After deductions' }, { value: 'gross', label: t('Gross Sale Amount') }]} />
        </Field>
        <Field label="Charge it by default?"><Toggle on={!!x.enabled} onChange={(v) => up({ enabled: v ? 1 : 0 })} label={x.enabled ? 'Yes — rules can exempt some' : 'No — rules can switch it on for some'} /></Field>
        <Field label="Method"><Sel value={x.method} onChange={(v) => up({ method: v })} options={Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Shop default value" help={METHOD_LABEL[x.method]}><NumIn value={x.value} onChange={(v) => up({ value: v })} /></Field>
        <Field label="Minimum per lot / bill (Rs)" help="0 = none"><NumIn value={x.min_amt} onChange={(v) => up({ min_amt: v })} /></Field>
        <Field label="Maximum per lot / bill (Rs)" help="0 = none"><NumIn value={x.max_amt} onChange={(v) => up({ max_amt: v })} /></Field>
        <Field label="Round each amount to">
          <div className="row">
            <Sel value={String(x.round_step)} onChange={(v) => up({ round_step: Number(v) })} options={[{ value: '1', label: 'Paisa' }, { value: '100', label: 'Rs 1' }, { value: '500', label: 'Rs 5' }, { value: '1000', label: 'Rs 10' }]} />
            <Sel value={x.round_mode} onChange={(v) => up({ round_mode: v })} options={[{ value: 'nearest', label: 'nearest' }, { value: 'up', label: 'up' }, { value: 'down', label: 'down' }]} />
          </div>
        </Field>
        <Field label="Money goes to" help="An income account (your earning), a payable account (held for the market committee or tax), or a party’s khata (labour team).">
          <Seg value={x.payee_kind} onChange={(v) => up({ payee_kind: v })} options={[{ value: 'account', label: 'Account' }, { value: 'party', label: 'A party' }, { value: 'line_broker', label: 'Lot’s broker' }]} />
        </Field>
        {x.payee_kind === 'account' && <Field label="Account"><AccountSel value={x.account_id} onChange={(v) => up({ account_id: v })} filter={(a) => ['income', 'liability'].includes(a.type)} /></Field>}
        {x.payee_kind === 'party' && <Field label="Party"><PartyPicker kinds={['labour', 'broker', 'supplier', 'other']} value={x.payee_party_id} onChange={(v) => up({ payee_party_id: v })} /></Field>}
        <Field label="Print on bills"><Toggle on={x.print_on_bill !== 0} onChange={(v) => up({ print_on_bill: v ? 1 : 0 })} /></Field>
        <Field label="Show in lists"><Toggle on={x.active !== 0} onChange={(v) => up({ active: v ? 1 : 0 })} label={x.active === 0 ? 'Hidden (old charge)' : 'In use'} /></Field>
        <Field label="Explanation" wide><TextIn value={x.help || ''} onChange={(e) => up({ help: e.target.value })} placeholder="Shown to staff next to this charge" /></Field>
        <Field label="Slabs (optional)" wide help="Value changes with size; overrides the default value when set.">
          <SlabEditor slabs={x.slabs || []} onChange={(s) => up({ slabs: s })} unit={x.method === 'pct' ? 'Rs' : METHOD_LABEL[x.method]?.replace('Rs per ', '') || ''} />
        </Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ tester
function TesterTab() {
  const { api, lk } = useApp();
  const f = useFmt();
  const [a, setA] = useState<any>({ date: today(), bags: '50', grossKg: '2525', rate: '4000', cropId: lk.crops[0]?.id });
  const [r, setR] = useState<any>(null);
  const up = (o: any) => setA((y: any) => ({ ...y, ...o }));
  useEffect(() => { api.call('charges.test', a).then(setR).catch(() => setR(null)); }, [JSON.stringify(a)]);
  return (
    <div>
      <p className="lead">Try an example lot and see exactly which rate each deduction and charge uses, and why. It uses the same calculation as a real sale. Nothing is saved.</p>
      <div className="form-grid">
        <Field label="Farmer"><PartyPicker kind="farmer" value={a.farmerId} onChange={(v) => up({ farmerId: v })} allowNew={false} /></Field>
        <Field label="Buyer"><PartyPicker kind="buyer" value={a.buyerId} onChange={(v) => up({ buyerId: v })} allowNew={false} /></Field>
        <Field label="Crop"><CropSel value={a.cropId} onChange={(v) => up({ cropId: v })} /></Field>
        <Field label="Date"><DateIn value={a.date} onChange={(v) => up({ date: v })} /></Field>
        <Field label="Bags"><NumIn value={a.bags} onChange={(v) => up({ bags: v })} /></Field>
        <Field label="Gross Weight"><NumIn value={a.grossKg} onChange={(v) => up({ grossKg: v })} /></Field>
        <Field label="Rate"><NumIn value={a.rate} onChange={(v) => up({ rate: v })} /></Field>
        <Field label="With broker"><Toggle on={!!a.brokerId} onChange={(v) => up({ brokerId: v ? 1 : null })} /></Field>
      </div>
      {r && (
        <>
          <p className="test-weights">
            {t('Gross Weight')} {f.num(r.weights.grossKg, 3)} kg − {t('Tare Weight')} {f.num(r.weights.tareKg, 3)} kg (<SourceChip src={r.weights.tareSrc}>{r.weights.tarePerBag} kg/bag</SourceChip>)
            = <b>{t('Net Weight')} {f.num(r.weights.netKg, 3)} kg</b> ({f.maund(r.weights.netKg)}) · {t('Gross Sale Amount')} <b>Rs {f.rs(r.amount)}</b>
          </p>
          <h3>Deductions</h3>
          <table className="grid">
            <thead><tr><th>Deduction</th><th>{t('Farmer')}</th><th>{t('Buyer')}</th><th>Rules looked at</th></tr></thead>
            <tbody>
              {r.deds.map((d: any) => {
                const cell = (x: any) => (x ? <SourceChip src={x.source}>{x.enabled ? `${f.num(x.value, 3)} ${DED_METHOD_LABEL[x.method as keyof typeof DED_METHOD_LABEL]}` : 'Off'}{(x.kg || x.amount) ? ` = ${x.kg ? f.num(x.kg, 3) + ' kg, ' : ''}Rs ${f.rs(x.amount)}` : ''}</SourceChip> : <span className="muted">n/a</span>);
                const cands = [...d.farmerCandidates.map((c: any) => ({ ...c, w: c.id === d.farmerWinner })), ...d.buyerCandidates.filter((c: any) => !d.farmerCandidates.some((x: any) => x.id === c.id)).map((c: any) => ({ ...c, w: c.id === d.buyerWinner }))];
                return (
                  <tr key={d.dedTypeId}>
                    <td>{d.name}</td><td>{cell(d.farmer)}</td><td>{cell(d.buyer)}</td>
                    <td className="cands">{cands.length ? cands.map((c: any) => <span key={c.id} className={'cand ' + (c.w ? 'win' : c.matches ? 'lose' : 'nomatch')}>{c.w ? '✓ ' : c.matches ? '' : '✗ '}{c.label}: {c.enabled ? c.value : 'off'}</span>) : <span className="muted">no rules — shop default</span>}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><td>Settlement</td><td className="num">{f.num(r.weights.farmerKg, 3)} kg · Rs {f.rs(r.farmerAmount)}</td><td className="num">{f.num(r.weights.buyerKg, 3)} kg · Rs {f.rs(r.buyerAmount)}</td><td /></tr></tfoot>
          </table>
          <h3>Commission and charges</h3>
          <table className="grid">
            <thead><tr><th>Charge</th><th>{t('Who pays')}</th><th>Used</th><th>Rules looked at (most specific first)</th><th className="r">{t('Amount')}</th></tr></thead>
            <tbody>
              {r.rows.map((x: any) => (
                <tr key={x.chargeTypeId} className={x.result.amount ? '' : 'off'}>
                  <td>{x.name}</td>
                  <td><span className={'side ' + x.side}>{x.side === 'farmer' ? t('Farmer') : t('Buyer')}</span></td>
                  <td><SourceChip src={x.result.source}>{x.result.enabled ? fmtRate(x.result.method, x.result.value) : x.result.skipped === 'no broker' ? 'no broker' : 'Off'}</SourceChip></td>
                  <td className="cands">{x.candidates.length ? x.candidates.map((c: any) => (
                    <span key={c.id} className={'cand ' + (c.id === x.winnerId ? 'win' : c.matches ? 'lose' : 'nomatch')} title={c.matches ? (c.id === x.winnerId ? 'Used' : 'Matches, but a more specific rule won') : 'Does not apply to this lot'}>
                      {c.id === x.winnerId ? '✓ ' : c.matches ? '' : '✗ '}{c.label}: {c.enabled ? (c.value ?? 'slabs') : 'off'}
                    </span>)) : <span className="muted">no rules — shop default</span>}
                  </td>
                  <td className="r num">{f.rs(x.result.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={4}>{t('Farmer')} charges</td><td className="r num">{f.rs(r.farmerTotal)}</td></tr>
              <tr><td colSpan={4}>{t('Buyer')} charges</td><td className="r num">{f.rs(r.buyerTotal)}</td></tr>
              <tr className="total"><td colSpan={4}>{t('Net Farmer Payable')} · {t('Net Buyer Payable')}</td><td className="r num">{f.rs(r.netFarmer)} · {f.rs(r.netBuyer)}</td></tr>
            </tfoot>
          </table>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ weights & deductions
function WeightsTab() {
  const { lk, run, reload, help } = useApp();
  const [tare, setTare] = useState(String(lk.settings.defaultTareKg ?? 0));
  const [rules, reloadRules] = useLoad<any[]>('rules.list', {});
  const [rule, setRule] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const wr = (rules || []).filter((r) => r.target === 'weight:tare' || r.target.startsWith('ded:'));
  const f = useFmt();
  return (
    <div>
      {help && <p className="lead">{t('Gross Weight')} − {t('Tare Weight')} = {t('Net Weight')}. {t('Gross Sale Amount')} = {t('Net Weight')} × {t('Auction Rate')}. Then each deduction below is applied in its order, separately to the {t('Farmer').toLowerCase()}’s and the {t('Buyer').toLowerCase()}’s settlement. Set the formulas your market has approved; nothing is assumed.</p>}
      <div className="form-grid">
        <Field label={`${t('Tare Weight')} per ${t('Bag').toLowerCase()}, kg (shop default)`} help="Weight of the empty bag. Change it per crop or party with a rule.">
          <div className="row"><NumIn value={tare} onChange={setTare} /><Btn onClick={async () => { if (await run('settings.save', { defaultTareKg: Number(tare) || 0 })) await reload(); }}>{t('Save')}</Btn></div>
        </Field>
      </div>
      <header className="row between"><h3>Deductions, in calculation order</h3><Btn onClick={() => setEdit({ kind: 'weight', method: 'kg_per_maund', value: 0, base: 'running', applies_farmer: 1, applies_buyer: 1, seq: (lk.deductions.length + 1), enabled: 1, round_kg: 0.001, round_step: 100, round_mode: 'nearest' })}>+ New deduction</Btn></header>
      <table className="grid click">
        <thead><tr><th>Order</th><th>Deduction</th><th>Kind</th><th>Shop default</th><th>Worked on</th><th>Applies to</th><th>Rules</th></tr></thead>
        <tbody>
          {[...lk.deductions].sort((a: any, b: any) => a.seq - b.seq).map((d: any) => (
            <tr key={d.id} className={d.enabled && d.active ? '' : 'off'} onClick={() => setEdit(d)}>
              <td className="num">{d.seq}</td>
              <td><b>{nm(d)}</b>{d.help && <small className="block muted">{d.help}</small>}</td>
              <td>{d.kind === 'weight' ? 'Weight (kg)' : 'Amount (Rs)'}</td>
              <td>{d.enabled ? `${f.num(d.value, 3)} ${DED_METHOD_LABEL[d.method as keyof typeof DED_METHOD_LABEL]}` : 'Off by default'}</td>
              <td>{d.base === 'net' ? `${t('Net Weight')} / ${t('Gross Sale Amount')}` : 'What is left after earlier deductions'}</td>
              <td>{[d.applies_farmer && t('Farmer'), d.applies_buyer && t('Buyer')].filter(Boolean).join(' + ')}</td>
              <td>{(rules || []).filter((r) => r.target === `ded:${d.id}`).length || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <header className="row between"><h3>Rules (by crop, group or party)</h3><Btn onClick={() => setRule({ target: lk.deductions[0] ? `ded:${lk.deductions[0].id}` : 'weight:tare', scope: 'crop', enabled: 1 })}>+ {t('Add rule')}</Btn></header>
      {!wr.length ? <p className="muted">No rules — shop defaults apply to every lot.</p> : <ul className="rules">{wr.map((r) => <li key={r.id}><button type="button" onClick={() => setRule(r)}>{ruleSummary(r, lk)}</button></li>)}</ul>}
      {rule && <RuleForm r={rule} onClose={() => setRule(null)} onSaved={() => { setRule(null); reloadRules(); }} />}
      {edit && <DedForm d={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await reload(); }} />}
    </div>
  );
}

function DedForm({ d, onClose, onSaved }: { d: any; onClose(): void; onSaved(): void }) {
  const { run } = useApp();
  const [x, setX] = useState<any>({ ...d, round_step: d.round_step ?? 100 });
  const up = (o: any) => setX((y: any) => ({ ...y, ...o }));
  const methods = x.kind === 'weight' ? WEIGHT_METHODS : AMOUNT_METHODS;
  const save = async () => { if (await run('deductions.save', x)) onSaved(); };
  return (
    <Modal title={x.id ? `${t('Edit')}: ${x.name}` : 'New deduction'} onClose={onClose} wide
      actions={<><Btn kind="ghost" onClick={onClose}>{t('Cancel')}</Btn><Btn kind="primary" onClick={save}>{t('Save')}</Btn></>}>
      <div className="form-grid">
        <Field label="Name"><TextIn autoFocus value={x.name || ''} onChange={(e) => up({ name: e.target.value })} /></Field>
        <Field label="Name in Urdu"><TextIn dir="rtl" value={x.name_ur || ''} onChange={(e) => up({ name_ur: e.target.value })} /></Field>
        <Field label="Use it by default?"><Toggle on={!!x.enabled} onChange={(v) => up({ enabled: v ? 1 : 0 })} label={x.enabled ? 'Yes — rules can exempt some' : 'No — rules can switch it on for some'} /></Field>
        <Field label="What it cuts" help="Weight: physical kg, valued at the lot’s auction rate. Amount: rupees only, weight unchanged.">
          <Seg value={x.kind} onChange={(v) => up({ kind: v, method: v === 'weight' ? 'kg_per_maund' : 'rs_per_maund' })} options={[{ value: 'weight', label: 'Weight (kg)' }, { value: 'amount', label: 'Amount (Rs)' }]} />
        </Field>
        <Field label="Unit"><Sel value={x.method} onChange={(v) => up({ method: v })} options={methods.map((m) => ({ value: m, label: DED_METHOD_LABEL[m] }))} /></Field>
        <Field label="Shop default value"><NumIn value={x.value} onChange={(v) => up({ value: v })} /></Field>
        <Field label="Order" help="Lower numbers are applied first."><NumIn value={x.seq} onChange={(v) => up({ seq: v })} /></Field>
        <Field label="Worked on" help="Net: always on the full Net Weight / Gross Sale Amount. Running: on what is left after the deductions before it.">
          <Seg value={x.base} onChange={(v) => up({ base: v })} options={[{ value: 'net', label: 'Net' }, { value: 'running', label: 'Running' }]} />
        </Field>
        <Field label="Applies to" help="Each side is settled separately. If they differ, the difference is booked to its own account.">
          <div className="row">
            <label className="check"><input type="checkbox" checked={!!x.applies_farmer} onChange={(e) => up({ applies_farmer: e.target.checked ? 1 : 0 })} /> {t('Farmer')}</label>
            <label className="check"><input type="checkbox" checked={!!x.applies_buyer} onChange={(e) => up({ applies_buyer: e.target.checked ? 1 : 0 })} /> {t('Buyer')}</label>
          </div>
        </Field>
        {x.kind === 'weight'
          ? <Field label="Round kg to"><div className="row"><Sel value={String(x.round_kg)} onChange={(v) => up({ round_kg: Number(v) })} options={[['0.001', '1 gram'], ['0.01', '10 grams'], ['0.1', '100 grams'], ['0.5', '½ kg'], ['1', '1 kg']].map(([value, label]) => ({ value, label }))} />
              <Sel value={x.round_mode} onChange={(v) => up({ round_mode: v })} options={['nearest', 'up', 'down'].map((m) => ({ value: m, label: m }))} /></div></Field>
          : <Field label="Round Rs to"><div className="row"><Sel value={String(x.round_step)} onChange={(v) => up({ round_step: Number(v) })} options={[['1', 'Paisa'], ['100', 'Rs 1'], ['500', 'Rs 5'], ['1000', 'Rs 10']].map(([value, label]) => ({ value, label }))} />
              <Sel value={x.round_mode} onChange={(v) => up({ round_mode: v })} options={['nearest', 'up', 'down'].map((m) => ({ value: m, label: m }))} /></div></Field>}
        <Field label="Show in lists"><Toggle on={x.active !== 0} onChange={(v) => up({ active: v ? 1 : 0 })} label={x.active === 0 ? 'Hidden' : 'In use'} /></Field>
        <Field label="Explanation" wide><TextIn value={x.help || ''} onChange={(e) => up({ help: e.target.value })} placeholder="e.g. 0.5 kg per maund for moisture above 12%, as agreed with the market committee" /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ terminology
function TermsTab() {
  const { lk, run, reload, toast } = useApp();
  const [cfg, setCfg] = useState<any>({ style: 'standard', labels: {}, ...lk.terms });
  const [q, setQ] = useState('');
  const setLabel = (key: string, lang: 'en' | 'ur', v: string) => setCfg((c: any) => ({ ...c, labels: { ...c.labels, [key]: { ...(c.labels[key] || {}), [lang]: v || undefined } } }));
  const save = async () => { if (await run('terms.save', cfg)) { await reload(); toast('Terminology saved'); } };
  const shown = TERMS.filter((x) => !q || (x.en + ' ' + x.local.join(' ') + ' ' + x.ur).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <p className="lead">Each concept has one fixed internal name; local names are aliases. Choose what the screens and prints show. Changing a label never changes the books.</p>
      <div className="filters">
        <Seg value={cfg.style} onChange={(v) => setCfg({ ...cfg, style: v })} options={[{ value: 'standard', label: 'Standard term' }, { value: 'local', label: 'Local name' }, { value: 'both', label: 'Both' }]} />
        <TextIn placeholder={t('Search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="grow" />
        <Btn kind="primary" onClick={save}>{t('Save')}</Btn>
      </div>
      {Object.entries(SECTIONS).map(([sec, title]) => {
        const rows = shown.filter((x) => x.section === sec);
        if (!rows.length) return null;
        return (
          <React.Fragment key={sec}>
            <h3>{title}</h3>
            <table className="grid compact">
              <thead><tr><th>Standard term</th><th>Local names (aliases)</th><th>English screens show</th><th>Urdu screens show</th></tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.key} className="term-row">
                    <td><b>{x.en}</b>{x.extra && <small className="muted"> · added by this app</small>}{x.def && <small className="block muted">{x.def}</small>}</td>
                    <td>{x.local.map((a) => <span key={a} className="alias">{a}</span>)}</td>
                    <td>
                      <Sel value={cfg.labels[x.key]?.en || ''} onChange={(v) => setLabel(x.key, 'en', v)} placeholder={`Default: ${termLabel(x.key, 'en', { style: cfg.style, labels: {} })}`}
                        options={[x.en, ...x.local, ...x.local.map((a) => `${x.en} (${a})`)].map((v) => ({ value: v, label: v }))} />
                    </td>
                    <td><TextIn dir="rtl" value={cfg.labels[x.key]?.ur || ''} placeholder={x.ur} onChange={(e) => setLabel(x.key, 'ur', e.target.value)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------ crops
function CropsTab() {
  const { lk, run, reload } = useApp();
  const [rows, setRows] = useState(lk.crops.map((c: any) => ({ ...c })));
  const [name, setName] = useState('');
  const save = async (c: any) => { if (await run('crops.save', c)) await reload(); };
  return (
    <div>
      <table className="grid">
        <thead><tr><th>{t('Name')}</th><th>Urdu</th><th>Rate is per</th><th>Bag kg <small>(if per bag)</small></th><th>In use</th><th /></tr></thead>
        <tbody>
          {rows.map((c: any, i: number) => {
            const set = (o: any) => setRows(rows.map((x: any, j: number) => j === i ? { ...x, ...o, _dirty: true } : x));
            return (
              <tr key={c.id}>
                <td><TextIn value={c.name} onChange={(e) => set({ name: e.target.value })} /></td>
                <td><TextIn dir="rtl" value={c.name_ur || ''} onChange={(e) => set({ name_ur: e.target.value })} /></td>
                <td><Sel value={c.rate_unit} onChange={(v) => set({ rate_unit: v })} options={[{ value: 'maund', label: `Maund (${lk.settings.maundKg} kg)` }, { value: '100kg', label: '100 kg' }, { value: 'kg', label: 'kg' }, { value: 'bag', label: 'Bag' }]} /></td>
                <td><NumIn value={c.bag_kg} onChange={(v) => set({ bag_kg: v })} /></td>
                <td><Toggle on={!!c.active} onChange={(v) => set({ active: v ? 1 : 0 })} /></td>
                <td>{c._dirty && <Btn kind="primary" onClick={() => save(c)}>{t('Save')}</Btn>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="row add-row"><TextIn placeholder="New crop, e.g. Sesame (Til)" value={name} onChange={(e) => setName(e.target.value)} /><Btn onClick={async () => { if (await run('crops.save', { name, rate_unit: 'maund' })) { setName(''); await reload(); location.reload(); } }}>+ {t('Add')}</Btn></div>
      <p className="muted small">Crop-wise rates (arhat, katt, bardana…) are set as rules under Charges and Weight deductions.</p>
    </div>
  );
}

function GroupsTab() {
  const { lk, run, reload } = useApp();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('farmer');
  return (
    <div>
      <p className="lead">Groups let many parties share special rates, e.g. “Big farmers — 1.5% arhat” or “Flour mills — 0.75% dami”. Put a party in a group from its khata (Edit).</p>
      <table className="grid">
        <thead><tr><th>{t('Group')}</th><th>For</th><th className="r">Members</th></tr></thead>
        <tbody>{lk.groups.map((g: any) => <tr key={g.id}><td>{g.name}</td><td>{g.kind}</td><td className="r">{lk.parties.filter((p: any) => p.group_id === g.id).length}</td></tr>)}</tbody>
      </table>
      <div className="row add-row">
        <TextIn placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} />
        <Sel value={kind} onChange={setKind} options={[{ value: 'farmer', label: 'Farmers' }, { value: 'buyer', label: 'Buyers' }, { value: 'any', label: 'Anyone' }]} />
        <Btn onClick={async () => { if (await run('groups.save', { name, kind })) { setName(''); await reload(); } }}>+ {t('Add')}</Btn>
      </div>
    </div>
  );
}

function AccountsTab() {
  const { lk, run, reload } = useApp();
  const [rows, reloadRows] = useLoad<any[]>('accounts.list', {});
  const [add, setAdd] = useState<any>(null);
  const f = useFmt();
  const depth = (a: any) => { let d = 0, p = a.parent_id; while (p) { d++; p = lk.accounts.find((x: any) => x.id === p)?.parent_id; } return d; };
  return (
    <div>
      <p className="lead">Your chart of accounts. Party accounts sit under Buyers, Farmers, Brokers… and are made automatically. Add expense heads, bank accounts or loans here.</p>
      <table className="grid compact">
        <thead><tr><th>Code</th><th>{t('Account')}</th><th>Type</th><th className="r">{t('Balance')} (Dr+ / Cr−)</th><th /></tr></thead>
        <tbody>{(rows || []).map((a: any) => (
          <tr key={a.id} className={a.is_group ? 'group' : a.active ? '' : 'off'}>
            <td className="code">{a.code}</td>
            <td style={{ paddingInlineStart: 8 + depth(a) * 18 }}>{a.is_group ? <b>{nm(a)}</b> : nm(a)}</td>
            <td>{a.type}</td>
            <td className="r num">{a.is_group ? '' : f.rs(a.bal)}</td>
            <td>{a.is_group && !['buyers', 'farmers', 'brokers', 'labour', 'suppliers', 'others'].includes(a.role) ? <button type="button" className="link" onClick={() => setAdd({ parentId: a.id, parent: a.name })}>+ add under</button> : !a.is_group && <a href={`#/reports/ledger?acc=${a.id}`}>ledger</a>}</td>
          </tr>
        ))}</tbody>
      </table>
      {add && (
        <Modal title={`New account under ${add.parent}`} onClose={() => setAdd(null)} actions={<Btn kind="primary" onClick={async () => { if (await run('accounts.save', add)) { setAdd(null); await reload(); reloadRows(); } }}>{t('Save')}</Btn>}>
          <div className="form-grid">
            <Field label="Name"><TextIn autoFocus value={add.name || ''} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
            <Field label="Name in Urdu"><TextIn dir="rtl" value={add.name_ur || ''} onChange={(e) => setAdd({ ...add, name_ur: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ShopTab() {
  const { lk, run, reload, toast } = useApp();
  const [s, setS] = useState<any>({ ...lk.settings });
  const up = (o: any) => setS((x: any) => ({ ...x, ...o }));
  const save = async () => {
    if (await run('settings.save', { ...s, maundKg: Number(s.maundKg) || 40, lineRoundStep: Number(s.lineRoundStep) || 1 })) { await reload(); toast('Settings saved'); }
  };
  return (
    <div>
      <div className="form-grid">
        <Field label="Shop name"><TextIn value={s.shopName} onChange={(e) => up({ shopName: e.target.value })} /></Field>
        <Field label="Shop name in Urdu"><TextIn dir="rtl" value={s.shopNameUr} onChange={(e) => up({ shopNameUr: e.target.value })} /></Field>
        <Field label="Owner"><TextIn value={s.owner} onChange={(e) => up({ owner: e.target.value })} /></Field>
        <Field label="Phone"><TextIn value={s.phone} onChange={(e) => up({ phone: e.target.value })} /></Field>
        <Field label="Address" wide><TextIn value={s.address} onChange={(e) => up({ address: e.target.value })} /></Field>
        <Field label="One maund is (kg)"><NumIn value={s.maundKg} onChange={(v) => up({ maundKg: v })} /></Field>
        <Field label="Money shown"><Seg value={String(s.moneyDecimals) as any} onChange={(v) => up({ moneyDecimals: Number(v) })} options={[{ value: '0', label: 'Whole rupees' }, { value: '2', label: 'With paisa' }]} /></Field>
        <Field label="Round each lot’s value to"><Sel value={String(s.lineRoundStep)} onChange={(v) => up({ lineRoundStep: Number(v) })} options={[{ value: '1', label: 'Paisa' }, { value: '100', label: 'Rs 1' }, { value: '1000', label: 'Rs 10' }]} /></Field>
        <Field label={`Make ${t('Farmer Sale Statement')}s automatically`} help="On: each sale also settles its farmers straight away. Off: statements are made when the farmer asks (usual).">
          <Toggle on={!!s.autoFarmerBill} onChange={(v) => up({ autoFarmerBill: v })} />
        </Field>
        <Field label="Warn when cash goes below zero"><Toggle on={!!s.warnNegativeCash} onChange={(v) => up({ warnNegativeCash: v })} /></Field>
        <Field label="Lock books up to" help="No entry can be added, changed or cancelled on or before this date. Use after checking a month or year.">
          <DateIn value={s.lockDate} onChange={(v) => up({ lockDate: v })} />
        </Field>
      </div>
      <div className="savebar"><Btn kind="primary" onClick={save}>{t('Save')}</Btn></div>
    </div>
  );
}

function DataTab() {
  const { api, ask, toast, lk } = useApp();
  const [info, setInfo] = useState<any>(null);
  useEffect(() => { api.info?.().then(setInfo); }, []);
  const download = async () => {
    if (!api.exportDb) return;
    const bytes = await api.exportDb();
    const blob = new Blob([bytes as any], { type: 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(lk.settings.shopName || 'shop').replace(/[^\w]+/g, '-')}-${today()}.mkdb`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const restore = async (file: File) => {
    if (await ask({ title: 'Replace these books with the backup?', body: <p>Everything entered on this device since that backup will be replaced by “{file.name}”. Download a backup of the current books first if unsure.</p>, ok: 'Restore backup', danger: true }) === null) return;
    try { await api.importDb!(new Uint8Array(await file.arrayBuffer())); toast('Backup restored'); setTimeout(() => location.reload(), 400); }
    catch (e: any) { toast(e.message, 'err'); }
  };
  const reset = async () => {
    const v = await ask({ title: 'Start new, empty books?', body: <p>All entries on this device will be removed. Type <b>DELETE</b> to confirm. Download a backup first.</p>, ok: 'Start new books', danger: true, input: '' });
    if (v !== 'DELETE') { if (v !== null) toast('Not confirmed — nothing changed', 'err'); return; }
    await api.resetDb!(); location.reload();
  };
  return (
    <div className="data-tab">
      {info && <p className="lead">Books are saved {info.where?.startsWith('http') ? `on the shop computer (${info.where})` : `on ${info.where}`}.{info.dbPath && <> File: <code>{info.dbPath}</code>. Automatic daily copies: <code>{info.backupDir}</code>.</>}</p>}
      <div className="jobs small">
        {api.exportDb && <button type="button" className="job" onClick={download}><b>Download backup</b><span>A single file with all books. Keep it on a USB or in WhatsApp to yourself.</span></button>}
        {api.importDb && <label className="job"><b>Restore from backup</b><span>Open a .mkdb file</span><input type="file" accept=".mkdb,.db" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} /></label>}
        <a className="job" href="#/reports/check"><b>{t('Accounts check')}</b><span>Confirms debits equal credits and every bill matches the ledger.</span></a>
        {api.resetDb && <button type="button" className="job danger" onClick={reset}><b>Start new books</b><span>Remove everything on this device.</span></button>}
      </div>
    </div>
  );
}

function DevicesTab() {
  const { api, run, lk, reload, toast } = useApp();
  const [info, setInfo] = useState<any>(null);
  const [pin, setPin] = useState(lk.settings.lanPin || '');
  const m = getDeviceMode();
  const [url, setUrl] = useState(m.url || 'http://192.168.1.10:7350');
  const [rpin, setRpin] = useState(m.pin || '');
  useEffect(() => { api.info?.().then(setInfo); }, []);
  if (api.kind === 'ipc') return (
    <div>
      <p className="lead">Phones and tablets on the shop Wi-Fi can use these same books: open the Mandi Khata Android app → “Shop computer”, or open the address below in the phone’s browser.</p>
      <dl className="facts">
        <div><dt>Address</dt><dd>{info?.lan?.length ? info.lan.map((u: string) => <code key={u}>{u}</code>) : 'Not connected to a network'}</dd></div>
        <div><dt>PIN</dt><dd>{lk.settings.lanPin ? <code>{lk.settings.lanPin}</code> : 'Not set — phones cannot connect until you set one'}</dd></div>
      </dl>
      <div className="row add-row">
        <NumIn value={pin} onChange={setPin} placeholder="4–8 digit PIN" />
        <Btn kind="primary" onClick={async () => { if (pin.length < 4) return toast('Use at least 4 digits', 'err'); if (await run('settings.save', { lanPin: pin })) { await reload(); toast('PIN saved'); } }}>Save PIN</Btn>
      </div>
    </div>
  );
  return (
    <div>
      <p className="lead">{api.kind === 'remote' ? 'This device is using the books on the shop computer.' : 'This device keeps its own books. To share one set of books with the shop computer, connect to it over the shop Wi-Fi.'}</p>
      <div className="form-grid">
        <Field label="Shop computer address" help="Shown on the computer in Settings → Devices."><TextIn value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        <Field label="PIN"><NumIn value={rpin} onChange={setRpin} /></Field>
      </div>
      <div className="row">
        <Btn kind="primary" onClick={() => { setDeviceMode({ mode: 'remote', url, pin: rpin }); location.reload(); }}>Connect to shop computer</Btn>
        {api.kind === 'remote' && <Btn onClick={() => { setDeviceMode({ mode: 'local' }); location.reload(); }}>Use this device’s own books</Btn>}
      </div>
    </div>
  );
}

function LogTab() {
  const [rows] = useLoad<any[]>('reports.audit', { limit: 300 });
  return (
    <table className="grid compact">
      <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
      <tbody>{(rows || []).map((r) => <tr key={r.id}><td>{new Date(r.ts).toLocaleString()}</td><td>{r.who}</td><td>{r.action}</td><td className="muted">{r.summary}</td></tr>)}</tbody>
    </table>
  );
}

