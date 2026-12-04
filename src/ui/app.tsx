import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Api, ApiError, connect, getDeviceMode, setDeviceMode } from './transport';
import { Ctx, AppCtx, AskOpts, Lookups, Btn, Modal, TextIn, useHotkeys, WheatMark } from './kit';
import { setLang as applyLang, setTermConfig, t } from './i18n';
import { Home } from './pages/home';
import { SalesList, SaleEditor, SaleView } from './pages/sale';
import { BillsList, BillEditor, BillView } from './pages/bill';
import { MoneyEntry, VoucherView, VouchersList } from './pages/money';
import { PartiesList, PartyKhata } from './pages/parties';
import { Reports } from './pages/reports';
import { Settings } from './pages/settings';
import { Setup } from './pages/setup';

const NAV: { to: string; label: string; icon: string; key?: string }[] = [
  { to: 'home', label: 'Home', icon: '⌂' },
  { to: 'sale/new', label: 'New sale', icon: '✚', key: 'F2' },
  { to: 'bills', label: 'Farmer Sale Statement', icon: '▤', key: 'F3' },
  { to: 'money', label: 'Money', icon: '₨', key: 'F4' },
  { to: 'parties', label: 'Party Ledger', icon: '☰', key: 'F6' },
  { to: 'reports', label: 'Reports', icon: '▦', key: 'F7' },
  { to: 'settings', label: 'Settings', icon: '⚙' },
];

