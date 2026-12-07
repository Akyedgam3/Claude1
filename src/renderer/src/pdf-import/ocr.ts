// القراءة كصورة (tesseract بالعربي) جوّا الواجهة نفسها: الكمبيوتر والجوال، بدون نت.
// المحرك (wasm) واللغة (1.6MB) بينحمّلوا بس أول مرة بتستعمل «استيراد من PDF».

/* eslint-disable @typescript-eslint/no-explicit-any */
type Engine = { M: any; api: any };
let engine: Promise<Engine | null> | null = null;

function base64Bytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function loadOcr(): Promise<Engine | null> {
  engine ??= (async () => {
    try {
      const [{ default: createCore }, { default: araUrl }] = await Promise.all([
        import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
        import('@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz?inline'),
      ]);
      const M = await (createCore as (o?: object) => Promise<any>)({});
      M.FS.writeFile('ara.traineddata', await gunzip(base64Bytes(araUrl as string)));
      const api = new M.TessBaseAPI();
      if (api.Init(null, 'ara', 1) !== 0) return null;
      return { M, api };
    } catch (e) {
      console.warn('ocr unavailable', e);
      return null;
    }
  })();
  return engine;
}

/** نص صورة PNG (سطر واحد أو كذا سطر) */
export async function ocrPng(png: Uint8Array, multiline: boolean): Promise<string> {
  const e = await loadOcr();
  if (!e) return '';
  e.api.SetVariable('tessedit_pageseg_mode', multiline ? '6' : '7');
  e.M.FS.writeFile('/input', png);
  if (e.api.SetImageFile(1, 0) === 1) return '';
  e.api.Recognize(null);
  return String(e.api.GetUTF8Text() ?? '')
    .replace(/[‎‏]/g, '')
    .split(/\s+/)
    .join(' ')
    .trim();
}
/* eslint-enable @typescript-eslint/no-explicit-any */
