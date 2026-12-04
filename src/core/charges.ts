// Charges & deductions engine.
//
// A value for any charge (commission, fee, deduction) or weight cut is found by
// walking from the most specific level to the least specific one:
//
//   line  →  document  →  party+crop  →  party  →  group+crop  →  group  →  crop  →  shop default
//
// The first level that says something wins. Rules at the rule levels can carry a
// validity period (valid from / to, matched against the sale date) and can switch
// a charge OFF ("exempt"). Every computed amount remembers where its value came
// from (`source`) so the screens can show "2% · from Crop: Wheat".
import { roundStep, unitsFor, RateUnit, RoundMode } from './units';

export type Method =
  | 'pct' | 'per_maund' | 'per_kg' | 'per_100kg' | 'per_bag' | 'fixed_per_line' | 'fixed_per_doc';

export const METHODS: Method[] = ['pct', 'per_maund', 'per_kg', 'per_100kg', 'per_bag', 'fixed_per_line', 'fixed_per_doc'];

export interface Slab { upTo: number | null; value: number }

export interface ChargeType {
  id: number; code: string; name: string; name_ur?: string;
  side: 'farmer' | 'buyer';
  method: Method; value: number; slabs?: Slab[] | null;
  min_amt: number; max_amt: number;            // paisa, 0 = none
  round_step: number; round_mode: RoundMode;
  payee_kind: 'account' | 'party' | 'line_broker';
  category?: string; base?: 'gross' | 'after_deductions';
  account_id?: number | null; payee_party_id?: number | null;
  enabled: number; active: number; sort: number; print_on_bill: number; editable_on_entry: number;
  help?: string;
}

export type Scope = 'crop' | 'group' | 'group_crop' | 'party' | 'party_crop';
export const SCOPE_RANK: Record<string, number> = {
  shop: 1, crop: 2, group: 3, group_crop: 4, party: 5, party_crop: 6, doc: 7, line: 8,
};

export interface Rule {
  id: number; target: string; scope: Scope;
  crop_id?: number | null; group_id?: number | null; party_id?: number | null;
  valid_from?: string | null; valid_to?: string | null;
  enabled: number; method?: Method | null; value?: number | null; slabs?: Slab[] | null;
  min_amt?: number | null; max_amt?: number | null; note?: string | null;
}

/** An override typed by a person on a document or a line */
export interface Override { enabled?: boolean; method?: Method; value?: number; slabs?: Slab[] | null }

export interface Source { level: keyof typeof SCOPE_RANK; ruleId?: number; label: string; validFrom?: string | null }

export interface ResolveCtx { partyId?: number | null; groupId?: number | null; cropId?: number | null; date: string }

export interface Names { crop(id: number): string; party(id: number): string; group(id: number): string }

export interface Resolved {
  enabled: boolean; method: Method; value: number; slabs: Slab[] | null;
  min: number; max: number; source: Source;
}

export function ruleMatches(r: Rule, c: ResolveCtx): boolean {
  if (r.valid_from && c.date < r.valid_from) return false;
  if (r.valid_to && c.date > r.valid_to) return false;
  switch (r.scope) {
    case 'crop': return !!c.cropId && r.crop_id === c.cropId;
    case 'group': return !!c.groupId && r.group_id === c.groupId;
    case 'group_crop': return !!c.groupId && !!c.cropId && r.group_id === c.groupId && r.crop_id === c.cropId;
    case 'party': return !!c.partyId && r.party_id === c.partyId;
    case 'party_crop': return !!c.partyId && !!c.cropId && r.party_id === c.partyId && r.crop_id === c.cropId;
  }
  return false;
}

export function scopeLabel(r: { scope: string; crop_id?: any; group_id?: any; party_id?: any }, n: Names): string {
  switch (r.scope) {
    case 'crop': return `Crop: ${n.crop(r.crop_id)}`;
    case 'group': return `Group: ${n.group(r.group_id)}`;
    case 'group_crop': return `Group + crop: ${n.group(r.group_id)} · ${n.crop(r.crop_id)}`;
    case 'party': return `Party: ${n.party(r.party_id)}`;
    case 'party_crop': return `Party + crop: ${n.party(r.party_id)} · ${n.crop(r.crop_id)}`;
    case 'doc': return 'This bill';
    case 'line': return 'This line';
    default: return 'Shop default';
  }
}

/** Most specific matching rule; ties broken by the latest valid-from, then newest rule. */
export function pickRule(rules: Rule[], target: string, c: ResolveCtx): Rule | undefined {
  let best: Rule | undefined;
  for (const r of rules) {
    if (r.target !== target || !ruleMatches(r, c)) continue;
    if (!best) { best = r; continue; }
    const a = SCOPE_RANK[r.scope], b = SCOPE_RANK[best.scope];
    if (a > b || (a === b && ((r.valid_from || '') > (best.valid_from || '') ||
      ((r.valid_from || '') === (best.valid_from || '') && r.id > best.id)))) best = r;
  }
  return best;
}

