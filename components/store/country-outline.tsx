import Image from 'next/image';
import countryCodes from '@/lib/country-codes.json';

const supportedCountryCodes = new Set(countryCodes as string[]);

export default function CountryOutline({ countryCode }: { countryCode?: string | null }) {
  const normalizedCode = countryCode?.toUpperCase();
  if (!normalizedCode || !supportedCountryCodes.has(normalizedCode)) return null;

  return (
    <Image
      className="contact-card-map"
      src={`/maps/countries/${normalizedCode}.svg`}
      alt=""
      aria-hidden="true"
      width={200}
      height={200}
      unoptimized
    />
  );
}
