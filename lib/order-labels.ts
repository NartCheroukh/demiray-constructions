import type { OrderStatus } from '@prisma/client';

export const statusLabels: Record<OrderStatus, string> = {
  BEKLIYOR: 'Bekliyor',
  ODEME_BEKLENIYOR: 'Ödeme Bekleniyor',
  ODENDI: 'Ödendi',
  HAZIRLANIYOR: 'Hazırlanıyor',
  KARGOYA_VERILDI: 'Kargoya Verildi',
  TESLIM_EDILDI: 'Teslim Edildi',
  IPTAL: 'İptal',
  IADE: 'İade',
};

export function snapshot(raw: string | null): Record<string, string> {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw || '{}')).filter(([, value]) => typeof value === 'string')) as Record<string, string>;
  } catch { return {}; }
}
