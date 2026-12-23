import Link from 'next/link';
import { ArrowUpRight, DraftingCompass, Armchair, Calculator } from 'lucide-react';
import LocaleText from '@/components/store/locale-text';

export const metadata = { title: 'Proje Yönetimi', alternates: { canonical: '/proje-yonetimi' } };

const services = [
  ['mimari-tasarim', 'Mimari Tasarım', DraftingCompass],
  ['ic-mimari-tasarim', 'İç Mimari Tasarım', Armchair],
  ['maliyet-yonetimi', 'Maliyet Yönetimi', Calculator],
] as const;

export default function Services() {
  return (
    <section className="container-shell service-overview">
      <h1><LocaleText>Proje Yönetimi</LocaleText></h1>
      <div>{services.map(([slug, title, Icon]) => (
        <Link href={'/proje-yonetimi/' + slug} key={slug}>
          <Icon size={32} strokeWidth={1.4} aria-hidden="true" />
          <span><LocaleText>{title}</LocaleText><ArrowUpRight size={19} aria-hidden="true" /></span>
        </Link>
      ))}</div>
    </section>
  );
}
