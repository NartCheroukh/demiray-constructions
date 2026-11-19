'use client';

import { useEffect } from 'react';

export default function HomeScrollReveal() {
  useEffect(() => {
    const root = document.querySelector('.locale-site-root');
    const elements = document.querySelectorAll<HTMLElement>('[data-scroll-reveal]');
    if (!root || !elements.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (!('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

    root.classList.add('is-scroll-reveal-ready');
    elements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      root.classList.remove('is-scroll-reveal-ready');
    };
  }, []);

  return null;
}
