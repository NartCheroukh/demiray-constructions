'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingCart } from 'lucide-react';
import { addToCart } from '@/app/sepet/actions';
import { useSiteLocale } from '@/components/store/site-locale-provider';

export default function ProductCardAddButton({ productId }: { productId: string }) {
  const { translate } = useSiteLocale();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();

  function handleAdd() {
    setMessage('');
    startTransition(async () => {
      const result = await addToCart(productId, 1);
      setMessage(result.error ?? 'Ürün sepete eklendi.');
      if (!result.error) window.dispatchEvent(new CustomEvent('demiray:cart-added', {
        detail: { text: translate('Ürün sepete eklendi.'), link: translate('Sepete Git') },
      }));
      if (!result.error) router.refresh();
    });
  }

  const succeeded = message === 'Ürün sepete eklendi.';

  return (
    <div className="product-card-action-wrap">
      <button className="product-card-action" type="button" onClick={handleAdd} disabled={pending}>
        <ShoppingCart size={15} strokeWidth={1.6} />
        {pending ? translate('Ekleniyor...') : translate('Sepete Ekle')}
      </button>
      {message && (
        <p className={succeeded ? 'product-card-cart-message is-success' : 'product-card-cart-message'} role="status">
          {translate(message)}
          {succeeded && <> <Link href="/sepet">{translate('Sepete Git')}</Link></>}
        </p>
      )}
    </div>
  );
}
