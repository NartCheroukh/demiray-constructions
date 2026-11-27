import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import ProformaOfflineDemo from '@/components/admin/proforma-offline-demo';
import { isLocalProformaDemoRequest } from '@/lib/proforma-demo-access';

export const dynamic = 'force-dynamic';

export default async function ProformaOfflineDemoPage() {
  if (!isLocalProformaDemoRequest((await headers()).get('host'))) notFound();

  return (
    <main className="proforma-offline-shell">
      <header className="proforma-offline-heading">
        <p className="eyebrow"><span />YEREL GELİŞTİRME ÖNİZLEMESİ</p>
        <h1>Proforma Invoice · Offline Demo</h1>
        <p>Bu demo yalnızca yerel geliştirme sunucusunda çalışır. Veriler geçicidir; sayfa yenilenince silinir ve veritabanına kaydedilmez.</p>
      </header>
      <ProformaOfflineDemo />
    </main>
  );
}
