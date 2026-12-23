import Link from 'next/link';
import LocaleText from '@/components/store/locale-text';

export default function NotFound() {
  return <section className="container-shell service-overview">
    <p className="eyebrow">DEMİRAY TEDARİK · 404</p>
    <h1><LocaleText>Sayfa bulunamadı</LocaleText></h1>
    <Link className="button-gold" href="/urunler"><LocaleText>Ürünleri İncele</LocaleText></Link>
  </section>;
}
