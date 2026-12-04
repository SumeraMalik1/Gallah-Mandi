// Database schema. Accounting rules enforced by the database itself:
//  * journal lines can never be updated or deleted (triggers) — corrections are reversals
//  * each line is either a debit or a credit, never both, never zero
//  * a voucher's lines are checked to balance (Dr = Cr) in ledger.ts before commit
//    and again by the "Accounts check" report.
import { Db } from './db';

export const SCHEMA_VERSION = 2;

const DDL = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_ur TEXT,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  parent_id INTEGER REFERENCES accounts(id),
  is_group INTEGER NOT NULL DEFAULT 0,
  party_id INTEGER,
  role TEXT,              -- system role: cash, bank, farmers, buyers, arhat …
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS party_groups (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'any'
);

CREATE TABLE IF NOT EXISTS parties (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('farmer','buyer','broker','labour','transporter','employee','supplier','other')),
  name TEXT NOT NULL,
  name_ur TEXT,
  phone TEXT, cnic TEXT, address TEXT, city TEXT,
  group_id INTEGER REFERENCES party_groups(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  credit_limit INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crops (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_ur TEXT,
  rate_unit TEXT NOT NULL DEFAULT 'maund',
  bag_kg REAL NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

-- A charge type is one kind of commission, fee or deduction. Its own fields are
-- the SHOP-LEVEL default. Rules below override it at narrower levels.
CREATE TABLE IF NOT EXISTS charge_types (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_ur TEXT,
  side TEXT NOT NULL CHECK (side IN ('farmer','buyer')),
  method TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 0,
  slabs TEXT,
  min_amt INTEGER NOT NULL DEFAULT 0,
  max_amt INTEGER NOT NULL DEFAULT 0,
  round_step INTEGER NOT NULL DEFAULT 1,
  round_mode TEXT NOT NULL DEFAULT 'nearest',
  payee_kind TEXT NOT NULL DEFAULT 'account' CHECK (payee_kind IN ('account','party','line_broker')),
  account_id INTEGER REFERENCES accounts(id),
  payee_party_id INTEGER REFERENCES parties(id),
  enabled INTEGER NOT NULL DEFAULT 1,
  print_on_bill INTEGER NOT NULL DEFAULT 1,
  editable_on_entry INTEGER NOT NULL DEFAULT 1,
  help TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

-- Overrides. target = 'charge:<id>' | 'weight:tare' | 'weight:katt'
-- scope = 'crop' | 'group' | 'group_crop' | 'party' | 'party_crop'
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY,
  target TEXT NOT NULL,
  scope TEXT NOT NULL,
  crop_id INTEGER REFERENCES crops(id),
  group_id INTEGER REFERENCES party_groups(id),
  party_id INTEGER REFERENCES parties(id),
  valid_from TEXT,
  valid_to TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  method TEXT,
  value REAL,
  slabs TEXT,
  side TEXT,
  min_amt INTEGER,
  max_amt INTEGER,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rules_target ON rules(target);

CREATE TABLE IF NOT EXISTS vouchers (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  no TEXT NOT NULL,
  date TEXT NOT NULL,
  party_id INTEGER REFERENCES parties(id),
  narration TEXT,
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','cancelled','reversal')),
  reversal_of INTEGER REFERENCES vouchers(id),
  reversed_by INTEGER REFERENCES vouchers(id),
  doc_kind TEXT, doc_id INTEGER,
  data TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS vouchers_date ON vouchers(date);

CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY,
  voucher_id INTEGER NOT NULL REFERENCES vouchers(id),
  line_no INTEGER NOT NULL,
  date TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  dr INTEGER NOT NULL DEFAULT 0,
  cr INTEGER NOT NULL DEFAULT 0,
  memo TEXT,
  CHECK (dr >= 0 AND cr >= 0 AND (dr = 0) <> (cr = 0))
);
CREATE INDEX IF NOT EXISTS journal_acc ON journal(account_id, date);
CREATE INDEX IF NOT EXISTS journal_v ON journal(voucher_id);

CREATE TRIGGER IF NOT EXISTS journal_no_update BEFORE UPDATE ON journal
BEGIN SELECT RAISE(ABORT, 'Journal lines are permanent. Cancel the voucher instead.'); END;
CREATE TRIGGER IF NOT EXISTS journal_no_delete BEFORE DELETE ON journal
BEGIN SELECT RAISE(ABORT, 'Journal lines are permanent. Cancel the voucher instead.'); END;

-- Sale parchi (buyer's bill). Posted to the ledger when saved.
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY,
  no TEXT NOT NULL UNIQUE,
  date TEXT NOT NULL,
  buyer_id INTEGER NOT NULL REFERENCES parties(id),
  voucher_id INTEGER REFERENCES vouchers(id),
  status TEXT NOT NULL DEFAULT 'posted',
  overrides TEXT,        -- document-level charge overrides
  charges TEXT,          -- snapshot of buyer-side charges as posted
  gross INTEGER NOT NULL DEFAULT 0,
  buyer_charges INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  vehicle TEXT, note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT
);

CREATE TABLE IF NOT EXISTS sale_lines (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  line_no INTEGER NOT NULL,
  farmer_id INTEGER NOT NULL REFERENCES parties(id),
  crop_id INTEGER NOT NULL REFERENCES crops(id),
  broker_id INTEGER REFERENCES parties(id),
  bags REAL NOT NULL DEFAULT 0,
  gross_kg REAL NOT NULL DEFAULT 0,
  tare_kg REAL NOT NULL DEFAULT 0,
  katt_kg REAL NOT NULL DEFAULT 0,
  net_kg REAL NOT NULL DEFAULT 0,
  rate REAL NOT NULL DEFAULT 0,
  rate_unit TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  overrides TEXT,        -- line-level overrides (weights + charges)
  calc TEXT,             -- full calculation snapshot incl. source of each value
  bill_id INTEGER REFERENCES farmer_bills(id),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS sale_lines_farmer ON sale_lines(farmer_id, bill_id);

CREATE TABLE IF NOT EXISTS farmer_bills (
  id INTEGER PRIMARY KEY,
  no TEXT NOT NULL UNIQUE,
  date TEXT NOT NULL,
  farmer_id INTEGER NOT NULL REFERENCES parties(id),
  voucher_id INTEGER REFERENCES vouchers(id),
  status TEXT NOT NULL DEFAULT 'posted',
  overrides TEXT,
  charges TEXT,          -- snapshot of every deduction (per line + per bill)
  gross INTEGER NOT NULL DEFAULT 0,
  deductions INTEGER NOT NULL DEFAULT 0,
  net INTEGER NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  pay_account_id INTEGER REFERENCES accounts(id),
  note TEXT,
  created_at TEXT NOT NULL
);

-- Weight / quality deductions applied to a lot (Katt, Watta, Other Katt …).
-- Own fields = shop default; rules with target 'ded:<id>' override per level.
CREATE TABLE IF NOT EXISTS deduction_types (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_ur TEXT,
  term_key TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('weight','amount')),
  method TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 0,
  base TEXT NOT NULL DEFAULT 'net' CHECK (base IN ('net','running')),
  applies_farmer INTEGER NOT NULL DEFAULT 1,
  applies_buyer INTEGER NOT NULL DEFAULT 1,
  seq INTEGER NOT NULL DEFAULT 1,
  round_kg REAL NOT NULL DEFAULT 0.001,
  round_step INTEGER NOT NULL DEFAULT 100,
  round_mode TEXT NOT NULL DEFAULT 'nearest',
  enabled INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  help TEXT
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  who TEXT,
  action TEXT NOT NULL,
  ref TEXT,
  summary TEXT
);
`;

/** Columns added after 1.0 (added to old books, created with new ones) */
const COLUMNS: [string, string, string][] = [
  ['sale_lines', 'gross_amount', 'INTEGER NOT NULL DEFAULT 0'],   // Net Weight × Auction Rate
  ['sale_lines', 'farmer_kg', 'REAL NOT NULL DEFAULT 0'],         // weight the farmer is settled on
  ['sale_lines', 'buyer_kg', 'REAL NOT NULL DEFAULT 0'],          // weight the buyer is charged on
  ['sale_lines', 'buyer_amount', 'INTEGER NOT NULL DEFAULT 0'],   // buyer settlement amount before charges
  ['sales', 'buyer_deductions', 'INTEGER NOT NULL DEFAULT 0'],
  ['sales', 'farmer_total', 'INTEGER NOT NULL DEFAULT 0'],
  ['sales', 'ded_diff', 'INTEGER NOT NULL DEFAULT 0'],             // buyer deductions differ from farmer's → difference account
  ['farmer_bills', 'weight_deductions', 'INTEGER NOT NULL DEFAULT 0'],
  ['farmer_bills', 'previous_balance', 'INTEGER NOT NULL DEFAULT 0'],
  ['charge_types', 'category', "TEXT NOT NULL DEFAULT 'other'"],
  ['charge_types', 'base', "TEXT NOT NULL DEFAULT 'after_deductions'"],
];

export function schemaVersion(db: Db) {
  if (!db.val(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'`)) return 0;
  return Number(db.val(`SELECT value FROM meta WHERE key='schema'`) || 0);
}

