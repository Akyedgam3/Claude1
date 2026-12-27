export function flattenColorMix(value: string): string;
export function legacyCss(css: string): string;
export function legacyCssPlugin(): { name: string; generateBundle(o: unknown, bundle: Record<string, { type: string; fileName: string; source?: string | Uint8Array }>): void };
