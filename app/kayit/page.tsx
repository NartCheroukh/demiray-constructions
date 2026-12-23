import Link from 'next/link';
import CustomerRegistrationForm from '@/components/store/customer-registration-form';

export const metadata = { title: 'Yeni Hesap', robots: { index: false, follow: false } };

export default function CustomerRegistrationPage() {
  return (
    <main className="customer-auth-page">
      <section className="customer-auth-panel customer-auth-panel-wide">
        <p className="eyebrow"><span />DEMİRAY HESAP</p><h1>Yeni Hesap</h1>
        <p className="customer-auth-intro">Siparişlerinizi, adreslerinizi ve teklif taleplerinizi tek yerden yönetin.</p>
        <CustomerRegistrationForm />
        <p className="customer-auth-switch">Zaten hesabınız var mı? <Link href="/giris">Giriş Yap</Link></p>
      </section>
    </main>
  );
}
