// Sample books for learning: a few farmers, buyers, a broker, some rules at
// different levels, a week of sales, two farmer bills and some cash entries.
import { Engine } from './engine';
import { UserError } from './db';
import { saveSale, saveBill, saveMoney, pendingLines } from './docs';

export function loadDemo(e: Engine) {
  if (Number(e.db.val('SELECT COUNT(*) FROM vouchers')) > 0)
    throw new UserError('Sample data can only be added to empty books.');
  return e.db.tx(() => {
    const crop = (name: string) => Number(e.db.val('SELECT id FROM crops WHERE name LIKE ?', [name + '%']));
    const ct = (code: string) => Number(e.db.val('SELECT id FROM charge_types WHERE code=?', [code]));
    const wheat = crop('Wheat'), rice = crop('Rice'), maize = crop('Maize');
    const big = e.saveGroup({ name: 'Big farmers (lower arhat)', kind: 'farmer' });
    const mills = e.saveGroup({ name: 'Flour mills', kind: 'buyer' });

    const F = (name: string, name_ur: string, city: string, groupId?: number) => e.saveParty({ kind: 'farmer', name, name_ur, city, groupId, phone: '0300-' + (1000000 + Math.floor(Math.random() * 8999999)) });
    const B = (name: string, name_ur: string, city: string, groupId?: number, creditLimit = 0) => e.saveParty({ kind: 'buyer', name, name_ur, city, groupId, creditLimit });
    const aslam = F('Muhammad Aslam', 'محمد اسلم', 'Chak 45', big);
    const rafiq = F('Rafiq Ahmad', 'رفیق احمد', 'Okara');
    const bashir = F('Bashir Hussain', 'بشیر حسین', 'Depalpur');
    const nazir = F('Nazir Khan', 'نذیر خان', 'Haveli');
    const ittefaq = B('Ittefaq Flour Mills', 'اتفاق فلور ملز', 'Lahore', mills, 5_000_000);
    const madina = B('Madina Traders', 'مدینہ ٹریڈرز', 'Okara');
    const sharif = B('Sharif Rice Mills', 'شریف رائس ملز', 'Kamoke');
    const dalal = e.saveParty({ kind: 'broker', name: 'Akram Dalal', name_ur: 'اکرم دلال' });
    e.saveParty({ kind: 'labour', name: 'Palledar team (Ghulam)', name_ur: 'پلے دار غلام' });
    e.saveParty({ kind: 'transporter', name: 'Al-Madina Goods Transport', name_ur: 'المدینہ گڈز' });

    // shop weight defaults + crop rules
    e.saveSettings({ defaultTareKg: 1 });
    e.saveRule({ target: 'weight:tare', scope: 'crop', crop_id: rice, enabled: 1, value: 0.8 });
    const katt = Number(e.db.val(`SELECT id FROM deduction_types WHERE code='KATT'`));
    e.saveRule({ target: `ded:${katt}`, scope: 'crop', crop_id: rice, enabled: 1, method: 'kg_per_maund', value: 0.25, note: 'Moisture / dust katt on paddy' });
    // charge rules at different levels
    e.saveRule({ target: `charge:${ct('ARHAT')}`, scope: 'crop', crop_id: rice, enabled: 1, method: 'pct', value: 2.5, note: 'Paddy arhat' });
    e.saveRule({ target: `charge:${ct('ARHAT')}`, scope: 'group', group_id: big, enabled: 1, method: 'pct', value: 1.5, note: 'Big farmers' });
    e.saveRule({ target: `charge:${ct('ARHAT')}`, scope: 'party_crop', party_id: rafiq, crop_id: wheat, enabled: 1, method: 'pct', value: 1.75, note: 'Old client — wheat only' });
    e.saveRule({ target: `charge:${ct('MAZDOORI')}`, scope: 'crop', crop_id: maize, enabled: 1, method: 'per_bag', value: 12 });
    e.saveRule({ target: `charge:${ct('DAMI')}`, scope: 'group', group_id: mills, enabled: 1, method: 'pct', value: 0.75, note: 'Mills get lower dami' });
    e.saveRule({ target: `charge:${ct('LOADING')}`, scope: 'party', party_id: ittefaq, enabled: 0, note: 'Mill loads its own trucks' });
    e.saveRule({
      target: `charge:${ct('MARKET_FEE')}`, scope: 'crop', crop_id: wheat, enabled: 1, method: 'pct', value: 0,
      slabs: [{ upTo: 100000, value: 0.5 }, { upTo: null, value: 0.35 }], note: 'Slab: 0.5% up to Rs 1 lakh, then 0.35%',
    });

    const d = (back: number) => { const x = new Date(); x.setDate(x.getDate() - back); return x.toISOString().slice(0, 10); };
    saveMoney(e, { kind: 'journal', date: d(7), narration: 'Owner brought cash into the business', lines: [
      { accountId: e.accByRole('cash'), dr: 1_500_000 }, { accountId: e.accByRole('capital'), cr: 1_500_000 }] });
    saveMoney(e, { kind: 'payment', date: d(6), partyId: nazir, amount: 50000, narration: 'Advance for fertiliser', advance: true });

    saveSale(e, { date: d(5), buyerId: ittefaq, vehicle: 'LES-4512', confirm: true, lines: [
      { farmerId: aslam, cropId: wheat, bags: 60, grossKg: 3030, rate: 3900 },
      { farmerId: rafiq, cropId: wheat, bags: 40, grossKg: 2015, rate: 3880, brokerId: dalal },
    ] });
    saveSale(e, { date: d(4), buyerId: madina, confirm: true, lines: [
      { farmerId: bashir, cropId: maize, bags: 50, grossKg: 2560, rate: 2600 },
      { farmerId: nazir, cropId: wheat, bags: 25, grossKg: 1262, rate: 3850 },
    ] });
    saveSale(e, { date: d(3), buyerId: sharif, confirm: true, lines: [
      { farmerId: rafiq, cropId: rice, bags: 80, grossKg: 3240, rate: 4700 },
      { farmerId: aslam, cropId: rice, bags: 45, grossKg: 1830, rate: 4650 },
    ] });
    saveSale(e, { date: d(1), buyerId: ittefaq, confirm: true, lines: [
      { farmerId: bashir, cropId: wheat, bags: 30, grossKg: 1515, rate: 3920 },
    ] });
    saveSale(e, { date: d(0), buyerId: madina, confirm: true, lines: [
      { farmerId: nazir, cropId: maize, bags: 35, grossKg: 1790, rate: 2620 },
      { farmerId: aslam, cropId: wheat, bags: 20, grossKg: 1008, rate: 3910 },
    ] });

    // two farmer bills
    const linesOf = (f: number) => pendingLines(e, f).map((l: any) => l.id);
    saveBill(e, { farmerId: rafiq, date: d(2), lineIds: linesOf(rafiq), paid: 200000, confirm: true });
    saveBill(e, { farmerId: nazir, date: d(1), lineIds: linesOf(nazir).slice(0, 1), paid: 0, confirm: true });

    saveMoney(e, { kind: 'receipt', date: d(2), partyId: ittefaq, amount: 300000, narration: 'Cheque / online' });
    saveMoney(e, { kind: 'receipt', date: d(1), partyId: madina, amount: 150000, discount: 200 });
    saveMoney(e, { kind: 'expense', date: d(1), otherAccountId: Number(e.db.val(`SELECT id FROM accounts WHERE code='5140'`)), amount: 850, narration: 'Tea for customers' });
    saveMoney(e, { kind: 'expense', date: d(0), otherAccountId: e.accByRole('labour_exp'), amount: 4200, narration: 'Daily palledari' });
    e.audit('demo', 'demo', 'Sample data loaded');
    return true;
  });
}
