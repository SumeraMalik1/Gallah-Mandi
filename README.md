# Mandi Khata

Accounts for a grain-market commission shop (arhat / gallah mandi), for **Windows** and **Android**, from one codebase.

- Sale → Farmer Sale Statement (Bikri Patti) / Buyer Purchase Statement (Kharid Bill) → receipts and payments → ledgers, cashbook, registers and financial reports.
- **Every commission, deduction and fee is customisable at every level** (see below).
- **Strict double entry**: every action posts one balanced voucher; posted lines can never be edited or deleted.
- Built for learnability: plain words (lena / dena, banam / jama), Urdu with right-to-left layout, help text you can switch off (F1), keyboard-first entry on desktop, big touch targets on phones, and practice books with sample data.

## Terminology

The app follows the shop's *Standardized Ghalla Mandi Domain Terminology* (`src/core/terms.ts`):
- Every concept has one stable internal key; data and code use only these keys.
- Local names (Zamindar, Beopari, Katt, Watta, Rokar …) are aliases of that concept, never separate fields or records.
- **Settings → Terminology** chooses what the screens and prints show: the standard term, the local name, or both. Any single term can also be relabelled, separately for English and Urdu. Relabelling never changes the books.
- Reports use the canonical names: Farmer Ledger, Buyer Ledger, Cashbook, Daily Transaction Register, Sale / Purchase / Deduction / Commission / Advance / Receipt / Payment / Expense Registers, Farmer Sale Statement (Bikri Patti), Buyer Purchase Statement (Kharid Bill), Party Balance Report, Daily Business Summary, Trial Balance, Profit and Loss Statement. Balance Sheet and Accounts Check are kept as extras.

## Weight and deductions

```
Gross Weight − Tare Weight (bags × kg per bag) = Net Weight
Gross Sale Amount = Net Weight × Auction Rate
```

