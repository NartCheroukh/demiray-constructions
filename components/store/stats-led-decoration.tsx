import type { CSSProperties } from 'react';

const colors = ['#ff3158', '#b94aff', '#32ee78', '#28c9ff', '#ffd83f'];

function seeded(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const bulbsPerSide = [5, 4, 5, 4];
const cableBulbs = bulbsPerSide.flatMap((count, side) =>
  Array.from({ length: count }, (_, sideIndex) => {
    const index = bulbsPerSide.slice(0, side).reduce((sum, sideCount) => sum + sideCount, 0) + sideIndex;
    const position = (sideIndex + 0.5) / count;
    const along = 104 + position * 784;
    const sag = 8 * 4 * position * (1 - position);
    const points = [
      { x: along, y: 48 + sag, angle: 0 },
      { x: 952, y: 104 + position * 392, angle: 90 },
      { x: 896 - position * 784, y: 552 + sag, angle: 0 },
      { x: 48, y: 496 - position * 392, angle: 90 },
    ];
    return {
      ...points[side],
      color: colors[Math.floor(seeded(index, 5) * colors.length)],
      duration: `${(4.2 + seeded(index, 11) * 4.8).toFixed(2)}s`,
      delay: `${(-seeded(index, 17) * 8).toFixed(2)}s`,
    };
  }));

const wireBranches = [
  {
    path: 'M548 49 C555 37 552 24 541 10 M552 32 C566 29 575 20 580 9',
    bulbs: [
      { x: 541, y: 10, angle: -112 },
      { x: 580, y: 9, angle: -54 },
    ],
  },
  {
    path: 'M672 551 C680 565 678 580 666 595 M678 570 C693 572 703 583 708 596',
    bulbs: [
      { x: 666, y: 595, angle: 112 },
      { x: 708, y: 596, angle: 54 },
    ],
  },
];

function ledStyle(color: string, duration: string, delay: string): CSSProperties {
  return {
    '--led-color': color,
    '--led-duration': duration,
    '--led-delay': delay,
  } as CSSProperties;
}

function LedCapsule({ className }: { className: string }) {
  return (
    <g className={className}>
      <rect className="stats-led-socket" x="-5.5" y="-4.5" width="16" height="9" rx="4.5" />
      <rect className="stats-led-emitter" x="-4" y="-3.4" width="13" height="6.8" rx="3.4" />
      <path className="stats-led-highlight" d="M-2.5 -1.8 H5" />
    </g>
  );
}

export default function StatsLedDecoration() {
  return (
    <div className="stats-led-decoration" aria-hidden="true">
      <svg className="stats-led-art" viewBox="-80 -130 1160 860" preserveAspectRatio="none">
        <defs>
          <linearGradient id="stats-led-wire" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0d1118" />
            <stop offset=".5" stopColor="#44414a" />
            <stop offset="1" stopColor="#10131a" />
          </linearGradient>
          <filter id="stats-led-soft-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id="stats-led-tip-glow" x="-120%" y="-120%" width="340%" height="340%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path className="stats-led-wire-shadow" d="M92 48 C57 48 48 62 48 96 L48 504 C48 538 62 552 96 552 C300 568 700 568 904 552 C938 552 952 538 952 504 L952 96 C952 62 938 48 904 48 C700 64 300 64 92 48 Z" />
        <path className="stats-led-wire" d="M92 48 C57 48 48 62 48 96 L48 504 C48 538 62 552 96 552 C300 568 700 568 904 552 C938 552 952 538 952 504 L952 96 C952 62 938 48 904 48 C700 64 300 64 92 48 Z" />
        <path className="stats-led-wire-twist" d="M92 48 C57 48 48 62 48 96 L48 504 C48 538 62 552 96 552 C300 568 700 568 904 552 C938 552 952 538 952 504 L952 96 C952 62 938 48 904 48 C700 64 300 64 92 48 Z" />

        {cableBulbs.map((bulb, index) => (
          <g
            key={`cable-bulb-${index}`}
            transform={`translate(${bulb.x.toFixed(1)} ${bulb.y.toFixed(1)}) rotate(${bulb.angle})`}
            style={ledStyle(bulb.color, bulb.duration, bulb.delay)}
          >
            <circle className="stats-led-bulb-aura" r="8" />
            <LedCapsule className="stats-led-cable-capsule" />
          </g>
        ))}

        {wireBranches.map((branch, index) => (
          <g key={`wire-branch-${index}`}>
            <path className="stats-led-branch-wire" d={branch.path} />
            <path className="stats-led-branch-highlight" d={branch.path} />
            {branch.bulbs.map((bulb, bulbIndex) => (
              <g
                key={`branch-bulb-${bulbIndex}`}
                transform={`translate(${bulb.x} ${bulb.y}) rotate(${bulb.angle})`}
                style={ledStyle(
                  colors[(index * 2 + bulbIndex + 2) % colors.length],
                  `${(4.8 + seeded(index * 2 + bulbIndex, 89) * 4.2).toFixed(2)}s`,
                  `${(-seeded(index * 2 + bulbIndex, 97) * 7).toFixed(2)}s`,
                )}
              >
                <circle className="stats-led-bulb-aura" r="8" />
                <LedCapsule className="stats-led-branch-capsule" />
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
