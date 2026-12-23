import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import AdminLoginForm from '@/components/admin/login-form';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const metadata = { title: 'Yönetici Girişi', robots: { index: false, follow: false } };

const adminRoles = new Set(['SUPER_ADMIN', 'ADMIN', 'EDITOR']);

export default async function AdminLoginPage(props: { searchParams: Promise<{ callbackUrl?: string; error?: string }> }) {
  const searchParams = await props.searchParams;
  const session = await getServerSession(authOptions);
  const account = session?.user ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, isActive: true } }) : null;
  if (account?.isActive && adminRoles.has(account.role)) redirect('/admin');
  if (account?.isActive && session?.user) redirect('/giris?error=unauthorized');

  const requestedUrl = searchParams.callbackUrl ?? '/admin';
  const callbackUrl = requestedUrl.startsWith('/admin') && !requestedUrl.startsWith('//') ? requestedUrl : '/admin';

  return <AdminLoginForm callbackUrl={callbackUrl} initialError={searchParams.error === 'unauthorized' ? 'Bu hesaba yönetim paneli erişimi verilmemiş.' : undefined} />;
}