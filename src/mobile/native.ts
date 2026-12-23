// كل شي بيحتاج أندرويد نفسه (معرّف الجهاز، الطباعة، المشاركة، فتح الروابط) بمكان واحد.
// بالمتصفح (التجارب الآلية) في بدائل بسيطة لكل وحدة.
import { App } from '@capacitor/app';
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Buffer } from 'buffer';
import { createHash } from './shims/crypto';

/** إضافة الطباعة (android/app/src/main/java/.../WaznPrintPlugin.java): بتطبع محتوى الشاشة بنظام طباعة أندرويد. */
const WaznPrint = registerPlugin<{ print(o: { name: string }): Promise<{ ok: boolean }> }>('WaznPrint');

/** تحديث التطبيق من جوّاتو (WaznUpdatePlugin.java): تنزيل وفحص الملف ثم شاشة التنصيب. */
const WaznUpdate = registerPlugin<{
  download(o: { url: string }): Promise<{ version: string; size: number }>;
  install(): Promise<{ needPermission: boolean }>;
  addListener(e: 'progress', fn: (p: { done: number; total: number }) => void): Promise<{ remove(): Promise<void> }>;
}>('WaznUpdate');

/** ربط Google Drive (WaznDrivePlugin.java): رمز دخول بصلاحية drive.file من خدمات غوغل. */
const WaznDrive = registerPlugin<{ authorize(o: { interactive: boolean; account?: string }): Promise<{ accessToken: string }> }>('WaznDrive');

const isNative = () => Capacitor.isNativePlatform();

