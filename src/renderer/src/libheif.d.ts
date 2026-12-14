// أنواع مختصرة لـ libheif-js (فك صور HEIC تبع الآيفون)
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(target: { data: Uint8ClampedArray; width: number; height: number }, cb: (r: unknown) => void): void;
    free?(): void;
  }
  interface LibHeif {
    HeifDecoder: new () => { decode(data: Uint8Array): HeifImage[] };
  }
  const factory: (opts?: object) => Promise<LibHeif> | LibHeif;
  export default factory;
}
