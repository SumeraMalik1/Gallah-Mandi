// First-run data: chart of accounts, typical charge heads and crops.
// All values are starting examples only — every one is editable in Settings.
import { Db } from './db';

export interface Settings {
  shopName: string;
  shopNameUr: string;
  owner: string;
  phone: string;
  address: string;
  maundKg: number;
  moneyDecimals: 0 | 2;
  lang: 'en' | 'ur';
  setupDone: boolean;
  lockDate: string;
  autoFarmerBill: boolean;
  defaultTareKg: number;
  defaultKattMethod: 'per_maund' | 'pct';
  defaultKattValue: number;
  warnNegativeCash: boolean;
  helpMode: boolean;
  lanPin: string;
  fyStartMonth: number;
  lineRoundStep: number;
}

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'My Commission Shop',
  shopNameUr: '',
  owner: '',
  phone: '',
  address: '',
  maundKg: 40,
  moneyDecimals: 0,
  lang: 'en',
  setupDone: false,
  lockDate: '',
  autoFarmerBill: false,
  defaultTareKg: 0,
  defaultKattMethod: 'per_maund',
  defaultKattValue: 0,
  warnNegativeCash: true,
  helpMode: true,
  lanPin: '',
  fyStartMonth: 7,
  lineRoundStep: 100,
};

// [code, name, urdu, type, parentCode|null, isGroup, role]
const COA: [string, string, string, string, string | null, number, string | null][] = [
  ['1000', 'Assets', 'اثاثے', 'asset', null, 1, null],
  ['1100', 'Cash in hand', 'نقد (گلہ)', 'asset', '1000', 0, 'cash'],
  ['1110', 'Bank accounts', 'بینک', 'asset', '1000', 1, 'banks'],
  ['1111', 'Bank', 'بینک اکاؤنٹ', 'asset', '1110', 0, 'bank'],
  ['1200', 'Buyers (Beopari) — receivable', 'بیوپاری (لینا)', 'asset', '1000', 1, 'buyers'],
  ['1300', 'Other receivables', 'دیگر وصولی', 'asset', '1000', 1, 'others'],
  ['2000', 'Liabilities', 'واجبات', 'liability', null, 1, null],
  ['2100', 'Farmers (Zameendar) — payable', 'زمیندار (دینا)', 'liability', '2000', 1, 'farmers'],
  ['2200', 'Brokers (Dalal)', 'دلال', 'liability', '2000', 1, 'brokers'],
  ['2300', 'Labour (Palledar / Mazdoor)', 'پلے دار / مزدور', 'liability', '2000', 1, 'labour'],
  ['2400', 'Suppliers', 'سپلائر', 'liability', '2000', 1, 'suppliers'],
  ['2600', 'Transporters', 'ٹرانسپورٹر', 'liability', '2000', 1, 'transporters'],
  ['2700', 'Employees (Mulazim)', 'ملازمین', 'liability', '2000', 1, 'employees'],
  ['2500', 'Market committee fee payable', 'مارکیٹ کمیٹی فیس', 'liability', '2000', 0, 'market_fee'],
  ['2510', 'Taxes withheld payable', 'ٹیکس کٹوتی', 'liability', '2000', 0, 'tax'],
  ['2520', 'Charity (Dharmada) held', 'دھرمادہ', 'liability', '2000', 0, 'charity'],
  ['3000', 'Equity', 'سرمایہ', 'equity', null, 1, null],
  ['3100', 'Owner capital', 'مالک کا سرمایہ', 'equity', '3000', 0, 'capital'],
  ['3200', 'Owner drawings', 'مالک کی وصولی', 'equity', '3000', 0, 'drawings'],
  ['3300', 'Retained earnings', 'جمع شدہ منافع', 'equity', '3000', 0, 'retained'],
  ['3900', 'Opening balances', 'ابتدائی بیلنس', 'equity', '3000', 0, 'opening'],
  ['4000', 'Income', 'آمدن', 'income', null, 1, null],
  ['4100', 'Arhat (farmer commission)', 'آڑھت', 'income', '4000', 0, 'arhat'],
  ['4110', 'Dami (buyer commission)', 'دامی', 'income', '4000', 0, 'dami'],
  ['4120', 'Charges recovered', 'وصول شدہ خرچے', 'income', '4000', 0, 'charges_income'],
  ['4130', 'Deduction difference (buyer vs farmer)', 'کٹوتی کا فرق', 'income', '4000', 0, 'ded_diff'],
  ['4900', 'Other income', 'دیگر آمدن', 'income', '4000', 0, 'other_income'],
  ['5000', 'Expenses', 'اخراجات', 'expense', null, 1, null],
  ['5100', 'Labour paid', 'مزدوری', 'expense', '5000', 0, 'labour_exp'],
  ['5110', 'Shop rent', 'کرایہ دکان', 'expense', '5000', 0, null],
  ['5120', 'Electricity & utilities', 'بجلی', 'expense', '5000', 0, null],
  ['5130', 'Salaries (munshi, staff)', 'تنخواہ', 'expense', '5000', 0, 'salaries'],
  ['5140', 'Tea & guests', 'چائے پانی', 'expense', '5000', 0, null],
  ['5150', 'Discount allowed', 'رعایت', 'expense', '5000', 0, 'discount'],
  ['5160', 'Freight (karaya) paid', 'کرایہ گاڑی', 'expense', '5000', 0, 'freight'],
  ['5190', 'Miscellaneous', 'متفرق', 'expense', '5000', 0, null],
];

