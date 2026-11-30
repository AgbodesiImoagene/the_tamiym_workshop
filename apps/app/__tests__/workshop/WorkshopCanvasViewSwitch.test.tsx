/**
 * TTW-284: changing the open product side rebuilds the canvas. The fake canvas moves the DOM
 * node the way Fabric v7 does: it wraps the canvas element in its own `div` and gives it back on
 * `dispose`. React must not try to remove a node it no longer holds.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { useState, type MutableRefObject } from 'react';
import type { FabricJson, TemplateLayer } from '@/lib/designs';

jest.mock('fabric', () => {
  class FakeCanvas {
    objects: unknown[] = [];
    active: unknown = null;
    handlers: Record<string, (() => void)[]> = {};
    wrapper: HTMLDivElement;
    constructor(public element: HTMLCanvasElement) {
      this.wrapper = document.createElement('div');
      this.wrapper.setAttribute('data-fabric', 'wrapper');
      element.parentNode?.replaceChild(this.wrapper, element);
      this.wrapper.append(element, document.createElement('canvas'));
      (globalThis as { __canvases?: FakeCanvas[] }).__canvases?.push(this);
    }
    on(name: string, handler: () => void) {
      (this.handlers[name] ??= []).push(handler);
    }
    off() {}
    fire(name: string) {
      (this.handlers[name] ?? []).forEach((handler) => handler());
    }
    getActiveObject() {
      return this.active;
    }
    add(...items: unknown[]) {
      this.objects.push(...items);
      this.fire('object:added');
    }
    sendObjectToBack() {}
    remove() {}
    getObjects() {
      return [...this.objects];
    }
    requestRenderAll() {}
    renderAll() {}
    toObject() {
      return { version: 'test', objects: [] };
    }
    dispose() {
      this.wrapper.parentNode?.replaceChild(this.element, this.wrapper);
    }
  }

  return {
    Canvas: FakeCanvas,
    FabricImage: {
      // The test decides when the product picture arrives (see `holdPicture`).
      fromURL: jest.fn(async (url: string) => {
        await (globalThis as { __pictures?: Record<string, Promise<void>> }).__pictures?.[url];
        return {
          set(props: Record<string, unknown>) {
            Object.assign(this, props);
          },
        };
      }),
    },
    util: {
      enlivenObjects: jest.fn(async (items: Record<string, unknown>[]) =>
        items.map((item) => ({
          ...item,
          set(props: Record<string, unknown>) {
            Object.assign(this, props);
          },
          toObject(this: Record<string, unknown>) {
            return { type: this.type, text: this.text };
          },
        }))
      ),
    },
  };
});

import WorkshopCanvas from '@/components/workshop/WorkshopCanvas';
import type { WorkshopCanvasControls } from '@/components/workshop/WorkshopCanvas';

const canvases = () =>
  (globalThis as unknown as { __canvases: { objects: { text?: string }[] }[] }).__canvases;

const layers = (text: string): FabricJson => ({ objects: [{ type: 'i-text', text }] });

function view(viewKey: string) {
  return (
    <WorkshopCanvas
      viewKey={viewKey}
      printArea={null}
      templateLayers={[]}
      activeEffects={[]}
      fabricJson={layers(viewKey)}
    />
  );
}

describe('WorkshopCanvas view change (TTW-284)', () => {
  beforeEach(() => {
    (globalThis as { __canvases?: unknown[] }).__canvases = [];
  });

  it('switches sides several times, each time on a new canvas holding that side', async () => {
    const { container, rerender, unmount } = render(view('front'));

    for (const [index, side] of ['front', 'back', 'front', 'back'].entries()) {
      if (index > 0) rerender(view(side));
      await waitFor(() => expect(canvases()).toHaveLength(index + 1));
      await waitFor(() => expect(canvases()[index].objects.map((o) => o.text)).toEqual([side]));
      // One Fabric wrapper in the page: the previous one is gone.
      expect(container.querySelectorAll('[data-fabric="wrapper"]')).toHaveLength(1);
    }

    expect(() => unmount()).not.toThrow();
  });

  it('ends the text being typed on the canvas and reports it', async () => {
    const controlRef: MutableRefObject<WorkshopCanvasControls | null> = { current: null };
    const onLayersChange = jest.fn();
    render(
      <WorkshopCanvas
        viewKey="front"
        printArea={null}
        templateLayers={[]}
        activeEffects={[]}
        fabricJson={layers('Typed')}
        onLayersChange={onLayersChange}
        controlRef={controlRef}
      />
    );
    await waitFor(() => expect(controlRef.current).not.toBeNull());
    // What Fabric does on a text the customer is typing in: nothing is reported until it ends.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const canvas = canvases()[0] as any;
    const text = canvas.objects[0];
    text.text = 'Changed';
    text.isEditing = true;
    text.exitEditing = () => {
      text.isEditing = false;
      canvas.fire('object:modified');
    };
    canvas.active = text;

    act(() => controlRef.current?.finishTextEditing());

    expect(text.isEditing).toBe(false);
    expect(onLayersChange.mock.calls.at(-1)?.[0].objects).toEqual([
      expect.objectContaining({ text: 'Changed' }),
    ]);
  });
});

/** A promise the test resolves when it wants the load to finish. */
function gate() {
  let open!: () => void;
  const closed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { closed, open };
}

