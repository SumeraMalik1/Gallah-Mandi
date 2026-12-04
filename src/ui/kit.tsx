import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from './transport';
import { ApiError } from './transport';
import { t, tm, nm } from './i18n';
import { KIND_TERM } from '../core/terms';
import { fmtMoney, fmtNum, fmtMaund } from '../core/units';

// ============================================================ app context
export interface Lookups {
  settings: any; crops: any[]; groups: any[]; parties: any[]; accounts: any[]; charges: any[]; deductions: any[]; terms: any;
}
export interface AppCtx {
  api: Api; lk: Lookups; reload(): Promise<void>;
  route: string; go(r: string): void;
  lang: 'en' | 'ur'; setLang(l: 'en' | 'ur'): void;
  help: boolean; setHelp(b: boolean): void;
  toast(msg: string, kind?: 'ok' | 'err'): void;
  /** call the engine; shows errors; asks "are you sure" on warnings and retries */
  run<T = any>(fn: string, args?: any, opts?: { quiet?: boolean }): Promise<T | undefined>;
  ask(o: AskOpts): Promise<string | null>;
}
export interface AskOpts { title: string; body?: React.ReactNode; ok?: string; cancel?: string; danger?: boolean; input?: string }
export const Ctx = createContext<AppCtx>(null as any);
export const useApp = () => useContext(Ctx);

export function useLoad<T>(fn: string, args: any, deps: any[] = []): [T | undefined, () => void, boolean] {
  const { api } = useApp();
  const [data, setData] = useState<T>();
  const [busy, setBusy] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setBusy(true);
    api.call<T>(fn, args).then((d) => live && setData(d)).catch((e) => live && console.warn(fn, e)).finally(() => live && setBusy(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn, JSON.stringify(args), tick, ...deps]);
  return [data, () => setTick((x) => x + 1), busy];
}

// ============================================================ formatting
export const useFmt = () => {
  const { lk } = useApp();
  const dec = lk.settings?.moneyDecimals ?? 0;
  const mk = lk.settings?.maundKg || 40;
  return {
    rs: (p: number) => fmtMoney(p || 0, dec),
    num: fmtNum,
    maund: (kg: number) => fmtMaund(kg, mk),
    maundKg: mk,
  };
};

/** A party balance in plain words: "Rs 12,000 lena" (they owe the shop) / "dena" (shop owes them) */
export function Bal({ p, short }: { p: number; short?: boolean }) {
  const f = useFmt();
  if (!p) return <span className="bal zero">0</span>;
  const lena = p > 0;
  return (
    <span className={'bal ' + (lena ? 'lena' : 'dena')} title={lena ? 'The party owes the shop' : 'The shop owes the party'}>
      {f.rs(Math.abs(p))} <b>{t(lena ? 'Receivable' : 'Payable')}</b>{!short && <small> · {lena ? 'they owe the shop' : 'the shop owes them'}</small>}
    </span>
  );
}

export const Rs = ({ p, className }: { p: number; className?: string }) => {
  const f = useFmt();
  return <span className={'num ' + (className || '')}>{f.rs(p)}</span>;
};

// ============================================================ basic controls
export function Btn(p: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger' | 'plain'; keys?: string }) {
  const { kind = 'plain', keys, className, children, ...rest } = p;
  return (
    <button type="button" {...rest} className={`btn btn-${kind} ${className || ''}`}>
      {children}{keys && <kbd>{keys}</kbd>}
    </button>
  );
}

export function Field({ label, help, children, wide, error }: { label: string; help?: React.ReactNode; children: React.ReactNode; wide?: boolean; error?: string }) {
  const { help: showHelp } = useApp();
  return (
    <label className={'field' + (wide ? ' wide' : '')}>
      <span className="field-label">{t(label)}</span>
      {children}
      {error ? <span className="field-err">{error}</span> : showHelp && help ? <span className="field-help">{help}</span> : null}
    </label>
  );
}

/** Number input that selects its text on focus and moves to the next input on Enter */
export function NumIn(p: { value: any; onChange(v: string): void; step?: string; placeholder?: string; className?: string; autoFocus?: boolean; disabled?: boolean; name?: string; 'aria-label'?: string }) {
  return (
    <input
      inputMode="decimal" type="text" className={'in num ' + (p.className || '')} value={p.value ?? ''} placeholder={p.placeholder}
      autoFocus={p.autoFocus} disabled={p.disabled} name={p.name} aria-label={p['aria-label']}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => p.onChange(e.target.value.replace(/[^0-9.\-]/g, ''))}
      onKeyDown={enterNext}
    />
  );
}

