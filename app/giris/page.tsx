import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import CustomerLoginForm from '@/components/store/customer-login-form';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const metadata = { title: 'Giriş Yap', robots: { index: false, follow: false } };

export default async function CustomerLoginPage(
  props: { searchParams: Promise<{ callbackUrl?: string; error?: string; registered?: string }> }
) {
  const searchParams = await props.searchParams;
  const session = await getServerSession(authOptions);
  const account = session?.user ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, isActive: true } }) : null;
  if (account?.isActive && account.role === 'CUSTOMER') redirect('/hesabim');
  if (account?.isActive && ['SUPER_ADMIN', 'ADMIN', 'EDITOR'].includes(account.role)) redirect('/admin');
  const requested = searchParams.callbackUrl ?? '/hesabim';
  const callbackUrl = requested.startsWith('/') && !requested.startsWith('//') && !requested.startsWith('/admin') ? requested : '/hesabim';

  return (
    <main className="customer-auth-page">
      <section className="customer-auth-panel">
        <p className="eyebrow"><span />DEMİRAY HESAP</p><h1>Giriş Yap</h1>
        {searchParams.registered && <p className="customer-form-success">Hesabınız oluşturuldu. Giriş yapabilirsiniz.</p>}
        {searchParams.error === 'unauthorized' && <p className="customer-form-error">Bu hesap yönetim paneline erişemez.</p>}
        <CustomerLoginForm callbackUrl={callbackUrl} />
        <p className="customer-auth-switch">Hesabınız yok mu? <Link href="/kayit">Kayıt Ol</Link></p>

      </section>
    </main>
  );
}
