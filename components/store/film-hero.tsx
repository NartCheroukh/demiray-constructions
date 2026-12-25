'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import './film-hero.css';

const seenKey = 'demiray:exterior:v1';
let playedHere = false;

export default function FilmHero({children}: {children: ReactNode}) {
  const clip = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = clip.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: {saveData?:boolean} }).connection;
    function seen() {
      try { return playedHere || localStorage.getItem(seenKey) === '1'; }
      catch { return playedHere; }
    }
    if (seen() || motion.matches || connection?.saveData) return;
    let visible = false;
    let started = false;
    function remember() {
      started = true;
      playedHere = true;
      try { localStorage.setItem(seenKey, '1'); } catch { /* Private browsing */ }
    }
    function sync() {
      if (video.ended || (!started && seen()) || document.hidden || !visible || motion.matches) video.pause();
      else void video.play().catch(() => { /* Keep the final-frame poster. */ });
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    video.addEventListener('playing', remember);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.removeEventListener('playing', remember);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      video.pause();
    };
  }, []);
  return <section className="hero-section film-hero">
    <div className="film-stage">
      <video ref={clip} muted playsInline preload="none" poster="/media/poster.webp"
        aria-hidden="true" disablePictureInPicture disableRemotePlayback>
        <source media="(max-width: 760px)" src="/media/mobile.mp4" type="video/mp4"/>
        <source src="/media/hero.mp4" type="video/mp4"/>
      </video>
    </div>
    <div className="container-shell hero-grid">{children}</div>
  </section>;
}
