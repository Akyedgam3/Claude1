/**
 * العملية الرئيسية بنسخة ويندوز 7/8 (Electron 22 = Node 16): fetch و crypto و structuredClone و CompressionStream
 * ما إلهن وجود global، فمنحطهن قبل أي كود تاني. بيتضاف بس ببناء WAZN_LEGACY=1.
 */
import nodeCrypto from 'node:crypto';
import v8 from 'node:v8';
import zlib from 'node:zlib';
import { Blob as NBlob } from 'node:buffer';
import * as web from 'node:stream/web';
import { fetch as uFetch, Headers as UHeaders, Request as URequest, Response as UResponse, FormData as UFormData, File as UFile } from 'undici';
import './web-polyfills';

const g = globalThis as unknown as Record<string, unknown>;
const put = (name: string, value: unknown) => {
  if (g[name] === undefined) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
};
put('crypto', nodeCrypto.webcrypto);
put('structuredClone', (v: unknown) => v8.deserialize(v8.serialize(v)));
put('fetch', uFetch);
put('Headers', UHeaders);
put('Request', URequest);
put('Response', UResponse);
put('FormData', UFormData);
put('File', UFile);
put('Blob', NBlob);

// CompressionStream من zlib (Node 16 عندو ReadableStream/TransformStream بـ stream/web)
put('ReadableStream', web.ReadableStream);
put('WritableStream', web.WritableStream);
put('TransformStream', web.TransformStream);
const zstream = (make: () => zlib.Gzip | zlib.Gunzip | zlib.Deflate | zlib.Inflate | zlib.DeflateRaw | zlib.InflateRaw) =>
  class {
    readable: InstanceType<typeof web.ReadableStream>;
    writable: InstanceType<typeof web.WritableStream>;
    constructor() {
      const z = make();
      this.readable = new web.ReadableStream({
        start(c) {
          z.on('data', (d: Buffer) => c.enqueue(new Uint8Array(d)));
          z.on('end', () => c.close());
          z.on('error', (e) => c.error(e));
        },
      });
      this.writable = new web.WritableStream({
        write: (chunk: Uint8Array) => new Promise<void>((res, rej) => z.write(Buffer.from(chunk), (e) => (e ? rej(e) : res()))),
        close: () => new Promise<void>((res) => z.end(res)),
        abort: (e) => void z.destroy(e as Error),
      });
    }
  };
const pick = (f: string, gz: () => zlib.Gzip, df: () => zlib.Deflate, raw: () => zlib.DeflateRaw) => (f === 'gzip' ? gz : f === 'deflate' ? df : raw);
put('CompressionStream', function (this: unknown, f: string) {
  return new (zstream(pick(f, zlib.createGzip, zlib.createDeflate, zlib.createDeflateRaw)))();
});
put('DecompressionStream', function (this: unknown, f: string) {
  return new (zstream(pick(f, zlib.createGunzip as never, zlib.createInflate as never, zlib.createInflateRaw as never)))();
});
export {};