const getRoute = () => location.hash.replace(/^#\/?/, '') || 'home';

export function App() {
  const [api, setApi] = useState<Api | null>(null);
  const [fatal, setFatal] = useState<string>('');
  const [lk, setLk] = useState<Lookups | null>(null);
  const [route, setRoute] = useState(getRoute());
  const [lang, setLangS] = useState<'en' | 'ur'>('en');
  const [help, setHelpS] = useState(true);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const [asking, setAsking] = useState<(AskOpts & { resolve(v: string | null): void }) | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    connect().then(setApi).catch((e) => setFatal(String(e?.message || e)));
    const h = () => { setRoute(getRoute()); setMenuOpen(false); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  const reload = useCallback(async () => {
    if (!api) return;
    try {
      const l = await api.call<Lookups>('meta.lookups');
      setTermConfig(l.terms);
      setLk(l);
      applyLang(l.settings.lang); setLangS(l.settings.lang); setHelpS(l.settings.helpMode !== false);
    } catch (e: any) { setFatal(e.message); if (e.code === 'PIN' || e.code === 'OFFLINE') setFatal(e.code); }
  }, [api]);
  useEffect(() => { void reload(); }, [reload]);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), kind === 'err' ? 7000 : 3200);
  }, []);
  const ask = useCallback((o: AskOpts) => new Promise<string | null>((resolve) => setAsking({ ...o, resolve })), []);

  const ctx: AppCtx | null = useMemo(() => {
    if (!api || !lk) return null;
    const run = async (fn: string, args: any = {}, opts: { quiet?: boolean } = {}) => {
      try {
        return await api.call(fn, args);
      } catch (e: any) {
        if (e instanceof ApiError && e.code === 'CONFIRM') {
          const ok = await ask({ title: 'Please check', body: <ul className="warn-list">{(e.extra?.warnings || [e.message]).map((w: string) => <li key={w}>{w}</li>)}</ul>, ok: t('Yes, save'), cancel: t('Go back') });
          if (ok !== null) return run(fn, { ...args, confirm: true }, opts);
          return undefined;
        }
        if (!opts.quiet) toast(e.message, 'err');
        return undefined;
      }
    };
    return {
      api, lk, reload, route, go: (r: string) => { location.hash = '#/' + r; },
      lang, help, toast, run, ask,
      setLang: async (l) => { await run('settings.save', { lang: l }); await reload(); },
      setHelp: async (b) => { setHelpS(b); await run('settings.save', { helpMode: b }); },
    };
  }, [api, lk, route, lang, help, reload, toast, ask]);

  useHotkeys({
    F2: () => (location.hash = '#/sale/new'), F3: () => (location.hash = '#/bills'), F4: () => (location.hash = '#/money'),
    F6: () => (location.hash = '#/parties'), F7: () => (location.hash = '#/reports'), 'Ctrl+K': () => setSearchOpen(true), F1: () => ctx?.setHelp(!help),
  }, [ctx, help]);

  if (fatal === 'PIN' || fatal === 'OFFLINE') return <ConnectProblem code={fatal} />;
  if (fatal) return <div className="boot"><h1>Mandi Khata</h1><p className="err">{fatal}</p></div>;
  if (!ctx) return <div className="boot"><h1>Mandi Khata</h1><p>Opening the books…</p></div>;
  if (!lk!.settings.setupDone) return <Ctx.Provider value={ctx}><Setup /></Ctx.Provider>;

  const [r0, r1, r2] = route.split('?')[0].split('/');
  const qs = new URLSearchParams(route.split('?')[1] || '');
  let page: React.ReactNode;
  switch (r0) {
    case 'sales': page = <SalesList />; break;
    case 'sale': page = r1 === 'new' ? <SaleEditor key="new" /> : r2 === 'edit' ? <SaleEditor key={'e' + r1} id={Number(r1)} /> : <SaleView id={Number(r1)} />; break;
    case 'bills': page = <BillsList />; break;
    case 'bill': page = r1 === 'new' ? <BillEditor key={'n' + qs.get('farmer')} farmerId={Number(qs.get('farmer')) || undefined} /> : r2 === 'edit' ? <BillEditor key={'e' + r1} id={Number(r1)} /> : <BillView id={Number(r1)} />; break;
    case 'money': page = r1 ? <MoneyEntry key={r1 + route} kind={r1 as any} partyId={Number(qs.get('party')) || undefined} /> : <VouchersList />; break;
    case 'voucher': page = <VoucherView id={Number(r1)} />; break;
    case 'parties': page = <PartiesList kind={r1} />; break;
    case 'party': page = <PartyKhata key={r1} id={Number(r1)} />; break;
    case 'reports': page = <Reports tab={r1 || 'daily_summary'} />; break;
    case 'settings': page = <Settings tab={r1 || 'charges'} />; break;
    default: page = <Home />;
  }
  const active = (to: string) => (to === 'home' ? r0 === 'home' || !r0 : to.startsWith(r0) || (to === 'parties' && r0 === 'party') || (to === 'bills' && r0 === 'bill') || (to === 'money' && r0 === 'voucher') || (to === 'sale/new' && (r0 === 'sale' || r0 === 'sales')));

  return (
    <Ctx.Provider value={ctx}>
      <div className={'shell' + (menuOpen ? ' menu-open' : '')}>
        <aside className="rail">
          <div className="brand">
            <span className="brand-mark" aria-hidden><WheatMark /></span>
            <div><b>{lk!.settings.shopName}</b><small>Mandi Khata</small></div>
          </div>
          <nav>
            {NAV.map((n) => (
              <a key={n.to} href={'#/' + n.to} className={active(n.to) ? 'on' : ''}>
                <span className="ico" aria-hidden>{n.icon}</span><span>{t(n.label)}</span>{n.key && <kbd>{n.key}</kbd>}
              </a>
            ))}
          </nav>
          <div className="rail-foot">
            <button type="button" onClick={() => setSearchOpen(true)} className="rail-search">{t('Search')} <kbd>Ctrl K</kbd></button>
            <div className="rail-toggles">
              <button type="button" onClick={() => ctx.setLang(lang === 'en' ? 'ur' : 'en')} aria-label={t('Language')}>{lang === 'en' ? 'اردو' : 'English'}</button>
              <button type="button" onClick={() => ctx.setHelp(!help)} aria-pressed={help} title="F1">{help ? '? ' + t('Help') + ': ' + t('On') : '? ' + t('Help') + ': ' + t('Off')}</button>
            </div>
            <small className="where">{api!.kind === 'remote' ? 'Connected to shop computer' : api!.kind === 'ipc' ? 'Saved on this computer' : 'Saved on this device'}</small>
          </div>
        </aside>
        <div className="topbar">
          <button type="button" className="menu-btn" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">☰</button>
          <b>{lk!.settings.shopName}</b>
          <button type="button" className="menu-btn" onClick={() => setSearchOpen(true)} aria-label={t('Search')}>⌕</button>
        </div>
        <main>{page}</main>
        <nav className="tabbar">
          {[NAV[0], NAV[2], NAV[1], NAV[4], NAV[3]].map((n) => (
            <a key={n.to} href={'#/' + n.to} className={(active(n.to) ? 'on ' : '') + (n.to === 'sale/new' ? 'big' : '')}>
              <span className="ico" aria-hidden>{n.icon}</span><span>{t(n.to === 'sale/new' ? 'Sale' : n.label)}</span>
            </a>
          ))}
        </nav>
        {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      </div>
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} />}
      {asking && (
        <AskModal o={asking} done={(v) => { asking.resolve(v); setAsking(null); }} />
      )}
      <div className="toasts" aria-live="polite">{toasts.map((x) => <div key={x.id} className={'toast ' + x.kind}>{x.msg}</div>)}</div>
    </Ctx.Provider>
  );
}

