// Draws the wheat-ear icon and writes the Windows icon and Android launcher icons.
// Run after `npx cap add android` if the android folder is regenerated.
import sharp from 'sharp';
import fs from 'node:fs';
const ear = (stroke) => `<g fill="${stroke}" stroke="${stroke}" stroke-linecap="round">
  <path d="M16 28.5V9" stroke-width="1.8" fill="none"/>
  ${[0, 1, 2, 3].map((i) => `<path d="M16 ${23 - i * 4.5}c-4-.5-6-3-6.5-6.5 3.5.5 6 2.5 6.5 6.5z" stroke="none"/><path d="M16 ${23 - i * 4.5}c4-.5 6-3 6.5-6.5-3.5.5-6 2.5-6.5 6.5z" stroke="none"/>`).join('')}
  <path d="M16 9V3" stroke-width="1.8" fill="none"/></g>`;
const full = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#2E6A4E"/><g transform="translate(4.8 4.8) scale(.7)">${ear('#F6F7F3')}</g></svg>`);
const round = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#2E6A4E"/><g transform="translate(5.6 5.6) scale(.65)">${ear('#F6F7F3')}</g></svg>`);
// adaptive foreground: art inside the 66% safe zone of a 108dp canvas
const fg = (size) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 108 108"><g transform="translate(30 28) scale(1.5)">${ear('#F6F7F3')}</g></svg>`);
const out = async (svg, file) => { await sharp(svg).png().toFile(file); };
fs.mkdirSync('build', { recursive: true });
await out(full(512), 'build/icon.png');
const res = 'android/app/src/main/res';
if (fs.existsSync(res)) {
  const d = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [k, m] of Object.entries(d)) {
    await out(full(48 * m), `${res}/mipmap-${k}/ic_launcher.png`);
    await out(round(48 * m), `${res}/mipmap-${k}/ic_launcher_round.png`);
    await out(fg(108 * m), `${res}/mipmap-${k}/ic_launcher_foreground.png`);
  }
  fs.writeFileSync(`${res}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2E6A4E</color>\n</resources>\n');
  // Allow http:// to the shop computer on the local Wi-Fi
  const mf = 'android/app/src/main/AndroidManifest.xml';
  let m = fs.readFileSync(mf, 'utf8');
  if (!m.includes('usesCleartextTraffic')) m = m.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
  fs.writeFileSync(mf, m);
}
console.log('icons written');
