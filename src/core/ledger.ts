// Double-entry posting. Every money effect in the app goes through post().
// Rules enforced here (and re-verified by the Accounts check report):
//   1. A voucher has at least two lines and total debits = total credits.
//   2. Each line is a debit or a credit of a positive whole number of paisa.
//   3. Only leaf (non-group), active accounts can be posted to.
//   4. No posting on or before the lock date.
//   5. Posted lines are never changed: cancel = a reversing voucher dated the same day.
import { Db, UserError, J } from './db';
import type { Settings } from './seed';

export interface PostLine { accountId: number; dr?: number; cr?: number; memo?: string }
export interface PostInput {
  kind: string;
  date: string;
  partyId?: number | null;
  narration?: string;
  docKind?: string;
  docId?: number;
  data?: any;
  no?: string;
  lines: PostLine[];
}

export const PREFIX: Record<string, string> = {
  sale: 'P', fbill: 'FB', receipt: 'RV', payment: 'PV', expense: 'EV',
  transfer: 'TV', journal: 'JV', opening: 'OB', reversal: 'RX',
};

export class Ledger {
  constructor(private db: Db, private settings: () => Settings, private who: () => string) {}

  nextNo(kind: string): string {
    const key = `counter:${kind}`;
    const n = Number(this.db.val('SELECT value FROM meta WHERE key=?', [key]) || 0) + 1;
    this.db.run('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)', [key, String(n)]);
    return `${PREFIX[kind] || kind.toUpperCase()}-${n}`;
  }

  checkDate(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new UserError('Please enter a valid date.');
    const lock = this.settings().lockDate;
    if (lock && date <= lock)
      throw new UserError(`Books are locked up to ${lock}. Choose a later date, or the owner can change the lock date in Settings.`, 'LOCKED');
  }

  /** Normalise, validate and write a balanced voucher. Returns the voucher id. */
  post(v: PostInput): number {
    this.checkDate(v.date);
    // normalise: negative amounts flip side; zero lines dropped
    const lines: PostLine[] = [];
    for (const l of v.lines) {
      let dr = Math.round(l.dr || 0), cr = Math.round(l.cr || 0);
      if (dr < 0) { cr += -dr; dr = 0; }
      if (cr < 0) { dr += -cr; cr = 0; }
      const net = dr - cr;
      if (net === 0) continue;
      lines.push({ accountId: l.accountId, dr: net > 0 ? net : 0, cr: net < 0 ? -net : 0, memo: l.memo });
    }
    const dr = lines.reduce((s, l) => s + (l.dr || 0), 0);
    const cr = lines.reduce((s, l) => s + (l.cr || 0), 0);
    if (lines.length < 2) throw new UserError('An entry needs at least two sides (one debit and one credit).');
    if (dr !== cr) throw new UserError(`Entry does not balance: debit ${dr / 100} ≠ credit ${cr / 100}.`, 'UNBALANCED');
    for (const l of lines) {
      const a = this.db.get<any>('SELECT id,is_group,active,name FROM accounts WHERE id=?', [l.accountId]);
      if (!a) throw new UserError(`Account #${l.accountId} does not exist.`);
      if (a.is_group) throw new UserError(`"${a.name}" is a group heading; choose an account under it.`);
      if (!a.active) throw new UserError(`Account "${a.name}" is closed.`);
    }
    return this.db.tx(() => {
      const no = v.no || this.nextNo(v.kind);
      const vid = this.db.insert(
        `INSERT INTO vouchers(kind,no,date,party_id,narration,amount,status,doc_kind,doc_id,data,created_at,created_by)
         VALUES(?,?,?,?,?,?, 'posted',?,?,?,?,?)`,
        [v.kind, no, v.date, v.partyId ?? null, v.narration || '', dr, v.docKind ?? null, v.docId ?? null,
          v.data ?? null, new Date().toISOString(), this.who()],
      );
      lines.forEach((l, i) =>
        this.db.run('INSERT INTO journal(voucher_id,line_no,date,account_id,dr,cr,memo) VALUES(?,?,?,?,?,?,?)',
          [vid, i + 1, v.date, l.accountId, l.dr || 0, l.cr || 0, l.memo || '']));
      return vid;
    });
  }

  /** Cancel a voucher by posting its exact mirror on the same date. */
  reverse(voucherId: number, reason = ''): number {
    const v = this.db.get<any>('SELECT * FROM vouchers WHERE id=?', [voucherId]);
    if (!v) throw new UserError('Voucher not found.');
    if (v.status !== 'posted') throw new UserError(`Voucher ${v.no} is already cancelled.`);
    this.checkDate(v.date);
    const lines = this.db.all<any>('SELECT * FROM journal WHERE voucher_id=? ORDER BY line_no', [voucherId]);
    return this.db.tx(() => {
      const rid = this.db.insert(
        `INSERT INTO vouchers(kind,no,date,party_id,narration,amount,status,reversal_of,doc_kind,doc_id,data,created_at,created_by)
         VALUES('reversal',?,?,?,?,?,'reversal',?,?,?,?,?,?)`,
        [this.nextNo('reversal'), v.date, v.party_id, `Cancel ${v.no}${reason ? ': ' + reason : ''}`, v.amount, v.id,
          v.doc_kind, v.doc_id, JSON.stringify({ reason }), new Date().toISOString(), this.who()],
      );
      lines.forEach((l, i) =>
        this.db.run('INSERT INTO journal(voucher_id,line_no,date,account_id,dr,cr,memo) VALUES(?,?,?,?,?,?,?)',
          [rid, i + 1, v.date, l.account_id, l.cr, l.dr, 'Reversal: ' + (l.memo || '')]));
      this.db.run(`UPDATE vouchers SET status='cancelled', reversed_by=? WHERE id=?`, [rid, v.id]);
      return rid;
    });
  }

  lines(voucherId: number) {
    return this.db.all<any>(
      `SELECT j.*, a.code, a.name, a.name_ur FROM journal j JOIN accounts a ON a.id=j.account_id
       WHERE j.voucher_id=? ORDER BY j.line_no`, [voucherId]);
  }

  voucher(id: number) {
    const v = this.db.get<any>('SELECT * FROM vouchers WHERE id=?', [id]);
    if (!v) return null;
    return { ...v, data: J(v.data, null), lines: this.lines(id) };
  }
}
