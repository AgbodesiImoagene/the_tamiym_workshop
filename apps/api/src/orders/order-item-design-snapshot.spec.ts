import {
  DESIGN_SNAPSHOT_VERSION,
  buildDesignSnapshot,
  faceFingerprint,
  faceFingerprintOf,
  toAdminPrintFiles,
} from './order-item-design-snapshot';

const NOW = new Date('2026-11-21T10:00:00.000Z');

const productViews = [
  {
    id: 'pv-front',
    key: 'front',
    displayName: 'Front',
    sortOrder: 0,
    printArea: { x: 0.2, y: 0.25, width: 0.6, height: 0.5 },
  },
  {
    id: 'pv-back',
    key: 'back',
    displayName: 'Back',
    sortOrder: 1,
    printArea: null,
  },
];

const imageLayer = (assetId: string, extra: Record<string, unknown> = {}) => ({
  type: 'Image',
  left: 10,
  top: 20,
  width: 400,
  height: 300,
  scaleX: 0.5,
  scaleY: 0.5,
  angle: 15,
  flipX: false,
  flipY: true,
  originX: 'left',
  originY: 'top',
  src: `https://api.example.com/v1/design-assets/${assetId}/file`,
  crossOrigin: 'use-credentials',
  data: { designAssetId: assetId, layerId: 'l-1' },
  ...extra,
});

const textLayer = (extra: Record<string, unknown> = {}) => ({
  type: 'Textbox',
  text: 'Team Tamiym',
  fontFamily: 'Inter',
  fontSize: 40,
  fontWeight: 'bold',
  fill: '#112233',
  left: 50,
  top: 60,
  width: 200,
  height: 48,
  scaleX: 1,
  scaleY: 1,
  angle: 0,
  textAlign: 'center',
  ...extra,
});

const design = (views: Record<string, unknown>) => ({
  id: 'design-1',
  name: 'My shirt',
  productId: 'product-1',
  designData: { version: 1, productId: 'product-1', views },
});

