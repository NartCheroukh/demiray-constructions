/** @type {import('next').NextConfig} */
const nextConfig = {
  // Bind the public origin only to Netlify production builds.
  ...(process.env.CONTEXT === 'production' ? {
    env: { NEXTAUTH_URL: 'https://demiraytedarik.com', DEMIRAY_AUTH_ORIGIN: 'https://demiraytedarik.com' },
  } : {}),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
        ],
      },
      ...['/hesabim/:path*','/sepet','/giris','/kayit','/sifre-sifirla','/sifremi-unuttum','/admin/:path*','/admin-login'].map(source => ({
        source,
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      })),
    ];
  },
  distDir: process.env.NEXT_BUILD_DIR ?? '.next',
  turbopack: {
    root: process.cwd(),
  },
  serverExternalPackages: ['pdfmake'],
  outputFileTracingExcludes: {
    '*': ['./public/models/**/*'],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
