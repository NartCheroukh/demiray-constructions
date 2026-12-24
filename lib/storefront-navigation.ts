export function customerDestination(requested: unknown) {
  const fallback = '/hesabim';
  if (typeof requested !== 'string' || !requested.startsWith('/') || requested.startsWith('//') ||
      requested.length > 2048 || /[\\\r\n\t]/.test(requested)) return fallback;
  try {
    const origin = 'https://demiraytedarik.com';
    const url = new URL(requested, origin);
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== origin || path.startsWith('//') || path.includes('\\') ||
        /^\/(?:admin|admin-login|api|dev|giris|kayit|sifre-sifirla|sifremi-unuttum)(?:\/|$)/i.test(path)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch { return fallback; }
}

export function catalogParams(raw: Record<string, unknown>) {
  const clean: Partial<Record<'q'|'marka'|'min'|'max'|'siralama'|'kategori'|'sayfa'|'stok', string>> = {};
  for (const key of ['q','marka','min','max','siralama','kategori','sayfa','stok'] as const) {
    const entry = raw[key];
    const value = Array.isArray(entry) ? entry[0] : entry;
    if (typeof value !== 'string' || !value.trim()) continue;
    if (key === 'min' || key === 'max') {
      if (!/^\d{1,12}(?:\.\d{1,4})?$/.test(value)) continue;
    }
    if (key === 'sayfa' && !/^[1-9]\d{0,7}$/.test(value)) continue;
    if (key === 'stok' && value !== '1') continue;
    if (key === 'siralama' && !['yeni','isim','onerilen'].includes(value)) continue;
    clean[key] = value.trim().slice(0, key === 'q' ? 120 : 256);
  }
  return clean;
}

export function structuredData(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
