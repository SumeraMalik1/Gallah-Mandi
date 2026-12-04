import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
// Browser walkthrough of the main flows on desktop and phone sizes.
// Needs Chrome: set CHROME_PATH, or it uses the installed Chrome channel.
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'silent' });
fs.mkdirSync('test-results', { recursive: true });
const base = 'http://localhost:4179/';
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const shot = (n, full = true) => p.screenshot({ path: `test-results/${n}.png`, fullPage: full });
const step = async (name, fn) => { try { await fn(); console.log('✓', name); } catch (e) { console.log('✗', name, e.message.split('\n')[0]); await shot('fail-' + name.replace(/\W+/g, '_')); } };

await p.goto(base);
await p.waitForSelector('.setup');
await p.click('text=Next: Weights'); await p.click('text=Next: Commission & charges'); await p.click('text=Next: Start');
await p.click('text=Practise with sample books');
await p.waitForSelector('.home');

await step('new sale via keyboard', async () => {
  await p.keyboard.press('F2');
  await p.waitForSelector('.sale-head');
  await p.keyboard.type('Madina'); await p.keyboard.press('Enter');
  // focus should move: date -> vehicle -> farmer
  const farmer = p.locator('.sale-lines .sl:not(.sl-head) .picker input').first();
  await farmer.click(); await p.keyboard.type('Bashir'); await p.keyboard.press('Enter');
  await p.locator('.sale-lines .sl:not(.sl-head) select').first().selectOption({ label: 'Wheat' });
  const nums = p.locator('.sale-lines .sl:not(.sl-head) input.num');
  await nums.nth(0).fill('40'); await nums.nth(1).fill('2020'); await nums.nth(2).fill('3950');
  await p.keyboard.press('Enter'); // adds a line
  await p.waitForTimeout(150);
  const f2 = p.locator('.sale-lines .sl:not(.sl-head) .picker input').nth(1);
  await p.keyboard.type('Brand New Farmer'); await p.keyboard.press('ArrowDown'); 
  await p.locator('.picker-list .new').click();
  await p.waitForTimeout(200);
  await p.locator('.sale-lines .sl:not(.sl-head) select').nth(1).selectOption({ label: 'Rice (Paddy)' });
  await nums.nth(3).fill('25'); await nums.nth(4).fill('1010'); await nums.nth(5).fill('4600');
  await p.locator('.sl-act .icon').first().click();
  await p.waitForTimeout(400);
  await shot('10-sale-entry');
  await p.keyboard.press('F10');
  await p.waitForSelector('text=Gross Purchase Amount', { timeout: 5000 });
  await shot('11-sale-view');
});

await step('farmer bill with payment', async () => {
  await p.click('text=Make statement: Bashir Hussain');
  await p.waitForSelector('.bill-sum');
  await p.locator('.bill-pay input').first().fill('100000');
  await p.waitForTimeout(400);
  await shot('12-bill-entry');
  await p.keyboard.press('F10');
  await p.waitForTimeout(300);
  if (await p.locator('.modal').count()) { await shot('12b-confirm'); await p.click('.modal .btn-primary'); }
  await p.waitForSelector('text=Final Settlement', { timeout: 5000 });
  await shot('13-bill-view');
});

await step('khata', async () => {
  await p.click('.page-sub a');
  await p.waitForSelector('.khata-head');
  await shot('14-khata');
});

await step('receive money', async () => {
  await p.goto(base + '#/money/receipt');
  await p.waitForSelector('.kind-tabs');
  await p.locator('.picker input').first().click(); await p.keyboard.type('Ittefaq'); await p.keyboard.press('Enter');
  await p.locator('input.num').first().fill('250000');
  await p.waitForTimeout(300);
  await shot('15-receipt');
  await p.keyboard.press('F10');
  await p.waitForSelector('.posting', { timeout: 5000 });
});

await step('settings charges + tester', async () => {
  await p.goto(base + '#/settings/charges');
  await p.waitForSelector('.split-main');
  await shot('16-charges');
  await p.goto(base + '#/settings/tester');
  await p.waitForSelector('.test-weights');
  const pk = p.locator('.picker input');
  await pk.nth(0).click(); await p.keyboard.type('Rafiq'); await p.keyboard.press('Enter');
  await pk.nth(1).click(); await p.keyboard.type('Ittefaq'); await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  await shot('17-tester');
});

await step('new rule', async () => {
  await p.goto(base + '#/settings/charges');
  await p.waitForSelector('.split-main');
  await p.click('text=+ Add rule');
  await p.waitForSelector('.modal');
  await shot('18-rule-form', false);
  await p.keyboard.press('Escape');
});

