import React, { useState } from 'react';
import { useApp, Btn, Field, TextIn, NumIn, Seg, Toggle, fmtRate, METHOD_LABEL, WheatMark } from '../kit';
import { t, setLang } from '../i18n';

/** First run: four short steps. Everything here can be changed later in Settings. */
export function Setup() {
  const { lk, run, reload } = useApp();
  const [step, setStep] = useState(0);
  const [s, setS] = useState({ ...lk.settings });
  const kattType = lk.deductions.find((d: any) => d.code === 'KATT');
  const [katt, setKatt] = useState(String(kattType?.value ?? 0));
  const [charges, setCharges] = useState(lk.charges.filter((c: any) => c.active).map((c: any) => ({ ...c })));
  const up = (p: any) => setS((x: any) => ({ ...x, ...p }));
  const steps = ['Your shop', 'Weights', 'Commission & charges', 'Start'];

  const finish = async (demo: boolean) => {
    for (const c of charges) {
      const orig = lk.charges.find((o: any) => o.id === c.id);
      if (orig && (orig.value !== Number(c.value) || orig.enabled !== c.enabled)) await run('charges.save', { ...c, value: Number(c.value) });
    }
    if (kattType && Number(katt) !== kattType.value) await run('deductions.save', { ...kattType, method: 'kg_per_maund', value: Number(katt) || 0, enabled: 1 });
    const ok = await run('settings.save', { ...s, maundKg: Number(s.maundKg) || 40, defaultTareKg: Number(s.defaultTareKg) || 0 });
    if (!ok) return;
    if (demo) await run('demo.load');
    await run('settings.save', { setupDone: true });
    await reload();
    location.hash = '#/home';
  };

  return (
    <div className="setup">
      <div className="setup-head">
        <span className="brand-mark" aria-hidden><WheatMark /></span>
        <div>
          <h1>Set up your shop</h1>
          <p>Four short steps. You can change every answer later in Settings.</p>
        </div>
        <button type="button" className="lang-switch" onClick={() => { const l = s.lang === 'en' ? 'ur' : 'en'; up({ lang: l }); setLang(l); }}>{s.lang === 'en' ? 'اردو' : 'English'}</button>
      </div>
      <ol className="stepper">
        {steps.map((x, i) => <li key={x} className={i === step ? 'on' : i < step ? 'done' : ''}><span>{i + 1}</span>{x}</li>)}
      </ol>

      {step === 0 && (
        <div className="form-grid">
          <Field label="Shop name" help="Printed at the top of every statement."><TextIn autoFocus value={s.shopName} onChange={(e) => up({ shopName: e.target.value })} /></Field>
          <Field label="Shop name in Urdu (optional)"><TextIn dir="rtl" value={s.shopNameUr} onChange={(e) => up({ shopNameUr: e.target.value })} /></Field>
          <Field label="Owner"><TextIn value={s.owner} onChange={(e) => up({ owner: e.target.value })} /></Field>
          <Field label="Phone"><TextIn value={s.phone} onChange={(e) => up({ phone: e.target.value })} /></Field>
          <Field label="Address" wide><TextIn value={s.address} onChange={(e) => up({ address: e.target.value })} placeholder="Shop no., Grain Market, City" /></Field>
        </div>
      )}

      {step === 1 && (
        <div className="form-grid">
          <Field label="One maund is (kg)" help="Rates are entered per maund. 40 kg is standard."><NumIn value={s.maundKg} onChange={(v) => up({ maundKg: v })} /></Field>
          <Field label="Show money with paisa?"><Seg value={String(s.moneyDecimals) as any} onChange={(v) => up({ moneyDecimals: Number(v) })} options={[{ value: '0', label: 'Whole rupees' }, { value: '2', label: 'With paisa' }]} /></Field>
          <Field label={`${t('Tare Weight')} (empty bag), kg per bag`} help="Taken off the gross weight of each bag. You can set it per crop or per farmer later."><NumIn value={s.defaultTareKg} onChange={(v) => up({ defaultTareKg: v })} /></Field>
          <Field label={`${t('Quality Deduction')}, kg per maund`} help="Leave 0 if your market has none or you want to set its formula later (Settings → Weight & deductions). Watta and other deductions are set there too.">
            <NumIn value={katt} onChange={setKatt} />
          </Field>
        </div>
      )}

      {step === 2 && (
        <div>
          <p className="lead">These are your usual rates. Switch off what you don’t charge. Different rates for a crop, a group or one party are added later under <b>Settings → Charges</b>.</p>
          {(['farmer', 'buyer'] as const).map((side) => (
            <div key={side} className="setup-charges">
              <h3>{side === 'farmer' ? `Taken from the ${t('Farmer').toLowerCase()} (on his ${t('Farmer Sale Statement')})` : `Charged to the ${t('Buyer').toLowerCase()} (on his ${t('Buyer Purchase Statement')})`}</h3>
              {charges.filter((c: any) => c.side === side).map((c: any) => (
                <div key={c.id} className={'setup-charge' + (c.enabled ? '' : ' off')}>
                  <Toggle on={!!c.enabled} onChange={(v) => setCharges((cs: any[]) => cs.map((x) => x.id === c.id ? { ...x, enabled: v ? 1 : 0 } : x))} />
                  <div className="sc-name"><b>{c.name}</b><small>{c.help}</small></div>
                  <div className="sc-val">
                    <NumIn value={c.value} disabled={!c.enabled} onChange={(v) => setCharges((cs: any[]) => cs.map((x) => x.id === c.id ? { ...x, value: v } : x))} aria-label={c.name} />
                    <span>{METHOD_LABEL[c.method]}</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {step === 3 && (
        <div className="start-choice">
          <button type="button" className="choice" onClick={() => finish(true)}>
            <b>Practise with sample books</b>
            <span>Four farmers, three buyers and a week of sales are added, so you can try every screen. Start fresh later from Settings → Backup.</span>
          </button>
          <button type="button" className="choice" onClick={() => finish(false)}>
            <b>Start with empty books</b>
            <span>Add your farmers and buyers as you go: type a new name on any entry screen to add it.</span>
          </button>
          <p className="muted">Your rates: {charges.filter((c: any) => c.enabled).map((c: any) => `${c.name} ${fmtRate(c.method, Number(c.value))}`).join(', ') || 'none'}.</p>
        </div>
      )}

      <div className="setup-nav">
        {step > 0 && <Btn kind="ghost" onClick={() => setStep(step - 1)}>{t('Go back')}</Btn>}
        {step < 3 && <Btn kind="primary" onClick={() => setStep(step + 1)}>Next: {steps[step + 1]}</Btn>}
      </div>
    </div>
  );
}
