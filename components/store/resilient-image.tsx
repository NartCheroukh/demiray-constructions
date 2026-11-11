'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';

const fallbackImage = '/product-image-placeholder.svg';

type ResilientImageProps = Omit<ImageProps, 'src' | 'onError'> & { src: string };

export default function ResilientImage({ src, alt, unoptimized, ...props }: ResilientImageProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const imageSrc = failedSource === src ? fallbackImage : src;
  const useOriginalUrl = imageSrc.startsWith('/api/media/')
    || imageSrc.startsWith('/uploads/')
    || imageSrc.endsWith('.svg');

  return <Image {...props} src={imageSrc} alt={alt} unoptimized={unoptimized ?? useOriginalUrl} onError={() => setFailedSource(src)} />;
}
