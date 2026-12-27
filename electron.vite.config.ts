import react from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { legacyCssPlugin } from './scripts/legacy-css.mjs';

// سر تطبيق Google Drive (مش بـ git، بمجلد keys المستثنى)
const gdriveSecret = (() => {
  const f = resolve(__dirname, 'keys/gdrive-client.json');
  try {
    return existsSync(f) ? String(JSON.parse(readFileSync(f, 'utf8')).clientSecret ?? '') : '';
  } catch {
    return '';
  }
})();

// نسخة ويندوز 7/8: Electron 22 (Node 16، كروم 108، ما بيقبل ESM بالعملية الرئيسية)
const legacy = process.env['WAZN_LEGACY'] === '1';
/** بيحط ملف البدائل أول شي بنقطة البداية (نسخة ويندوز 7/8 بس). */
const prepend = (entry: string, file: string) => ({
  name: 'wazn-legacy-polyfills',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    return id.replace(/\\/g, '/').endsWith(entry) ? `import ${JSON.stringify(resolve(__dirname, file).replace(/\\/g, '/'))};\n${code}` : null;
  },
});

export default defineConfig(({ command }) => {
  const production = command === 'build';
  const testBuild = process.env['MIZAN_TEST_BUILD'] === '1';
  return {
    main: {
      plugins: [externalizeDepsPlugin(), ...(legacy ? [prepend('src/main/index.ts', 'src/legacy/node-polyfills.ts')] : [])],
      // نسخة الاختبارات الآلية بتثق بمفتاح التطوير وما بتتصل بالنت؛ نسخة البيع ما فيها هالشي أبداً
      define: { __MIZAN_TEST_BUILD__: JSON.stringify(process.env['MIZAN_TEST_BUILD'] === '1'), __GDRIVE_SECRET__: JSON.stringify(gdriveSecret) },
      build: {
        minify: production,
        sourcemap: false,
        ...(legacy ? { target: 'node16' } : {}),
        rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') }, ...(legacy ? { output: { format: 'cjs' as const, entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs' } } : {}) },
      },
    },
    preload: {
      plugins: [externalizeDepsPlugin()],
      build: {
        minify: production,
        ...(legacy ? { target: 'node16' } : {}),
        rollupOptions: {
          input: { index: resolve(__dirname, 'src/preload/index.ts') },
          // النافذة تعمل في وضع sandbox، فيجب أن يكون الـ preload بصيغة CommonJS
          output: { format: 'cjs', entryFileNames: '[name].cjs' },
        },
      },
    },
    renderer: {
      root: resolve(__dirname, 'src/renderer'),
      // لغة القراءة كصورة (استيراد من PDF)
      assetsInclude: ['**/*.traineddata.gz'],
      build: { minify: production, sourcemap: false, ...(legacy ? { target: 'chrome108' } : {}), rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html') } } },
      define: { __MIZAN_TEST_BUILD__: JSON.stringify(testBuild) },
      plugins: [
        ...(legacy ? [prepend('src/renderer/src/main.tsx', 'src/legacy/web-polyfills.ts'), legacyCssPlugin()] : []),
        react(),
        // نسخة الاختبارات بس: السماح بمحاكي Firestore المحلي
        ...(testBuild ? [{ name: 'test-csp', transformIndexHtml: (html: string) => html.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*") }] : []),
      ],
    },
  };
});