export function enterNext(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Enter' || e.shiftKey || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  const all = [...document.querySelectorAll<HTMLElement>('main input:not([disabled]):not([type=checkbox]), main select:not([disabled]), main [data-enter-target]')]
    .filter((x) => x.offsetParent !== null);
  const i = all.indexOf(e.currentTarget as HTMLElement);
  if (i >= 0 && all[i + 1]) { e.preventDefault(); all[i + 1].focus(); }
}

export function TextIn(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" {...p} className={'in ' + (p.className || '')} onKeyDown={p.onKeyDown || enterNext} />;
}

export function Sel({ value, onChange, options, placeholder, className, ...rest }: {
  value: any; onChange(v: string): void; options: { value: any; label: string }[]; placeholder?: string; className?: string; 'aria-label'?: string; disabled?: boolean;
}) {
  return (
    <select className={'in ' + (className || '')} value={value ?? ''} onChange={(e) => onChange(e.target.value)} onKeyDown={enterNext as any} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Seg({ value, onChange, options }: { value: any; onChange(v: any): void; options: { value: any; label: string }[] }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button type="button" key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)}>
      <span className="knob" />{label && <span>{label}</span>}
    </button>
  );
}

// ============================================================ party picker (type to find, or add new on the spot)
export const kindLabel = (k: string) => (KIND_TERM[k] ? tm(KIND_TERM[k]) : k);

export function PartyPicker({ kind, kinds, value, onChange, placeholder, autoFocus, allowNew = true, name }: {
  kind?: string; kinds?: string[]; value: any; onChange(id: number | null): void; placeholder?: string; autoFocus?: boolean; allowNew?: boolean; name?: string;
}) {
  const { lk, run, reload } = useApp();
  const ks = kinds || (kind ? [kind] : null);
  const list = useMemo(() => lk.parties.filter((p) => p.active && (!ks || ks.includes(p.kind))), [lk.parties, ks?.join()]);
  const sel = lk.parties.find((p) => p.id === Number(value));
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const r = s ? list.filter((p) => (p.name + ' ' + (p.name_ur || '') + ' ' + p.code + ' ' + (p.phone || '') + ' ' + (p.city || '')).toLowerCase().includes(s)) : list;
    return r.slice(0, 40);
  }, [q, list]);
  const canNew = allowNew && q.trim().length > 1 && !list.some((p) => p.name.toLowerCase() === q.trim().toLowerCase());
  const total = shown.length + (canNew ? 1 : 0);

  const pick = async (i: number) => {
    if (i < shown.length) { onChange(shown[i].id); setQ(''); setOpen(false); focusNext(); return; }
    if (canNew) {
      const k = ks?.[0] || 'farmer';
      const id = await run<number>('parties.save', { kind: k, name: q.trim() });
      if (id) { await reload(); onChange(id); setQ(''); setOpen(false); focusNext(); }
    }
  };
  const focusNext = () => setTimeout(() => {
    const el = ref.current; if (!el) return;
    enterNext({ key: 'Enter', currentTarget: el, target: el, shiftKey: false, preventDefault() {} } as any);
  }, 0);

  return (
    <div className="picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <input
        ref={ref} className="in" autoFocus={autoFocus} name={name} role="combobox" aria-expanded={open}
        placeholder={sel ? '' : placeholder || t('Search') + '…'}
        value={open ? q : sel ? `${nm(sel)}  ·  ${sel.code}` : ''}
        onFocus={() => { setOpen(true); setQ(''); setHi(0); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(total - 1, h + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && total) void pick(hi);
            else if (sel) focusNext();
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && (
        <div className="picker-list" role="listbox">
          {shown.map((p, i) => (
            <button type="button" key={p.id} role="option" aria-selected={i === hi} className={i === hi ? 'hi' : ''}
              onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => void pick(i)}>
              <span>{nm(p)}</span><small>{p.code}{p.city ? ' · ' + p.city : ''}</small>
            </button>
          ))}
          {canNew && (
            <button type="button" className={'new ' + (hi === shown.length ? 'hi' : '')} onMouseDown={(e) => e.preventDefault()} onClick={() => void pick(shown.length)}>
              + {t('Add')} “{q.trim()}” {ks?.[0] ? `(${kindLabel(ks[0])})` : ''}
            </button>
          )}
          {!total && <div className="picker-empty">{list.length ? 'No match' : `No ${ks ? kindLabel(ks[0]).toLowerCase() + 's' : 'parties'} yet — type a name to add one`}</div>}
        </div>
      )}
    </div>
  );
}

