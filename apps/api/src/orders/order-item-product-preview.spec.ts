import {
  buildProductPreview,
  pickProductPhoto,
  type PreviewImageRow,
  type PreviewViewRow,
} from './order-item-product-preview';

const photo = (
  id: string,
  variantId: string | null,
  url: string | null,
  sortOrder = 0,
): PreviewImageRow => ({ id, variantId, sortOrder, url });

describe('pickProductPhoto (TTW-305)', () => {
  it('prefers a photo of the ordered variant', () => {
    expect(
      pickProductPhoto(
        [photo('a', null, '/shared.webp'), photo('b', 'v1', '/v1.webp')],
        'v1',
      ),
    ).toBe('/v1.webp');
  });

  it("falls back to a shared photo, never another variant's photo", () => {
    expect(
      pickProductPhoto(
        [photo('a', 'v2', '/other.webp'), photo('b', null, '/shared.webp')],
        'v1',
      ),
    ).toBe('/shared.webp');
  });

  it('shows nothing rather than a photo of another variant', () => {
    expect(
      pickProductPhoto([photo('a', 'v2', '/other.webp')], 'v1'),
    ).toBeNull();
  });

  it('skips images with no usable address and respects sort order', () => {
    expect(
      pickProductPhoto(
        [
          photo('a', null, null, 0),
          photo('c', null, '/late.webp', 5),
          photo('b', null, '/early.webp', 1),
        ],
        'v1',
      ),
    ).toBe('/early.webp');
  });
});

describe('pickProductPhoto, same colour (TTW-305 review)', () => {
  it('uses the photo of another size of the ordered colour', () => {
    // Photos are often uploaded on one variant per colour: 'Navy / S' for an order of 'Navy / M'.
    expect(
      pickProductPhoto(
        [
          photo('a', 'navy-s', '/navy.webp'),
          photo('b', 'white-s', '/white.webp'),
        ],
        'navy-m',
        ['navy-s', 'navy-m'],
      ),
    ).toBe('/navy.webp');
  });

  it('prefers the ordered variant, then its colour, then a shared photo', () => {
    const images = [
      photo('a', null, '/shared.webp'),
      photo('b', 'navy-s', '/navy-s.webp'),
      photo('c', 'navy-m', '/navy-m.webp'),
    ];
    expect(pickProductPhoto(images, 'navy-m', ['navy-s', 'navy-m'])).toBe(
      '/navy-m.webp',
    );
    expect(
      pickProductPhoto(images.slice(0, 2), 'navy-m', ['navy-s', 'navy-m']),
    ).toBe('/navy-s.webp');
    expect(
      pickProductPhoto(images.slice(0, 1), 'navy-m', ['navy-s', 'navy-m']),
    ).toBe('/shared.webp');
  });

  it('never takes the photo of another colour', () => {
    expect(
      pickProductPhoto([photo('a', 'white-s', '/white.webp')], 'navy-m', [
        'navy-s',
        'navy-m',
      ]),
    ).toBeNull();
  });
});

describe('buildProductPreview (TTW-305)', () => {
  it('keeps only the sides asked for', () => {
    const two: PreviewViewRow[] = [
      { id: 'front', templateLayers: [], effects: [] },
      { id: 'back', templateLayers: [], effects: [] },
    ];
    const preview = buildProductPreview({
      views: two,
      onlyViewIds: ['back'],
      optionValueIds: [],
      images: [],
      variantId: 'v1',
    });
    expect(preview.views.map((v) => v.productViewId)).toEqual(['back']);
  });

  it('keeps no side when the item has no design, but still gives the photo', () => {
    const preview = buildProductPreview({
      views: [{ id: 'front', templateLayers: [], effects: [] }],
      onlyViewIds: [],
      optionValueIds: [],
      images: [photo('a', null, '/shared.webp')],
      variantId: 'v1',
    });
    expect(preview).toEqual({ photoUrl: '/shared.webp', views: [] });
  });

  const views: PreviewViewRow[] = [
    {
      id: 'view-front',
      templateLayers: [
        {
          id: 'top',
          blendMode: 'MULTIPLY',
          opacity: 0.8,
          zIndex: 2,
          imageUrl: '/shade.webp',
        },
        {
          id: 'base',
          blendMode: 'NORMAL',
          opacity: 1,
          zIndex: 1,
          imageUrl: '/shirt.webp',
        },
        {
          id: 'empty',
          blendMode: 'NORMAL',
          opacity: 1,
          zIndex: 3,
          imageUrl: null,
        },
      ],
      effects: [
        {
          optionValueId: 'black',
          templateLayerId: 'base',
          effectType: 'TINT',
          tintHex: '#111111',
          replacementImageUrl: null,
        },
        {
          optionValueId: 'white',
          templateLayerId: 'base',
          effectType: 'REPLACE_IMAGE',
          tintHex: null,
          replacementImageUrl: '/white-shirt.webp',
        },
      ],
    },
  ];

  it('orders the layers from the back and drops layers without an image', () => {
    const preview = buildProductPreview({
      views,
      optionValueIds: [],
      images: [],
      variantId: 'v1',
    });
    expect(preview.views[0].templateLayers.map((l) => l.id)).toEqual([
      'base',
      'top',
    ]);
  });

  it('applies the tint of the ordered colour only', () => {
    const preview = buildProductPreview({
      views,
      optionValueIds: ['black', 'xl'],
      images: [],
      variantId: 'v1',
    });
    expect(preview.views[0].templateLayers[0]).toMatchObject({
      id: 'base',
      imageUrl: '/shirt.webp',
      tintHex: '#111111',
    });
    expect(preview.views[0].templateLayers[1].tintHex).toBeNull();
  });

  it('swaps the image of the ordered colour when the effect replaces it', () => {
    const preview = buildProductPreview({
      views,
      optionValueIds: ['white'],
      images: [],
      variantId: 'v1',
    });
    expect(preview.views[0].templateLayers[0]).toMatchObject({
      imageUrl: '/white-shirt.webp',
      tintHex: null,
    });
  });

  it('keeps the plain layer when the ordered colour has no effect', () => {
    const preview = buildProductPreview({
      views,
      optionValueIds: ['green'],
      images: [],
      variantId: 'v1',
    });
    expect(preview.views[0].templateLayers[0]).toMatchObject({
      imageUrl: '/shirt.webp',
      tintHex: null,
    });
  });

  it('carries the photo, and an empty preview for a product without views', () => {
    const preview = buildProductPreview({
      views: [],
      optionValueIds: [],
      images: [photo('a', null, '/shared.webp')],
      variantId: 'v1',
    });
    expect(preview).toEqual({ photoUrl: '/shared.webp', views: [] });
  });
});