export function resolveCharge(ct: ChargeType, rules: Rule[], c: ResolveCtx, n: Names,
  docOv?: Override, lineOv?: Override): Resolved {
  let res: Resolved = {
    enabled: !!ct.enabled, method: ct.method, value: ct.value, slabs: ct.slabs || null,
    min: ct.min_amt || 0, max: ct.max_amt || 0, source: { level: 'shop', label: 'Shop default' },
  };
  const r = pickRule(rules, `charge:${ct.id}`, c);
  if (r) {
    res = {
      enabled: !!r.enabled,
      method: (r.method as Method) || res.method,
      value: r.value ?? res.value,
      slabs: r.slabs !== undefined && r.slabs !== null ? r.slabs : (r.value != null ? null : res.slabs),
      min: r.min_amt ?? res.min, max: r.max_amt ?? res.max,
      source: { level: r.scope, ruleId: r.id, label: scopeLabel(r, n), validFrom: r.valid_from },
    };
  }
  for (const [ov, level] of [[docOv, 'doc'], [lineOv, 'line']] as const) {
    if (!ov || isEmptyOv(ov)) continue;
    res = {
      ...res,
      enabled: ov.enabled ?? res.enabled,
      method: ov.method ?? res.method,
      value: ov.value ?? res.value,
      slabs: ov.slabs !== undefined ? ov.slabs : (ov.value != null ? null : res.slabs),
      source: { level, label: level === 'doc' ? 'This bill' : 'This line' },
    };
  }
  // fixed_per_doc charges cannot be turned into per-line methods by a line override & vice versa
  return res;
}

const isEmptyOv = (o: Override) => o.enabled === undefined && o.method === undefined && o.value === undefined && o.slabs === undefined;

/** Quantity a method charges on (pct: rupees of value; others: physical units) */
export function qtyFor(method: Method, l: { amount: number; netKg: number; bags: number }, maundKg: number): number {
  switch (method) {
    case 'pct': return l.amount / 100;              // rupees
    case 'per_maund': return l.netKg / maundKg;
    case 'per_kg': return l.netKg;
    case 'per_100kg': return l.netKg / 100;
    case 'per_bag': return l.bags;
    default: return 1;
  }
}

/** Slabs are "whole quantity at the matching slab's value": first slab whose upTo ≥ qty. */
export function slabValue(slabs: Slab[] | null, qty: number, fallback: number): number {
  if (!slabs || !slabs.length) return fallback;
  const sorted = [...slabs].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  for (const s of sorted) if (s.upTo === null || s.upTo === undefined || qty <= s.upTo) return s.value;
  return sorted[sorted.length - 1].value;
}

export interface ChargeLine {
  chargeTypeId: number; code: string; name: string; side: 'farmer' | 'buyer';
  method: Method; value: number; qty: number; amount: number; // paisa
  enabled: boolean; skipped?: string; source: Source;
}

/** Compute one charge on one line (or on a document when method is fixed_per_doc). */
export function computeCharge(ct: ChargeType, res: Resolved,
  basis: { amount: number; netKg: number; bags: number; hasBroker?: boolean },
  maundKg: number): ChargeLine {
  const base: ChargeLine = {
    chargeTypeId: ct.id, code: ct.code, name: ct.name, side: ct.side,
    method: res.method, value: res.value, qty: 0, amount: 0, enabled: res.enabled, source: res.source,
  };
  if (!res.enabled) return { ...base, skipped: 'off' };
  if (ct.payee_kind === 'line_broker' && !basis.hasBroker) return { ...base, enabled: false, skipped: 'no broker' };
  const qty = qtyFor(res.method, basis, maundKg);
  const value = slabValue(res.slabs, qty, res.value);
  let amt = res.method === 'pct' ? (basis.amount * value) / 100 : qty * value * 100;
  if (amt > 0 && res.min > 0 && amt < res.min) amt = res.min;
  if (res.max > 0 && amt > res.max) amt = res.max;
  amt = roundStep(amt, ct.round_step || 1, ct.round_mode || 'nearest');
  return { ...base, value, qty: Math.round(qty * 1000) / 1000, amount: Math.max(0, amt) };
}

// ---------------------------------------------------------------- tare (Khaali Wazan)

/** Tare kg per bag for a lot: line → party+crop → party → group+crop → group → crop → shop setting */
export function resolveTare(rules: Rule[], c: ResolveCtx, n: Names, shopTare: number, lineTare?: number | null): { value: number; src: Source } {
  if (lineTare !== undefined && lineTare !== null && !Number.isNaN(Number(lineTare))) return { value: Number(lineTare), src: { level: 'line', label: 'This line' } };
  const r = pickRule(rules, 'weight:tare', c);
  if (!r) return { value: Number(shopTare) || 0, src: { level: 'shop', label: 'Shop default' } };
  return { value: r.enabled ? Number(r.value) || 0 : 0, src: { level: r.scope, ruleId: r.id, label: scopeLabel(r, n) + (r.enabled ? '' : ' (none)'), validFrom: r.valid_from } };
}

export function lineAmount(netKg: number, bags: number, rate: number, unit: RateUnit, maundKg: number, bagKg: number, step = 1): number {
  return roundStep(unitsFor(unit, netKg, bags, maundKg, bagKg) * rate * 100, step || 1);
}