/** Which control account holds each kind of party */
export const PARTY_CONTROL: Record<string, string> = {
  farmer: 'farmers', buyer: 'buyers', broker: 'brokers', labour: 'labour', transporter: 'transporters', employee: 'employees',
  supplier: 'suppliers', other: 'others',
};

export function seedAccounts(db: Db) {
  const idOf: Record<string, number> = {};
  for (const [code, name, ur, type, parent, isGroup, role] of COA) {
    const ex = db.get<{ id: number }>('SELECT id FROM accounts WHERE code=?', [code]);
    if (ex) { idOf[code] = ex.id; continue; }
    idOf[code] = db.insert(
      'INSERT INTO accounts(code,name,name_ur,type,parent_id,is_group,role) VALUES(?,?,?,?,?,?,?)',
      [code, name, ur, type, parent ? idOf[parent] : null, isGroup, role],
    );
  }
}

// [code, category, name, urdu, side, method, value, roleOfAccount|'line_broker', round_step, help]
// Names follow the standard terminology; every value is only a starting example.
type ChargeSeed = [string, string, string, string, 'farmer' | 'buyer', string, number, string, number, string];
const CHARGES: ChargeSeed[] = [
  ['ARHAT', 'commission', 'Commission (Arhat)', 'آڑھت', 'farmer', 'pct', 2, 'arhat', 100,
    'Your commission from the farmer, usually a % of the sale value.'],
  ['MARKET_FEE', 'market_fee', 'Market Fee (Chungi)', 'منڈی فیس', 'farmer', 'pct', 0, 'market_fee', 100,
    'Market committee fee collected from the farmer and paid to the committee.'],
  ['MAZDOORI', 'labour', 'Labour Charges (Mazdoori)', 'مزدوری', 'farmer', 'per_bag', 10, 'charges_income', 100,
    'Labour for unloading, cleaning and filling, per bag.'],
  ['TULAI', 'weighing', 'Weighing Charges (Tulai)', 'تلائی', 'farmer', 'per_bag', 0, 'charges_income', 100,
    'Weighing charge per bag.'],
  ['BARDANA', 'packaging', 'Packaging Charges (Bardana)', 'باردانہ', 'farmer', 'per_bag', 0, 'charges_income', 100,
    'Bags, stitching and thread (sutli) charged to the farmer.'],
  ['DHARMADA', 'charity', 'Charity Deduction (Dharmada)', 'دھرمادہ', 'farmer', 'pct', 0, 'charity', 100,
    'Charitable or traditional market deduction, held until given away.'],
  ['DALALI', 'brokerage', 'Brokerage (Dalali)', 'دلالی', 'farmer', 'pct', 0.5, 'line_broker', 100,
    'Broker commission. Only applied on lines where a broker is chosen; credited to that broker.'],
  ['KARAYA', 'transport', 'Transportation Charges (Kiraya)', 'کرایہ', 'farmer', 'fixed_per_doc', 0, 'freight', 100,
    'Freight the shop paid on the farmer\'s behalf. Recovered once per statement.'],
  ['TAX_WHT', 'tax', 'Withholding tax', 'ود ہولڈنگ ٹیکس', 'farmer', 'pct', 0, 'tax', 1,
    'Tax deducted at source, if applicable to your shop.'],
  ['DAMI', 'buyer_commission', 'Buyer Commission (Dami)', 'دامی', 'buyer', 'pct', 1, 'dami', 100,
    'Commission the buyer pays to the shop, as a % of the purchase value.'],
  ['LOADING', 'labour', 'Loading Labour (Mazdoori)', 'لدائی', 'buyer', 'per_bag', 5, 'charges_income', 100,
    'Labour to load the buyer\'s vehicle, per bag.'],
  ['BUYER_MARKET_FEE', 'market_fee', 'Market Fee (buyer)', 'منڈی فیس (بیوپاری)', 'buyer', 'pct', 0, 'market_fee', 100,
    'Market fee when it is charged to the buyer instead of the farmer.'],
];

