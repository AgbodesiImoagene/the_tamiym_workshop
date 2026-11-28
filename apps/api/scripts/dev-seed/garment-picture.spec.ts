import sharp from 'sharp';
import {
  printAreaOf,
  renderGarmentPicture,
  type Garment,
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