export function CropSel({ value, onChange, name }: { value: any; onChange(v: number): void; name?: string }) {
  const { lk } = useApp();
  return <Sel value={value} onChange={(v) => onChange(Number(v))} placeholder="—" aria-label={t('Crop')}
    options={lk.crops.filter((c) => c.active || c.id === Number(value)).map((c) => ({ value: c.id, label: nm(c) }))} {...(name ? { name } as any : {})} />;
}

export function AccountSel({ value, onChange, filter, placeholder }: { value: any; onChange(v: number): void; filter?: (a: any) => boolean; placeholder?: string }) {
  const { lk } = useApp();
  const accs = lk.accounts.filter((a) => !a.is_group && a.active && (!filter || filter(a)));
  return <Sel value={value} onChange={(v) => onChange(Number(v))} placeholder={placeholder ?? '—'} options={accs.map((a) => ({ value: a.id, label: `${a.code}  ${nm(a)}` }))} />;
}
export const isCashBank = (lk: Lookups) => {
  const banks = lk.accounts.find((a) => a.role === 'banks')?.id;
  return (a: any) => a.role === 'cash' || a.parent_id === banks;
};

// ============================================================ "where does this number come from"
const LEVEL_TONE: Record<string, string> = { shop: 'l0', crop: 'l1', group: 'l2', group_crop: 'l2', party: 'l3', party_crop: 'l3', doc: 'l4', line: 'l5' };
export function SourceChip({ src, children }: { src: { level: string; label: string; validFrom?: string | null }; children?: React.ReactNode }) {
  if (!src) return null;
  return (
    <span className={'chip ' + (LEVEL_TONE[src.level] || 'l0')} title={`${t('Where this number comes from')}: ${src.label}${src.validFrom ? ` (from ${src.validFrom})` : ''}`}>
      {children}<span className="chip-src">{src.label}</span>
    </span>
  );
}

export const METHOD_LABEL: Record<string, string> = {
  pct: '% of value', per_maund: 'Rs per maund', per_kg: 'Rs per kg', per_100kg: 'Rs per 100 kg', per_bag: 'Rs per bag', fixed_per_line: 'Rs per lot', fixed_per_doc: 'Rs per bill',
};
export const fmtRate = (method: string, value: number) =>
  method === 'pct' ? `${fmtNum(value, 3)}%` : `Rs ${fmtNum(value, 2)}${{ per_maund: '/maund', per_kg: '/kg', per_100kg: '/100kg', per_bag: '/bag', fixed_per_line: '/lot', fixed_per_doc: '/bill' }[method] || ''}`;

// ============================================================ layout bits
export function Page({ title, sub, actions, children, back }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; back?: string }) {
  const { go } = useApp();
  return (
    <section className="page">
      <header className="page-head">
        <div>
          {back && <button type="button" className="back" onClick={() => go(back)} aria-label={t('Go back')}>‹ {t('Go back')}</button>}
          <h1>{title}</h1>
          {sub && <div className="page-sub">{sub}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function Modal({ title, onClose, children, actions, wide }: { title: string; onClose(): void; children: React.ReactNode; actions?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button type="button" className="x" onClick={onClose} aria-label={t('Close')}>×</button></header>
        <div className="modal-body">{children}</div>
        {actions && <footer>{actions}</footer>}
      </div>
    </div>
  );
}

export function DateIn({ value, onChange, max }: { value: string; onChange(v: string): void; max?: string }) {
  return <input type="date" className="in" value={value || ''} max={max} onChange={(e) => onChange(e.target.value)} onKeyDown={enterNext} />;
}

export function useHotkeys(map: Record<string, (e: KeyboardEvent) => void>, deps: any[] = []) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      if (map[k]) { e.preventDefault(); map[k](e); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export { ApiError };

/** Small wheat-ear mark used as the app logo */
export function WheatMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M16 30V9" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <path d={`M16 ${23 - i * 4.5}c-4-.5-6-3-6.5-6.5 3.5.5 6 2.5 6.5 6.5z`} fill="currentColor" stroke="none" />
          <path d={`M16 ${23 - i * 4.5}c4-.5 6-3 6.5-6.5-3.5.5-6 2.5-6.5 6.5z`} fill="currentColor" stroke="none" />
        </g>
      ))}
      <path d="M16 9c0-3 0-5 0-7" />
    </svg>
  );
}
