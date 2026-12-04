// English is the key; Urdu is looked up. Anything not translated shows in English,
// so adding a screen never breaks the Urdu view.
const UR: Record<string, string> = {
  'Home': 'ہوم', 'Sale': 'فروخت', 'Sales': 'فروخت', 'New sale': 'نئی فروخت', 'Farmer bills': 'زمیندار بل', 'Farmer bill': 'زمیندار بل',
  'Money': 'رقم', 'Parties': 'کھاتے دار', 'Khata': 'کھاتہ', 'Reports': 'رپورٹیں', 'Settings': 'ترتیبات', 'Charges': 'خرچے / کمیشن',
  'Save': 'محفوظ کریں', 'Cancel': 'منسوخ', 'Close': 'بند کریں', 'Print': 'پرنٹ', 'Edit': 'ترمیم', 'Delete': 'حذف', 'Add': 'شامل کریں',
  'Search': 'تلاش', 'Date': 'تاریخ', 'Buyer': 'بیوپاری', 'Farmer': 'زمیندار', 'Crop': 'جنس', 'Bags': 'بوریاں', 'Weight': 'وزن',
  'Gross Weight': 'کل وزن (کلو)', 'Net Weight': 'صافی وزن', 'Rate': 'ریٹ', 'Amount': 'رقم', 'Broker': 'دلال', 'Total': 'کل', 'Net': 'صافی',
  'Lena': 'لینا', 'Dena': 'دینا', 'to receive': 'وصول کرنا ہے', 'to pay': 'ادا کرنا ہے', 'Balance': 'بقایا', 'Opening': 'سابقہ',
  'Received': 'وصول', 'Paid': 'ادا', 'Receive money': 'رقم وصول', 'Pay money': 'رقم ادا', 'Expense': 'خرچہ', 'Transfer': 'منتقلی',
  'Journal': 'جرنل', 'Rokar': 'روکڑ', 'Trial balance': 'میزان', 'Profit & loss': 'نفع نقصان', 'Balance sheet': 'بیلنس شیٹ',
  'Accounts check': 'کھاتوں کی جانچ', 'Today': 'آج', 'Cash in hand': 'گلہ (نقد)', 'Deductions': 'کٹوتیاں', 'Buyer pays': 'بیوپاری دے گا',
  'Farmer gets': 'زمیندار کو ملے گا', 'Shop earns': 'دکان کی آمدن', 'Lots waiting for a bill': 'بل کے منتظر لاٹ', 'Make bill': 'بل بنائیں',
  'Add line': 'لائن شامل کریں', 'Line': 'لائن', 'Lines': 'لائنیں', 'Name': 'نام', 'Phone': 'فون', 'City': 'شہر', 'Group': 'گروپ',
  'Kind': 'قسم', 'Farmers': 'زمیندار', 'Buyers': 'بیوپاری', 'Brokers': 'دلال', 'Labour': 'مزدور', 'Suppliers': 'سپلائر', 'Others': 'دیگر',
  'New party': 'نیا کھاتہ', 'Help': 'مدد', 'Language': 'زبان', 'Shop': 'دکان', 'Crops': 'اجناس', 'Groups': 'گروپ', 'Accounts': 'اکاؤنٹس',
  'Backup': 'بیک اپ', 'Devices': 'ڈیوائسز', 'Rule tester': 'قاعدہ جانچ', 'Level': 'سطح', 'Value': 'قیمت', 'Method': 'طریقہ',
  'Shop default': 'دکان کا عام اصول', 'This bill': 'یہ بل', 'This line': 'یہ لائن', 'Off': 'بند', 'On': 'چالو', 'Who pays': 'کون دے گا',
  'Pay now': 'ابھی ادائیگی', 'Narration': 'تفصیل', 'Vehicle': 'گاڑی', 'Note': 'نوٹ', 'Yes, save': 'ہاں، محفوظ کریں', 'Go back': 'واپس',
  'Parchi': 'پرچی', 'Bill': 'بل', 'Pending': 'باقی', 'Cancelled': 'منسوخ شدہ', 'All': 'سب', 'From': 'سے', 'To': 'تک',
  'Income': 'آمدن', 'Expenses': 'اخراجات', 'Profit': 'منافع', 'Assets': 'اثاثے', 'Liabilities': 'واجبات', 'Equity': 'سرمایہ',
  'Debit': 'بنام', 'Credit': 'جمع', 'Account': 'اکاؤنٹ', 'Who': 'کون', 'Discount': 'رعایت', 'Cash / bank': 'نقد / بینک',
  'Commissions, fees & deductions': 'کمیشن، فیس اور کٹوتیاں', 'Rules for this charge': 'اس خرچے کے قواعد', 'Add rule': 'قاعدہ شامل کریں',
  'Weight deductions': 'وزن کی کٹوتی', 'Bardana (tare) per bag': 'باردانہ فی بوری', 'Katt': 'کاٹ', 'Sample data': 'نمونہ ڈیٹا',
  'Money flow': 'رقم کی تقسیم',
  'Where the money stands': 'رقم کی صورتحال', 'Buyers owe you': 'بیوپاریوں سے لینا', 'You owe farmers': 'زمینداروں کو دینا',
  'Shop earned today': 'آج دکان کی آمدن', 'Sales value, last 14 days': 'پچھلے 14 دن کی فروخت', 'All farmers are billed': 'سب زمینداروں کے بل بن چکے',
  'Nothing entered yet': 'ابھی کوئی اندراج نہیں', 'Buyer’s parchi from the boli': 'بولی سے بیوپاری کی پرچی', 'From a buyer or anyone': 'بیوپاری یا کسی سے بھی',
  'To a farmer or anyone': 'زمیندار یا کسی کو بھی', 'farmer(s) waiting': 'زمیندار منتظر', 'Nobody waiting': 'کوئی منتظر نہیں', 'sold': 'فروخت',
  'No sales entered yet today.': 'آج ابھی کوئی فروخت درج نہیں ہوئی۔', 'commission & charges': 'کمیشن اور خرچے',
  'Farmer copy': 'زمیندار کاپی', 'Office copy': 'دفتر کاپی', 'Save & next parchi': 'محفوظ کر کے اگلی پرچی', 'All parchis': 'تمام پرچیاں',
  'Charges on this lot': 'اس لاٹ پر خرچے', 'Charges for this whole parchi': 'پوری پرچی کے خرچے', 'Rates for this whole bill': 'پورے بل کے ریٹ',
  'Sale value': 'فروخت کی رقم', 'Special rates': 'خاص ریٹ', 'Rokar ': 'روکڑ', 'Who owes whom': 'کس نے کس کو دینا ہے',
  'Commission & charges': 'کمیشن اور خرچے', 'Lots waiting for a statement': 'بکری پٹی کے منتظر لاٹ', 'Make statement': 'بکری پٹی بنائیں',
  'Save & next sale': 'محفوظ کر کے اگلی فروخت', 'Charges for this whole sale': 'پوری فروخت کے خرچے', 'Deductions on this lot': 'اس لاٹ کی کٹوتیاں',
  'Rates for this whole statement': 'پوری پٹی کے ریٹ', 'Weight & deductions': 'وزن اور کٹوتیاں', 'Terminology': 'اصطلاحات', 'Account ledger': 'اکاؤنٹ لیجر', 'Weight deductions ': 'وزن کی کٹوتی', 'Activity': 'سرگرمی', 'Where this number comes from': 'یہ رقم کہاں سے آئی', 'Recent': 'حالیہ', 'Show': 'دکھائیں',
};

import { termLabel, TERM_BY_EN, TermConfig, DEFAULT_TERM_CONFIG } from '../core/terms';

let lang: 'en' | 'ur' = 'en';
let termCfg: TermConfig = DEFAULT_TERM_CONFIG;
export function setTermConfig(c: TermConfig) { termCfg = c || DEFAULT_TERM_CONFIG; }
/** A domain term by its stable key, in the shop's chosen wording */
export const tm = (key: string) => termLabel(key, lang, termCfg);
export function setLang(l: 'en' | 'ur') {
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = l === 'ur' ? 'rtl' : 'ltr';
}
export const getLang = () => lang;
/** UI text. Domain words (Farmer, Net Weight, Cashbook …) follow the shop's terminology settings. */
export const t = (s: string) => {
  const key = TERM_BY_EN[s];
  if (key) return termLabel(key, lang, termCfg);
  return (lang === 'ur' && UR[s]) || s;
};
/** Party/crop names: show the Urdu name when Urdu is on and one exists */
export const nm = (o: any, key = 'name') => (o ? (lang === 'ur' && o[`${key}_ur`]) || o[key] || '' : '');
