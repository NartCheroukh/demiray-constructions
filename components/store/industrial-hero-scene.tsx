'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const IndustrialSceneCanvas = dynamic(() => import('@/components/store/industrial-scene-canvas'), {
  ssr: false,
  loading: () => <div className="industrial-scene-loading" aria-label="Endüstriyel 3D sahne yükleniyor" />,
});

const numberFormatter = new Intl.NumberFormat('tr-TR');

export function AnimatedStat({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState(0);
  const valueRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = valueRef.current;
    if (!element) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || value === 0) {
      setDisplayValue(value);
      return;
    }

    let frame = 0;
    let startedAt = 0;
    const duration = 1400;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const animate = (timestamp: number) => {
        if (!startedAt) startedAt = timestamp;
        const progress = Math.min((timestamp - startedAt) / duration, 1);
        const eased = 1 - (1 - progress) ** 4;
        setDisplayValue(Math.round(value * eased));
        if (progress < 1) frame = window.requestAnimationFrame(animate);
      };
      frame = window.requestAnimationFrame(animate);
    }, { threshold: 0.35 });
    observer.observe(element);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [value]);

  return <span ref={valueRef}>{numberFormatter.format(displayValue)}</span>;
}

export default function IndustrialHeroScene() {
  return (
    <div className="industrial-scene-frame">
      <IndustrialSceneCanvas />
      <div className="industrial-scene-caption" aria-hidden="true">
        <span className="industrial-scene-live-dot" />
        MODÜLER CEPHE
        <span className="industrial-scene-caption-divider">•</span>
        CC0 / POLY HAVEN
      </div>
      <p className="industrial-scene-notice">
        Hazır depo değil; gerçek cephe modüllerinin statik 3D önizlemesi.
      </p>
    </div>
  );
}
