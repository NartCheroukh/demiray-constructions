import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import ProformaDemoForm from '@/components/admin/proforma-demo-form';

export default async function NewDemoProformaPage() {
  await requireAdmin();
  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />AYRI DEMO ALANI</p><h1>Demo Proforma Oluştur</h1></div>
        <Link className="admin-action-button" href="/admin/proforma">Proforma listesine dön</Link>
      </header>
      <ProformaDemoForm />
    </div>
  );
}
