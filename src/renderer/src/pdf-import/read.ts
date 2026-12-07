// قراءة ملف PDF بالواجهة: pdf.js للنص والرسم، والقراءة كصورة للحروف الناقصة.
import type { OcrFn, PdfBox, PdfTable } from './table';

export type PdfProgress = { stage: 'read' | 'ocr'; done: number; total: number };

/* eslint-disable @typescript-eslint/no-explicit-any */
async function loadPdfjs(): Promise<any> {
  // المحرك بنفس الخيط (globalThis.pdfjsWorker): بلا ملف .mjs منفصل، لأن ويندوز أحياناً بيعطي .mjs نوع غلط من file:// فما بيتحمّل
  const [pdfjs, worker]: any[] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs')]);
  (globalThis as any).pdfjsWorker ??= worker;
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = 'main-thread';
  return pdfjs;
}

export async function readPdfFile(data: Uint8Array, onProgress?: (p: PdfProgress) => void): Promise<PdfTable> {
  const [pdfjs, { readPdfTable }, { ocrPng, loadOcr }] = await Promise.all([loadPdfjs(), import('./table'), import('./ocr')]);
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  onProgress?.({ stage: 'read', done: 0, total: doc.numPages });
  // صورة الصفحة بكل دقة بتنرسم مرة وحدة
  const canvases = new Map<string, { canvas: HTMLCanvasElement; viewport: any }>();
  const pageCanvas = async (index: number, scale: number) => {
    const key = `${index}:${scale}`;
    let c = canvases.get(key);
    if (!c) {
      const page = await doc.getPage(index + 1);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      c = { canvas, viewport };
      canvases.set(key, c);
    }
    return c;
  };
  const crop = async (index: number, box: PdfBox, scale: number): Promise<Uint8Array> => {
    const { canvas, viewport } = await pageCanvas(index, scale);
    const [ax, ay] = viewport.convertToViewportPoint(box.x0, box.y1);
    const [bx, by] = viewport.convertToViewportPoint(box.x1, box.y0);
    const pad = 2 * scale; // من غير خطوط الجدول
    const x = Math.max(0, Math.min(ax, bx) + pad);
    const y = Math.max(0, Math.min(ay, by) + pad);
    const w = Math.max(1, Math.abs(bx - ax) - 2 * pad);
    const h = Math.max(1, Math.abs(by - ay) - 2 * pad);
    const out = document.createElement('canvas');
    const margin = 30;
    out.width = Math.ceil(w + 2 * margin);
    out.height = Math.ceil(h + 2 * margin);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, x, y, w, h, margin, margin, w, h);
    // رمادي، والخلفيات الملوّنة بتصير بيضا (القراءة بتضيع على الألوان)
    const img = ctx.getImageData(0, 0, out.width, out.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!;
      const g = v > 170 ? 255 : v;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
    return new Uint8Array(blob ? await blob.arrayBuffer() : new ArrayBuffer(0));
  };
  let ocrOk: boolean | null = null;
  const ocr: OcrFn = async (index, box, { multiline, scales }) => {
    if (ocrOk === null) ocrOk = !!(await loadOcr());
    if (!ocrOk) return [];
    const out: string[] = [];
    for (const s of scales) {
      out.push(await ocrPng(await crop(index, box, s), multiline));
      // نعطي الواجهة نفَس (المحرك بيشتغل عالخيط نفسه)
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  };
  try {
    return await readPdfTable(pdfjs, doc, { ocr, onProgress: (done, total) => onProgress?.({ stage: 'ocr', done, total }) });
  } finally {
    canvases.clear();
    void doc.destroy();
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
