// Netlify applies the limit before the request reaches Next.
export default async function limit(_request, context) {
  return context.next();
}

export const config = {
  path: ["/api/auth/callback/credentials", "/kayit", "/sifremi-unuttum", "/hesabim/ayarlar"],
  method: "POST",
  rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
