declare module 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js' {
  const createCore: (opts?: object) => Promise<unknown>;
  export default createCore;
}
declare module 'pdfjs-dist/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}
