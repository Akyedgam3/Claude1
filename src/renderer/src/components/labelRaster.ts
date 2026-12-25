import { toBitmap, TSPL_DOTS_PER_MM, type LabelBitmap } from '../../../core';
import { barcodePattern } from './print';

/** محتوى ملصق واحد (نفس اللي بينطبع عن طريق ويندوز). */
export interface LabelContent {
  name?: string;
  code: string;
  showCode: boolean;
  price?: string;
}

/**
 * رسم الملصق على canvas بدقة الطابعة (8 نقاط/مم) ← صورة أبيض وأسود لأوامر TSPL.
 * الخطوط من خط البرنامج، والباركود كل خط عدد صحيح من النقاط حتى ينقرا.
 */
export function drawLabel(c: LabelContent, wMm: number, hMm: number): LabelBitmap {
  const W = Math.round(wMm * TSPL_DOTS_PER_MM);
  const H = Math.round(hMm * TSPL_DOTS_PER_MM);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#000';
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const pad = Math.round(1.2 * TSPL_DOTS_PER_MM);
  const inner = W - 2 * pad;
  const font = (px: number, weight = 700) => (g.font = `${weight} ${px}px ${family}`);
  /** أكبر خط (لحد max) بيساع السطر */
  const fit = (text: string, max: number, weight = 700) => {
    let px = max;
    for (; px > 8; px--) if ((font(px, weight), g.measureText(text).width <= inner)) break;
    return px;
  };

  let top = pad;
  let bottom = H - pad;
  // السعر تحت
  if (c.price) {
    const px = fit(c.price, Math.round(H * 0.13), 800);
    font(px, 800);
    g.direction = 'rtl';
    g.fillText(c.price, W / 2, bottom - px);
    bottom -= px + 2;
  }
  if (c.showCode && c.code) {
    const px = fit(c.code, Math.round(H * 0.085), 600);
    font(px, 600);
    g.direction = 'ltr';
    g.fillText(c.code, W / 2, bottom - px);
    bottom -= px + 2;
  }
  // الاسم فوق: سطرين بالكتير
  if (c.name) {
    const max = Math.round(H * 0.1);
    font(max);
    g.direction = 'rtl';
    const lines = wrap(g, c.name, inner, 2);
    for (const line of lines) {
      const px = Math.min(max, fit(line, max));
      font(px);
      g.fillText(line, W / 2, top);
      top += px + 2;
    }
    top += 2;
  }
  // الباركود بالباقي (لحد 14 مم)
  const { pattern } = barcodePattern(c.code);
  const modules = [...pattern].reduce((s, d) => s + Number(d), 0);
  const unit = Math.max(1, Math.floor(inner / modules));
  const barW = modules * unit;
  const barH = Math.max(8, Math.min(bottom - top - 2, Math.round(14 * TSPL_DOTS_PER_MM)));
  let x = Math.round((W - barW) / 2);
  const y = top + Math.max(0, Math.round((bottom - top - barH) / 2));
  [...pattern].forEach((d, i) => {
    const w = Number(d) * unit;
    if (i % 2 === 0) g.fillRect(x, y, w, barH);
    x += w;
  });
  const img = g.getImageData(0, 0, W, H);
  return toBitmap(img.data, W, H);
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (g.measureText(`${last} ${w}`).width <= width || lines.length === maxLines)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}
