// Netlify applies the limit before the request reaches Next.
export default async function limit(_request, context) {
  return context.next();
}

export const config = {
  path: ["/hesabim/profil", "/hesabim/adresler", "/sepet", "/urun/*", "/api/project-inquiries", "/api/project-reviews"],
  method: "POST",
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
