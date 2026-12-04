// Money, weight and rounding helpers. Money is always stored as integer paisa
// (1 rupee = 100 paisa) so that percentage charges never lose precision and
// every journal line is an exact integer. Weight is kept in kg with 3 decimals.

export type Paisa = number;

export const toPaisa = (rupees: number): Paisa => Math.round((rupees || 0) * 100);
export const toRupees = (p: Paisa): number => p / 100;

export type RoundMode = 'nearest' | 'up' | 'down';

/** Round a paisa amount to a step (in paisa): 1 = paisa, 100 = rupee, 500 = Rs 5 … */
export function roundStep(p: number, step = 1, mode: RoundMode = 'nearest'): Paisa {
  if (!step || step <= 1) step = 1;
  const q = p / step;
  // Guard against floating noise such as 12.499999999 when the true value is 12.5
  const qq = Math.round(q * 1e6) / 1e6;
  const r = mode === 'up' ? Math.ceil(qq) : mode === 'down' ? Math.floor(qq) : Math.round(qq);
  return r * step;
}

export const kg3 = (n: number) => Math.round((n || 0) * 1000) / 1000;

/** Group digits the Pakistani way: 12,34,567 */
export function groupPK(intStr: string): string {
  const neg = intStr.startsWith('-');
  const s = neg ? intStr.slice(1) : intStr;
  if (s.length <= 3) return (neg ? '-' : '') + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (neg ? '-' : '') + rest + ',' + last3;
}

/** Format paisa as rupees. decimals: 0 or 2 */
export function fmtMoney(p: Paisa, decimals = 0): string {
  const neg = p < 0;
  const abs = Math.abs(p);
  if (decimals === 0) {
    const r = Math.round(abs / 100);
    return (neg && r ? '-' : '') + groupPK(String(r));
  }
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return (neg ? '-' : '') + groupPK(String(whole)) + '.' + frac;
}

export function fmtNum(n: number, maxDec = 2): string {
  if (!isFinite(n)) return '0';
  const fixed = n.toFixed(maxDec).replace(/\.?0+$/, '');
  const [i, d] = fixed.split('.');
  return groupPK(i) + (d ? '.' + d : '');
}

/** 1012.5 kg with 40 kg maund → "25 M 12.5 Kg" (traditional mann–kg display) */
export function fmtMaund(kg: number, maundKg = 40): string {
  const neg = kg < 0;
  const a = Math.abs(kg3(kg));
  const m = Math.floor(a / maundKg + 1e-9);
  const rest = kg3(a - m * maundKg);
  return (neg ? '-' : '') + `${m} M ${fmtNum(rest, 3)} Kg`;
}

export type RateUnit = 'maund' | 'kg' | '100kg' | 'bag';

/** How many "rate units" a weight/bag quantity represents */
export function unitsFor(unit: RateUnit, netKg: number, bags: number, maundKg: number, bagKg: number): number {
  switch (unit) {
    case 'kg': return netKg;
    case '100kg': return netKg / 100;
    case 'bag': return bagKg > 0 ? netKg / bagKg : bags;
    default: return netKg / maundKg;
  }
}

export function today(): string {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function fmtDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}
