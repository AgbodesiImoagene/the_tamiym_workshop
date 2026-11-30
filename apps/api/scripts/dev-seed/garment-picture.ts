/**
 * TTW-276: flat garment drawings, so the development catalogue has pictures that need no
 * object store, no download and no change of the front ends (they are `data:` URLs).
 */
import sharp from 'sharp';

export type Garment =
  | 'tee'
  | 'long-sleeve'
  | 'polo'
  | 'hoodie'
  | 'sweatshirt'
  | 'cap';

/**
 * `card` is the 4:3 frame of the product list. `square` is the Design Workshop's: it
 * stretches the picture over a square canvas, so any other shape distorts the garment.
 */
export type Frame = 'card' | 'square';

export type Side = 'front' | 'back';

/** TTW-288: a cap is drawn from the front only. */
export const hasBack = (garment: Garment): garment is Exclude<Garment, 'cap'> =>
  garment !== 'cap';

/** The part of the square picture a design may cover, as fractions of the canvas. */
export function printAreaOf(garment: Garment, side: Side = 'front') {
  // TTW-288: 80% of the height from the shoulders to the hem, between the collar and the hem
  // seam, on a side with nothing else in the way.
  if (side === 'back' || garment === 'tee' || garment === 'long-sleeve') {
    return { x: 0.36, y: 0.32, width: 0.28, height: 0.412 };
  }
  if (garment === 'cap') return { x: 0.37, y: 0.37, width: 0.26, height: 0.18 };
  // A polo prints below its button placket.
  if (garment === 'polo') return { x: 0.36, y: 0.5, width: 0.28, height: 0.2 };
  // The collar of a sweatshirt, and the hood and pocket of a hoodie, limit the front.
  return { x: 0.36, y: 0.39, width: 0.28, height: 0.24 };
}

export interface GarmentPicture {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
}

const HEX = /^#[0-9a-f]{6}$/i;
const BACKGROUND = '#f4f6f9';

/** Seams and shadows: translucent, so they show on white and on black. */
const LINE =
  'fill="none" stroke="#6b7280" stroke-opacity="0.55" stroke-width="2"';

const shape = (path: string, hex: string) =>
  `<path d="${path}" fill="${hex}" stroke="#6b7280" stroke-opacity="0.6" stroke-width="2" stroke-linejoin="round"/>`;

const seam = (path: string) => `<path d="${path}" ${LINE}/>`;

const SHORT_SLEEVES =
  'M160 52 L128 62 L82 100 L104 138 L132 122 L132 258 L268 258 L268 122 L296 138 L318 100 L272 62 L240 52 Q200 84 160 52 Z';
const LONG_SLEEVES =
  'M160 52 L126 64 L102 96 L66 232 L98 242 L132 136 L132 258 L268 258 L268 136 L302 242 L334 232 L298 96 L274 64 L240 52 Q200 84 160 52 Z';
const CUFFS_AND_HEM = 'M69 220 L102 230 M298 230 L331 220 M132 244 L268 244';
/** The same outlines seen from behind: the neck is cut higher. */
const higherNeck = (path: string) => path.replace('Q200 84', 'Q200 64');
const BACK_NECK = 'M154 55 Q200 74 246 55';