function AskModal({ o, done }: { o: AskOpts; done(v: string | null): void }) {
  const [v, setV] = useState(o.input ?? '');
  return (
    <Modal title={o.title} onClose={() => done(null)} actions={<>
      <Btn kind="ghost" onClick={() => done(null)}>{o.cancel || t('Go back')}</Btn>
      <Btn kind={o.danger ? 'danger' : 'primary'} autoFocus onClick={() => done(v)}>{o.ok || 'OK'}</Btn>
    </>}>
      {o.body}
      {o.input !== undefined && <TextIn autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(v); }} placeholder="Reason (optional)" />}
    </Modal>
  );
}

function SearchPalette({ onClose }: { onClose(): void }) {
  const ctx = React.useContext(Ctx);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<any[]>([]);
  const [hi, setHi] = useState(0);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { inp.current?.focus(); }, []);
  useEffect(() => {
    const id = setTimeout(async () => setRes((await ctx.run<any[]>('search', { q }, { quiet: true })) || []), 120);
    return () => clearTimeout(id);
  }, [q]);
  const open = (r: any) => {
    onClose();
    ctx.go(r.type === 'party' ? `party/${r.id}` : r.type === 'sale' ? `sale/${r.id}` : r.type === 'bill' ? `bill/${r.id}` : `voucher/${r.id}`);
  };
  return (
    <Modal title={t('Search')} onClose={onClose}>
      <input ref={inp} className="in big" placeholder="Name, phone, P-12, FB-3 …" value={q}
        onChange={(e) => { setQ(e.target.value); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHi((h) => Math.min(res.length - 1, h + 1));
          if (e.key === 'ArrowUp') setHi((h) => Math.max(0, h - 1));
          if (e.key === 'Enter' && res[hi]) open(res[hi]);
        }} />
      <div className="search-res">
        {res.map((r, i) => (
          <button type="button" key={r.type + r.id} className={i === hi ? 'hi' : ''} onClick={() => open(r)}>
            <b>{r.title}</b><small>{r.sub}</small>
          </button>
        ))}
        {q && !res.length && <p className="muted">Nothing found for “{q}”.</p>}
      </div>
    </Modal>
  );
}

function ConnectProblem({ code }: { code: string }) {
  const m = getDeviceMode();
  const [url, setUrl] = useState(m.url || ((window as any).__MANDI_SERVED__ ? location.origin : 'http://192.168.1.10:7350'));
  const [pin, setPin] = useState(m.pin || '');
  return (
    <div className="boot">
      <h1>Mandi Khata</h1>
      <p>{code === 'PIN' ? 'Enter the PIN shown on the shop computer (Settings → Devices).' : 'Cannot reach the shop computer. Check that it is on, the app is open, and this phone is on the shop Wi-Fi.'}</p>
      <div className="form-col">
        {!(window as any).__MANDI_SERVED__ && <label className="field"><span className="field-label">Shop computer address</span><input className="in" value={url} onChange={(e) => setUrl(e.target.value)} /></label>}
        <label className="field"><span className="field-label">PIN</span><input className="in" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
        <div className="row">
          <Btn kind="primary" onClick={() => { setDeviceMode({ mode: 'remote', url, pin }); location.reload(); }}>Connect</Btn>
          {!(window as any).__MANDI_SERVED__ && <Btn kind="ghost" onClick={() => { setDeviceMode({ mode: 'local' }); location.reload(); }}>Use this phone's own books</Btn>}
        </div>
      </div>
    </div>
  );
}
