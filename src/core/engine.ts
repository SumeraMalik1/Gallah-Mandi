// The Engine owns one shop's database and exposes every operation the app needs.
// It is platform-free: the Windows app runs it in the Electron main process, the
// Android app and the browser preview run it in the page, tests run it in Node.
import type { SqlJsStatic } from 'sql.js';
import { Db, UserError, J } from './db';
import { migrate, schemaVersion, setSchemaVersion } from './schema';
import { DEFAULT_SETTINGS, Settings, seedAccounts, seedCharges, seedCrops, seedDeductions, PARTY_CONTROL } from './seed';
import type { DedType } from './deductions';
import { DEFAULT_TERM_CONFIG, TermConfig, CHARGE_CATEGORIES } from './terms';
import { Ledger } from './ledger';
import type { ChargeType, Rule, Names } from './charges';
import { toPaisa } from './units';

export class Engine {
  db: Db;
  ledger: Ledger;
  user = 'owner';
  private _settings: Settings | null = null;
  onChange: (() => void) | null = null;

  constructor(SQL: SqlJsStatic, bytes?: Uint8Array | null) {
    this.db = new Db(bytes && bytes.length ? new SQL.Database(bytes) : new SQL.Database());
    const before = schemaVersion(this.db);
    migrate(this.db);
    this.db.tx(() => {
      seedAccounts(this.db); seedCharges(this.db); seedCrops(this.db); seedDeductions(this.db, this.settings());
      if (before < 2) this.upgradeTo2();
      setSchemaVersion(this.db);
    });
    this.ledger = new Ledger(this.db, () => this.settings(), () => this.user);
    this.db.dirty = false;
  }

  // ------------------------------------------------------------ settings
  settings(): Settings {
    if (!this._settings) {
      this._settings = { ...DEFAULT_SETTINGS, ...J(this.db.val(`SELECT value FROM meta WHERE key='settings'`), {}) };
    }
    return this._settings!;
  }
  saveSettings(patch: Partial<Settings>) {
    const next = { ...this.settings(), ...patch };
    if (next.maundKg <= 0) throw new UserError('Maund must be more than 0 kg.');
    this.db.run(`INSERT OR REPLACE INTO meta(key,value) VALUES('settings',?)`, [JSON.stringify(next)]);
    this._settings = next;
    this.audit('settings', 'settings', Object.keys(patch).join(', '));
    return next;
  }

  audit(action: string, ref: string, summary: string) {
    this.db.run('INSERT INTO audit(ts,who,action,ref,summary) VALUES(?,?,?,?,?)',
      [new Date().toISOString(), this.user, action, ref, summary]);
  }

  // ------------------------------------------------------------ accounts
  accByRole(role: string): number {
    const id = this.db.val('SELECT id FROM accounts WHERE role=? AND is_group=0', [role]);
    if (!id) throw new UserError(`System account "${role}" is missing.`);
    return Number(id);
  }
  groupByRole(role: string): number {
    return Number(this.db.val('SELECT id FROM accounts WHERE role=?', [role]));
  }
  partyAcc(partyId: number): number {
    const id = this.db.val('SELECT account_id FROM parties WHERE id=?', [partyId]);
    if (!id) throw new UserError('Party not found.');
    return Number(id);
  }
  party(id: number) {
    return this.db.get<any>('SELECT * FROM parties WHERE id=?', [id]);
  }

  accountsList(args: { all?: boolean } = {}) {
    return this.db.all<any>(
      `SELECT a.*, p.kind AS party_kind,
        COALESCE((SELECT SUM(dr)-SUM(cr) FROM journal j WHERE j.account_id=a.id),0) AS bal
       FROM accounts a LEFT JOIN parties p ON p.id=a.party_id
       ${args.all ? '' : 'WHERE a.party_id IS NULL'} ORDER BY a.code`);
  }

