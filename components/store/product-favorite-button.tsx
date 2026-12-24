'use client';

import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { setCustomerFavorite } from '@/app/hesabim/actions';
import { useSiteLocale } from '@/components/store/site-locale-provider';

const storageKey = 'demiray-guest-favorites-v1';

function readGuestFavorites() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export default function ProductFavoriteButton({ productId, isCustomer, initialFavorite }: { productId: string; isCustomer: boolean; initialFavorite: boolean }) {
  const { translate } = useSiteLocale();
  const [isFavorite, setIsFavorite] = useState(initialFavorite);
  const [notice, setNotice] = useState('');
  const [mounted, setMounted] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!isCustomer) setIsFavorite(readGuestFavorites().includes(productId));
    setMounted(true);
  }, [isCustomer, productId]);

  async function toggleFavorite() {
    const nextFavorite = !isFavorite;
    setNotice('');
    setPending(true);
    setIsFavorite(nextFavorite);
    try {
      if (isCustomer) {
        const result = await setCustomerFavorite(productId, nextFavorite);
        if (!result.success) throw new Error('Favorite failed');
      } else {
        const favorites = readGuestFavorites().filter((id) => id !== productId);
        if (nextFavorite && favorites.length >= 200) {
          setNotice('Daha fazla ürün kaydetmek için giriş yapın.');
          setIsFavorite(false);
          return;
        }
        if (nextFavorite) favorites.push(productId);
        localStorage.setItem(storageKey, JSON.stringify(favorites));
        setNotice(nextFavorite ? 'Bu tarayıcıya kaydedildi. Giriş yaptığınızda hesabınıza aktarılır.' : 'Favorilerden kaldırıldı.');
      }
    } catch {
      setNotice(isCustomer ? 'Favoriler güncellenemedi.' : 'Tarayıcıya kaydedilemedi. Site verilerine izin verin veya giriş yapın.');
      setIsFavorite(!nextFavorite);
    } finally {
      setPending(false);
    }
  }

  return <><button className="button-outline product-favorite-button" type="button" aria-pressed={isFavorite} disabled={!mounted || pending} onClick={() => void toggleFavorite()}>
    <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
    {translate(isFavorite ? 'Favorilerimden Kaldır' : 'Favorilerime Ekle')}
  </button>{notice && <p role="status">{translate(notice)}</p>}</>;
}