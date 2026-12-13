import type { CapacitorConfig } from '@capacitor/cli';

// تطبيق وزن لأندرويد: نفس واجهة الكمبيوتر (www من vite.mobile.config.ts)، والبيانات كلها على الجوال.
const config: CapacitorConfig = {
  appId: 'com.waznsy.waznx',
  appName: 'وزن',
  webDir: 'www',
  android: {
    allowMixedContent: false,
    // لا: captureInput بيحط اتصال كيبورد وهمي بدل اتصال كروم، فالأحرف ما بتوصل للخانة إلا لما تخلص الكلمة
    // (وبتنكتب بالـ JS من ورا React). بدونه الكيبورد بيكتب حرف حرف متل سفاري بالآيفون.
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
  server: { androidScheme: 'https' },
};

export default config;