  saveAccount(a: { id?: number; name: string; name_ur?: string; parentId?: number; active?: boolean }) {
    if (!a.name?.trim()) throw new UserError('Please give the account a name.');
    if (a.id) {
      const ex = this.db.get<any>('SELECT * FROM accounts WHERE id=?', [a.id]);
      if (!ex) throw new UserError('Account not found.');
      if (ex.party_id) throw new UserError('Party accounts are renamed from the party screen.');
      if (a.active === false && ex.role && !ex.is_group) throw new UserError('This account is used by the app and cannot be closed.');
      this.db.run('UPDATE accounts SET name=?, name_ur=?, active=? WHERE id=?', [a.name.trim(), a.name_ur || '', a.active === false ? 0 : 1, a.id]);
      this.audit('account.edit', `acc:${a.id}`, a.name);
      return a.id;
    }
    const parent = this.db.get<any>('SELECT * FROM accounts WHERE id=?', [a.parentId ?? null]);
    if (!parent || !parent.is_group) throw new UserError('Choose a group to put the account under.');
    if (['buyers', 'farmers', 'brokers', 'labour', 'transporters', 'employees', 'suppliers', 'others'].includes(parent.role))
      throw new UserError('Parties are added from the Parties screen; their accounts are made automatically.');
    const code = this.nextChildCode(parent.id, parent.code);
    const id = this.db.insert('INSERT INTO accounts(code,name,name_ur,type,parent_id,is_group) VALUES(?,?,?,?,?,0)',
      [code, a.name.trim(), a.name_ur || '', parent.type, parent.id]);
    this.audit('account.new', `acc:${id}`, a.name);
    return id;
  }

  private nextChildCode(parentId: number, parentCode: string): string {
    const nums = this.db.all<any>('SELECT code FROM accounts WHERE parent_id=?', [parentId])
      .map((r) => r.code).filter((c: string) => /^\d+$/.test(c)).map(Number);
    if (!/^\d+$/.test(parentCode)) return `${parentCode}-${nums.length + 1}`;
    let n = nums.length ? Math.max(...nums) + 1 : Number(parentCode) + 1;
    while (this.db.val('SELECT 1 FROM accounts WHERE code=?', [String(n)])) n++;
    return String(n);
  }

  // ------------------------------------------------------------ parties
  partiesList(args: { kind?: string; q?: string; withBal?: boolean; active?: boolean } = {}) {
    const where: string[] = [], p: any[] = [];
    if (args.kind) { where.push('p.kind=?'); p.push(args.kind); }
    if (args.q) { where.push('(p.name LIKE ? OR p.name_ur LIKE ? OR p.code LIKE ? OR p.phone LIKE ? OR p.city LIKE ?)'); const q = `%${args.q}%`; p.push(q, q, q, q, q); }
    if (args.active !== false) where.push('p.active=1');
    return this.db.all<any>(
      `SELECT p.*, g.name AS group_name,
        COALESCE((SELECT SUM(dr)-SUM(cr) FROM journal j WHERE j.account_id=p.account_id),0) AS bal
       FROM parties p LEFT JOIN party_groups g ON g.id=p.group_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.name`, p);
  }

