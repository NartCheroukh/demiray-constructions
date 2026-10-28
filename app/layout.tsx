import type { Metadata } from 'next';
import './globals.css';
import Header from '@/components/store/header';
import Footer from '@/components/store/footer';
import PublicGoldDust from '@/components/store/public-gold-dust';

// Katalog verisi admin panelinden değiştiği için hiçbir sayfa build zamanında dondurulmaz.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Demiraytedarik.com | Yapı Malzemeleri ve Profesyonel Çözümler',
  description: 'Demiraytedarik.com, yapı malzemeleri, kontrplak, inşaat malzemeleri ve kurumsal tedarik çözümleri sunar.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>
        <div className="min-h-screen text-[var(--foreground)]">
          <PublicGoldDust />
          <Header />
          <main>{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
