'use client';

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

export default function CategoryCardLight({ children }: { children: ReactNode }) {
  const frame = useRef<number | null>(null);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  function moveLight(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const card = target.closest<HTMLElement>('.home-category-card');
    if (!card || !event.currentTarget.contains(card)) return;
    const bounds = card.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      card.style.setProperty('--card-light-x', `${x}px`);
      card.style.setProperty('--card-light-y', `${y}px`);
      frame.current = null;
    });
  }

  return <div className="home-category-cards-inner" onPointerMove={moveLight}>{children}</div>;
}
