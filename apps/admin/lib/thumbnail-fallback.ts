/**
 * TTW-391: the picture shown for a row that has no thumbnail. An inline SVG, so the admin never
 * calls an outside image service to draw a grey square.
 */
export function thumbnailFallbackSrc(label: string, maxChars = 1): string {
  const text = Array.from(label.trim()).slice(0, maxChars).join('').toUpperCase() || '?';
  const safe = text.replace(/[<>&"']/g, '?');
  const size = Array.from(safe).length > 1 ? 16 : 22;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">` +
    `<rect width="56" height="56" fill="#f3f4f6"/>` +
    `<text x="28" y="35" font-family="sans-serif" font-size="${size}" text-anchor="middle" fill="#9ca3af">${safe}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
