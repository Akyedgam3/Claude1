import { BRAND } from '../brand';
declare const __GDRIVE_SECRET__: string | undefined;
// معرّف تطبيق Google (OAuth) للنسخ على Google Drive.
// بينعمل من Google Cloud Console بمشروع wazn-5d0f2: APIs & Services ← Credentials ← OAuth client ID ← Desktop app.
// «السر» تبع تطبيقات الكمبيوتر مش سري فعلياً (Google بتقول هيك)، والحماية من PKCE ومن صلاحية drive.file.
// السر مش بـ git: بينحط وقت البناء من keys/gdrive-client.json ({"clientSecret": "GOCSPX-..."}، عند صاحب المشروع).
// معرّف فاضي = الميزة مخفية بالبرنامج. للتجربة: WAZN_GDRIVE_CLIENT_ID و WAZN_GDRIVE_CLIENT_SECRET.
export const GDRIVE_DESKTOP = {
  clientId: BRAND.gdriveClientId,
  clientSecret: typeof __GDRIVE_SECRET__ === 'string' ? __GDRIVE_SECRET__ : '',
};