const DRAWINGS: Record<Garment, (hex: string) => string> = {
  tee: (hex) =>
    shape(SHORT_SLEEVES, hex) +
    seam('M154 55 Q200 98 246 55 M132 122 L132 100 M268 122 L268 100'),
  'long-sleeve': (hex) =>
    shape(LONG_SLEEVES, hex) + seam(`M154 55 Q200 98 246 55 ${CUFFS_AND_HEM}`),
  polo: (hex) =>
    shape(SHORT_SLEEVES, hex) +
    shape('M160 52 L200 82 L180 100 L148 62 Z', hex) +
    shape('M240 52 L200 82 L220 100 L252 62 Z', hex) +
    seam('M192 90 L192 142 L208 142 L208 90') +
    '<circle cx="200" cy="108" r="3" fill="#6b7280"/>' +
    '<circle cx="200" cy="128" r="3" fill="#6b7280"/>',
  hoodie: (hex) =>
    shape(LONG_SLEEVES, hex) +
    shape('M154 58 Q150 14 200 14 Q250 14 246 58 Q200 108 154 58 Z', hex) +
    seam(
      `M172 56 Q172 32 200 32 Q228 32 228 56 Q200 88 172 56 Z M188 82 L186 130 M212 82 L214 130 M162 240 L172 190 L228 190 L238 240 ${CUFFS_AND_HEM}`,
    ),
  sweatshirt: (hex) =>
    shape(LONG_SLEEVES, hex) +
    seam(
      `M154 55 Q200 98 246 55 M148 59 Q200 112 252 59 M182 76 L200 100 L218 76 ${CUFFS_AND_HEM}`,
    ),
  cap: (hex) =>
    shape('M104 188 Q104 78 200 78 Q296 78 296 188 Z', hex) +
    shape('M104 188 Q200 168 296 188 Q330 232 200 232 Q70 232 104 188 Z', hex) +
    shape('M190 70 Q200 62 210 70 L208 80 L192 80 Z', hex) +
    seam('M200 80 Q158 118 154 178 M200 80 Q242 118 246 178'),
};

const BACKS: Record<Exclude<Garment, 'cap'>, (hex: string) => string> = {
  tee: (hex) =>
    shape(higherNeck(SHORT_SLEEVES), hex) +
    seam(`${BACK_NECK} M132 122 L132 100 M268 122 L268 100`),
  'long-sleeve': (hex) =>
    shape(higherNeck(LONG_SLEEVES), hex) +
    seam(`${BACK_NECK} ${CUFFS_AND_HEM}`),
  polo: (hex) =>
    shape(higherNeck(SHORT_SLEEVES), hex) +
    shape('M160 52 Q200 64 240 52 L246 62 Q200 80 154 62 Z', hex) +
    seam('M132 122 L132 100 M268 122 L268 100'),
  // The hood stays up, clear of the print area.
  hoodie: (hex) =>
    shape(higherNeck(LONG_SLEEVES), hex) +
    shape('M154 58 Q150 14 200 14 Q250 14 246 58 Q200 76 154 58 Z', hex) +
    seam(`M200 14 L200 67 ${CUFFS_AND_HEM}`),
  sweatshirt: (hex) =>
    shape(higherNeck(LONG_SLEEVES), hex) +
    seam(`${BACK_NECK} M150 59 Q200 84 250 59 ${CUFFS_AND_HEM}`),
};

function drawingOf(garment: Garment, side: Side) {
  if (side === 'front') return DRAWINGS[garment];
  if (!hasBack(garment)) throw new Error(`A ${garment} has no back drawing`);
  return BACKS[garment];
}

export async function renderGarmentPicture(
  garment: Garment,
  hex: string,
  width: number,
  frame: Frame = 'card',
  side: Side = 'front',
): Promise<GarmentPicture> {
  // The colour goes into the SVG markup: nothing but a hex may get there.
  if (!HEX.test(hex)) {
    throw new Error(`Not a six-digit hex colour: ${hex}`);
  }
  const height = frame === 'square' ? width : Math.round((width * 3) / 4);
  // The drawings use a 400 x 300 space; the square frame adds 50 units above and below.
  const [top, boxHeight] = frame === 'square' ? [-50, 400] : [0, 300];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${top} 400 ${boxHeight}">` +
    `<rect y="${top}" width="400" height="${boxHeight}" fill="${BACKGROUND}"/>` +
    '<ellipse cx="200" cy="272" rx="96" ry="7" fill="#1f2937" fill-opacity="0.08"/>' +
    drawingOf(garment, side)(hex) +
    '</svg>';
  const png = await sharp(Buffer.from(svg))
    .png({ palette: true, compressionLevel: 9 })
    .toBuffer();
  return {
    dataUrl: `data:image/png;base64,${png.toString('base64')}`,
    width,
    height,
    bytes: png.length,
  };
}
