// قراءة ملف PDF بالواجهة: pdf.js للنص والرسم، والقراءة كصورة للحروف الناقصة.
import type { OcrFn, OcrPageFn, PdfBox, PdfTable } from './table';

export type PdfProgress = { stage: 'read' | 'ocr' | 'scan'; done: number; total: number };
/** الملف محمي بكلمة سر (wrong = الكلمة غلط) */
export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? 'كلمة السر غلط' : 'الملف محمي بكلمة سر');
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function loadPdfjs(): Promise<any> {
  // المحرك بنفس الخيط (globalThis.pdfjsWorker): بلا ملف .mjs منفصل، لأن ويندوز أحياناً بيعطي .mjs نوع غلط من file:// فما بيتحمّل
  const [pdfjs, worker]: any[] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs')]);
  (globalThis as any).pdfjsWorker ??= worker;
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = 'main-thread';
  return pdfjs;
}

export async function readPdfFile(data: Uint8Array, onProgress?: (p: PdfProgress) => void, password?: string): Promise<PdfTable> {
  const [pdfjs, { readPdfTable }, { ocrPng, ocrWords, loadOcr }] = await Promise.all([loadPdfjs(), import('./table'), import('./ocr')]);
  let doc: any;
  try {
    // نسخة من البيانات: pdf.js بياخد الـbuffer لحاله
    doc = await pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, verbosity: 0, ...(password ? { password } : {}) }).promise;
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new PdfPasswordError(!!password);
    throw e;
  }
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
  // صفحة ممسوحة: صورة كاملة بدقة 300 ← كلمات بمواقعها
  const ocrPage: OcrPageFn = async (index) => {
    if (!(await loadOcr())) return [];
    const scale = 300 / 72;
    const { canvas, viewport } = await pageCanvas(index, scale);
    const ctx = canvas.getContext('2d')!;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    }
    const gray = document.createElement('canvas');
    gray.width = canvas.width;
    gray.height = canvas.height;
    gray.getContext('2d')!.putImageData(img, 0, 0);
    const blob = await new Promise<Blob | null>((r) => gray.toBlob(r, 'image/png'));
    if (!blob) return [];
    const words = await ocrWords(new Uint8Array(await blob.arrayBuffer()));
    await new Promise((r) => setTimeout(r, 0));
    return words.map((w) => {
      const [ax, ay] = viewport.convertToPdfPoint(w.left, w.top + w.height);
      const [bx, by] = viewport.convertToPdfPoint(w.left + w.width, w.top);
      return { s: w.text, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y: Math.min(ay, by), h: Math.abs(by - ay) };
    });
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
    return await readPdfTable(pdfjs, doc, { ocr, ocrPage, onProgress: (done, total) => onProgress?.({ stage: 'ocr', done, total }), onPageOcr: (done, total) => onProgress?.({ stage: 'scan', done, total }) });
  } finally {
    canvases.clear();
    void doc.destroy();
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
