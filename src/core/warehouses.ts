// مستودعات خارج القطر والشحنات اللي بالطريق
import type { CompanyState, StockTransfer, Warehouse } from './types';

export const TRANSIT_WAREHOUSE = 'transit';

/** البلدان المقترحة لمستودع خارج القطر (فيك تكتب غيرها) */
export const ABROAD_COUNTRIES = ['تركيا', 'لبنان', 'العراق', 'الأردن', 'السعودية', 'الإمارات', 'مصر', 'الكويت', 'قطر', 'عُمان', 'البحرين', 'ليبيا', 'تونس', 'الجزائر', 'المغرب', 'السودان', 'اليمن', 'الصين', 'ألمانيا', 'هولندا', 'السويد', 'روسيا', 'إيران', 'أمريكا'];

export const warehouseLabel = (w: Warehouse | undefined): string => (w ? (w.country ? `${w.name} (${w.country})` : w.name) : '');

/** الشحنات اللي طلعت على «بضاعة بالطريق» ولسا ما وصلت */
export function pendingShipments(state: CompanyState): StockTransfer[] {
  const arrived = new Set(state.transfers.filter((t) => t.arrivalOf && !t.voided).map((t) => t.arrivalOf!));
  return state.transfers.filter((t) => t.to === TRANSIT_WAREHOUSE && t.dest && !t.voided && !arrived.has(t.id));
}
