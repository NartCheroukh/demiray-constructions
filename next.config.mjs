/** @type {import('next').NextConfig} */
const nextConfig = {
  // Bind the public origin only to Netlify production builds.
  ...(process.env.CONTEXT === 'production' ? {
    env: { NEXTAUTH_URL: 'https://demiraytedarik.com', DEMIRAY_AUTH_ORIGIN: 'https://demiraytedarik.com' },
  } : {}),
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
