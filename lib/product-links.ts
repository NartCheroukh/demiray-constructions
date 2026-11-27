export function getProductHref(slug: string): string {
  return `/urun/${encodeURIComponent(slug)}`;
}