**Quality Deduction (Katt)**, **Weight Adjustment (Watta)** and **Other Deduction (Other Katt)** are separate deduction types. More can be added. Each one has its own settings:
- **Kind:** *weight* (kg, valued at the lot's auction rate) or *amount* (rupees only).
- **Unit:** kg per maund, % of weight, kg per bag or kg per lot; or % of amount, Rs per maund, Rs per bag or Rs per lot.
- **Order and base:** where it falls in the calculation, and whether it works on the full Net Weight or on what is left after the deductions before it.
- **Sides:** whether it applies to the farmer's settlement, the buyer's, or both.
- **Rounding and level rules:** rounding, plus the same level rules as charges.

Watta starts switched off and Katt at 0, so nothing is assumed until the shop sets its approved formulas.

Farmer and buyer are settled separately from the same lot. If their deductions differ, the difference posts to *4130 Deduction difference*, so the sale still balances.

Each charge also has a **standard category** (commission, labour, weighing, market fee, charity, packaging, transport …). The category decides which register the charge appears in. Each charge also has a **base**: the Gross Sale Amount, or the amount after deductions.

## How rates are chosen

Every charge has a **shop default** (its own settings). **Rules** override it for narrower cases. When a lot is calculated, the most specific level that has something to say wins:

```
This line  →  This bill  →  Party + crop  →  Party  →  Group + crop  →  Group  →  Crop  →  Shop default
```

At each rule level you can set:
- **Method:** % of value, Rs per maund, per kg, per 100 kg, per bag, per lot, or per bill.
- **Value**, or **slabs** (e.g. 0.5% up to Rs 1 lakh, then 0.35%).
- **Minimum and maximum** amounts.
- **Valid from / to** dates, so a rate change never alters old bills.
- **Exempt** (switch the charge off for that crop, group or party).

On each charge itself you also set rounding (paisa / Rs 1 / 5 / 10, nearest / up / down) and where the money goes: an income account, a payable account such as the market committee or tax, a named party such as the labour team, or the broker on each lot.

Tare per bag and every deduction type resolve through the same levels. Each lot can also take an extra one-off Katt (kg).

Each computed amount records where its rate came from. Screens show this as a coloured chip (e.g. `1.75% · Party + crop: Rafiq · Wheat`). **Settings → Rule tester** shows, for an example lot, every rule that was considered and which one won.

## Accounting

| Event | Debit | Credit |
|---|---|---|
| Sale (saved) | Buyer: Net Buyer Payable | Each farmer: Gross Sale Amount − his Katt/Watta · each buyer charge's account · Deduction difference (if the sides differ) |
| Farmer Sale Statement (Bikri Patti) | Farmer: commission and charges (+ amount paid now) | Each charge's account / payee party · Cash/Bank for the payment |
| Receipt | Cash/Bank (+ Discount allowed) | Party or account |
| Payment | Party or account | Cash/Bank (+ Other income for discount received) |
| Expense · Transfer · Journal | as entered; Dr must equal Cr | |

Rules enforced by the engine and the database:
- At least two lines per voucher, and Dr = Cr.
- Positive whole-paisa amounts only.
- No posting to group headings or closed accounts.
- No entries on or before the **lock date**.
- Journal lines are protected by database triggers. A cancel or an edit posts a mirror reversal on the same date, so history is never lost.

Every party gets its own account under the right control account: Farmers 2100, Buyers 1200, Brokers 2200, Labour 2300, Transporters 2600, Employees 2700 and so on. **Reports → Accounts check** re-verifies all of this, including the trial balance and the balance-sheet equation.

## Layout

```
src/core/      engine (TypeScript, no UI) — runs the same on Windows, Android, browser and tests
  charges.ts   rate resolution + calculation (the level hierarchy)
  ledger.ts    double-entry posting and reversals
  docs.ts      sale parchi, farmer bill, money vouchers
  reports.ts   khata, rokar, trial balance, P&L, balance sheet, accounts check
  schema.ts / seed.ts   SQLite schema, chart of accounts, starting charges and crops
src/ui/        React screens (desktop + phone, English + Urdu)
electron/      Windows app: books on disk, daily backups, Wi-Fi server for phones
android/       Android project (Capacitor)
tests/         engine + server tests (npm test), browser walkthrough (npm run test:e2e)
```

The database is SQLite (sql.js / WebAssembly) everywhere, so every platform keeps identical books.

## Phones and the shop computer

- **Windows app:** books are kept in `%APPDATA%\Mandi Khata\data\shop.db`, with one copy per day in `data\backups` (newest 30).
- **Android app, on its own:** books are kept on the phone with daily copies.
- **Android app, connected:** under *Settings → Devices → Connect to shop computer*, the phone uses the PC's books over the shop Wi-Fi. Set a PIN on the PC first (*Settings → Devices*).
- **Any phone browser** can also open the address shown on the PC (e.g. `http://192.168.1.10:7350`); no install is needed.

## Build

Requirements: Node 22. For Android, also Android Studio (or JDK 21 + Android SDK).

```bash
npm install
npm test                 # engine + server tests
npm run dev              # try it in a browser at http://localhost:5173

npm run start:desktop    # run the Windows app locally
npm run dist:win         # Windows installer → release/Mandi-Khata-Setup-1.0.0.exe (run on Windows)

npm run android:sync     # copy the web build into android/
npm run android:open     # open in Android Studio → Run / Build APK
npm run android:apk      # or build a debug APK from the command line
```

**Cloud builds (no local tools needed):** push this folder to a GitHub repository. `.github/workflows/build.yml` then runs the tests and builds the Windows installer and the Android APK; download them from the run's *Artifacts*. For a signed release APK, add these repository secrets:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Tag a commit `v1.0.0` to attach both files to a GitHub Release.

If the `android/` folder is ever regenerated (`npx cap add android`), run `node scripts/make-icons.mjs` again. It restores the icons and the Wi-Fi (cleartext) permission.

## Keyboard (Windows)

| Key | Action |
|---|---|
| F2 | New sale |
| F3 | Farmer Sale Statements |
| F4 | Money |
| F6 | Party Ledger |
| F7 | Reports |
| F1 | Help on/off |
| Ctrl K | Search anything |
| Enter | Next box (on the last rate, adds a new line) |
| Ctrl L | Add line |
| F10 / Ctrl S | Save |
| Ctrl Enter | Save and start the next one |
| Esc | Close a dialog |

## Upgrading from 1.0

Books from 1.0 open directly; the first start converts them. The upgrade:
- Stores true Net Weight (Gross − Tare). The old katt is kept as each lot's Quality Deduction.
- Moves the old shop katt setting and katt rules onto the Katt deduction type.
- Fills in Previous Balance on old statements.
- Adds the new accounts and the Dharmada charge.

Every posted amount and balance stays exactly as it was (`tests/migration.test.ts` checks this on real 1.0 books).