await step('reports', async () => {
  await p.goto(base + '#/reports/accounts-check'); await p.waitForSelector('.checks');
  const t = await p.locator('.check-head').innerText(); if (!t.includes('All checks passed')) throw new Error(t);
  await shot('19-check');
  await p.goto(base + '#/reports/balance-sheet'); await p.waitForSelector('.statement'); await shot('20-bs');
  await p.goto(base + '#/reports/cashbook'); await p.waitForSelector('.report table'); await shot('21-rokar');
  for (const r of ['daily-summary', 'roznamcha', 'sale-register', 'purchase-register', 'deduction-register', 'commission-register', 'advance-register', 'receipt-register', 'payment-register', 'expense-register', 'party-balance', 'farmer-statements', 'buyer-statements', 'trial-balance', 'pnl', 'charges-summary']) {
    await p.goto(base + '#/reports/' + r); await p.waitForSelector('.report-title'); await p.waitForTimeout(150);
    if (await p.locator('.report .grid, .report .empty').count() === 0) throw new Error('report empty: ' + r);
  }
  await p.goto(base + '#/reports/deduction-register'); await p.waitForTimeout(300); await shot('22-deduction-register');
  await p.goto(base + '#/reports/farmer-ledger'); await p.waitForSelector('.report-title');
  await p.locator('.report .picker input').click(); await p.keyboard.type('Rafiq'); await p.keyboard.press('Enter');
  await p.waitForSelector('.report tfoot'); await shot('22b-farmer-ledger');
});

await step('deductions + terminology', async () => {
  await p.goto(base + '#/settings/weights'); await p.waitForSelector('text=Deductions, in calculation order');
  await p.click('text=Weight Adjustment (Watta)');
  await p.waitForSelector('.modal');
  await p.locator('.modal .toggle').first().click();               // switch Watta on
  await p.locator('.modal input.num').nth(0).fill('0.25');           // value
  await p.locator('.modal label.check input').nth(1).uncheck();       // farmer only
  await p.click('.modal .btn-primary'); await p.waitForTimeout(300);
  await shot('25-deductions');
  await p.goto(base + '#/settings/terms'); await p.waitForSelector('text=Standard term');
  await p.click('.filters .seg button:has-text("Both")'); await p.click('.filters .btn-primary'); await p.waitForTimeout(400);
  await shot('26-terminology', false);
  const nav = await p.locator('.rail nav').innerText();
  if (!nav.includes('Farmer Sale Statement (Bikri Patti)')) throw new Error('terms not applied: ' + nav);
  // a sale now shows Watta for the farmer only, and the books still balance
  await p.goto(base + '#/sale/new'); await p.waitForSelector('.sale-head');
  await p.locator('.sale-head .picker input').click(); await p.keyboard.type('Madina'); await p.keyboard.press('Enter');
  await p.locator('.sl:not(.sl-head) .picker input').first().click(); await p.keyboard.type('Nazir'); await p.keyboard.press('Enter');
  await p.locator('.sl:not(.sl-head) select').first().selectOption({ index: 1 });
  const n = p.locator('.sale-lines .sl:not(.sl-head) input.num');
  await n.nth(0).fill('20'); await n.nth(1).fill('1010'); await n.nth(2).fill('3900');
  await p.locator('.sl-act .icon').first().click(); await p.waitForTimeout(400);
  await shot('27-sale-watta');
  await p.keyboard.press('F10'); await p.waitForSelector('text=Net Buyer Payable', { timeout: 5000 });
  await p.goto(base + '#/settings/terms'); await p.waitForSelector('text=Standard term');
  await p.click('.filters .seg button:has-text("Standard term")'); await p.click('.filters .btn-primary'); await p.waitForTimeout(300);
  await p.goto(base + '#/reports/accounts-check'); await p.waitForSelector('.checks');
  const t2 = await p.locator('.check-head').innerText(); if (!t2.includes('All checks passed')) throw new Error(t2);
});

await step('urdu', async () => {
  await p.goto(base + '#/home'); await p.waitForSelector('.home');
  await p.click('.rail-toggles button >> nth=0');
  await p.waitForTimeout(600);
  await shot('23-urdu-home');
  await p.click('.rail-toggles button >> nth=0');
  await p.waitForTimeout(400);
});

await step('mobile', async () => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(base + '#/home'); await p.waitForSelector('.home'); await p.waitForTimeout(300);
  await shot('30-m-home');
  await p.goto(base + '#/sale/new'); await p.waitForSelector('.sale-lines');
  await p.locator('.sale-head .picker input').click(); await p.keyboard.type('Sharif'); await p.keyboard.press('Enter');
  await p.locator('.sl:not(.sl-head) .picker input').first().click(); await p.keyboard.type('Aslam'); await p.keyboard.press('Enter');
  await p.locator('.sl:not(.sl-head) select').first().selectOption({ label: 'Rice (Paddy)' });
  const nums = p.locator('.sale-lines .sl:not(.sl-head) input.num');
  await nums.nth(0).fill('30'); await nums.nth(1).fill('1215'); await nums.nth(2).fill('4700');
  await p.waitForTimeout(400);
  await shot('31-m-sale');
  await p.goto(base + '#/party/1'); await p.waitForSelector('.khata-head'); await shot('32-m-khata');
});

console.log(errs.length ? 'Page errors: ' + JSON.stringify(errs, null, 1) : 'No page errors');
await b.close();
await server.close();
const failed = errs.length || (await import('node:fs')).readdirSync('test-results').some((f) => f.startsWith('fail-'));
process.exit(failed ? 1 : 0);
