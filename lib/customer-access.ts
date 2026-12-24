import { cache } from 'react';
import { retryDatabaseRead } from '@/lib/database-connection';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const requireCustomer = cache(async function requireCustomer() {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'CUSTOMER') redirect(`/giris?callbackUrl=${encodeURIComponent('/hesabim')}`);
  const account = await retryDatabaseRead(() => prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, isActive: true } }));
  if (!account?.isActive || account.role !== 'CUSTOMER') redirect('/giris?error=unauthorized');
  return session.user;
});
