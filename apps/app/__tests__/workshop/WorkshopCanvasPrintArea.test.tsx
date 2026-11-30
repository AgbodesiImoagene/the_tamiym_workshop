/**
 * TTW-283: the whole product stays visible; only the customer's layers are clipped to the print
 * area. The fake canvas writes a clip path into the saved object the way Fabric v7 does: on a
 * canvas or on an object, unless the clip path is `excludeFromExport`.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import type { MutableRefObject } from 'react';
import type { FabricJson, PrintArea, TemplateLayer } from '@/lib/designs';

jest.mock('fabric', () => {
  class FakeObject {
    [key: string]: unknown;
    constructor(props: Record<string, unknown> = {}) {
      Object.assign(this, props);
      this.data = { ...((props.data as object | undefined) ?? {}) };
    }
    set(props: Record<string, unknown>) {
      Object.assign(this, props);
    }
    toObject(): Record<string, unknown> {
      const { clipPath, ...rest } = this;
      const clip = clipPath as { excludeFromExport?: boolean } | undefined;
      return JSON.parse(
        JSON.stringify(clip && !clip.excludeFromExport ? { ...rest, clipPath: clip } : rest)
      );
    }
  }

  class FakeCanvas {
    objects: FakeObject[] = [];
    clipPath?: { excludeFromExport?: boolean };
    constructor() {
      (globalThis as { __fakeCanvas?: FakeCanvas }).__fakeCanvas = this;
    }
    handlers: Record<string, (() => void)[]> = {};
    on(name: string, handler: () => void) {
      (this.handlers[name] ??= []).push(handler);
    }
    off() {}
    fire(name: string) {
      (this.handlers[name] ?? []).forEach((h) => h());
    }
    add(...items: FakeObject[]) {
      this.objects.push(...items);
      this.fire('object:added');
    }
    remove(...items: FakeObject[]) {
      this.objects = this.objects.filter((o) => !items.includes(o));
      this.fire('object:removed');
    }
    getObjects() {
      return [...this.objects];
    }
    getActiveObject() {
      return null;
    }
    getActiveObjects() {
      return [];
    }
    setActiveObject() {}
    discardActiveObject() {}
    sendObjectToBack = jest.fn();
    requestRenderAll = jest.fn();
    renderAll = jest.fn();
    dispose = jest.fn();
    toDataURL = jest.fn();
    toObject() {
      const clip = this.clipPath;
      return {
        version: 'test',
        objects: this.objects.map((o) => o.toObject()),
        ...(clip && !clip.excludeFromExport ? { clipPath: { ...clip } } : {}),
      };
    }
  }

  class FakeIText extends FakeObject {
    constructor(text: string, opts: Record<string, unknown>) {
      super({ ...opts, type: 'i-text', text });
    }
  }

  return {
    Canvas: FakeCanvas,
    Rect: FakeObject,
    IText: FakeIText,
    FabricImage: {
      fromURL: jest.fn(async (src: string) => new FakeObject({ type: 'image', src })),
    },
    util: {
      enlivenObjects: jest.fn(async (items: Record<string, unknown>[]) =>
        items.map((o) => new FakeObject(o))
      ),
    },
  };
});

import WorkshopCanvas from '@/components/workshop/WorkshopCanvas';
import type { WorkshopCanvasControls } from '@/components/workshop/WorkshopCanvas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fake = any;
const getCanvas = (): Fake => (globalThis as { __fakeCanvas?: Fake }).__fakeCanvas;

const PRINT_AREA: PrintArea = {
  id: 'pa-1',
  x: 0.3,
  y: 0.25,
  width: 0.4,
  height: 0.5,
  rotationAllowed: true,
  maxLayers: null,
  maxColors: null,
};

/** The print area above on the 600 px canvas, placed by its top-left corner. */
const EXPECTED_CLIP = {
  left: 180,
  top: 150,
  width: 240,
  height: 300,
  originX: 'left',
  originY: 'top',
  absolutePositioned: true,
  excludeFromExport: true,
};

const PHOTO: TemplateLayer = {
  id: 'photo',
  key: 'base',
  displayName: 'Product picture',
  layerType: 'BASE',
  imageUrl: 'https://cdn.example.com/tee.png',
  zIndex: 0,
  blendMode: 'NORMAL',
  opacity: 1,
  meta: null,
};