/** Adds any missing standard charge (by code) — new books get all, old books get the new ones. */
export function seedCharges(db: Db) {
  const fresh = Number(db.val('SELECT COUNT(*) FROM charge_types')) === 0;
  let sort = Number(db.val('SELECT COALESCE(MAX(sort),0) FROM charge_types')) + 1;
  for (const [code, category, name, ur, side, method, value, role, step, help] of CHARGES) {
    if (db.val('SELECT 1 FROM charge_types WHERE code=?', [code])) {
      db.run(`UPDATE charge_types SET category=? WHERE code=? AND category='other'`, [category, code]);
      continue;
    }
    if (!fresh && code !== 'DHARMADA') continue;
    const isBroker = role === 'line_broker';
    const acc = isBroker ? null : db.val('SELECT id FROM accounts WHERE role=?', [role]);
    db.run(
      `INSERT INTO charge_types(code,category,name,name_ur,side,method,value,round_step,payee_kind,account_id,enabled,help,sort)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [code, category, name, ur, side, method, value, step, isBroker ? 'line_broker' : 'account', acc, value > 0 ? 1 : 0, help, sort++],
    );
  }
}

// [code, term, name, urdu, kind, method, value, base, farmer, buyer, seq, help]
const DEDUCTIONS: [string, string, string, string, 'weight' | 'amount', string, number, 'net' | 'running', number, number, number, string][] = [
  ['KATT', 'd.katt', 'Quality Deduction (Katt)', 'کاٹ', 'weight', 'kg_per_maund', 0, 'net', 1, 1, 1,
    'Weight cut for moisture, dust or other quality reasons. Confirm the formula your market uses.'],
  ['WATTA', 'd.watta', 'Weight Adjustment (Watta)', 'وٹہ', 'weight', 'kg_per_maund', 0, 'running', 1, 1, 2,
    'A separate weight or quantity adjustment. Off until you set its formula.'],
  ['OTHER_KATT', 'd.other', 'Other Deduction (Other Katt)', 'دیگر کٹوتی', 'amount', 'rs_per_maund', 0, 'running', 1, 1, 3,
    'Any other approved deduction, in rupees.'],
];

export function seedDeductions(db: Db, s: Settings) {
  if (Number(db.val('SELECT COUNT(*) FROM deduction_types')) > 0) return;
  for (const [code, term, name, ur, kind, method, value, base, f, b, seq, help] of DEDUCTIONS) {
    // 1.0 books: the old shop-wide katt setting becomes the Katt default
    const v = code === 'KATT' ? Number(s.defaultKattValue) || value : value;
    const m = code === 'KATT' ? (s.defaultKattMethod === 'pct' ? 'pct_weight' : 'kg_per_maund') : method;
    db.run(`INSERT INTO deduction_types(code,term_key,name,name_ur,kind,method,value,base,applies_farmer,applies_buyer,seq,enabled,help)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, [code, term, name, ur, kind, m, v, base, f, b, seq, code === 'KATT' ? 1 : 0, help]);
  }
}

const CROPS: [string, string, string, number][] = [
  ['Wheat', 'گندم', 'maund', 0],
  ['Rice (Paddy)', 'دھان', 'maund', 0],
  ['Maize', 'مکئی', 'maund', 0],
  ['Cotton', 'کپاس', 'maund', 0],
  ['Sugarcane', 'گنا', 'maund', 0],
  ['Mustard', 'سرسوں', 'maund', 0],
];

export function seedCrops(db: Db) {
  if (Number(db.val('SELECT COUNT(*) FROM crops')) > 0) return;
  CROPS.forEach(([n, u, unit, bagKg], i) =>
    db.run('INSERT INTO crops(name,name_ur,rate_unit,bag_kg,sort) VALUES(?,?,?,?,?)', [n, u, unit, bagKg, i]));
}
