import { sameDocument, sameScreenableContent } from './design-content-compare';

const text = (words: string, extra: object = {}) => ({
  type: 'IText',
  text: words,
  left: 1,
  fill: '#000000',
  ...extra,
});
const image = (asset: string, extra: object = {}) => ({
  type: 'Image',
  src: `https://api.test/v1/design-assets/${asset}/file`,
  data: { designAssetId: asset },
  ...extra,
});
const design = (front: object[], back: object[] = []) => ({
  version: 1,
  views: {
    front: { fabricJson: { objects: front }, layerCount: front.length },
    back: { fabricJson: { objects: back }, layerCount: back.length },
  },
});

describe('sameDocument (TTW-286)', () => {
  it('ignores the order of keys, at every depth', () => {
    expect(
      sameDocument(
        { a: 1, b: { c: [{ d: 2, e: 3 }] } },
        { b: { c: [{ e: 3, d: 2 }] }, a: 1 },
      ),
    ).toBe(true);
  });

  it('ignores a field that is undefined, as storage does', () => {
    expect(sameDocument({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  });

  it.each([
    ['a value', { a: 1 }, { a: 2 }],
    ['a type', { a: 1 }, { a: '1' }],
    ['the order of a list', { a: [1, 2] }, { a: [2, 1] }],
    ['an added field', { a: 1 }, { a: 1, b: null }],
  ])('sees a change of %s', (_name, a, b) => {
    expect(sameDocument(a, b)).toBe(false);
  });
});

describe('sameScreenableContent (TTW-286)', () => {
  const saved = design([text('Hello'), image('a1')]);

  it.each([
    [
      'layers moved, resized, recoloured and reordered',
      design([
        image('a1', { left: 90, scaleX: 3 }),
        text('Hello', { left: 40, fill: '#ff0000' }),
      ]),
    ],
    [
      'another spelling of the layer type and image address',
      design([
        text('Hello', { type: 'i-text' }),
        image('a1', { type: 'image', src: 'elsewhere' }),
      ]),
    ],
  ])('is the same with %s', (_name, changed) => {
    expect(sameScreenableContent(saved, changed)).toBe(true);
  });

  it.each([
    ['other words', design([text('Bye'), image('a1')])],
    ['another image', design([text('Hello'), image('a2')])],
    ['a text added', design([text('Hello'), text('Hello'), image('a1')])],
    ['an image removed', design([text('Hello')])],
    ['a text moved to the other side', design([image('a1')], [text('Hello')])],
    [
      'an unknown layer',
      design([text('Hello'), image('a1'), { type: 'Rect' }]),
    ],
  ])('differs with %s', (_name, changed) => {
    expect(sameScreenableContent(saved, changed)).toBe(false);
  });

  it('reads the older layer list too', () => {
    const old = (words: string) => ({
      views: { front: { layers: [{ type: 'text', content: words }] } },
    });
    expect(sameScreenableContent(old('One'), old('One'))).toBe(true);
    expect(sameScreenableContent(old('One'), old('Two'))).toBe(false);
  });

  it('compares a document with no readable views as a whole', () => {
    expect(sameScreenableContent({}, {})).toBe(true);
    expect(sameScreenableContent({ views: 'x' }, { views: 'y' })).toBe(false);
  });
});
