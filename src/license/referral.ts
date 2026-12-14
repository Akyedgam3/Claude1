// «جيب جارك»: كل رخصة إلها كود دعوة قصير (6 حروف) بيطلع من رقم الرخصة نفسو،
// فالبرنامج بيعرضه بدون ما يسأل حدا، ولوحة الإدارة بتعرف صاحبه بنفس الحساب.
import { sha256 } from '@noble/hashes/sha2.js';
import { CODE_ALPHABET } from './format';

/** صاحب الكود بياخد هالأيام ببلاش لما صاحبو يشترك (والدائم بياخد شهر «اتصال عن بعد»). */
export const REF_BONUS_DAYS = 30;
/** والزبون الجديد يلي كتب الكود بياخد هالأيام زيادة على اشتراكه. */
export const REF_FRIEND_DAYS = 14;
export const REF_LEN = 6;

export function refCodeOf(licenseId: string): string {
  const h = sha256(new TextEncoder().encode(`wazn-ref:${licenseId}`));
  let s = '';
  for (let i = 0; i < REF_LEN; i++) s += CODE_ALPHABET[h[i]! % CODE_ALPHABET.length];
  return s;
}

/** بيقبل الكود متل ما بينكتب (أحرف صغيرة، مسافات، أرقام هندية) وبيرجّع الكود النظيف أو '' إذا غلط. */
export function normalizeRefCode(text: unknown): string {
  const t = String(text ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
  return t.length === REF_LEN && [...t].every((c) => CODE_ALPHABET.includes(c)) ? t : '';
}
