// Local numbers use the Turkish trunk prefix; other countries require + or 00.
export function validPhone(value: string) {
  if (value.length > 24) return false;
  const number = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (/^\+?90/.test(number)) return /^\+?90[23458]\d{9}$/.test(number);
  if (number.startsWith('+')) return /^\+[1-9]\d{7,14}$/.test(number);
  return /^0?[23458]\d{9}$/.test(number);
}

export function validName(value: string) {
  return value.trim().length >= 2 && value.length <= 80 &&
    /^\p{L}[\p{L}\p{M} .’'\u2010\u2011-]*$/u.test(value) && (value.match(/\p{L}/gu)?.length ?? 0) >= 2;
}

export function directionsLink(address: string, mapUrl: string) {
  let destination = address.trim();
  try {
    const url = new URL(mapUrl);
    if (url.protocol === 'https:' && /^(?:www\.|maps\.)?google\.com(?:\.tr)?$/.test(url.hostname)) {
      const target = url.searchParams.get('destination') || url.searchParams.get('query') || url.searchParams.get('q');
      if (target && /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(target)) destination = target;
    }
    if (url.protocol === 'https:' && url.hostname === 'maps.app.goo.gl' && url.pathname.length > 1) return url.href;
  } catch { /* Use the published street address. */ }
  return destination ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination) : null;
}