describe('buildDesignSnapshot (TTW-101)', () => {
  it('records the design, its used views, their print areas and their layers', () => {
    const snapshot = buildDesignSnapshot(
      design({
        front: {
          productViewId: 'pv-front',
          isUsed: true,
          layerCount: 2,
          fabricJson: { objects: [imageLayer('da-1'), textLayer()] },
        },
      }),
      productViews,
      NOW,
    );

    expect(snapshot).toEqual({
      version: DESIGN_SNAPSHOT_VERSION,
      capturedAt: '2026-11-21T10:00:00.000Z',
      designId: 'design-1',
      designName: 'My shirt',
      productId: 'product-1',
      views: [
        {
          key: 'front',
          displayName: 'Front',
          sortOrder: 0,
          productViewId: 'pv-front',
          printArea: { x: 0.2, y: 0.25, width: 0.6, height: 0.5 },
          layers: [
            {
              kind: 'image',
              designAssetId: 'da-1',
              left: 10,
              top: 20,
              width: 400,
              height: 300,
              scaleX: 0.5,
              scaleY: 0.5,
              angle: 15,
              flipX: false,
              flipY: true,
              originX: 'left',
              originY: 'top',
            },
            {
              kind: 'text',
              text: 'Team Tamiym',
              fontFamily: 'Inter',
              fontSize: 40,
              fontWeight: 'bold',
              fill: '#112233',
              textAlign: 'center',
              left: 50,
              top: 60,
              width: 200,
              height: 48,
              scaleX: 1,
              scaleY: 1,
              angle: 0,
            },
          ],
        },
      ],
    });
  });

  it('keeps every side that has layers, in the product order, and skips empty ones', () => {
    const snapshot = buildDesignSnapshot(
      design({
        back: {
          productViewId: 'pv-back',
          fabricJson: { objects: [textLayer({ text: 'Back' })] },
        },
        front: {
          productViewId: 'pv-front',
          fabricJson: { objects: [textLayer({ text: 'Front' })] },
        },
        sleeve: { productViewId: 'pv-sleeve', fabricJson: { objects: [] } },
      }),
      productViews,
      NOW,
    );

    expect(snapshot.views.map((v) => v.key)).toEqual(['front', 'back']);
    expect(snapshot.views[1].printArea).toBeNull();
  });

  it('copies nothing but an allowlist from a layer (no url, data blob or unknown field)', () => {
    const snapshot = buildDesignSnapshot(
      design({
        front: {
          productViewId: 'pv-front',
          fabricJson: {
            objects: [
              imageLayer('da-1', { evil: '<script>', shadow: null }),
              textLayer({ styles: { 0: { 0: { fill: 'red' } } } }),
            ],
          },
        },
      }),
      productViews,
      NOW,
    );

    const serialised = JSON.stringify(snapshot);
    expect(serialised).not.toContain('script');
    expect(serialised).not.toContain('https://');
    expect(serialised).not.toContain('crossOrigin');
    expect(serialised).not.toContain('styles');
  });

  it('drops an image layer that names no design asset rather than invent one', () => {
    const snapshot = buildDesignSnapshot(
      design({
        front: {
          productViewId: 'pv-front',
          fabricJson: { objects: [imageLayer('da-1', { data: {} })] },
        },
      }),
      productViews,
      NOW,
    );
    expect(snapshot.views).toEqual([]);
  });

  it('reads the legacy `layers` list when a view has no fabricJson', () => {
    const snapshot = buildDesignSnapshot(
      design({
        front: { productViewId: 'pv-front', layers: [textLayer()] },
      }),
      productViews,
      NOW,
    );
    expect(snapshot.views[0].layers).toHaveLength(1);
  });

  // The workshop adds text as a Fabric IText, which serialises as `IText`. The save-time
  // validator accepts every spelling below, so the frozen copy must too: a layer that
  // passed validation and is then dropped would print a blank shirt.
  it.each(['IText', 'i-text', 'itext', 'Textbox', 'textbox', 'Text', 'text'])(
    'keeps a text layer of type %s, the spellings the save-time validator accepts',
    (type) => {
      const snapshot = buildDesignSnapshot(
        design({
          front: {
            productViewId: 'pv-front',
            fabricJson: { objects: [textLayer({ type })] },
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views).toHaveLength(1);
      expect(snapshot.views[0].layers).toEqual([
        expect.objectContaining({ kind: 'text', text: 'Team Tamiym' }),
      ]);
    },
  );

  it.each(['Image', 'image', 'IMAGE'])(
    'keeps an image layer of type %s',
    (type) => {
      const snapshot = buildDesignSnapshot(
        design({
          front: {
            productViewId: 'pv-front',
            fabricJson: { objects: [imageLayer('da-1', { type })] },
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views[0].layers).toEqual([
        expect.objectContaining({ kind: 'image', designAssetId: 'da-1' }),
      ]);
    },
  );

  describe('keeps what the real workshop saves (second review of TTW-101)', () => {
    /** Exactly what `TextTool` hands to the canvas, plus what Fabric adds when it serialises. */
    const workshopText = (extra: Record<string, unknown> = {}) => ({
      type: 'IText',
      text: 'Choir 2026',
      fontFamily: 'Inter',
      fontSize: 24,
      fontWeight: 'bold',
      fontStyle: 'italic',
      fill: '#000000',
      textAlign: 'center',
      left: 50,
      top: 50,
      width: 180,
      height: 27,
      scaleX: 1,
      scaleY: 1,
      angle: 12,
      originX: 'left',
      originY: 'top',
      selectable: true,
      editable: true,
      ...extra,
    });
    const front = (objects: unknown[]) =>
      design({
        front: { productViewId: 'pv-front', fabricJson: { objects } },
      });

    it('keeps the italic of a text, which every text of the editor carries', () => {
      const [layer] = buildDesignSnapshot(
        front([workshopText()]),
        productViews,
        NOW,
      ).views[0].layers;
      expect(layer).toMatchObject({ kind: 'text', fontStyle: 'italic' });
    });

    it('keeps the decoration, spacing, line height, opacity and outline of a text', () => {
      const [layer] = buildDesignSnapshot(
        front([
          workshopText({
            underline: true,
            linethrough: true,
            overline: true,
            charSpacing: 120,
            lineHeight: 1.4,
            opacity: 0.5,
            stroke: '#ff0000',
            strokeWidth: 2,
            textBackgroundColor: '#ffff00',
            skewX: 5,
            skewY: 3,
          }),
        ]),
        productViews,
        NOW,
      ).views[0].layers;
      expect(layer).toMatchObject({
        underline: true,
        linethrough: true,
        overline: true,
        charSpacing: 120,
        lineHeight: 1.4,
        opacity: 0.5,
        stroke: '#ff0000',
        strokeWidth: 2,
        textBackgroundColor: '#ffff00',
        skewX: 5,
        skewY: 3,
      });
    });

    it('keeps the crop and the opacity of an image', () => {
      const [layer] = buildDesignSnapshot(
        front([imageLayer('da-1', { cropX: 10, cropY: 20, opacity: 0.8 })]),
        productViews,
        NOW,
      ).views[0].layers;
      expect(layer).toMatchObject({
        kind: 'image',
        cropX: 10,
        cropY: 20,
        opacity: 0.8,
      });
    });

    it('does not print a layer the customer hid', () => {
      const snapshot = buildDesignSnapshot(
        front([
          workshopText({ text: 'Hidden', visible: false }),
          workshopText({ text: 'Shown' }),
        ]),
        productViews,
        NOW,
      );
      expect(snapshot.views[0].layers).toEqual([
        expect.objectContaining({ text: 'Shown' }),
      ]);
    });

    it('finds a side by its product view id when its key is no longer the product view key', () => {
      const snapshot = buildDesignSnapshot(
        design({
          'renamed-side': {
            productViewId: 'pv-back',
            fabricJson: { objects: [workshopText({ text: 'Moved' })] },
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views).toHaveLength(1);
      expect(snapshot.views[0]).toMatchObject({
        key: 'back',
        productViewId: 'pv-back',
      });
      expect(snapshot.views[0].layers[0]).toMatchObject({ text: 'Moved' });
    });

    it('does not take one side twice when both its key and its id match', () => {
      const snapshot = buildDesignSnapshot(
        design({
          front: {
            productViewId: 'pv-front',
            fabricJson: { objects: [workshopText()] },
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views).toHaveLength(1);
    });

    it('reads `content` when a legacy layer has no `text`', () => {
      const snapshot = buildDesignSnapshot(
        design({
          front: {
            productViewId: 'pv-front',
            layers: [workshopText({ text: undefined, content: 'Legacy' })],
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views[0].layers[0]).toMatchObject({ text: 'Legacy' });
    });

    it('uses the legacy list when fabricJson is present but empty', () => {
      const snapshot = buildDesignSnapshot(
        design({
          front: {
            productViewId: 'pv-front',
            fabricJson: { objects: [] },
            layers: [workshopText({ text: 'From layers' })],
          },
        }),
        productViews,
        NOW,
      );
      expect(snapshot.views[0].layers[0]).toMatchObject({
        text: 'From layers',
      });
    });
  });

  it('does not keep a layer type the validator refuses', () => {
    const snapshot = buildDesignSnapshot(
      design({
        front: {
          productViewId: 'pv-front',
          fabricJson: { objects: [textLayer({ type: 'Path' })] },
        },
      }),
      productViews,
      NOW,
    );
    expect(snapshot.views).toEqual([]);
  });

  it('gives an empty snapshot for an empty design', () => {
    const snapshot = buildDesignSnapshot(
      { id: 'd', name: 'Blank', productId: 'p', designData: {} },
      productViews,
      NOW,
    );
    expect(snapshot.views).toEqual([]);
  });

  it('is a copy: later changes to the live design data do not reach it', () => {
    const live = design({
      front: {
        productViewId: 'pv-front',
        fabricJson: { objects: [textLayer({ text: 'Before' })] },
      },
    });
    const snapshot = buildDesignSnapshot(live, productViews, NOW);

    (
      (live.designData.views.front as { fabricJson: { objects: unknown[] } })
        .fabricJson.objects[0] as { text: string }
    ).text = 'After';

    expect(JSON.stringify(snapshot)).toContain('Before');
    expect(JSON.stringify(snapshot)).not.toContain('After');
  });
});

describe('toAdminPrintFiles (TTW-101)', () => {
  const snapshot = buildDesignSnapshot(
    design({
      front: {
        productViewId: 'pv-front',
        fabricJson: { objects: [imageLayer('da-1'), textLayer()] },
      },
    }),
    productViews,
    NOW,
  );

  it('adds the file facts and the two admin paths to each image layer', () => {
    const files = toAdminPrintFiles(
      snapshot,
      new Map([
        [
          'da-1',
          {
            mimeType: 'image/png',
            bytes: 123456,
            width: 3000,
            height: 2000,
            status: 'READY',
          },
        ],
      ]),
    );

    expect(files).toMatchObject({
      designName: 'My shirt',
      capturedAt: '2026-11-21T10:00:00.000Z',
    });
    const [image, text] = files!.views[0].layers;
    expect(image).toMatchObject({
      kind: 'image',
      designAssetId: 'da-1',
      previewPath: '/design-assets/da-1/file?variant=display',
      originalLinkPath: '/design-assets/da-1/link?variant=original',
      file: {
        mimeType: 'image/png',
        bytes: 123456,
        width: 3000,
        height: 2000,
        status: 'READY',
      },
    });
    expect(text).toMatchObject({ kind: 'text', text: 'Team Tamiym' });
    expect(text).not.toHaveProperty('previewPath');
  });

  it('says so when the file is gone instead of failing the whole order page', () => {
    const files = toAdminPrintFiles(snapshot, new Map());
    expect(files!.views[0].layers[0]).toMatchObject({
      kind: 'image',
      file: null,
    });
  });

  it('is null for an item without a snapshot, an unknown version or junk', () => {
    expect(toAdminPrintFiles(null, new Map())).toBeNull();
    expect(toAdminPrintFiles(undefined, new Map())).toBeNull();
    expect(toAdminPrintFiles({ version: 99 }, new Map())).toBeNull();
    expect(toAdminPrintFiles('nope', new Map())).toBeNull();
  });
});

describe('print file of a face (TTW-384)', () => {
  const file = { sha256: 'a'.repeat(64), width: 1200, height: 1000 };
  const data = design({
    front: {
      productViewId: 'pv-front',
      fabricJson: { objects: [imageLayer('da-1')] },
    },
  });
  // The fingerprint a print file carries when it was drawn from exactly this face.
  const plain = buildDesignSnapshot(data, productViews, NOW).views[0];
  const fingerprint = faceFingerprint(plain.layers, plain.printArea);

  it('freezes the print file of a face by its hash, and only for faces that have one', () => {
    const snapshot = buildDesignSnapshot(
      data,
      productViews,
      NOW,
      new Map([
        ['front', { ...file, fingerprint }],
        ['back', { ...file, sha256: 'b'.repeat(64), fingerprint }],
      ]),
    );
    expect(snapshot.views).toHaveLength(1);
    expect(snapshot.views[0].printFile).toEqual(file);
  });

  it('leaves the face without a print file when none was uploaded', () => {
    const snapshot = buildDesignSnapshot(data, productViews, NOW);
    expect(snapshot.views[0]).not.toHaveProperty('printFile');
  });

  it('does not freeze a print file drawn from another version of the face', () => {
    const edited = design({
      front: {
        productViewId: 'pv-front',
        fabricJson: { objects: [imageLayer('da-1'), imageLayer('da-2')] },
      },
    });
    const snapshot = buildDesignSnapshot(
      edited,
      productViews,
      NOW,
      new Map([['front', { ...file, fingerprint }]]),
    );
    expect(snapshot.views[0]).not.toHaveProperty('printFile');
  });

  it('does not freeze a print file when the print area changed, or when it has no fingerprint', () => {
    const moved = productViews.map((view) => ({
      ...view,
      printArea: view.printArea
        ? { ...view.printArea, x: view.printArea.x + 0.1 }
        : { x: 0.3, y: 0.3, width: 0.2, height: 0.2 },
    }));
    expect(
      buildDesignSnapshot(
        data,
        moved,
        NOW,
        new Map([['front', { ...file, fingerprint }]]),
      ).views[0],
    ).not.toHaveProperty('printFile');
    expect(
      buildDesignSnapshot(
        data,
        productViews,
        NOW,
        new Map([['front', { ...file, fingerprint: null }]]),
      ).views[0],
    ).not.toHaveProperty('printFile');
  });

  it('gives the admin a path per face, and null when the face has none', () => {
    const withFile = buildDesignSnapshot(
      data,
      productViews,
      NOW,
      new Map([['front', { ...file, fingerprint }]]),
    );
    expect(
      toAdminPrintFiles(withFile, new Map(), 'item-1')!.views[0],
    ).toMatchObject({
      printFilePath: '/admin/orders/items/item-1/print-files/front',
      printFile: file,
    });
    const without = buildDesignSnapshot(data, productViews, NOW);
    expect(
      toAdminPrintFiles(without, new Map(), 'item-1')!.views[0].printFilePath,
    ).toBeNull();
  });

  it('computes the same fingerprint from the stored design as from the frozen layers', () => {
    expect(faceFingerprintOf(data.designData, 'front', plain.printArea)).toBe(
      fingerprint,
    );
  });
});