/** Structure only. Data conversion that needs seeds runs in engine.upgrade(). */
export function migrate(db: Db) {
  // 1.0 books: widen the party kinds (transporter, employee) — SQLite needs a table rebuild for a CHECK
  const partiesSql = String(db.val(`SELECT sql FROM sqlite_master WHERE type='table' AND name='parties'`) || '');
  if (partiesSql && !partiesSql.includes('transporter')) {
    db.raw.run('PRAGMA foreign_keys = OFF');
    db.raw.exec('BEGIN');
    const ddl = DDL.slice(DDL.indexOf('CREATE TABLE IF NOT EXISTS parties ('), DDL.indexOf('CREATE TABLE IF NOT EXISTS crops'))
      .replace('CREATE TABLE IF NOT EXISTS parties (', 'CREATE TABLE parties_new (');
    db.raw.exec(ddl);
    db.raw.exec(`INSERT INTO parties_new SELECT id,code,kind,name,name_ur,phone,cnic,address,city,group_id,account_id,credit_limit,note,active,created_at FROM parties;
      DROP TABLE parties; ALTER TABLE parties_new RENAME TO parties; COMMIT;`);
    db.raw.run('PRAGMA foreign_keys = ON');
  }
  db.raw.exec(DDL);
  for (const [table, col, type] of COLUMNS) {
    const has = db.all<any>(`PRAGMA table_info(${table})`).some((c) => c.name === col);
    if (!has) db.raw.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}

export function setSchemaVersion(db: Db) {
  db.run(`INSERT OR REPLACE INTO meta(key,value) VALUES('schema',?)`, [String(SCHEMA_VERSION)]);
}
