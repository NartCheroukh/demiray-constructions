import Link from 'next/link';
import PasswordResetForm from '@/components/store/password-reset-form';

export const metadata = { title: 'Yeni Şifre', robots: { index: false, follow: false } };

export default async function ResetPasswordPage(props: { searchParams: Promise<{ token?: string }> }) {
  const searchParams = await props.searchParams;
  return <div className="customer-auth-page"><section className="customer-auth-panel"><p className="eyebrow"><span />HESAP GÜVENLİĞİ</p><h1>Yeni Şifre</h1>{typeof searchParams.token === 'string' && searchParams.token ? <PasswordResetForm token={searchParams.token} /> : <p className="customer-form-error">Şifre yenileme bağlantısı geçersiz.</p>}<Link className="customer-auth-back" href="/giris">Giriş sayfasına dön</Link></section></div>;
}
