export function proformaDemoModeEnabled() {
  return process.env.NODE_ENV === 'development';
}

export const PROFORMA_DEMO_MODE = proformaDemoModeEnabled();

function localHostname(value: string) {
  try {
    const hostname = new URL(value.includes('://') ? value : `http://${value}`).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
  } catch {
    return false;
  }
}

export function isLocalProformaDemoRequest(host: string | null, origin?: string | null, enabled = proformaDemoModeEnabled()) {
  if (!enabled || !host || !localHostname(host)) return false;
  if (!origin) return true;

  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === host.toLowerCase() && localHostname(parsedOrigin.host);
  } catch {
    return false;
  }
}
