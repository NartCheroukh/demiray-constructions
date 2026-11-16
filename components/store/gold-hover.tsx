'use client';

import { useEffect, useRef } from 'react';

const TARGET_SELECTOR = 'a[href], button, [role="button"], summary';
const PANEL_SELECTOR = '.product-card, [data-gold-hover]';
const EXCLUDED_SELECTOR = ':disabled, [aria-disabled="true"], [data-gold-hover="off"], .home-category-card, .admin-shell, .admin-shell *';

function isAdminPath() {
  const { pathname } = window.location;
  return pathname.startsWith('/admin');
}

function resolveTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const candidate = node.closest<HTMLElement>(PANEL_SELECTOR) ?? node.closest<HTMLElement>(TARGET_SELECTOR);
  if (!candidate || candidate.matches(EXCLUDED_SELECTOR) || candidate.closest('.home-category-card')) return null;
  return candidate;
}

// Event delegation: one document-level listener drives a single overlay that is
// positioned over the hovered element, so no component state or per-item listeners are needed.
export default function GoldHover() {
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const overlay = glow.current;
    if (!overlay) return;

    const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let target: HTMLElement | null = null;
    let rect: DOMRect | null = null;
    let pointerX = 0;
    let pointerY = 0;
    let glowX = 0;
    let glowY = 0;
    let frame: number | null = null;
    let dirty = false;

    const hide = () => {
      target = null;
      rect = null;
      overlay.style.opacity = '0';
    };

    const measure = () => {
      if (!target) return;
      if (!target.isConnected) return hide();
      rect = target.getBoundingClientRect();
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
      dirty = false;
    };

    const tick = () => {
      frame = null;
      if (!target) return;
      if (dirty) measure();
      if (!rect) return;
      const goalX = pointerX - rect.left;
      const goalY = pointerY - rect.top;
      const ease = motionQuery.matches ? 1 : 0.22;
      glowX += (goalX - glowX) * ease;
      glowY += (goalY - glowY) * ease;
      if (Math.abs(goalX - glowX) < 0.4 && Math.abs(goalY - glowY) < 0.4) {
        glowX = goalX;
        glowY = goalY;
      }
      overlay.style.setProperty('--gx', `${glowX}px`);
      overlay.style.setProperty('--gy', `${glowY}px`);
      if (glowX !== goalX || glowY !== goalY) schedule();
    };

    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !hoverQuery.matches || isAdminPath()) {
        if (target) hide();
        return;
      }
      pointerX = event.clientX;
      pointerY = event.clientY;
      const next = resolveTarget(event.target);
      if (next !== target) {
        target = next;
        if (!next) return hide();
        const bounds = next.getBoundingClientRect();
        const tooSmall = bounds.width < 40 || bounds.height < 24;
        const tooLarge = bounds.width * bounds.height > window.innerWidth * window.innerHeight * 0.5;
        if (tooSmall || tooLarge) return hide();
        overlay.style.borderRadius = getComputedStyle(next).borderRadius;
        measure();
        glowX = pointerX - bounds.left;
        glowY = pointerY - bounds.top;
        overlay.style.setProperty('--gx', `${glowX}px`);
        overlay.style.setProperty('--gy', `${glowY}px`);
        overlay.style.opacity = '1';
      }
      if (target) schedule();
    };

    const onViewportChange = () => {
      if (!target) return;
      dirty = true;
      schedule();
    };

    const onLeaveWindow = (event: MouseEvent) => {
      if (!event.relatedTarget) hide();
    };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseout', onLeaveWindow, { passive: true });
    document.addEventListener('pointerdown', hide, { passive: true });
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
    window.addEventListener('resize', onViewportChange, { passive: true });

    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseout', onLeaveWindow);
      document.removeEventListener('pointerdown', hide);
      window.removeEventListener('scroll', onViewportChange, { capture: true });
      window.removeEventListener('resize', onViewportChange);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={glow} className="gold-hover-glow" aria-hidden="true" />;
}
