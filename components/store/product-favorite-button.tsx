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
  const [mounted, setMounted] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!isCustomer) setIsFavorite(readGuestFavorites().includes(productId));
    setMounted(true);
  }, [isCustomer, productId]);

  async function toggleFavorite() {
    const nextFavorite = !isFavorite;
    setPending(true);
    setIsFavorite(nextFavorite);
    try {
      if (isCustomer) {
        const result = await setCustomerFavorite(productId, nextFavorite);
        if (!result.success) setIsFavorite(!nextFavorite);
      } else {
        const favorites = readGuestFavorites().filter((id) => id !== productId);
        if (nextFavorite) favorites.push(productId);
        localStorage.setItem(storageKey, JSON.stringify(favorites));
      }
    } catch {
      setIsFavorite(!nextFavorite);
    } finally {
      setPending(false);
    }
  }

  return <button className="button-outline product-favorite-button" type="button" aria-pressed={isFavorite} disabled={!mounted || pending} onClick={() => void toggleFavorite()}>
    <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
    {translate(isFavorite ? 'Favorilerimden Kaldır' : 'Favorilerime Ekle')}
  </button>;
}