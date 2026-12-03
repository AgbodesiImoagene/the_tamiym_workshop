'use client';

import Image from 'next/image';
import { useState } from 'react';

/**
 * Photo of an ordered product, in the ordered colour (TTW-306). A plain tile when the product has
 * no photo or the picture cannot load: never a stand-in image, and the line stays readable.
 */
export function OrderItemPhoto({ url, alt }: { url: string | null | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      data-testid="order-item-photo"
      className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-muted"
    >
      {url && !failed ? (
        <Image
          src={url}
          alt={alt}
          fill
          sizes="80px"
          className="object-cover"
          onError={() => setFailed(true)}
        />
      ) : null}
    </div>
  );
}
