// Canonical terminology (from the shop's "Standardized Ghalla Mandi Domain Terminology").
//
// Rules this file implements:
//  • every business concept has ONE stable key (used in code and data) and one
//    standard English term;
//  • local names are ALIASES of that concept, never separate entities or fields;
//  • what the screens show is chosen per term (standard / local alias / custom),
//    separately for the English and Urdu views, and stored in settings — the
//    database itself only ever holds the stable keys.
// Entries marked `extra` are concepts this app needs that the standard does not list.

export interface Term {
  key: string; section: string; en: string; local: string[]; ur: string; def?: string; extra?: boolean;
  /** other English strings in the screens that mean this term */
  ui?: string[];
}

export const SECTIONS: Record<string, string> = {
  parties: 'Parties and business entities', txn: 'Agricultural transactions', weight: 'Weight and measurement',
  ded: 'Deductions and charges', acc: 'Accounting and financial management', settle: 'Settlement and financial calculations',
  reports: 'Reports and registers',
};

export const TERMS: Term[] = [
  // 1. Parties
  { key: 'party.farmer', section: 'parties', en: 'Farmer', local: ['Zamindar', 'Kashtkar'], ur: 'زمیندار', def: 'Person selling agricultural produce' },
  { key: 'party.buyer', section: 'parties', en: 'Buyer', local: ['Beopari', 'Kharidar'], ur: 'بیوپاری', def: 'Person or business purchasing produce' },
  { key: 'party.agent', section: 'parties', en: 'Commission Agent', local: ['Arhti', 'Aadhati'], ur: 'آڑھتی', def: 'Business intermediary handling agricultural sales (this shop)' },
  { key: 'party.supplier', section: 'parties', en: 'Supplier', local: [], ur: 'سپلائر', def: 'Provider of goods or services' },
  { key: 'party.labour', section: 'parties', en: 'Labourer', local: ['Mazdoor'], ur: 'مزدور', def: 'Person performing loading, unloading, or other labour', ui: ['Labour'] },
  { key: 'party.transporter', section: 'parties', en: 'Transporter', local: [], ur: 'ٹرانسپورٹر', def: 'Person or company providing transportation' },
  { key: 'party.market_committee', section: 'parties', en: 'Market Committee', local: ['Mandi Committee'], ur: 'منڈی کمیٹی', def: 'Relevant market administration' },
  { key: 'party.employee', section: 'parties', en: 'Employee', local: ['Mulazim'], ur: 'ملازم', def: 'Shop employee' },
  { key: 'party.godown', section: 'parties', en: 'Godown', local: ['Godam'], ur: 'گودام', def: 'Storage facility' },
  { key: 'party.broker', section: 'parties', en: 'Broker', local: ['Dalal'], ur: 'دلال', def: 'Middleman paid a brokerage on a lot', extra: true },
  { key: 'party.other', section: 'parties', en: 'Other', local: [], ur: 'دیگر', extra: true },
  // 2. Transactions
  { key: 'txn.auction', section: 'txn', en: 'Auction', local: ['Boli', 'Neelami'], ur: 'بولی', def: 'Process of determining the selling price' },
  { key: 'txn.purchase', section: 'txn', en: 'Purchase', local: ['Kharid'], ur: 'خرید', def: 'Purchase of agricultural produce' },
  { key: 'txn.sale', section: 'txn', en: 'Sale', local: ['Bikri', 'Farokht'], ur: 'بکری', def: 'Sale of agricultural produce', ui: ['Sales'] },
  { key: 'txn.lot', section: 'txn', en: 'Lot', local: [], ur: 'لاٹ', def: 'Identifiable quantity of produce offered for sale' },
  { key: 'txn.sale_statement', section: 'txn', en: 'Farmer Sale Statement', local: ['Bikri Patti'], ur: 'بکری پٹی', def: "Statement of a farmer's sale and settlement", ui: ['Sale Statement'] },
  { key: 'txn.purchase_statement', section: 'txn', en: 'Buyer Purchase Statement', local: ['Kharid Bill'], ur: 'خرید بل', def: "Statement of a buyer's purchase and charges", ui: ['Purchase Statement'] },
  { key: 'txn.auction_rate', section: 'txn', en: 'Auction Rate', local: ['Boli Rate'], ur: 'بولی ریٹ', def: 'Agreed price per measurement unit', ui: ['Rate'] },
  { key: 'txn.transaction', section: 'txn', en: 'Transaction', local: ['Sauda'], ur: 'سودا', def: 'Recorded business transaction' },
  { key: 'txn.commodity', section: 'txn', en: 'Commodity', local: ['Jins'], ur: 'جنس', def: 'Agricultural product being traded', ui: ['Crop'] },
  // 3. Weight and measurement
  { key: 'w.gross', section: 'weight', en: 'Gross Weight', local: ['Kul Wazan'], ur: 'کل وزن', def: 'Total recorded weight before applicable deductions' },
  { key: 'w.tare', section: 'weight', en: 'Tare Weight', local: ['Khaali Wazan'], ur: 'خالی وزن', def: 'Weight of empty packaging or containers' },
  { key: 'w.net', section: 'weight', en: 'Net Weight', local: ['Saaf Wazan'], ur: 'صاف وزن', def: 'Weight after subtracting tare weight' },
  { key: 'w.bag_count', section: 'weight', en: 'Bag Count', local: ['Tadaad'], ur: 'تعداد', def: 'Number of bags', ui: ['Bags'] },
  { key: 'w.bag', section: 'weight', en: 'Bag', local: ['Bora', 'Bori'], ur: 'بوری', def: 'Packaging unit' },
  { key: 'w.weighing', section: 'weight', en: 'Weighing', local: ['Tulai'], ur: 'تلائی', def: 'Process of measuring weight' },
  { key: 'w.weighbridge', section: 'weight', en: 'Weighbridge', local: ['Kanta'], ur: 'کانٹا', def: 'Weighing equipment' },
  { key: 'w.slip', section: 'weight', en: 'Weighing Slip', local: ['Kanta Parchi'], ur: 'کانٹا پرچی', def: 'Recorded weighing document' },
  { key: 'w.loose', section: 'weight', en: 'Loose Weight', local: ['Khula Wazan'], ur: 'کھلا وزن', def: 'Produce weight not packed in standard bags' },
  { key: 'w.maund', section: 'weight', en: 'Maund', local: ['Mann'], ur: 'من', def: 'Standard configurable market unit, commonly 40 kg' },
  { key: 'w.kg', section: 'weight', en: 'Kilogram', local: ['Kg'], ur: 'کلو', def: 'Metric weight unit' },
  { key: 'w.quintal', section: 'weight', en: 'Quintal', local: [], ur: 'کوئنٹل', def: '100 kg' },
  { key: 'w.ton', section: 'weight', en: 'Metric Ton', local: ['Ton'], ur: 'ٹن', def: '1,000 kg' },
  // 4. Deductions and charges
  { key: 'd.katt', section: 'ded', en: 'Quality Deduction', local: ['Katt'], ur: 'کاٹ', def: 'Deduction for moisture, impurities, or other quality-related reasons' },
  { key: 'd.watta', section: 'ded', en: 'Weight Adjustment', local: ['Watta'], ur: 'وٹہ', def: 'Separately configurable weight or quantity adjustment' },
  { key: 'd.commission', section: 'ded', en: 'Commission', local: ['Arhat'], ur: 'آڑھت', def: 'Commission earned by the commission agent' },
  { key: 'd.buyer_commission', section: 'ded', en: 'Buyer Commission', local: ['Dami'], ur: 'دامی', def: 'Commission charged to the buyer (shop practice)', extra: true },
  { key: 'd.labour', section: 'ded', en: 'Labour Charges', local: ['Mazdoori'], ur: 'مزدوری', def: 'Charges for labour' },
  { key: 'd.weighing', section: 'ded', en: 'Weighing Charges', local: ['Tulai Charges'], ur: 'تلائی', def: 'Charges for weighing' },
  { key: 'd.market_fee', section: 'ded', en: 'Market Fee', local: ['Chungi', 'Mandi Fee'], ur: 'منڈی فیس', def: 'Applicable market-related fee' },
  { key: 'd.charity', section: 'ded', en: 'Charity Deduction', local: ['Dharmada'], ur: 'دھرمادہ', def: 'Charitable or traditional market deduction' },
  { key: 'd.packaging', section: 'ded', en: 'Packaging Charges', local: ['Bardana Charges'], ur: 'باردانہ', def: 'Cost of bags or packaging' },
  { key: 'd.transport', section: 'ded', en: 'Transportation Charges', local: ['Kiraya', 'Freight'], ur: 'کرایہ', def: 'Transportation cost' },
  { key: 'd.brokerage', section: 'ded', en: 'Brokerage', local: ['Dalali'], ur: 'دلالی', def: 'Broker’s commission on a lot', extra: true },
  { key: 'd.tax', section: 'ded', en: 'Tax Withheld', local: [], ur: 'ٹیکس کٹوتی', extra: true },
  { key: 'd.other', section: 'ded', en: 'Other Deduction', local: ['Other Katt'], ur: 'دیگر کٹوتی', def: 'Additional approved deduction' },
  // 5. Accounting
  { key: 'a.ledger', section: 'acc', en: 'Party Ledger', local: ['Khata'], ur: 'کھاتہ', def: "Individual party's financial account", ui: ['Khata', 'Ledger'] },
  { key: 'a.cashbook', section: 'acc', en: 'Cashbook', local: ['Rokar'], ur: 'روکڑ', def: 'Record of cash receipts and payments', ui: ['Rokar'] },
  { key: 'a.debit', section: 'acc', en: 'Debit', local: ['Banam', 'Naam'], ur: 'بنام', def: 'Debit-side accounting entry' },
  { key: 'a.credit', section: 'acc', en: 'Credit', local: ['Jama'], ur: 'جمع', def: 'Credit-side accounting entry' },
  { key: 'a.opening', section: 'acc', en: 'Opening Balance', local: ['Ibtidai Balance'], ur: 'ابتدائی بیلنس', def: 'Account balance at the beginning of a period', ui: ['Opening'] },
  { key: 'a.closing', section: 'acc', en: 'Closing Balance', local: ['Ikhtitami Balance'], ur: 'اختتامی بیلنس', def: 'Account balance at the end of a period' },
  { key: 'a.advance', section: 'acc', en: 'Advance', local: ['Peshgi'], ur: 'پیشگی', def: 'Money paid or received in advance' },
  { key: 'a.receipt', section: 'acc', en: 'Receipt', local: ['Wasooli'], ur: 'وصولی', def: 'Money received', ui: ['Received'] },
  { key: 'a.payment', section: 'acc', en: 'Payment', local: ['Adaigi'], ur: 'ادائیگی', def: 'Money paid', ui: ['Paid'] },
  { key: 'a.outstanding', section: 'acc', en: 'Outstanding Balance', local: ['Baqi'], ur: 'باقی', def: 'Remaining amount due', ui: ['Balance'] },
  { key: 'a.jv', section: 'acc', en: 'Journal Voucher', local: [], ur: 'جرنل واؤچر', def: 'Accounting adjustment document', ui: ['Journal'] },
  { key: 'a.pv', section: 'acc', en: 'Payment Voucher', local: [], ur: 'ادائیگی واؤچر', def: 'Document recording a payment' },
  { key: 'a.rv', section: 'acc', en: 'Receipt Voucher', local: [], ur: 'وصولی واؤچر', def: 'Document recording a receipt' },
  { key: 'a.reconciliation', section: 'acc', en: 'Account Reconciliation', local: ['Milaan'], ur: 'ملان', def: 'Verification of account balances' },
  { key: 'a.expense', section: 'acc', en: 'Expense', local: ['Akhrajat'], ur: 'اخراجات', def: 'Business expenditure', ui: ['Expenses'] },
  { key: 'a.income', section: 'acc', en: 'Income', local: ['Aamdani'], ur: 'آمدنی', def: 'Business income' },
  { key: 'a.profit', section: 'acc', en: 'Profit', local: ['Nafa'], ur: 'نفع', def: 'Financial gain' },
  { key: 'a.loss', section: 'acc', en: 'Loss', local: ['Nuqsan'], ur: 'نقصان', def: 'Financial loss' },
  { key: 'a.receivable', section: 'acc', en: 'Receivable', local: ['Lena'], ur: 'لینا', def: 'Balance the party owes the shop. Not the same as Banam (debit).', extra: true, ui: ['Lena'] },
  { key: 'a.payable', section: 'acc', en: 'Payable', local: ['Dena'], ur: 'دینا', def: 'Balance the shop owes the party. Not the same as Jama (credit).', extra: true, ui: ['Dena'] },
  // 6. Settlement
  { key: 's.gross_sale', section: 'settle', en: 'Gross Sale Amount', local: [], ur: 'کل فروخت رقم', def: 'Amount calculated using gross sale quantity and auction rate' },
  { key: 's.quality_amount', section: 'settle', en: 'Quality Deduction Amount', local: [], ur: 'کاٹ کی رقم', def: 'Financial effect of applicable quality deductions' },
  { key: 's.other_amount', section: 'settle', en: 'Other Deduction Amount', local: [], ur: 'دیگر کٹوتیوں کی رقم', def: 'Total amount of other applicable deductions' },
  { key: 's.commission_amount', section: 'settle', en: 'Commission Amount', local: [], ur: 'آڑھت کی رقم', def: 'Commission calculated according to the approved rule' },
  { key: 's.net_farmer', section: 'settle', en: 'Net Farmer Payable', local: [], ur: 'زمیندار کو قابلِ ادا', def: 'Final amount payable to the farmer' },
  { key: 's.gross_purchase', section: 'settle', en: 'Gross Purchase Amount', local: [], ur: 'کل خرید رقم', def: "Buyer's gross purchase amount" },
  { key: 's.net_buyer', section: 'settle', en: 'Net Buyer Payable', local: [], ur: 'بیوپاری سے قابلِ وصول', def: 'Final amount payable by the buyer' },
  { key: 's.advance_adj', section: 'settle', en: 'Advance Adjustment', local: [], ur: 'پیشگی کی وضع', def: 'Previous advance deducted or adjusted during settlement' },
  { key: 's.previous', section: 'settle', en: 'Previous Balance', local: [], ur: 'سابقہ بقایا', def: 'Balance carried forward from an earlier period' },
  { key: 's.final', section: 'settle', en: 'Final Settlement', local: [], ur: 'حتمی حساب', def: 'Final account adjustment after all applicable transactions' },
  // 7. Reports and registers (canonical report names)
  { key: 'r.farmer_ledger', section: 'reports', en: 'Farmer Ledger', local: ['Zamindar Khata'], ur: 'زمیندار کھاتہ' },
  { key: 'r.buyer_ledger', section: 'reports', en: 'Buyer Ledger', local: ['Beopari Khata'], ur: 'بیوپاری کھاتہ' },
  { key: 'r.cashbook', section: 'reports', en: 'Cashbook', local: ['Rokar'], ur: 'روکڑ' },
  { key: 'r.daybook', section: 'reports', en: 'Daily Transaction Register', local: ['Roznamcha'], ur: 'روزنامچہ' },
  { key: 'r.sale_register', section: 'reports', en: 'Sale Register', local: ['Bikri Register'], ur: 'بکری رجسٹر' },
  { key: 'r.purchase_register', section: 'reports', en: 'Purchase Register', local: ['Kharid Register'], ur: 'خرید رجسٹر' },
  { key: 'r.farmer_statement', section: 'reports', en: 'Farmer Sale Statement', local: ['Bikri Patti'], ur: 'بکری پٹی' },
  { key: 'r.buyer_statement', section: 'reports', en: 'Buyer Purchase Statement', local: ['Kharid Bill'], ur: 'خرید بل' },
  { key: 'r.deduction_register', section: 'reports', en: 'Deduction Register', local: ['Katt Register'], ur: 'کاٹ رجسٹر' },
  { key: 'r.commission_register', section: 'reports', en: 'Commission Register', local: ['Arhat Register'], ur: 'آڑھت رجسٹر' },
  { key: 'r.advance_register', section: 'reports', en: 'Advance Register', local: ['Peshgi Register'], ur: 'پیشگی رجسٹر' },
  { key: 'r.receipt_register', section: 'reports', en: 'Receipt Register', local: ['Wasooli Register'], ur: 'وصولی رجسٹر' },
  { key: 'r.payment_register', section: 'reports', en: 'Payment Register', local: ['Adaigi Register'], ur: 'ادائیگی رجسٹر' },
  { key: 'r.expense_register', section: 'reports', en: 'Expense Register', local: ['Akhrajat Register'], ur: 'اخراجات رجسٹر' },
  { key: 'r.party_balance', section: 'reports', en: 'Party Balance Report', local: ['Baqi Report'], ur: 'باقی رپورٹ' },
  { key: 'r.daily_summary', section: 'reports', en: 'Daily Business Summary', local: ['Daily Hisab'], ur: 'روزانہ حساب' },
  { key: 'r.trial_balance', section: 'reports', en: 'Trial Balance', local: [], ur: 'میزان' },
  { key: 'r.pnl', section: 'reports', en: 'Profit and Loss Statement', local: ['Nafa Nuqsan'], ur: 'نفع نقصان' },
  { key: 'r.balance_sheet', section: 'reports', en: 'Balance Sheet', local: [], ur: 'بیلنس شیٹ', extra: true },
  { key: 'r.accounts_check', section: 'reports', en: 'Accounts Check', local: [], ur: 'کھاتوں کی جانچ', extra: true },
];

