import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import type { UserRole } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const adminRoles: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'EDITOR'];

export async function requireAdmin(allowedRoles: UserRole[] = adminRoles) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !allowedRoles.includes(session.user.role)) redirect('/admin-login');
  const account = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, isActive: true } });
  if (!account?.isActive || !allowedRoles.includes(account.role)) redirect('/admin-login?error=unauthorized');
  return session.user;
}