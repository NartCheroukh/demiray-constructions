'use client';

import type { ContactDefaults } from '@/lib/customer-defaults';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import QuoteRequestForm from '@/components/store/quote-request-form';
import LocalizedPrice from '@/components/store/localized-price';
import { cableOptions, formatCableOption, getCableOption } from '@/lib/cable-options';
import { useSiteLocale } from '@/components/store/site-locale-provider';

export default function CableQuote({ productId, productName, basePrice, initialName, initialEmail, contact }: {
  productId: string;
  productName: string;
  basePrice: number | null;
  initialName?: string;
  initialEmail?: string;
  contact?: ContactDefaults;
}) {
  const { translate } = useSiteLocale();
  const [code, setCode] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const labelId = useId();
  const option = getCableOption(code);
  const optionText = (item: typeof cableOptions[number]) => formatCableOption(item, translate);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    listRef.current?.focus();
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const openMenu = () => {
    setActiveIndex(Math.max(0, cableOptions.findIndex((item) => item.code === code)));
    setOpen(true);
  };
  const choose = (index: number) => {
    const selected = cableOptions[index];
    if (!selected) return;
    setCode(selected.code);
    setOpen(false);
    triggerRef.current?.focus();
  };
  const handleListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
      return;
    }
    let next = activeIndex;
    if (event.key === 'ArrowDown') next = Math.min(activeIndex + 1, cableOptions.length - 1);
    else if (event.key === 'ArrowUp') next = Math.max(activeIndex - 1, 0);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = cableOptions.length - 1;
    else return;
    event.preventDefault();
    setActiveIndex(next);
  };

  return (
    <>
      <div className="purchase-price">
        <span>{translate('Ana ürün fiyatı')}</span>
        <div><strong>{basePrice !== null ? <LocalizedPrice value={basePrice} currency="EUR" /> : translate('Fiyat sorunuz')}</strong></div>
      </div>
      <p className="detail-stock is-pending">{translate('Stok teyit bekliyor')}</p>
      <p>{translate('İletken: Bakır (doğrulanmalı)')}</p>
      <div className="variant-selector cable-choice" ref={rootRef} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <span className="cable-choice-label" id={labelId}>{translate('Kablo seçeneği')}</span>
        <button ref={triggerRef} type="button" className="cable-choice-trigger"
          aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-labelledby={`${labelId} ${listId}-value`}
          onClick={() => open ? setOpen(false) : openMenu()}
          onKeyDown={(event) => {
            if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault();
              openMenu();
            }
          }}>
          <span id={`${listId}-value`}>{option ? optionText(option) : translate('Lütfen bir seçenek belirleyin.')}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {open && (
          <div className="cable-choice-menu" id={listId} role="listbox" tabIndex={0}
            aria-label={translate('Kablo seçeneği')} aria-activedescendant={`${listId}-option-${activeIndex}`}
            onKeyDown={handleListKey} ref={listRef}>
            {cableOptions.map((item, index) => (
              <button type="button" className="cable-choice-option" role="option" tabIndex={-1}
                id={`${listId}-option-${index}`} key={item.code} aria-selected={item.code === code}
                data-active={index === activeIndex}
                onPointerMove={(event) => { if (event.pointerType === 'mouse') setActiveIndex(index); }}
                onClick={() => choose(index)}>
                <span>{optionText(item)}</span>
                {item.code === code && <Check size={16} aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}
      </div>
      {option && (
        <>
          <p>{translate('Seçenek fiyatı')}: {translate('Fiyat sorunuz')}</p>
          <QuoteRequestForm key={option.code} productId={productId} productName={productName}
            initialName={initialName} initialEmail={initialEmail} contact={contact} cableOptionCode={option.code} unit={option.unit} />
        </>
      )}
    </>
  );
}
