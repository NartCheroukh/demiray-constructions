/** @type {import('next').NextConfig} */
const nextConfig = {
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
