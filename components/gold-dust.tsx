import type { CSSProperties } from 'react';

function seeded(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const particles = Array.from({ length: 24 }, (_, index) => ({
  left: `${(seeded(index, 1) * 100).toFixed(1)}%`,
  top: `${(seeded(index, 2) * 100).toFixed(1)}%`,
  size: `${(1 + seeded(index, 3) * 1.4).toFixed(1)}px`,
  opacity: (0.12 + seeded(index, 4) * 0.13).toFixed(2),
  x: `${((seeded(index, 5) - 0.5) * 18).toFixed(1)}px`,
  y: `${((seeded(index, 6) - 0.5) * 14).toFixed(1)}px`,
  duration: `${(15 + seeded(index, 7) * 15).toFixed(1)}s`,
  delay: `${(-seeded(index, 8) * 30).toFixed(1)}s`,
}));

export default function GoldDust() {
  return (
    <div className="gold-dust" aria-hidden="true">
      {particles.map((particle, index) => (
        <span
          className={`gold-dust__particle${index % 3 === 0 ? ' gold-dust__particle--warm-white' : ''}${index >= 12 ? ' gold-dust__particle--mobile-hidden' : ''}`}
          key={index}
          style={{
            left: particle.left,
            top: particle.top,
            width: particle.size,
            height: particle.size,
            '--dust-o': particle.opacity,
            '--dust-dx': particle.x,
            '--dust-dy': particle.y,
            animationDuration: particle.duration,
            animationDelay: particle.delay,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
