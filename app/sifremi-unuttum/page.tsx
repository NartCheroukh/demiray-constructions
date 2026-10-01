import Link from 'next/link';
import PasswordResetRequestForm from '@/components/store/password-reset-request-form';

export default function ForgotPasswordPage() {
  return <main className="customer-auth-page"><section className="customer-auth-panel"><p className="eyebrow"><span />HESAP GÜVENLİĞİ</p><h1>Şifremi Unuttum</h1><p className="customer-auth-intro">Kayıtlı e-posta adresinizi girin. Bağlantının gönderilmesi için EMAIL_DELIVERY_URL e-posta sağlayıcısı yapılandırılmalıdır.</p><PasswordResetRequestForm /><Link className="customer-auth-back" href="/giris">Giriş sayfasına dön</Link></section></main>;
}
