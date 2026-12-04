// Weight and quality deductions on a lot (Katt, Watta, Other Katt …).
//
// Terminology (see terms.ts):
//   Gross Weight (Kul Wazan)  − Tare Weight (Khaali Wazan = bags × kg/bag)  = Net Weight (Saaf Wazan)
//   Gross Sale Amount = Net Weight × Auction Rate
// Deduction types are then applied IN THEIR CONFIGURED ORDER, separately for the
// farmer's settlement and for the buyer's settlement (a type may apply to one side
// or both). Each type is either
//   • a WEIGHT deduction  — physical kg, valued at the lot's auction rate, or
//   • an AMOUNT deduction — rupees directly.
// Each type works on its own base: the Net Weight / Gross Sale Amount, or what is
// left after the deductions before it ("running").
// Values resolve through the same levels as charges (line → party+crop → party →
// group+crop → group → crop → the type's own default), with validity dates.
import { roundStep, kg3, unitsFor, RateUnit, RoundMode } from './units';
import { Names, ResolveCtx, Rule, Source, pickRule, scopeLabel } from './charges';

export type DedKind = 'weight' | 'amount';
export type DedMethod =
  | 'kg_per_maund' | 'pct_weight' | 'kg_per_bag' | 'kg_per_lot'      // weight
  | 'pct_amount' | 'rs_per_maund' | 'rs_per_bag' | 'rs_per_lot';      // amount
export const WEIGHT_METHODS: DedMethod[] = ['kg_per_maund', 'pct_weight', 'kg_per_bag', 'kg_per_lot'];
export const AMOUNT_METHODS: DedMethod[] = ['pct_amount', 'rs_per_maund', 'rs_per_bag', 'rs_per_lot'];

export interface DedType {
  id: number; code: string; name: string; name_ur?: string; term_key?: string | null;
  kind: DedKind; method: DedMethod; value: number;
  base: 'net' | 'running';
  applies_farmer: number; applies_buyer: number;
  seq: number; round_kg: number; round_step: number; round_mode: RoundMode;
  enabled: number; active: number; help?: string;
}

export interface DedOverride { enabled?: boolean; method?: DedMethod; value?: number }

export interface DedLine {
  dedTypeId: number; code: string; name: string; kind: DedKind; method: DedMethod; value: number;
  kg: number; amount: number; enabled: boolean; source: Source;
}

export interface SideResult {
  deductions: DedLine[];
  kg: number;          // settlement weight after weight deductions
  amount: number;      // settlement amount = gross sale amount − all deductions
  dedAmount: number;   // total deducted (paisa)
}

export function resolveDed(t: DedType, rules: Rule[], c: ResolveCtx, n: Names, lineOv?: DedOverride) {
  let r = { enabled: !!t.enabled, method: t.method, value: t.value, source: { level: 'shop', label: 'Shop default' } as Source };
  const rule = pickRule(rules, `ded:${t.id}`, c);
  if (rule) {
    const m = rule.method as any;
    r = {
      enabled: !!rule.enabled,
      method: m && (t.kind === 'weight' ? WEIGHT_METHODS : AMOUNT_METHODS).includes(m) ? m : r.method,
      value: rule.value ?? r.value,
      source: { level: rule.scope, ruleId: rule.id, label: scopeLabel(rule, n), validFrom: rule.valid_from },
    };
  }
  if (lineOv && (lineOv.enabled !== undefined || lineOv.value !== undefined || lineOv.method !== undefined)) {
    r = { enabled: lineOv.enabled ?? r.enabled, method: lineOv.method ?? r.method, value: lineOv.value ?? r.value, source: { level: 'line', label: 'This line' } };
  }
  return r;
}

export interface LotIn {
  bags: number; netKg: number; grossAmount: number; rate: number; rateUnit: RateUnit; bagKg: number;
  extraKattKg?: number;  // one-off quality katt typed on the lot, added to the KATT type
}

/** Apply the deduction types (sorted by seq) for one side of the settlement. */
export function applyDeductions(types: DedType[], side: 'farmer' | 'buyer', lot: LotIn, rules: Rule[], ctx: ResolveCtx, n: Names,
  maundKg: number, lineRoundStep: number, lineOv: Record<string, DedOverride> = {}): SideResult {
  let kg = lot.netKg, amt = lot.grossAmount;
  const out: DedLine[] = [];
  const valueKg = (k: number) => roundStep(unitsFor(lot.rateUnit, k, 0, maundKg, lot.bagKg) * lot.rate * 100, lineRoundStep || 1);
  for (const t of [...types].sort((a, b) => a.seq - b.seq || a.id - b.id)) {
    if (!t.active) continue;
    if (side === 'farmer' ? !t.applies_farmer : !t.applies_buyer) continue;
    const r = resolveDed(t, rules, ctx, n, lineOv[t.id]);
    const extra = t.code === 'KATT' ? Number(lot.extraKattKg) || 0 : 0;
    const line: DedLine = { dedTypeId: t.id, code: t.code, name: t.name, kind: t.kind, method: r.method, value: r.value, kg: 0, amount: 0, enabled: r.enabled, source: r.source };
    if (!r.enabled && !extra) { out.push(line); continue; }
    const v = r.enabled ? Number(r.value) || 0 : 0;
    if (t.kind === 'weight') {
      const baseKg = t.base === 'running' ? kg : lot.netKg;
      let k = 0;
      switch (r.method) {
        case 'pct_weight': k = baseKg * v / 100; break;
        case 'kg_per_bag': k = (lot.bags || 0) * v; break;
        case 'kg_per_lot': k = v; break;
        default: k = (baseKg / maundKg) * v;
      }
      k = roundKg(k + extra, t.round_kg || 0.001, t.round_mode);
      k = Math.min(k, kg);                        // never below zero weight
      line.kg = k; line.amount = Math.min(valueKg(k), amt);
      kg = kg3(kg - k);
    } else {
      const baseAmt = t.base === 'running' ? amt : lot.grossAmount;
      const baseKg = t.base === 'running' ? kg : lot.netKg;
      let a = 0;
      switch (r.method) {
        case 'pct_amount': a = baseAmt * v / 100; break;
        case 'rs_per_maund': a = (baseKg / maundKg) * v * 100; break;
        case 'rs_per_bag': a = (lot.bags || 0) * v * 100; break;
        case 'rs_per_lot': a = v * 100; break;
      }
      line.amount = Math.min(Math.max(0, roundStep(a, t.round_step || 1, t.round_mode)), amt);
    }
    amt -= line.amount;
    out.push(line);
  }
  return { deductions: out, kg, amount: amt, dedAmount: lot.grossAmount - amt };
}

export function roundKg(k: number, step: number, mode: RoundMode = 'nearest') {
  if (!step || step <= 0) step = 0.001;
  const q = Math.round((k / step) * 1e6) / 1e6;
  const r = mode === 'up' ? Math.ceil(q) : mode === 'down' ? Math.floor(q) : Math.round(q);
  return kg3(r * step);
}

export const DED_METHOD_LABEL: Record<DedMethod, string> = {
  kg_per_maund: 'kg per maund', pct_weight: '% of weight', kg_per_bag: 'kg per bag', kg_per_lot: 'kg per lot',
  pct_amount: '% of amount', rs_per_maund: 'Rs per maund', rs_per_bag: 'Rs per bag', rs_per_lot: 'Rs per lot',
};