  saveParty(a: any) {
    const name = (a.name || '').trim();
    if (!name) throw new UserError('Please enter the name.');
    if (!PARTY_CONTROL[a.kind]) throw new UserError('Choose what kind of party this is.');
    const credit = toPaisa(Number(a.creditLimit || 0));
    return this.db.tx(() => {
      if (a.id) {
        const ex = this.party(a.id);
        if (!ex) throw new UserError('Party not found.');
        if (ex.kind !== a.kind) {
          const used = Number(this.db.val('SELECT COUNT(*) FROM journal WHERE account_id=?', [ex.account_id]));
          if (used) throw new UserError('This party already has entries, so its kind cannot be changed.');
          this.db.run('UPDATE accounts SET parent_id=?, type=(SELECT type FROM accounts WHERE id=?) WHERE id=?',
            [this.groupByRole(PARTY_CONTROL[a.kind]), this.groupByRole(PARTY_CONTROL[a.kind]), ex.account_id]);
        }
        this.db.run(`UPDATE parties SET kind=?,name=?,name_ur=?,phone=?,cnic=?,address=?,city=?,group_id=?,credit_limit=?,note=?,active=? WHERE id=?`,
          [a.kind, name, a.name_ur || '', a.phone || '', a.cnic || '', a.address || '', a.city || '', a.groupId || null, credit, a.note || '', a.active === false ? 0 : 1, a.id]);
        this.db.run('UPDATE accounts SET name=?, name_ur=? WHERE id=?', [name, a.name_ur || '', ex.account_id]);
        this.audit('party.edit', `party:${a.id}`, name);
        return a.id;
      }
      const prefix = { farmer: 'F', buyer: 'B', broker: 'D', labour: 'L', transporter: 'T', employee: 'E', supplier: 'S', other: 'O' }[a.kind as string];
      const n = Number(this.db.val(`SELECT COUNT(*) FROM parties WHERE kind=?`, [a.kind])) + 1;
      let code = `${prefix}-${n}`;
      while (this.db.val('SELECT 1 FROM parties WHERE code=?', [code])) code = `${prefix}-${Number(code.split('-')[1]) + 1}`;
      const ctrl = this.db.get<any>('SELECT * FROM accounts WHERE id=?', [this.groupByRole(PARTY_CONTROL[a.kind])]);
      const accId = this.db.insert('INSERT INTO accounts(code,name,name_ur,type,parent_id,is_group) VALUES(?,?,?,?,?,0)',
        [`${ctrl.code}-${code}`, name, a.name_ur || '', ctrl.type, ctrl.id]);
      const id = this.db.insert(
        `INSERT INTO parties(code,kind,name,name_ur,phone,cnic,address,city,group_id,account_id,credit_limit,note,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [code, a.kind, name, a.name_ur || '', a.phone || '', a.cnic || '', a.address || '', a.city || '', a.groupId || null, accId, credit, a.note || '', new Date().toISOString()]);
      this.db.run('UPDATE accounts SET party_id=? WHERE id=?', [id, accId]);
      // Opening balance: positive = they owe us (lena), negative = we owe them (dena)
      const ob = toPaisa(Number(a.openingBalance || 0));
      if (ob) {
        const opening = this.accByRole('opening');
        this.ledger.post({
          kind: 'opening', date: a.openingDate || this.today(), partyId: id, narration: `Opening balance — ${name}`,
          lines: ob > 0 ? [{ accountId: accId, dr: ob }, { accountId: opening, cr: ob }]
            : [{ accountId: opening, dr: -ob }, { accountId: accId, cr: -ob }],
        });
      }
      this.audit('party.new', `party:${id}`, `${code} ${name}`);
      return id;
    });
  }

  groupsList() { return this.db.all<any>('SELECT * FROM party_groups ORDER BY name'); }
  saveGroup(g: { id?: number; name: string; kind?: string }) {
    if (!g.name?.trim()) throw new UserError('Please name the group.');
    if (g.id) { this.db.run('UPDATE party_groups SET name=?, kind=? WHERE id=?', [g.name.trim(), g.kind || 'any', g.id]); return g.id; }
    return this.db.insert('INSERT INTO party_groups(name,kind) VALUES(?,?)', [g.name.trim(), g.kind || 'any']);
  }

  // ------------------------------------------------------------ crops
  cropsList(all = false) { return this.db.all<any>(`SELECT * FROM crops ${all ? '' : 'WHERE active=1'} ORDER BY sort, name`); }
  saveCrop(c: any) {
    if (!c.name?.trim()) throw new UserError('Please name the crop.');
    if (!['maund', 'kg', '100kg', 'bag'].includes(c.rate_unit)) c.rate_unit = 'maund';
    if (c.id) {
      this.db.run('UPDATE crops SET name=?, name_ur=?, rate_unit=?, bag_kg=?, active=? WHERE id=?',
        [c.name.trim(), c.name_ur || '', c.rate_unit, Number(c.bag_kg || 0), c.active === false || c.active === 0 ? 0 : 1, c.id]);
      return c.id;
    }
    const sort = Number(this.db.val('SELECT COALESCE(MAX(sort),0)+1 FROM crops'));
    return this.db.insert('INSERT INTO crops(name,name_ur,rate_unit,bag_kg,sort) VALUES(?,?,?,?,?)',
      [c.name.trim(), c.name_ur || '', c.rate_unit, Number(c.bag_kg || 0), sort]);
  }

  // ------------------------------------------------------------ charge types & rules
  chargeTypes(all = false): ChargeType[] {
    return this.db.all<any>(`SELECT * FROM charge_types ${all ? '' : 'WHERE active=1'} ORDER BY side DESC, sort, id`)
      .map((c) => ({ ...c, slabs: J(c.slabs, null) }));
  }

  saveChargeType(c: any) {
    if (!c.name?.trim()) throw new UserError('Please name the charge.');
    if (!['farmer', 'buyer'].includes(c.side)) throw new UserError('Choose who pays: farmer or buyer.');
    if (c.payee_kind === 'account' && !c.account_id) throw new UserError('Choose which account receives this charge.');
    if (c.payee_kind === 'party' && !c.payee_party_id) throw new UserError('Choose which party receives this charge.');
    if (c.payee_kind === 'line_broker' && c.side !== 'farmer' && c.side !== 'buyer') throw new UserError('Invalid payee.');
    if (c.account_id) {
      const a = this.db.get<any>('SELECT is_group FROM accounts WHERE id=?', [c.account_id]);
      if (!a || a.is_group) throw new UserError('Choose an account, not a group heading.');
    }
    const vals = [c.name.trim(), c.name_ur || '', c.side, c.method, Number(c.value || 0), c.slabs?.length ? JSON.stringify(c.slabs) : null,
      Math.round(Number(c.min_amt || 0)), Math.round(Number(c.max_amt || 0)), Number(c.round_step || 1), c.round_mode || 'nearest',
      c.payee_kind || 'account', c.payee_kind === 'account' ? c.account_id : null, c.payee_kind === 'party' ? c.payee_party_id : null,
      c.enabled ? 1 : 0, c.print_on_bill === false || c.print_on_bill === 0 ? 0 : 1, c.help || '', c.active === false || c.active === 0 ? 0 : 1,
      CHARGE_CATEGORIES[c.category] ? c.category : 'other', c.base === 'gross' ? 'gross' : 'after_deductions'];
    if (c.id) {
      this.db.run(`UPDATE charge_types SET name=?,name_ur=?,side=?,method=?,value=?,slabs=?,min_amt=?,max_amt=?,round_step=?,round_mode=?,
        payee_kind=?,account_id=?,payee_party_id=?,enabled=?,print_on_bill=?,help=?,active=?,category=?,base=? WHERE id=?`, [...vals, c.id]);
      this.audit('charge.edit', `charge:${c.id}`, `${c.name}: ${c.method} ${c.value}`);
      return c.id;
    }
    const code = (c.code || c.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 20) + '_' + Date.now().toString(36).slice(-3).toUpperCase();
    const sort = Number(this.db.val('SELECT COALESCE(MAX(sort),0)+1 FROM charge_types'));
    const id = this.db.insert(`INSERT INTO charge_types(name,name_ur,side,method,value,slabs,min_amt,max_amt,round_step,round_mode,
      payee_kind,account_id,payee_party_id,enabled,print_on_bill,help,active,category,base,code,sort) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...vals, code, sort]);
    this.audit('charge.new', `charge:${id}`, c.name);
    return id;
  }

  rules(target?: string): Rule[] {
    return this.db.all<any>(`SELECT * FROM rules ${target ? 'WHERE target=?' : ''} ORDER BY id`, target ? [target] : [])
      .map((r) => ({ ...r, slabs: J(r.slabs, null) }));
  }

  saveRule(r: any) {
    if (!/^(charge:\d+|ded:\d+|weight:tare)$/.test(r.target || '')) throw new UserError('Unknown rule target.');
    const need: Record<string, string[]> = { crop: ['crop_id'], group: ['group_id'], group_crop: ['group_id', 'crop_id'], party: ['party_id'], party_crop: ['party_id', 'crop_id'] };
    if (!need[r.scope]) throw new UserError('Choose the level this rule applies to.');
    for (const f of need[r.scope]) if (!r[f]) throw new UserError(`Choose the ${f.replace('_id', '')} for this rule.`);
    if (r.valid_from && r.valid_to && r.valid_to < r.valid_from) throw new UserError('"Valid to" is before "valid from".');
    if (r.enabled && (r.value === null || r.value === undefined || r.value === '') && !(r.slabs?.length)) throw new UserError('Enter a value (or switch the charge off for this level).');
    const vals = [r.target, r.scope, r.scope.includes('crop') ? r.crop_id : null, r.scope.startsWith('group') ? r.group_id : null,
      r.scope.startsWith('party') ? r.party_id : null, r.valid_from || null, r.valid_to || null, r.enabled ? 1 : 0,
      r.method || null, r.value === '' || r.value === undefined ? null : Number(r.value), r.slabs?.length ? JSON.stringify(r.slabs) : null,
      r.min_amt === '' || r.min_amt == null ? null : Math.round(Number(r.min_amt)), r.max_amt === '' || r.max_amt == null ? null : Math.round(Number(r.max_amt)), r.note || ''];
    // one rule per exact level + start date: replace instead of piling up duplicates
    const dup = this.db.get<any>(`SELECT id FROM rules WHERE target=? AND scope=? AND IFNULL(crop_id,0)=IFNULL(?,0) AND IFNULL(group_id,0)=IFNULL(?,0)
      AND IFNULL(party_id,0)=IFNULL(?,0) AND IFNULL(valid_from,'')=IFNULL(?,'') AND id<>?`, [...vals.slice(0, 6), r.id || 0]);
    const id = r.id || dup?.id;
    if (id) {
      this.db.run(`UPDATE rules SET target=?,scope=?,crop_id=?,group_id=?,party_id=?,valid_from=?,valid_to=?,enabled=?,method=?,value=?,slabs=?,min_amt=?,max_amt=?,note=? WHERE id=?`, [...vals, id]);
      this.audit('rule.edit', `rule:${id}`, `${r.target} ${r.scope}`);
      return id;
    }
    const nid = this.db.insert(`INSERT INTO rules(target,scope,crop_id,group_id,party_id,valid_from,valid_to,enabled,method,value,slabs,min_amt,max_amt,note,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...vals, new Date().toISOString()]);
    this.audit('rule.new', `rule:${nid}`, `${r.target} ${r.scope}`);
    return nid;
  }

  // ------------------------------------------------------------ 1.0 → 2: true net weight, Katt as a deduction type
  private upgradeTo2() {
    // old lines stored net = gross − tare − katt; keep every posted amount exactly as it was
    this.db.run(`UPDATE sale_lines SET gross_amount=amount, buyer_amount=amount, farmer_kg=net_kg, buyer_kg=net_kg,
      net_kg=net_kg+katt_kg WHERE gross_amount=0 AND amount<>0`);
    this.db.run(`UPDATE sales SET farmer_total=gross WHERE farmer_total=0`);
    // Previous Balance of old statements: the farmer's khata before the statement, without its own lots
    for (const b of this.db.all<any>(`SELECT b.id, b.farmer_id, b.voucher_id, b.date FROM farmer_bills b WHERE b.status='posted'`)) {
      const acc = this.db.val('SELECT account_id FROM parties WHERE id=?', [b.farmer_id]);
      const before = Number(this.db.val(`SELECT COALESCE(SUM(j.dr)-SUM(j.cr),0) FROM journal j JOIN vouchers v ON v.id=j.voucher_id
        WHERE j.account_id=? AND v.status='posted' AND (j.date<? OR (j.date=? AND v.id<?))`, [acc, b.date, b.date, b.voucher_id || 1e12]));
      const own = Number(this.db.val('SELECT COALESCE(SUM(amount),0) FROM sale_lines WHERE bill_id=?', [b.id]));
      this.db.run('UPDATE farmer_bills SET previous_balance=? WHERE id=?', [before + own, b.id]);
    }
    const katt = this.db.val(`SELECT id FROM deduction_types WHERE code='KATT'`);
    if (katt) {
      this.db.run(`UPDATE rules SET target=?, method=CASE method WHEN 'pct' THEN 'pct_weight' ELSE 'kg_per_maund' END WHERE target='weight:katt'`, [`ded:${katt}`]);
    }
  }

  // ------------------------------------------------------------ deduction types (Katt, Watta …)
  deductionTypes(all = true): DedType[] {
    return this.db.all<any>(`SELECT * FROM deduction_types ${all ? '' : 'WHERE active=1'} ORDER BY seq, id`);
  }

  saveDeductionType(d: any) {
    if (!d.name?.trim()) throw new UserError('Please name the deduction.');
    if (!['weight', 'amount'].includes(d.kind)) throw new UserError('Choose whether it cuts weight or money.');
    const wm = ['kg_per_maund', 'pct_weight', 'kg_per_bag', 'kg_per_lot'], am = ['pct_amount', 'rs_per_maund', 'rs_per_bag', 'rs_per_lot'];
    if (!(d.kind === 'weight' ? wm : am).includes(d.method)) throw new UserError('Choose a unit that matches the kind of deduction.');
    if (!d.applies_farmer && !d.applies_buyer) throw new UserError('A deduction must apply to the farmer, the buyer, or both.');
    const vals = [d.name.trim(), d.name_ur || '', d.kind, d.method, Number(d.value) || 0, d.base === 'running' ? 'running' : 'net',
      d.applies_farmer ? 1 : 0, d.applies_buyer ? 1 : 0, (Number.isFinite(Number(d.seq)) && d.seq !== '' && d.seq !== null ? Math.round(Number(d.seq)) : 1), Number(d.round_kg) || 0.001,
      Math.round(Number(d.round_step) || 1), d.round_mode || 'nearest', d.enabled ? 1 : 0, d.active === 0 || d.active === false ? 0 : 1, d.help || ''];
    if (d.id) {
      this.db.run(`UPDATE deduction_types SET name=?,name_ur=?,kind=?,method=?,value=?,base=?,applies_farmer=?,applies_buyer=?,seq=?,round_kg=?,
        round_step=?,round_mode=?,enabled=?,active=?,help=? WHERE id=?`, [...vals, d.id]);
      this.audit('deduction.edit', `ded:${d.id}`, `${d.name}: ${d.kind} ${d.method} ${d.value}`);
      return d.id;
    }
    const code = d.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 16) + '_' + Date.now().toString(36).slice(-3).toUpperCase();
    const id = this.db.insert(`INSERT INTO deduction_types(name,name_ur,kind,method,value,base,applies_farmer,applies_buyer,seq,round_kg,
      round_step,round_mode,enabled,active,help,code,term_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...vals, code, 'd.other']);
    this.audit('deduction.new', `ded:${id}`, d.name);
    return id;
  }

  // ------------------------------------------------------------ terminology (display labels only; data uses stable keys)
  terms(): TermConfig {
    return { ...DEFAULT_TERM_CONFIG, ...J(this.db.val(`SELECT value FROM meta WHERE key='terms'`), {}) };
  }
  saveTerms(c: Partial<TermConfig>) {
    const next = { ...this.terms(), ...c };
    if (!['standard', 'local', 'both'].includes(next.style)) next.style = 'standard';
    this.db.run(`INSERT OR REPLACE INTO meta(key,value) VALUES('terms',?)`, [JSON.stringify(next)]);
    this.audit('terms', 'terms', next.style);
    return next;
  }

  deleteRule(id: number) {
    this.db.run('DELETE FROM rules WHERE id=?', [id]);
    this.audit('rule.delete', `rule:${id}`, '');
    return true;
  }

  names(): Names & { groupOf(partyId: number): number | null } {
    const crops = new Map(this.db.all<any>('SELECT id,name FROM crops').map((c) => [c.id, c.name]));
    const parties = new Map(this.db.all<any>('SELECT id,name,group_id FROM parties').map((p) => [p.id, p]));
    const groups = new Map(this.db.all<any>('SELECT id,name FROM party_groups').map((g) => [g.id, g.name]));
    return {
      crop: (id) => crops.get(id) || `#${id}`,
      party: (id) => parties.get(id)?.name || `#${id}`,
      group: (id) => groups.get(id) || `#${id}`,
      groupOf: (id) => parties.get(id)?.group_id ?? null,
    };
  }

  today() {
    const d = new Date(); const z = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
}
