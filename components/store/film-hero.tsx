'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import './film-hero.css';

export default function FilmHero({children}: {children: ReactNode}) {
  const { translate } = useSiteLocale();
  const clip = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [showFilm, setShowFilm] = useState(false);
  const paused = useRef(false);
  const visible = useRef(true);
  const ring = useRef<SVGCircleElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    const video = clip.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    paused.current = motion.matches || !!(navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData;
    function sync() {
      if (finished.current || video.ended || paused.current || !visible.current || document.hidden || dialog.current?.open) video.pause();
      else void video.play().catch(() => setPlaying(false));
    }
    function preference() { paused.current = motion.matches; sync(); }
    const observer = new IntersectionObserver(([entry]) => { visible.current = entry.isIntersecting; sync(); });
    observer.observe(video);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', preference);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', preference);
    };
  }, []);

  function toggle() {
    const video = clip.current!;
    if (finished.current || video.ended) {
      video.currentTime = 0;
      finished.current = false;
      paused.current = false;
    } else paused.current = !video.paused;
    if (paused.current) video.pause();
    else void video.play().catch(() => setPlaying(false));
  }

  function openFilm() {
    clip.current?.pause();
    dialog.current?.showModal();
    setShowFilm(true);
  }

  function closeFilm() {
    film.current?.pause();
    setShowFilm(false);
    if (!finished.current && !clip.current?.ended && !paused.current && visible.current && !document.hidden) void clip.current?.play().catch(() => setPlaying(false));
  }

  return <section className="hero-section film-hero">
    <div className="film-stage">
      <video ref={clip} muted playsInline preload="none" poster="/media/poster.webp"
        aria-hidden="true" disablePictureInPicture
        onEnded={() => { finished.current = true; setPlaying(false); }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={({currentTarget:v}) => {
          if (ring.current && v.duration) ring.current.style.strokeDashoffset = String(100 - 100*v.currentTime/v.duration);
        }}>
        <source media="(max-width: 760px)" src="/media/mobile.mp4" type="video/mp4"/>
        <source src="/media/hero.mp4" type="video/mp4"/>
      </video>
      <div className="film-controls">
        <button className="film-watch" type="button" onClick={openFilm} aria-haspopup="dialog">
          <Play aria-hidden="true" size={15} fill="currentColor" strokeWidth={1.5}/>
          {translate('Tanıtım Filmini İzle')} <span dir="ltr" data-no-translate>00:43</span>
        </button>
        <button className="film-toggle" type="button" onClick={toggle}
          aria-label={translate(playing?'Videoyu duraklat':'Videoyu oynat')}>
          <svg className="film-progress" viewBox="0 0 44 44" aria-hidden="true">
            <circle ref={ring} pathLength="100" cx="22" cy="22" r="21" strokeDasharray="100" strokeDashoffset="100" fill="none"/>
          </svg>
          {playing ? <Pause aria-hidden="true" size={15} fill="currentColor"/> : <Play aria-hidden="true" size={15} fill="currentColor"/>}
        </button>
      </div>
    </div>
    <div className="container-shell hero-grid">{children}</div>
    <dialog className="film-dialog" ref={dialog} onClose={closeFilm} aria-label={translate('Demiray tanıtım filmi')}
      onClick={e => { if(e.target === dialog.current) dialog.current?.close(); }}>
      <button type="button" aria-label={translate('Kapat')} onClick={()=> dialog.current?.close()}><X size={21}/></button>
      {showFilm && <video ref={film} src="/media/film.mp4" autoPlay controls playsInline muted poster="/media/poster.webp" aria-label={translate('Demiray tanıtım filmi')}/>}
    </dialog>
  </section>;
}
