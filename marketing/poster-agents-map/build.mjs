// بوستر «مطلوب وكلاء» بخريطة المحافظات (حدود Natural Earth، ملكية عامة).
// node build.mjs && CHROME_PATH=/opt/pw-browsers/chromium node shot.mjs poster.html Wazn-Agents-Map.png 2
// المحافظات اللي فيها وكيل من لوحة الإدارة (/api/contacts) — عدّل COVERED لما ينضاف وكيل
import fs from 'node:fs';
const map = JSON.parse(fs.readFileSync(new URL('./map.json', import.meta.url)));
const AR = { 'Homs (Hims)': 'حمص', Tartus: 'طرطوس', 'Rif Dimashq': 'ريف دمشق', 'Hasaka (Al Haksa)': 'الحسكة', 'Ar Raqqah': 'الرقة', Aleppo: 'حلب', Idlib: 'إدلب', Lattakia: 'اللاذقية', "As Suwayda'": 'السويداء', 'Dar`a': 'درعا', 'Dayr Az Zawr': 'دير الزور', Quneitra: 'القنيطرة', Hamah: 'حماة', Damascus: 'دمشق', UNDOF: '' };
const COVERED = new Set(['Idlib', 'Hamah', 'Damascus', 'Rif Dimashq', 'Tartus']);
const TOP = new Set(['Homs (Hims)', 'Dar`a', 'Ar Raqqah']); // طلب صاحب المشروع
// إزاحة الأسماء للمحافظات الصغيرة
const OFF = { Lattakia: [6, -6], Tartus: [6, 4], Damascus: [14, -34], 'Rif Dimashq': [40, -20], Quneitra: [2, -4], 'Dar`a': [14, 2], "As Suwayda'": [60, 0], Idlib: [8, 0], Hamah: [10, 0], 'Homs (Hims)': [20, 0] };
// النص فوق النقطة بدل تحتها
const ABOVE = new Set(['Quneitra']);
let shapes = '', labels = '';
for (const [k, g] of Object.entries(map.g)) {
  const cov = COVERED.has(k) || k === 'UNDOF' && false;
  const need = !COVERED.has(k) && k !== 'UNDOF';
  const cls = k === 'UNDOF' ? 'gq' : cov ? 'gc' : TOP.has(k) ? 'gt' : 'gn';
  shapes += `<path class="${cls}" d="${g.d}"/>`;
  if (!AR[k]) continue;
  const [dx, dy] = OFF[k] ?? [0, 0];
  const [x, y] = [g.c[0] + dx, g.c[1] + dy];
  if (need) {
    const big = TOP.has(k);
    labels += `<g transform="translate(${x},${y})"><circle class="pin${big ? ' big' : ''}" r="${big ? 13 : 9}"/><circle class="pind" r="${big ? 5 : 3.5}"/><text class="nl${big ? ' big' : ''}" y="${ABOVE.has(k) ? -16 : big ? 40 : 30}">${AR[k]}</text></g>`;
  } else {
    labels += `<g transform="translate(${x},${y})"><circle class="ok" r="9"/><path class="okm" d="M-4 0l3 3 5-6"/><text class="cl" y="22">${AR[k]}</text></g>`;
  }
}
const need = Object.keys(map.g).filter((k) => AR[k] && !COVERED.has(k));
const order = [...need.filter((k) => TOP.has(k)), ...need.filter((k) => !TOP.has(k))];
const svg = `<svg class="map" viewBox="-30 -40 ${map.w + 60} ${map.h + 80}" width="${map.w + 60}" height="${map.h + 80}">${shapes}${labels}</svg>`;
const html = fs.readFileSync(new URL('./template.html', import.meta.url), 'utf8')
  .replace('{{MAP}}', svg)
  .replace('{{LIST}}', order.map((k) => `<li class="${TOP.has(k) ? 'top' : ''}">${AR[k]}</li>`).join(''));
fs.writeFileSync(new URL('./poster.html', import.meta.url), html);
console.log('needed:', order.map((k) => AR[k]).join('، '));