export const TERM = new Map(TERMS.map((t) => [t.key, t]));

export type TermStyle = 'standard' | 'local' | 'both';
export interface TermConfig { style: TermStyle; labels: Record<string, { en?: string; ur?: string }> }
export const DEFAULT_TERM_CONFIG: TermConfig = { style: 'standard', labels: {} };

/** The label the screens show for a term, in the chosen language. */
export function termLabel(key: string, lang: 'en' | 'ur', cfg: TermConfig = DEFAULT_TERM_CONFIG): string {
  const t = TERM.get(key);
  if (!t) return key;
  const custom = cfg.labels?.[key]?.[lang];
  if (custom) return custom;
  if (lang === 'ur') return t.ur || t.en;
  const local = t.local[0];
  if (cfg.style === 'local' && local) return local;
  if (cfg.style === 'both' && local && local.toLowerCase() !== t.en.toLowerCase()) return `${t.en} (${local})`;
  return t.en;
}

/** English UI string → term key, so plain t('Farmer') follows the shop's chosen terms */
export const TERM_BY_EN: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const t of TERMS) { m[t.en] = t.key; for (const u of t.ui || []) m[u] = t.key; }
  return m;
})();

/** Party kinds (stable ids) and their term keys */
export const PARTY_KINDS = ['farmer', 'buyer', 'broker', 'labour', 'transporter', 'employee', 'supplier', 'other'] as const;
export const KIND_TERM: Record<string, string> = {
  farmer: 'party.farmer', buyer: 'party.buyer', broker: 'party.broker', labour: 'party.labour', transporter: 'party.transporter',
  employee: 'party.employee', supplier: 'party.supplier', other: 'party.other',
};

/** Canonical charge categories (stable ids on charge types) → term keys */
export const CHARGE_CATEGORIES: Record<string, string> = {
  commission: 'd.commission', buyer_commission: 'd.buyer_commission', labour: 'd.labour', weighing: 'd.weighing',
  market_fee: 'd.market_fee', charity: 'd.charity', packaging: 'd.packaging', transport: 'd.transport',
  brokerage: 'd.brokerage', tax: 'd.tax', other: 'd.other',
};
