import Link from 'next/link';
import { requireCustomer } from '@/lib/customer-access';
import CustomerSignOutButton from '@/components/store/customer-sign-out-button';

const links = [
  ['Profilim', '/hesabim/profil'], ['Siparişlerim', '/hesabim/siparisler'], ['Adreslerim', '/hesabim/adresler'],
  ['Favorilerim', '/hesabim/favoriler'], ['Teklif Taleplerim', '/hesabim/teklifler'], ['Hesap Ayarları', '/hesabim/ayarlar'],
];

export const metadata = { title: 'Hesabım', robots: { index: false, follow: false } };

export default async function CustomerAccountLayout({ children }: { children: React.ReactNode }) {
  await requireCustomer();
  return <div className="customer-account-shell"><aside className="customer-account-nav"><p className="eyebrow"><span />HESAP MENÜSÜ</p>{links.map(([label, href]) => <Link href={href} key={href}>{label}</Link>)}<CustomerSignOutButton /></aside>{children}</div>;
}