export const native = {
  /** بصمة ثابتة للموبايل بنفس شكل بصمة الكمبيوتر (XXXX-XXXX-XXXX-XXXX). */
  async machineId(): Promise<string> {
    const { identifier } = await Device.getId();
    const hex = (createHash('sha256').update(`wazn-android|${identifier}`).digest('hex') as string).slice(0, 16).toUpperCase();
    return hex.match(/.{4}/g)!.join('-');
  },

  async print(name: string): Promise<boolean> {
    if (isNative()) return (await WaznPrint.print({ name })).ok;
    // المتصفح (سفاري خصوصاً على الآيفون): window.print بيرجع قبل ما تنرسم المعاينة، فلازم نضل محضّرين الصفحة
    // (حجم الورق، الإيصال أو A4، الأرقام مش مخفية) لحد ما تخلص الطباعة
    // الآيفون: من أيقونة الشاشة الرئيسية (تطبيق ويب مثبّت) سفاري ما بيفتح نافذة الطباعة أبداً وبدون أي رسالة.
    // إذا ما انفتحت (ما إجا beforeprint) منقول للزبون شو يعمل بدل ما يضل يكبس وما يصير شي.
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    // سفاري الآيفون بيطبع الصفحة بعرض الشاشة (390px) وبيكبّرها عالورقة: الفاتورة بتطلع محشورة وخطها كبير
    // ونصها مقصوص. منخلّي عرض الصفحة = عرض الورقة لحد ما تخلص الطباعة.
    const vp = ios ? document.querySelector<HTMLMetaElement>('meta[name="viewport"]') : null;
    const vpOld = vp?.content;
    const paperPx: Record<string, number> = { a4: 794, a5: 560, a6: 397, '80mm': 302, '58mm': 219, label: 302 };
    const pw = paperPx[document.body.dataset['paper'] ?? 'a4'] ?? 794;
    if (vp) {
      vp.content = `width=${pw}, initial-scale=${Math.min(1, window.innerWidth / pw).toFixed(3)}`;
      await new Promise((r) => setTimeout(r, 250));
    }
    const restoreVp = () => {
      if (vp && vpOld != null) vp.content = vpOld;
    };
    let opened = false;
    const onBefore = () => (opened = true);
    window.addEventListener('beforeprint', onBefore);
    await new Promise<void>((resolve, reject) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('afterprint', finish);
        window.removeEventListener('beforeprint', onBefore);
        restoreVp();
        resolve();
      };
      window.addEventListener('afterprint', finish);
      if (ios)
        setTimeout(() => {
          if (opened || done) return;
          done = true;
          window.removeEventListener('afterprint', finish);
          window.removeEventListener('beforeprint', onBefore);
          restoreVp();
          const standalone = (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
          reject(
            new Error(
              standalone
                ? 'الآيفون ما بيسمح بالطباعة من أيقونة الشاشة الرئيسية. افتح وزن من سفاري (waznsy.com/app) واطبع من هونيك، أو استعمل «مشاركة» وابعت الفاتورة.'
                : 'ما انفتحت نافذة الطباعة. جرّب كمان مرة، أو من قائمة سفاري (زر المشاركة ← طباعة).',
            ),
          );
        }, 2500);
      window.print();
      // بعض المتصفحات ما بتبعت afterprint: منرجّع الصفحة بعد شوي على كل حال
      setTimeout(finish, 20_000);
    });
    return true;
  },

  /** بيحفظ ملف ويفتح قائمة المشاركة (واتساب، درايف، الملفات...). بيرجع اسم الملف. */
  async shareFile(name: string, bytes: Uint8Array, mime: string): Promise<string | null> {
    if (isNative()) {
      const res = await Filesystem.writeFile({ path: name, data: Buffer.from(bytes).toString('base64'), directory: Directory.Cache });
      try {
        await Share.share({ title: name, files: [res.uri], dialogTitle: 'حفظ أو مشاركة الملف' });
      } catch (e) {
        // المستخدم سكّر قائمة المشاركة بدون ما يختار: مش خطأ
        if (!/cancel/i.test((e as Error).message)) throw e;
        return null;
      }
      return name;
    }
    // آيفون (نسخة الويب): قائمة المشاركة تبع النظام (حفظ بالملفات، واتساب، درايف...)
    const file = typeof File === 'function' ? new File([bytes as BlobPart], name, { type: mime || 'application/octet-stream' }) : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return name;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return null;
        /* المشاركة ما زبطت: منكمّل بالتنزيل العادي */
      }
    }
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return name;
  },

  /**
   * نسخة احتياطية بمجلد Documents/Wazn بالجوال (بتضل لو انحذف التطبيق، وبتنفتح من «استعادة نسخة»).
   * بنخلي آخر `keep` نسخ من هالشركة بس. بيرجّع مكان الملف.
   */
  async saveToDocuments(name: string, bytes: Uint8Array, keep: number, prefix: string): Promise<string> {
    if (!isNative()) return `Documents/Wazn/${name}`;
    try {
      const p = await Filesystem.checkPermissions();
      if (p.publicStorage !== 'granted') await Filesystem.requestPermissions();
    } catch {
      /* أندرويد 11+ ما بيحتاج إذن لملفات التطبيق نفسه */
    }
    await Filesystem.writeFile({ path: `Wazn/${name}`, data: Buffer.from(bytes).toString('base64'), directory: Directory.Documents, recursive: true });
    try {
      const { files } = await Filesystem.readdir({ path: 'Wazn', directory: Directory.Documents });
      const mine = files.map((f) => f.name).filter((n) => n.startsWith(prefix) && n.endsWith('.wazn')).sort();
      for (const old of mine.slice(0, Math.max(0, mine.length - keep))) await Filesystem.deleteFile({ path: `Wazn/${old}`, directory: Directory.Documents }).catch(() => undefined);
    } catch {
      /* التنظيف مش ضروري */
    }
    return `Documents/Wazn/${name}`;
  },

  /** اختيار ملف من الجهاز (نافذة أندرويد للملفات). null إذا تراجع المستخدم. */
  pickFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept });
      input.style.display = 'none';
      let settled = false;
      const finish = (v: { name: string; bytes: Uint8Array } | null) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(v);
      };
      input.addEventListener('change', async () => {
        const f = input.files?.[0];
        finish(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
      });
      input.addEventListener('cancel', () => finish(null));
      document.body.append(input);
      input.click();
    });
  },

  /**
   * قراءة باركود بالكاميرا بقارئ غوغل (ما بيحتاج إذن كاميرا، وأول مرة بينزّل حاله من خدمات غوغل).
   * null إذا سكّر المستخدم القارئ.
   */
  async scanBarcode(): Promise<string | null> {
    const camera = async () => (await import('./webscan')).scanWithCamera();
    // بالمتصفح (نسخة الويب على الآيفون): كاميرا المتصفح
    if (!isNative()) return camera();
    // قارئ غوغل (أسرع وأدق) إذا موجود. إذا مش موجود (خدمات غوغل محجوبة أو ناقصة، متل كتير جوالات بسوريا)
    // منفتح القارئ تبعنا بكاميرا الجوال مباشرة، ومنجرّب ننزّل قارئ غوغل بالخلفية للمرة الجاية.
    let google = false;
    try {
      google = (await BarcodeScanner.isSupported()).supported && (await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()).available;
      if (!google) BarcodeScanner.installGoogleBarcodeScannerModule().catch(() => undefined);
    } catch {
      google = false;
    }
    if (!google) return camera();
    try {
      const { barcodes } = await BarcodeScanner.scan();
      return barcodes[0]?.rawValue ?? null;
    } catch (e) {
      if (/cancel/i.test((e as Error).message)) return null;
      return camera();
    }
  },

  /** هل التطبيق بيقدر يحدّث حالو (أندرويد فقط، بالمتصفح لأ). */
  canSelfUpdate: () => isNative() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('WaznUpdate'),

  /** نسخة Google Play: التحديث من المتجر بس (سياسة غوغل بتمنع التطبيق يحدّث حالو). */
  /** Google Drive متاح (تطبيق أندرويد فيه إضافة الربط). */
  canDrive: () => isNative() && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('WaznDrive'),
  driveToken: (interactive: boolean, account?: string) => WaznDrive.authorize({ interactive, ...(account ? { account } : {}) }).then((r) => r.accessToken),
  isPlayStore: () => isNative() && Capacitor.getPlatform() === 'android' && !Capacitor.isPluginAvailable('WaznUpdate'),

  /** بينزّل ملف التحديث ويفحصه. الخطأ فيه `code`: space, corrupt, package, old, signature, network. */
  async downloadUpdate(url: string, onProgress: (done: number, total: number) => void): Promise<{ version: string; size: number }> {
    const sub = await WaznUpdate.addListener('progress', (p) => onProgress(p.done, p.total));
    try {
      return await WaznUpdate.download({ url });
    } finally {
      void sub.remove();
    }
  },

  /** بيفتح شاشة التنصيب. needPermission = انفتحت إعدادات «السماح بالتنصيب» بدالها. */
  installUpdate: () => WaznUpdate.install(),

  async openUrl(url: string): Promise<void> {
    if (!/^https:\/\//.test(url)) throw new Error('رابط غير صالح');
    window.open(url, '_blank', 'noopener');
  },

  onResume(fn: () => void): void {
    if (isNative()) void App.addListener('resume', fn);
    else document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && fn());
  },

  onPause(fn: () => void): void {
    if (isNative()) void App.addListener('pause', fn);
    else document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && fn());
  },
};