async function setup({
  printArea = PRINT_AREA,
  fabricJson = { objects: [] },
}: { printArea?: PrintArea | null; fabricJson?: FabricJson } = {}) {
  const controlRef: MutableRefObject<WorkshopCanvasControls | null> = { current: null };
  const onLayersChange = jest.fn();
  render(
    <WorkshopCanvas
      viewKey="front"
      printArea={printArea}
      templateLayers={[PHOTO]}
      activeEffects={[]}
      fabricJson={fabricJson}
      onLayersChange={onLayersChange}
      controlRef={controlRef}
    />
  );
  await waitFor(() => expect(controlRef.current).not.toBeNull());
  const controls = controlRef.current as WorkshopCanvasControls;
  const layers = (): Fake[] =>
    getCanvas()
      .getObjects()
      .filter((o: Fake) => !o.data?.isTemplateLayer);
  const photo = (): Fake =>
    getCanvas()
      .getObjects()
      .find((o: Fake) => o.data?.isTemplateLayer);
  const lastSaved = (): FabricJson => onLayersChange.mock.calls.at(-1)?.[0];
  const addText = () =>
    act(() => controls.addText({ type: 'i-text', text: 'Hello', left: 300, top: 300 }));

  return { controls, layers, photo, lastSaved, addText };
}

describe('WorkshopCanvas print area (TTW-283)', () => {
  beforeEach(() => {
    delete (globalThis as { __fakeCanvas?: unknown }).__fakeCanvas;
  });

  it('leaves the whole product visible: no clip on the canvas or on the product picture', async () => {
    const { photo } = await setup();

    expect(getCanvas().clipPath).toBeUndefined();
    expect(photo()).toBeDefined();
    expect(photo().clipPath).toBeUndefined();
  });

  it('clips an added text and an added image to the print area', async () => {
    const { controls, layers, addText } = await setup();

    await addText();
    await act(() =>
      controls.addImage({ type: 'image', src: 'https://cdn.example.com/a.png', data: {} })
    );

    expect(layers()).toHaveLength(2);
    for (const layer of layers()) expect(layer.clipPath).toMatchObject(EXPECTED_CLIP);
  });

  it('clips the layers of a saved design when it is opened', async () => {
    const { layers } = await setup({ fabricJson: { objects: [{ type: 'i-text', text: 'Old' }] } });

    expect(layers()).toHaveLength(1);
    expect(layers()[0].clipPath).toMatchObject(EXPECTED_CLIP);
  });

  it('clips the layers brought back by undo and redo', async () => {
    const { controls, layers, addText } = await setup();
    await addText();

    await act(() => controls.undo());
    expect(layers()).toHaveLength(0);
    await act(() => controls.redo());

    expect(layers()).toHaveLength(1);
    expect(layers()[0].clipPath).toMatchObject(EXPECTED_CLIP);
  });

  it('saves no clip path, which the server refuses', async () => {
    const { lastSaved, addText } = await setup();
    await addText();

    expect(lastSaved().objects).toHaveLength(1);
    expect(JSON.stringify(lastSaved())).not.toContain('clipPath');
  });

  it('clips nothing and draws no outline without a print area', async () => {
    const { layers, addText } = await setup({ printArea: null });
    await addText();

    expect(layers()[0].clipPath).toBeUndefined();
    expect(screen.queryByTestId('print-area-outline')).toBeNull();
  });

  it('outlines the print area in the editor, without catching the pointer', async () => {
    await setup();

    const outline = screen.getByTestId('print-area-outline');
    expect(outline).toHaveStyle({ left: '180px', top: '150px', width: '240px', height: '300px' });
    expect(outline).toHaveClass('pointer-events-none', 'border-dashed');
    expect(outline).toHaveAttribute('aria-hidden', 'true');
  });

  it('clips the saved layers on a read-only canvas too (the shared design page)', async () => {
    render(
      <WorkshopCanvas
        viewKey="front"
        printArea={PRINT_AREA}
        templateLayers={[]}
        activeEffects={[]}
        fabricJson={{ objects: [{ type: 'i-text', text: 'Shared' }] }}
        readOnly
      />
    );

    await waitFor(() => expect(getCanvas().getObjects()).toHaveLength(1));
    expect(getCanvas().clipPath).toBeUndefined();
    expect(getCanvas().getObjects()[0].clipPath).toMatchObject(EXPECTED_CLIP);
  });

  it('draws no outline on a read-only canvas', () => {
    render(
      <WorkshopCanvas
        viewKey="front"
        printArea={PRINT_AREA}
        templateLayers={[]}
        activeEffects={[]}
        fabricJson={{ objects: [] }}
        readOnly
      />
    );

    expect(screen.queryByTestId('print-area-outline')).toBeNull();
  });
});
