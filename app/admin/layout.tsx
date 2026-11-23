import Link from 'next/link';
import { Boxes, FileText, FileSpreadsheet, Image, LayoutDashboard, Package, ShoppingBag, Users, Tags, ScrollText, ListOrdered, PanelsTopLeft, MessageSquare, Star, Settings, Languages, ReceiptText } from 'lucide-react';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import SignOutButton from '@/components/admin/sign-out-button';

const navItems = [
  { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
  { label: 'Ürünler', href: '/admin/urunler', icon: Package },
  { label: 'Ürün ve Fiyat Yönetimi', href: '/admin/urun-fiyat-yonetimi', icon: Tags },
  { label: 'Excel Yönetim Sayfası', href: '/admin/excel-yonetimi', icon: FileSpreadsheet },
  { label: 'Medya', href: '/admin/medya', icon: Image },
  { label: 'Site Ayarları', href: '/admin/ayarlar', icon: Settings },
  { label: 'Site Çevirileri', href: '/admin/ceviriler', icon: Languages },
  { label: 'Kategoriler', href: '/admin/kategoriler', icon: Boxes },
  { label: 'Proje Yönetimi', href: '/admin/proje-yonetimi', icon: PanelsTopLeft },
  { label: 'Proje Talepleri', href: '/admin/proje-talepleri', icon: MessageSquare },
  { label: 'Yorumlar ve Değerlendirmeler', href: '/admin/yorumlar', icon: Star },
  { label: 'Ürün Sıralaması', href: '/admin/siralama', icon: ListOrdered },
  { label: 'Siparişler', href: '/admin/siparisler', icon: ShoppingBag },
  { label: 'Proforma Invoice', href: '/admin/proforma', icon: ReceiptText },
  { label: 'Teklifler', href: '/admin/teklifler', icon: FileText },
  { label: 'Müşteriler', href: '/admin/musteriler', icon: Users },
  { label: 'Audit Log', href: '/admin/audit-log', icon: ScrollText },
];

const adminRoles = new Set(['SUPER_ADMIN', 'ADMIN', 'EDITOR']);

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !adminRoles.has(session.user.role)) redirect('/admin-login');

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/admin" className="admin-sidebar-brand">
          <span className="brand-mark"><span>D</span></span>
          <span><strong>DEMİRAY</strong><small>TEDARİK.COM · ADMIN</small></span>
        </Link>
        <nav className="admin-sidebar-nav" aria-label="Yönetim menüsü">
          <span className="admin-nav-label">YÖNETİM</span>
            {navItems.map(({ label, href, icon: Icon }) => (
              <Link key={label} href={href} className="admin-nav-link">
                <Icon size={18} />
                {label}
              </Link>
            ))}
        </nav>
        <div className="admin-sidebar-footer"><span>{session.user.name ?? session.user.email}</span><SignOutButton /></div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
