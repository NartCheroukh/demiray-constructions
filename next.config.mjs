/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_BUILD_DIR ?? '.next',
  experimental: {
    serverComponentsExternalPackages: ['pdfmake'],
    // Serve 3D assets as static files rather than bundling them with the server.
   outputFileTracingExcludes: {
  '*': ['./public/models/**/*'],
},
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
