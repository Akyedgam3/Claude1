// لازم ينحمّل قبل أي كود من البرنامج: الكود المشترك مع الكمبيوتر بيستعمل Buffer و process.
import { Buffer } from 'buffer';

// مكتبة buffer ما بتعرف base64url (التراخيص والقائمة الموقّعة مكتوبة فيه): منضيفه فوقها
const fromBase64Url = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
const from = Buffer.from.bind(Buffer) as (...a: unknown[]) => Buffer;
Buffer.from = ((value: unknown, enc?: unknown, len?: unknown) =>
  typeof value === 'string' && enc === 'base64url' ? from(fromBase64Url(value), 'base64') : from(value, enc, len)) as typeof Buffer.from;
const toString = Buffer.prototype.toString;
Buffer.prototype.toString = function (this: Buffer, enc?: string, start?: number, end?: number) {
  if (enc === 'base64url') return toString.call(this, 'base64', start, end).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return toString.call(this, enc as BufferEncoding, start, end);
} as typeof Buffer.prototype.toString;
const isEncoding = Buffer.isEncoding.bind(Buffer);
Buffer.isEncoding = ((e: string) => e === 'base64url' || isEncoding(e)) as typeof Buffer.isEncoding;

// الموقع لازم يفتح بـ https: بـ http المتصفح بيعتبرو «غير آمن» وبيشيل crypto.randomUUID و crypto.subtle
if (typeof location !== 'undefined' && location.protocol === 'http:' && /(^|\.)waznsy\.com$/i.test(location.hostname)) location.replace('https:' + location.href.slice(5));
// متصفحات قديمة (سفاري قبل 15.4) أو صفحة مش آمنة: randomUUID من getRandomValues
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function' && typeof crypto.getRandomValues === 'function') {
  (crypto as { randomUUID: () => string }).randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6]! & 0x0f) | 0x40;
    b[8] = (b[8]! & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}

const g = globalThis as unknown as Record<string, unknown>;
g['Buffer'] ??= Buffer;
g['process'] ??= {
  pid: 1,
  platform: 'android',
  env: {},
  versions: {},
  cwd: () => '/',
  // مافي برامج تانية على الموبايل تفتح نفس الشركة
  kill: () => true,
};
