import { BRAND } from '../brand';

// عناوين "قائمة حالة التراخيص" الموقّعة. البرنامج يجرّبها بالترتيب حتى ينجح أحدها.
// ضع هنا رابط ملف feed.txt بعد رفعه (GitHub Pages، Cloudflare Pages، أو موقعك الخاص).
// يمكن وضع أكثر من رابط احتياطاً لحجب أحدها.
// إن تُركت فارغة يعمل البرنامج بالمفتاح فقط دون إمكانية الإيقاف عن بعد.
/** التفعيل بكود قصير: البرنامج بيبعت الكود وبصمته، ولوحة الإدارة على النت بترجّع المفتاح الطويل الموقّع. */
export const LICENSE_REDEEM_URLS: string[] = [`${BRAND.panel}/api/redeem`];

/** الروابط نفسها بـ src/brand.ts (لكل برنامج قائمتو). */
export const LICENSE_FEED_URLS: string[] = BRAND.feedUrls;

/** كل كم ساعة يعيد البرنامج التحقق أثناء التشغيل. */
export const FEED_CHECK_HOURS = 1;

/** لوحة الإدارة على النت (لـ«ربط الموقع (API)»: المفاتيح ورفع المواد وسحب الطلبات). */
export const PANEL_URL = BRAND.panel;
