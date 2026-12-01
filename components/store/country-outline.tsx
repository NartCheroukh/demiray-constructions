import Image from 'next/image';
import countryCodes from '@/lib/country-codes.json';

const supportedCountryCodes = new Set(countryCodes as string[]);
const countryCapitals: Record<string, string> = {
  BA: 'Saraybosna',
  FR: 'Paris',
  RO: 'Bükreş',
  SA: 'Riyad',
  SY: 'Halep',
  TR: 'İstanbul',
  US: 'Florida',
};

export default function CountryOutline({ countryCode }: { countryCode?: string | null }) {
  const normalizedCode = countryCode?.toUpperCase();
  if (!normalizedCode || !supportedCountryCodes.has(normalizedCode)) return null;

  return (
    <span className={`contact-card-map${normalizedCode === 'BA' ? ' contact-card-map--BA' : ''}`}>
      <Image
        src={`/maps/countries/${normalizedCode}.svg`}
        alt=""
        aria-hidden="true"
        width={200}
        height={200}
        unoptimized
      />
      {countryCapitals[normalizedCode] && (
        <span className="contact-card-map-capital">{countryCapitals[normalizedCode]}</span>
      )}
    </span>
  );
}
