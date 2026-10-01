import { NextResponse, type NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

const adminRoles = new Set(['SUPER_ADMIN', 'ADMIN', 'EDITOR']);

export async function middleware(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  if (!token) {
    const loginUrl = new URL('/admin-login', request.url);
    loginUrl.searchParams.set('callbackUrl', `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (!adminRoles.has(String(token.role))) {
    return NextResponse.redirect(new URL('/admin-login?error=unauthorized', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};