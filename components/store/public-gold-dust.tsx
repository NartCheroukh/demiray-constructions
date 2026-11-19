'use client';

import { usePathname } from 'next/navigation';
import GoldDust from '@/components/gold-dust';

export default function PublicGoldDust() {
  const pathname = usePathname();
  if (!pathname.startsWith('/urun/') && !pathname.startsWith('/proje-yonetimi/')) return null;
  return <GoldDust />;
}
