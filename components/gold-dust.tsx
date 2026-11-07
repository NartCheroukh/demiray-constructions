import type { CSSProperties } from 'react';

const PARTICLE_COUNT = 112;

// Deterministic pseudo-random values keep server and client markup identical.
function seeded(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => {
  const layer = i < 56 ? 'fine' : i < 96 ? 'warm' : 'glimmer';
  const layerIndex = i < 56 ? i : i < 96 ? i - 56 : i - 96;
  const layerSalt = layer === 'fine' ? 1 : layer === 'warm' ? 13 : 29;
  const size = layer === 'fine'
    ? 0.8 + seeded(i, 1) * 0.9
    : layer === 'warm'
      ? 1.2 + seeded(i, 1) * 1.3
      : 2 + seeded(i, 1) * 1.5;
  const angle = seeded(i, 2) * Math.PI * 2;
  const distance = layer === 'fine'
    ? 18 + seeded(i, 3) * 18
    : layer === 'warm'
      ? 28 + seeded(i, 3) * 22
      : 36 + seeded(i, 3) * 26;
  const dx = Math.cos(angle) * distance;
  const dy = Math.sin(angle) * distance * 0.72;
  const curveX = (seeded(i, 8) - 0.5) * 18;
  const curveY = (seeded(i, 9) - 0.5) * 14;
  const mobileHidden = layer === 'fine'
    ? layerIndex >= 30
    : layer === 'warm'
      ? layerIndex >= 24
      : layerIndex >= 10;
  return {
    left: (seeded(i, 4) * 100).toFixed(1),
    top: (seeded(i, 5) * 100).toFixed(1),
    size: size.toFixed(2),
    opacity: (layer === 'fine'
      ? 0.2 + seeded(i, 6) * 0.18
      : layer === 'warm'
        ? 0.3 + seeded(i, 6) * 0.24
        : 0.42 + seeded(i, 6) * 0.25).toFixed(2),
    dx: dx.toFixed(1),
    dy: dy.toFixed(1),
    x16: (dx * 0.16 + curveX * 0.55).toFixed(1),
    y16: (dy * 0.16 + curveY * 0.55).toFixed(1),
    x50: (dx * 0.5 + curveX).toFixed(1),
    y50: (dy * 0.5 + curveY).toFixed(1),
    x84: (dx * 0.84 - curveX * 0.45).toFixed(1),
    y84: (dy * 0.84 - curveY * 0.45).toFixed(1),
    duration: (layer === 'fine'
      ? 24 + seeded(i, 7) * 16
      : layer === 'warm'
        ? 17 + seeded(i, 7) * 12
        : 12 + seeded(i, 7) * 10).toFixed(0),
    twinkleDuration: (10 + seeded(i, 11) * 10).toFixed(0),
    delay: (-seeded(i, layerSalt + 7) * 42).toFixed(0),
    twinkleDelay: (-seeded(i, 17) * 14).toFixed(0),
    layer,
    mobileHidden,
  };
});

const glints = [
  { left: '12%', top: '22%', size: 220, duration: 19, delay: -3 },
  { left: '71%', top: '14%', size: 180, duration: 23, delay: -11 },
  { left: '84%', top: '62%', size: 240, duration: 27, delay: -17 },
  { left: '28%', top: '74%', size: 200, duration: 21, delay: -7 },
];

const streaks = [
  { left: '16%', top: '34%', width: 110, duration: 43, delay: -8 },
  { left: '68%', top: '68%', width: 82, duration: 51, delay: -23 },
  { left: '42%', top: '86%', width: 96, duration: 47, delay: -31 },
];

const snowflakes = Array.from({ length: 28 }, (_, i) => ({
  left: `${(seeded(i, 41) * 100).toFixed(1)}%`,
  size: `${(9 + seeded(i, 43) * 10).toFixed(1)}px`,
  duration: `${(20 + seeded(i, 47) * 18).toFixed(1)}s`,
  delay: `${(-seeded(i, 53) * 36).toFixed(1)}s`,
  driftStart: `${((seeded(i, 59) - 0.5) * 10).toFixed(1)}vw`,
  driftMid: `${((seeded(i, 67) - 0.5) * 16).toFixed(1)}vw`,
  driftEnd: `${((seeded(i, 71) - 0.5) * 12).toFixed(1)}vw`,
  rotationDirection: seeded(i, 73) > 0.5 ? 1 : -1,
  opacity: (0.36 + seeded(i, 61) * 0.3).toFixed(2),
}));

export default function GoldDust() {
  return (
    <div className="gold-dust" aria-hidden="true">
      {snowflakes.map((snowflake, i) => (
        <span
          className="gold-dust__snowflake"
          key={i}
          style={{
            left: snowflake.left,
            width: snowflake.size,
            height: snowflake.size,
            '--snow-opacity': snowflake.opacity,
            '--snow-drift-start': snowflake.driftStart,
            '--snow-drift-mid': snowflake.driftMid,
            '--snow-drift-end': snowflake.driftEnd,
            '--snow-rotation-mid': `${snowflake.rotationDirection * 150}deg`,
            '--snow-rotation-late': `${snowflake.rotationDirection * 300}deg`,
            '--snow-rotation': `${snowflake.rotationDirection * 450}deg`,
            animationDuration: snowflake.duration,
            animationDelay: snowflake.delay,
          } as CSSProperties}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M12 2 9.5 4.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5M3.34 7l3.4.2-.2 3.4M3.34 7l.2 3.4M20.66 17l-3.4-.2.2-3.4M20.66 17l-.2-3.4M3.34 17l.2-3.4M3.34 17l3.4-.2M20.66 7l-.2 3.4M20.66 7l-3.4.2" />
          </svg>
        </span>
      ))}
      <span className="gold-dust__sheen" />
      <span className="gold-dust__sheen gold-dust__sheen--secondary" />
      {streaks.map((streak, i) => (
        <span
          className="gold-dust__streak"
          key={i}
          style={{
            left: streak.left,
            top: streak.top,
            width: streak.width,
            animationDuration: `${streak.duration}s`,
            animationDelay: `${streak.delay}s`,
          }}
        />
      ))}
      {glints.map((glint) => (
        <span
          className="gold-dust__glint"
          key={glint.left + glint.top}
          style={{
            left: glint.left,
            top: glint.top,
            width: glint.size,
            height: glint.size,
            animationDuration: `${glint.duration}s`,
            animationDelay: `${glint.delay}s`,
          }}
        />
      ))}
      {particles.map((p, i) => (
        <span
          className={`gold-dust__particle gold-dust__particle--${p.layer}${p.mobileHidden ? ' gold-dust__particle--mobile-hidden' : ''}`}
          key={i}
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            '--dust-o': p.opacity,
            '--dust-dx': `${p.dx}vw`,
            '--dust-dy': `${p.dy}vh`,
            '--dust-x-16': `${p.x16}vw`,
            '--dust-y-16': `${p.y16}vh`,
            '--dust-x-50': `${p.x50}vw`,
            '--dust-y-50': `${p.y50}vh`,
            '--dust-x-84': `${p.x84}vw`,
            '--dust-y-84': `${p.y84}vh`,
            animationDuration: p.layer === 'glimmer'
              ? `${p.duration}s, ${p.twinkleDuration}s`
              : `${p.duration}s`,
            animationDelay: p.layer === 'glimmer'
              ? `${p.delay}s, ${p.twinkleDelay}s`
              : `${p.delay}s`,
            animationDirection: seeded(i, 37) > 0.5 ? 'normal' : 'reverse',
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
