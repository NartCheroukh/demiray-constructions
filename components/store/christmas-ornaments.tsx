const ornaments = [
  { length: '22px', color: 'green', size: '11px' },
  { length: '32px', color: 'red', size: '13px' },
  { length: '17px', color: 'white', size: '10px' },
  { length: '27px', color: 'gold', size: '12px' },
  { length: '35px', color: 'green', size: '14px' },
  { length: '24px', color: 'blue', size: '12px', kind: 'ball' },
  { length: '30px', color: 'gold', size: '20px', kind: 'snowflake' },
  { length: '19px', color: 'red', size: '10px' },
  { length: '21px', color: 'blue', size: '13px', kind: 'ball' },
  { length: '29px', color: 'white', size: '13px' },
  { length: '34px', color: 'silver', size: '21px', kind: 'snowflake' },
  { length: '21px', color: 'gold', size: '11px' },
  { length: '25px', color: 'red', size: '18px', kind: 'snowflake' },
  { length: '36px', color: 'red', size: '14px' },
  { length: '18px', color: 'blue', size: '12px', kind: 'ball' },
  { length: '18px', color: 'green', size: '11px' },
  { length: '31px', color: 'gold', size: '20px', kind: 'snowflake' },
];

function seeded(index: number) {
  const value = Math.sin(index * 127.1 + 79 * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export default function ChristmasOrnaments() {
  return (
    <span className="holiday-ornaments" aria-hidden="true">
      {ornaments.map((ornament, index) => (
        <span
          className={`holiday-ornament holiday-ornament--${ornament.color}${ornament.kind === 'snowflake' ? ' holiday-ornament--snowflake' : ''}`}
          key={index}
          style={{
            left: `${(4 + (index / (ornaments.length - 1)) * 92 + (seeded(index + ornaments.length) - 0.5) * 0.8).toFixed(1)}%`,
            '--ornament-length': ornament.length,
            '--ornament-size': ornament.size,
            animationDelay: `${index * -0.37}s`,
          } as React.CSSProperties}
        >
          {ornament.kind === 'snowflake' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M12 2 9.5 4.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5M3.34 7l3.4.2-.2 3.4M3.34 7l.2 3.4M20.66 17l-3.4-.2.2-3.4M20.66 17l-.2-3.4M3.34 17l.2-3.4M3.34 17l3.4-.2M20.66 7l-.2 3.4M20.66 7l-3.4.2" />
            </svg>
          ) : <span />}
        </span>
      ))}
    </span>
  );
}
