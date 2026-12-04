# Standardized Ghalla Mandi Domain Terminology

## 1. Parties and Business Entities

| Standard Term | Local Terminology | Definition |
|---|---|---|
| Farmer | Zamindar / Kashtkar | Person selling agricultural produce |
| Buyer | Beopari / Kharidar | Person or business purchasing produce |
| Commission Agent | Arathi / Aadhati | Business intermediary handling agricultural sales |
| Supplier | Supplier | Provider of goods or services |
| Labourer | Mazdoor | Person performing loading, unloading, or other labour |
| Transporter | Transporter | Person or company providing transportation |
| Market Committee | Mandi Committee | Relevant market administration |
| Employee | Mulazim | Shop employee |
| Godown | Godam | Storage facility |

## 2. Agricultural Transactions

| Standard Term | Local Terminology | Definition |
|---|---|---|
| Auction | Boli / Neelami | Process of determining the selling price |
| Purchase | Kharid | Purchase of agricultural produce |
| Sale | Bikri / Farokht | Sale of agricultural produce |
| Lot | Lot | Identifiable quantity of produce offered for sale |
| Sale Statement | Bikri Patti | Statement of a farmer's sale and settlement |
| Purchase Statement | Kharid Bill | Statement of a buyer's purchase and charges |
| Auction Rate | Boli Rate | Agreed price per measurement unit |
| Transaction | Sauda | Recorded business transaction |
| Commodity | Jins | Agricultural product being traded |

## 3. Weight and Measurement

| Standard Term | Local Terminology | Definition |
|---|---|---|
| Gross Weight | Kul Wazan | Total recorded weight before applicable deductions |
| Tare Weight | Khaali Wazan | Weight of empty packaging or containers |
| Net Weight | Saaf Wazan | Weight after subtracting tare weight |
| Bag Count | Tadaad | Number of bags |
| Bag | Bora / Bori | Packaging unit |
| Weighing | Tulai | Process of measuring weight |
| Weighbridge | Kanta | Weighing equipment |
| Weighing Slip | Kanta Parchi | Recorded weighing document |
| Loose Weight | Khula Wazan | Produce weight not packed in standard bags |
| Maund | Mann | Standard configurable market unit, commonly 40 kg |
| Kilogram | Kg | Metric weight unit |
| Quintal | Quintal | 100 kg |
| Metric Ton | Ton | 1,000 kg |

**Calculation rule:** Gross Weight, Tare Weight, and Net Weight must have distinct meanings. Kacha Wazan should not be used as another name for Gross Weight unless the specific market defines it that way.

## 4. Deductions and Charges

| Standard Term | Local Terminology | Definition |
|---|---|---|
| Quality Deduction | Katt | Deduction for moisture, impurities, or other quality-related reasons |
| Weight Adjustment | Watta | Separately configurable weight or quantity adjustment |
| Commission | Arhat | Commission earned by the commission agent |
| Labour Charges | Mazdoori | Charges for labour |
| Weighing Charges | Tulai Charges | Charges for weighing |
| Market Fee | Chungi / Mandi Fee | Applicable market-related fee |
| Charity Deduction | Dharmada | Charitable or traditional market deduction |
| Packaging Charges | Bardana Charges | Cost of bags or packaging |
| Transportation Charges | Kiraya / Freight | Transportation cost |
| Other Deduction | Other Katt | Additional approved deduction |

**Important:** Katt and Watta are separate deduction categories. Their formulas, units, applicability, and calculation order must be configurable and approved by the user.

## 5. Accounting and Financial Management

| Standard Term | Local Terminology | Definition |
|---|---|---|
| Party Ledger | Khata | Individual party's financial account |
| Cashbook | Rokar / Roznamcha | Record of cash receipts and payments |
| Debit | Banam / Naam | Debit-side accounting entry |
| Credit | Jama | Credit-side accounting entry |
| Opening Balance | Ibtidai Balance | Account balance at the beginning of a period |
| Closing Balance | Ikhtitami Balance | Account balance at the end of a period |
| Advance | Peshgi | Money paid or received in advance |
| Receipt | Wasooli | Money received |
| Payment | Adaigi | Money paid |
| Outstanding Balance | Baqi | Remaining amount due |
| Journal Voucher | Journal Voucher | Accounting adjustment document |
| Payment Voucher | Payment Voucher | Document recording a payment |
| Receipt Voucher | Receipt Voucher | Document recording a receipt |
| Account Reconciliation | Milaan | Verification of account balances |
| Expense | Akhrajat | Business expenditure |
| Income | Aamdani | Business income |
| Profit | Nafa | Financial gain |
| Loss | Nuqsan | Financial loss |

Debit and credit must follow double-entry accounting rules. Banam and Jama are traditional accounting labels and must not be interpreted as universal synonyms for payable and receivable.

## 6. Settlement and Financial Calculations

| Standard Term | Definition |
|---|---|
| Gross Sale Amount | Amount calculated using gross sale quantity and auction rate |
| Quality Deduction Amount | Financial effect of applicable quality deductions |
| Other Deduction Amount | Total amount of other applicable deductions |
| Commission Amount | Commission calculated according to the approved rule |
| Net Farmer Payable | Final amount payable to the farmer |
| Gross Purchase Amount | Buyer's gross purchase amount |
| Net Buyer Payable | Final amount payable by the buyer |
| Advance Adjustment | Previous advance deducted or adjusted during settlement |
| Previous Balance | Balance carried forward from an earlier period |
| Final Settlement | Final account adjustment after all applicable transactions |

Farmer and buyer settlements must be calculated separately according to their respective approved rules, while remaining linked to the same underlying sale transaction.

## 7. Reports and Registers

Use the following canonical report names:

| Standard Report Name | Traditional Name |
|---|---|
| Farmer Ledger | Zamindar Khata |
| Buyer Ledger | Beopari Khata |
| Cashbook | Rokar |
| Daily Transaction Register | Roznamcha |
| Sale Register | Bikri Register |
| Purchase Register | Kharid Register |
| Farmer Sale Statement | Bikri Patti |
| Buyer Purchase Statement | Kharid Bill |
| Deduction Register | Katt Register |
| Commission Register | Arhat Register |
| Advance Register | Peshgi Register |
| Receipt Register | Wasooli Register |
| Payment Register | Adaigi Register |
| Expense Register | Akhrajat Register |
| Party Balance Report | Baqi Report |
| Daily Business Summary | Daily Hisab |
| Trial Balance | Trial Balance |
| Profit and Loss Statement | Nafa Nuqsan |

## 8. Domain Terminology Rules

1. Every business concept must have one canonical internal name.
2. Alternative local names must be stored as terminology aliases, not separate business entities.
3. The database must use stable technical identifiers rather than translated labels.
4. UI terminology may change according to the selected language.
5. Report names must remain consistent throughout the application.
6. Do not create separate database fields for synonyms.
7. Distinguish financial amounts from physical weight deductions.
8. Distinguish gross weight, tare weight, and net weight.
9. Distinguish purchase, sale, receipt, and payment transactions.
10. Never assume that two similar local terms have identical accounting formulas without confirmation.

The user-provided market practices and approved transaction examples take precedence over generic terminology definitions.