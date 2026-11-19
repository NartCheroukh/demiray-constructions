'use client';

import Image, { type ImageProps } from 'next/image';
import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import LocaleText from '@/components/store/locale-text';

const fallbackImage = '/product-image-placeholder.svg';

type ResilientImageProps = Omit<ImageProps, 'src' | 'onError'> & {
  src: string;
  fallbackSrc?: string;
  showFailure?: boolean;
};

export default function ResilientImage({ src, alt, unoptimized, fallbackSrc = fallbackImage, showFailure = false, ...props }: ResilientImageProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const imageSrc = failedSource === src ? fallbackSrc : src;
  const useOriginalUrl = imageSrc.startsWith('/api/media/')
    || imageSrc.startsWith('/uploads/')
    || imageSrc.endsWith('.svg');

  return (
    <>
      <Image {...props} src={imageSrc} alt={alt} unoptimized={unoptimized ?? useOriginalUrl} onError={() => setFailedSource(src)} />
      {showFailure && failedSource === src && (
        <span className="image-load-warning" role="status">
          <ImageOff size={22} strokeWidth={1.5} aria-hidden="true" />
          <span><LocaleText>Görsel yüklenemedi</LocaleText></span>
        </span>
      )}
    </>
  );
}
