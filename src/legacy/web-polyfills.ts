/**
 * نسخة ويندوز 7/8 (Electron 22 = كروم 108 و Node 16): دوال أحدث من هيك بيستعملها الكود.
 * بتنضاف بس ببناء WAZN_LEGACY=1 (electron.vite.config.ts)، وكل وحدة بتنحط بس إذا ناقصة.
 */
type Cmp<T> = ((a: T, b: T) => number) | undefined;
const def = (o: object, name: string, value: unknown) => {
  if (!(name in o)) Object.defineProperty(o, name, { value, writable: true, configurable: true, enumerable: false });
};
const A = Array.prototype as unknown as Record<string, unknown>;
def(A, 'toSorted', function <T>(this: T[], cmp?: Cmp<T>) {
  return this.slice().sort(cmp);
});
def(A, 'toReversed', function <T>(this: T[]) {
  return this.slice().reverse();
});
def(A, 'toSpliced', function <T>(this: T[], start: number, del?: number, ...items: T[]) {
  const c = this.slice();
  if (del === undefined && arguments.length < 2) c.splice(start);
  else c.splice(start, del ?? 0, ...items);
  return c;
});
def(A, 'with', function <T>(this: T[], i: number, v: T) {
  const c = this.slice();
  c[i < 0 ? c.length + i : i] = v;
  return c;
});
def(A, 'findLast', function <T>(this: T[], f: (v: T, i: number, a: T[]) => unknown, t?: unknown) {
  for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i]!, i, this)) return this[i];
  return undefined;
});
def(A, 'findLastIndex', function <T>(this: T[], f: (v: T, i: number, a: T[]) => unknown, t?: unknown) {
  for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i]!, i, this)) return i;
  return -1;
});
def(A, 'at', function <T>(this: T[], i: number) {
  const n = Math.trunc(i) || 0;
  return this[n < 0 ? this.length + n : n];
});
for (const T of [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array]) {
  const P = T.prototype as unknown as Record<string, unknown>;
  def(P, 'toSorted', function (this: Uint8Array, cmp?: (a: number, b: number) => number) {
    return this.slice().sort(cmp);
  });
  def(P, 'toReversed', function (this: Uint8Array) {
    return this.slice().reverse();
  });
  def(P, 'findLast', A['findLast']);
  def(P, 'findLastIndex', A['findLastIndex']);
}
def(String.prototype, 'at', A['at']);
def(String.prototype, 'replaceAll', function (this: string, s: string | RegExp, r: string) {
  return typeof s === 'string' ? this.split(s).join(r) : this.replace(s, r);
});
def(Object, 'hasOwn', (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k));
def(Object, 'groupBy', <T>(items: Iterable<T>, f: (v: T, i: number) => PropertyKey) => {
  const out: Record<PropertyKey, T[]> = Object.create(null);
  let i = 0;
  for (const v of items) (out[f(v, i++)] ??= []).push(v);
  return out;
});
def(Map, 'groupBy', <T, K>(items: Iterable<T>, f: (v: T, i: number) => K) => {
  const out = new Map<K, T[]>();
  let i = 0;
  for (const v of items) {
    const k = f(v, i++);
    const l = out.get(k);
    if (l) l.push(v);
    else out.set(k, [v]);
  }
  return out;
});
def(Promise, 'withResolvers', () => {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
});
const S = Set.prototype as unknown as Record<string, unknown>;
def(S, 'union', function <T>(this: Set<T>, o: Iterable<T>) {
  return new Set([...this, ...o]);
});
def(S, 'intersection', function <T>(this: Set<T>, o: Set<T>) {
  return new Set([...this].filter((v) => o.has(v)));
});
def(S, 'difference', function <T>(this: Set<T>, o: Set<T>) {
  return new Set([...this].filter((v) => !o.has(v)));
});
def(S, 'isSubsetOf', function <T>(this: Set<T>, o: Set<T>) {
  return [...this].every((v) => o.has(v));
});
def(Array, 'fromAsync', async <T>(src: AsyncIterable<T> | Iterable<T>) => {
  const out: T[] = [];
  for await (const v of src as AsyncIterable<T>) out.push(v);
  return out;
});
if (typeof AbortSignal !== 'undefined') {
  def(AbortSignal, 'timeout', (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException('TimeoutError', 'TimeoutError')), ms);
    return c.signal;
  });
  def(AbortSignal, 'any', (signals: AbortSignal[]) => {
    const c = new AbortController();
    for (const s of signals) {
      if (s.aborted) {
        c.abort(s.reason);
        break;
      }
      s.addEventListener('abort', () => c.abort(s.reason), { once: true });
    }
    return c.signal;
  });
}
export {};
