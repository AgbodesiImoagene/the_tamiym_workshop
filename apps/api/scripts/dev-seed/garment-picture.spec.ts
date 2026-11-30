import sharp from 'sharp';
import {
  hasBack,
  printAreaOf,
  renderGarmentPicture,
  type Garment,
  type Side,
} from './garment-picture';

const GARMENTS: Garment[] = [
  'tee',
  'long-sleeve',
  'polo',
  'hoodie',
  'sweatshirt',
  'cap',
];

function pngSize(dataUrl: string) {
  const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bytes: bytes.length,
  };
}

const WITH_BACK = GARMENTS.filter((garment) => garment !== 'cap');
const RED = '#c8102e';
const SIZE = 400;

/** Whether a pixel of the square picture is garment red (or a seam over it). */
async function redPixels(garment: Garment, side: Side) {
  const picture = await renderGarmentPicture(
    garment,
    RED,
    SIZE,
    'square',
    side,
  );
  const { data, info } = await sharp(
    Buffer.from(picture.dataUrl.split(',')[1], 'base64'),
  )
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => {
    const offset = (y * info.width + x) * info.channels;
    const [red, green, blue] = data.subarray(offset, offset + 3);
    return red > green + 40 && red > blue + 25;
  };
}

describe('garment sides (TTW-288)', () => {
  /** Smooth sides: nothing on them limits the print area. */
  const TALL: [Garment, Side][] = [
    ['tee', 'front'],
    ['long-sleeve', 'front'],
    ...WITH_BACK.map((garment): [Garment, Side] => [garment, 'back']),
  ];

  it('gives a back to every garment but the cap', () => {
    expect(GARMENTS.filter(hasBack)).toEqual(WITH_BACK);
  });

  it.each(TALL)(
    'covers 80%% of the height of the garment on a %s %s',
    async (garment, side) => {
      // Every top has the body of the tee: shoulders to hem, a hood not counted.
      const red = await redPixels('tee', 'front');
      const rows = Array.from({ length: SIZE }, (_, y) => y).filter((y) =>
        Array.from({ length: SIZE }, (_, x) => x).some((x) => red(x, y)),
      );
      const body = rows[rows.length - 1] - rows[0] + 1;

      const ratio = (printAreaOf(garment, side).height * SIZE) / body;
      expect(ratio).toBeGreaterThan(0.78);
      expect(ratio).toBeLessThan(0.82);
    },
  );

  it.each(TALL)('does not widen the print area of a %s %s', (garment, side) => {
    expect(printAreaOf(garment, side)).toMatchObject({ x: 0.36, width: 0.28 });
  });

  it.each(TALL)(
    'keeps the print area of a %s %s between the collar and the hem seam',
    (garment, side) => {
      // In drawing units, where the square picture starts 50 above the drawing.
      const { y, height } = printAreaOf(garment, side);
      const top = y * SIZE - 50;
      // The lowest collar seam is the front one of the tee; the hem seam is drawn at 244.
      expect(top).toBeGreaterThan(76.5);
      expect(top + height * SIZE).toBeLessThan(244);
    },
  );

  it.each([
    ['polo', { x: 0.36, y: 0.5, width: 0.28, height: 0.2 }],
    ['hoodie', { x: 0.36, y: 0.39, width: 0.28, height: 0.24 }],
    ['sweatshirt', { x: 0.36, y: 0.39, width: 0.28, height: 0.24 }],
    ['cap', { x: 0.37, y: 0.37, width: 0.26, height: 0.18 }],
  ] as const)('keeps the front print area of a %s', (garment, area) => {
    expect(printAreaOf(garment)).toEqual(area);
    expect(printAreaOf(garment, 'front')).toEqual(area);
  });

  it.each(TALL)(
    'keeps the print area of a %s %s on the garment',
    async (garment, side) => {
      const red = await redPixels(garment, side);
      const area = printAreaOf(garment, side);
      for (const fx of [0, 0.5, 1]) {
        for (const fy of [0, 0.5, 1]) {
          const x = Math.round((area.x + fx * area.width) * (SIZE - 1));
          const y = Math.round((area.y + fy * area.height) * (SIZE - 1));
          expect({ x, y, onGarment: red(x, y) }).toEqual({
            x,
            y,
            onGarment: true,
          });
        }
      }
    },
  );

  it.each(WITH_BACK)(
    'draws the back of a %s differently from its front',
    async (garment) => {
      const [front, back] = await Promise.all(
        (['front', 'back'] as const).map((side) =>
          renderGarmentPicture(garment, RED, 200, 'square', side),
        ),
      );

      expect(back.dataUrl).not.toBe(front.dataUrl);
      expect(back.bytes).toBeLessThan(60_000);
    },
  );

  it('refuses to draw the back of a cap', async () => {
    await expect(
      renderGarmentPicture('cap', RED, 200, 'square', 'back'),
    ).rejects.toThrow(/back/);
  });
});

describe('garment pictures (TTW-276)', () => {
  it.each(GARMENTS)(
    'draws a %s as a small 4:3 PNG data URL',
    async (garment) => {
      const picture = await renderGarmentPicture(garment, '#0b8fbf', 800);

      expect(picture.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
      expect(pngSize(picture.dataUrl)).toMatchObject({
        width: 800,
        height: 600,
      });
      expect(picture).toMatchObject({ width: 800, height: 600 });
      expect(picture.bytes).toBe(pngSize(picture.dataUrl).bytes);
      // The list response carries one picture per product, inline.
      expect(picture.bytes).toBeLessThan(60_000);
    },
  );

  it.each(GARMENTS)(
    'keeps the print area of a %s on the garment in the square picture',
    async (garment) => {
      const size = 400;
      const picture = await renderGarmentPicture(
        garment,
        '#c8102e',
        size,
        'square',
      );
      expect(picture).toMatchObject({ width: size, height: size });
      const { data, info } = await sharp(
        Buffer.from(picture.dataUrl.split(',')[1], 'base64'),
      )
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const area = printAreaOf(garment);
      for (const fx of [0, 0.5, 1]) {
        for (const fy of [0, 0.5, 1]) {
          const x = Math.round((area.x + fx * area.width) * (size - 1));
          const y = Math.round((area.y + fy * area.height) * (size - 1));
          const offset = (y * info.width + x) * info.channels;
          const [red, green, blue] = data.subarray(offset, offset + 3);
          // Garment red or a seam over it, never the pale background.
          expect({
            x,
            y,
            onGarment: red > green + 40 && red > blue + 25,
          }).toEqual({ x, y, onGarment: true });
        }
      }
    },
  );

  it('draws a different picture for each garment', async () => {
    const pictures = await Promise.all(
      GARMENTS.map((garment) => renderGarmentPicture(garment, '#111111', 200)),
    );

    expect(new Set(pictures.map((p) => p.dataUrl)).size).toBe(GARMENTS.length);
  });

  it('uses the colour it is given, also for white', async () => {
    const [white, red] = await Promise.all(
      ['#ffffff', '#c8102e'].map((hex) =>
        renderGarmentPicture('tee', hex, 200),
      ),
    );

    expect(white.dataUrl).not.toBe(red.dataUrl);
  });

  it.each([
    'red"/><script>',
    '#ffffff"/><script>',
    'url(x)#ffffff',
    '#fff',
    '#ffffffff',
  ])('refuses %s, which is not a six-digit hex', async (colour) => {
    await expect(renderGarmentPicture('tee', colour, 200)).rejects.toThrow(
      /hex/,
    );
  });
});