const picture = (side: string): TemplateLayer => ({
  id: `picture-${side}`,
  key: 'base',
  displayName: 'Product picture',
  layerType: 'BASE',
  imageUrl: `https://cdn.example.com/${side}.png`,
  zIndex: 0,
  blendMode: 'NORMAL',
  opacity: 1,
  meta: null,
});

const PICTURES = { front: [picture('front')], back: [picture('back')] };
type Side = keyof typeof PICTURES;
// Stable, as the editor gives them: a new array would load the picture again.
const NO_EFFECTS: never[] = [];

/** Holds the design the way the editor does, and records everything the canvas reports. */
function renderSides() {
  const reports: { side: Side; texts: unknown[] }[] = [];
  const history = jest.fn();
  const design: Record<Side, FabricJson> = { front: layers('front'), back: layers('back') };

  function Sides({ side }: { side: Side }) {
    const [, setVersion] = useState(0);
    return (
      <WorkshopCanvas
        viewKey={side}
        printArea={null}
        templateLayers={PICTURES[side]}
        activeEffects={NO_EFFECTS}
        fabricJson={design[side]}
        onHistoryChange={history}
        onLayersChange={(json) => {
          design[side] = json;
          reports.push({ side, texts: json.objects.map((o) => o.text) });
          setVersion((v) => v + 1);
        }}
      />
    );
  }

  const view = render(<Sides side="front" />);
  const open = (side: Side) => view.rerender(<Sides side={side} />);
  const texts = (side: Side) => design[side].objects.map((o) => o.text);
  return { open, texts, reports, history };
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const holdPicture = (side: Side, closed: Promise<void>) => {
  (globalThis as { __pictures?: Record<string, Promise<void>> }).__pictures = {
    [PICTURES[side][0].imageUrl as string]: closed,
  };
};

describe('WorkshopCanvas view change while a side is still loading (TTW-284)', () => {
  beforeEach(() => {
    (globalThis as { __canvases?: unknown[] }).__canvases = [];
    delete (globalThis as { __pictures?: unknown }).__pictures;
  });

  it('ignores the product picture of the side the customer left, arriving late', async () => {
    const slow = gate();
    holdPicture('front', slow.closed);
    const { open, texts, reports, history } = renderSides();
    await waitFor(() => expect(canvases()).toHaveLength(1));

    open('back');
    await waitFor(() => expect(texts('back')).toEqual(['back']));
    await waitFor(() => expect(reports.at(-1)?.side).toBe('back'));
    await act(async () => slow.open());
    await settle();

    expect(texts('back')).toEqual(['back']);
    expect(texts('front')).toEqual(['front']);
    expect(history).toHaveBeenLastCalledWith({ canUndo: false, canRedo: false });
  });

  it('keeps the layers of a side left before they finished loading', async () => {
    const slow = gate();
    const enliven = jest.mocked(
      (jest.requireMock('fabric') as { util: { enlivenObjects: jest.Mock } }).util.enlivenObjects
    );
    const load = enliven.getMockImplementation()!;
    enliven.mockImplementationOnce(async (items: unknown) => {
      await slow.closed;
      return load(items);
    });
    const { open, texts, reports } = renderSides();
    // The picture of the front is on the canvas; its layers are still on their way.
    await waitFor(() => expect(canvases()[0]?.objects).toHaveLength(1));

    open('back');
    await act(async () => slow.open());
    await settle();
    open('front');
    await waitFor(() => expect(canvases()).toHaveLength(3));
    await settle();

    expect(texts('front')).toEqual(['front']);
    expect(reports.filter((r) => r.texts.length === 0)).toEqual([]);
  });
});

/** TTW-284: a layer Fabric cannot load (an image that does not download) must not be erased. */
describe('WorkshopCanvas when a saved layer cannot be loaded (TTW-284)', () => {
  const MESSAGE = 'Some artwork could not be loaded. Reload the page to try again.';
  const enliven = () =>
    (jest.requireMock('fabric') as { util: { enlivenObjects: jest.Mock } }).util.enlivenObjects;
  const saved: FabricJson = {
    objects: [
      { type: 'image', text: 'picture' },
      { type: 'i-text', text: 'words' },
    ],
  };

  beforeEach(() => {
    (globalThis as { __canvases?: unknown[] }).__canvases = [];
    delete (globalThis as { __pictures?: unknown }).__pictures;
  });

  function renderSaved() {
    const controlRef: MutableRefObject<WorkshopCanvasControls | null> = { current: null };
    const onLayersChange = jest.fn();
    const onReadyChange = jest.fn();
    const element = (viewKey: string) => (
      <WorkshopCanvas
        viewKey={viewKey}
        printArea={null}
        templateLayers={PICTURES.front}
        activeEffects={NO_EFFECTS}
        fabricJson={saved}
        onLayersChange={onLayersChange}
        onReadyChange={onReadyChange}
        controlRef={controlRef}
      />
    );
    const view = render(element('front'));
    const open = (viewKey: string) => view.rerender(element(viewKey));
    return { open, controlRef, onLayersChange, onReadyChange };
  }

  it.each([
    [
      'Fabric drops one without a word',
      () =>
        enliven().mockImplementationOnce(async () => [
          {
            text: 'words',
            set(props: Record<string, unknown>) {
              Object.assign(this, props);
            },
          },
        ]),
    ],
    ['loading fails', () => enliven().mockRejectedValueOnce(new Error('network'))],
  ])('reports nothing, stays locked and says so when %s', async (_case, fail) => {
    fail();
    const { controlRef, onLayersChange, onReadyChange } = renderSaved();

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGE);
    await settle();
    expect(onLayersChange).not.toHaveBeenCalled();
    expect(onReadyChange).not.toHaveBeenCalledWith(true);
    expect(controlRef.current).toBeNull();
    // What did load is shown, but cannot be moved or typed in: the change would not be kept.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const object of canvases()[0].objects as any[]) {
      expect(object.selectable).toBe(false);
      expect(object.evented).toBe(false);
    }
  });

  it('tells the editor that the side could not be loaded (TTW-290)', async () => {
    enliven().mockRejectedValueOnce(new Error('network'));
    const onLoadFailed = jest.fn();

    render(
      <WorkshopCanvas
        viewKey="front"
        printArea={null}
        templateLayers={PICTURES.front}
        activeEffects={NO_EFFECTS}
        fabricJson={saved}
        onLoadFailed={onLoadFailed}
      />
    );

    await waitFor(() => expect(onLoadFailed).toHaveBeenCalledTimes(1));
  });

  it('says that the product picture did not load before it says it is ready (TTW-292)', async () => {
    const calls: string[] = [];
    const fromURL = (jest.requireMock('fabric') as { FabricImage: { fromURL: jest.Mock } })
      .FabricImage.fromURL;
    fromURL.mockRejectedValueOnce(new Error('404'));
    const rejections: unknown[] = [];
    const keep = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', keep);

    render(
      <WorkshopCanvas
        viewKey="front"
        printArea={null}
        templateLayers={PICTURES.front}
        activeEffects={NO_EFFECTS}
        fabricJson={saved}
        controlRef={{ current: null }}
        onTemplateFailed={() => calls.push('template failed')}
        onReadyChange={(ready) => ready && calls.push('ready')}
      />
    );

    await waitFor(() => expect(calls).toContain('ready'));
    await settle();
    process.off('unhandledRejection', keep);
    expect(calls).toEqual(['template failed', 'ready']);
  });

  it('tries again when the side is opened again, and drops the message', async () => {
    enliven().mockRejectedValueOnce(new Error('network'));
    const { open, onLayersChange, onReadyChange } = renderSaved();
    await screen.findByRole('alert');

    open('back');

    await waitFor(() => expect(onReadyChange).toHaveBeenLastCalledWith(true));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onLayersChange.mock.calls.at(-1)?.[0].objects).toHaveLength(2);
  });
});
