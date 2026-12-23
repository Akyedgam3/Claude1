// هوية البرنامج: نفس الكود بيطلع «وزن» أو «دكان» حسب WAZN_BRAND وقت البناء (الافتراضي wazn).
// كل شي بيختلف بين البرنامجين مكانو هون. النصوص المكتوبة بالشاشات بتتبدّل وقت البناء بـ brand/plugin.ts،
// فاكتب «وزن» بالشاشات عادي. الخطة: docs/dukan/PLAN.md
declare const __BRAND__: string | undefined;

export type BrandId = 'wazn' | 'dukan';

/** الميزات اللي فيها تتسكّر لبرنامج لحالو (سطر بـ lockedFeatures). */
export type LockableFeature = 'lan' | 'cloud' | 'siteLink' | 'management';

export interface Brand {
  id: BrandId;
  name: string;
  nameEn: string;
  /** سطر شاشة فتح الجوال (HTML) */
  introTag: string;
  /** مجلد الإعدادات بـ %APPDATA% ومجلد الشركات بـ Documents. لا تغيّرهن بعد أول نسخة منشورة. */
  dataDir: string;
  /** مجلد شركات قديم منكمّل فيه إذا هو الموجود لحالو */
  oldDataDir?: string;
  /** لاحقة ملف النسخة الاحتياطية (المحتوى نفسو بالبرنامجين، فكل واحد بيفتح نسخة التاني) */
  backupExt: string;
  /** قاعدة بيانات الجوال/الويب (IndexedDB) */
  vfsDb: string;
  site: string;
  apkFile: string;
  playId: string;
  panel: string;
  cloudService: string;
  feedUrls: string[];
  /** معرّف Google OAuth للنسخ على درايف؛ فاضي = الميزة مخفية (اسم التطبيق بيطلع للزبون بشاشة موافقة غوغل) */
  gdriveClientId: string;
  lockedFeatures: LockableFeature[];
  /** شي لسا مؤقت: السكربتات بترفض النشر لحد ما تفضى */
  pending: string[];
}

const WAZN: Brand = {
  id: 'wazn',
  name: 'وزن',
  nameEn: 'Wazn',
  introTag: 'حساباتك صارت <b>بوزنها</b>',
  dataDir: 'Mizan',
  oldDataDir: 'Miyar',
  backupExt: 'wazn',
  vfsDb: 'wazn-vfs',
  site: 'https://waznsy.com',
  apkFile: 'Wazn.apk',
  playId: 'com.waznsy.wazn',
  panel: 'https://wazn-panel.wazn.workers.dev',
  cloudService: 'https://wazn-cloud.wazn.workers.dev',
  feedUrls: [
    'https://raw.githubusercontent.com/Akyedgam3/mizan-updates/main/feed.txt',
    // نفس الملف على الموقع (GitHub Pages بالدومين): بيتحدّث خلال دقائق، ومفيد إذا raw.githubusercontent محجوب
    'https://waznsy.com/feed.txt',
    // نسخة احتياطية عبر jsDelivr إذا انحجب الرابط الأول
    'https://cdn.jsdelivr.net/gh/Akyedgam3/mizan-updates@main/feed.txt',
  ],
  gdriveClientId: '925225799887-5g26hf113bdnnfm7v3llgcduj83mfhpd.apps.googleusercontent.com',
  lockedFeatures: [],
  pending: [],
};

const DUKAN: Brand = {
  id: 'dukan',
  name: 'دكان',
  nameEn: 'Dukan',
  introTag: 'محلك كلو <b>بمكان واحد</b>',
  dataDir: 'Dukan',
  backupExt: 'dukan',
  vfsDb: 'dukan-vfs',
  // .invalid ما بينفتح أبداً: دومين مؤقت لحد ما ينشرى الحقيقي
  site: 'https://dukan.invalid',
  apkFile: 'Dukan.apk',
  playId: 'app.dukan.pos',
  panel: 'https://wazn-panel.wazn.workers.dev',
  cloudService: 'https://wazn-cloud.wazn.workers.dev',
  feedUrls: ['https://raw.githubusercontent.com/Akyedgam3/mizan-updates/main/feed.txt', 'https://cdn.jsdelivr.net/gh/Akyedgam3/mizan-updates@main/feed.txt'],
  gdriveClientId: '',
  lockedFeatures: [],
  pending: ['site', 'panel', 'cloudService', 'feedUrls', 'gdriveClientId', 'logo'],
};

/** بالبناء __BRAND__ نص ثابت، فالهوية التانية بتنشال من الملف الناتج كلياً. بالاختبارات واللوحة = وزن. */
export const BRAND: Brand = typeof __BRAND__ !== 'undefined' && __BRAND__ === 'dukan' ? DUKAN : WAZN;

/** تصميم دكان مختلف كلياً (src/renderer/src/dukan). ثابت وقت البناء، فبناء وزن ما بيوصلو ولا سطر منو. */
export const IS_DUKAN: boolean = typeof __BRAND__ !== 'undefined' && __BRAND__ === 'dukan';

/** للسكربتات والاختبارات بس (الواجهة بتستعمل BRAND). */
export const brandOf = (id: BrandId): Brand => (id === 'dukan' ? DUKAN : WAZN);

export const featureLocked = (f: LockableFeature): boolean => BRAND.lockedFeatures.includes(f);
