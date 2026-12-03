import { MediaDerivativeType } from '../generated/prisma/enums';

/**
 * The address of the rendition of an image to show: the preferred one, else the nearest. Shared
 * by the product pages, the workshop and the admin order (TTW-305).
 */
export function resolveDerivativeUrl(
  derivatives: { type: MediaDerivativeType; url: string | null }[] | undefined,
  preferred: MediaDerivativeType,
): string | null {
  if (!derivatives || derivatives.length === 0) {
    return null;
  }
  const byType = new Map(
    derivatives.map((derivative) => [derivative.type, derivative.url]),
  );
  if (preferred === MediaDerivativeType.THUMB) {
    return (
      byType.get(MediaDerivativeType.THUMB) ??
      byType.get(MediaDerivativeType.DISPLAY) ??
      byType.get(MediaDerivativeType.ORIGINAL) ??
      null
    );
  }
  return (
    byType.get(MediaDerivativeType.DISPLAY) ??
    byType.get(MediaDerivativeType.ORIGINAL) ??
    byType.get(MediaDerivativeType.THUMB) ??
    null
  );
}
