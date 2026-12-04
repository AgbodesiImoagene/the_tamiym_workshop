'use client';

import { ProductImagePlaceholder } from '@/components/product-image-placeholder';
import Image from 'next/image';
import { useState } from 'react';

/**
 * Photo on an order card of the order history (TTW-308). The "Image not available" tile when the
 * product has no photo or the picture cannot load: never a stand-in image.
 */
export function OrderCardPhoto({ url, alt }: { url: string | null | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <ProductImagePlaceholder />;
  return (
    <Image
      src={url}
      alt={alt}
      fill
      sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
      className="object-cover"
      onError={() => setFailed(true)}
    />
  );
}
