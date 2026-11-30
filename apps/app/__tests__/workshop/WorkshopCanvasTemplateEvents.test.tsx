/**
 * TTW-291: the product picture is taken off and put back when an option is picked. That is not a
 * change of the customer's artwork, and must not be reported as one.
 */
import { act, render, waitFor } from '@testing-library/react';
import type { MutableRefObject } from 'react';
import type { TemplateEffect, TemplateLayer } from '@/lib/designs';

jest.mock('fabric', () => {
  type Handler = (event: { target: unknown }) => void;
  /** A Fabric object: `set` and `toObject` are all the canvas needs here. */
  const object = (props: Record<string, unknown>) => ({
    ...props,
    set(next: Record<string, unknown>) {
      Object.assign(this, next);
    },
    toObject(this: Record<string, unknown>) {
      return { type: this.type, text: this.text, width: this.width };
    },
  });
  class FakeCanvas {
    objects: unknown[] = [];
    handlers: Record<string, Handler[]> = {};
    constructor() {
      (globalThis as { __canvases?: FakeCanvas[] }).__canvases?.push(this);
    }
    on(name: string, handler: Handler) {
      (this.handlers[name] ??= []).push(handler);
    }
    off() {}
    // As Fabric does, the event names the object.
    fire(name: string, target: unknown) {
      (this.handlers[name] ?? []).forEach((handler) => handler({ target }));
    }
    add(item: unknown) {
      this.objects.push(item);
      this.fire('object:added', item);
    }
    remove(item: unknown) {
      this.objects = this.objects.filter((o) => o !== item);
      this.fire('object:removed', item);
    }
    getObjects() {
      return [...this.objects];
    }
    getActiveObject() {
      return null;
    }
    setActiveObject() {}
    sendObjectToBack() {}
    requestRenderAll() {}
    renderAll() {}
    toObject() {
      return { version: 'test', objects: [] };
    }
    dispose() {}
  }
  return {
    Canvas: FakeCanvas,
    IText: jest.fn((text: string, options: Record<string, unknown>) =>
      object({ ...options, type: 'i-text', text })
    ),
    FabricImage: { fromURL: jest.fn(async () => object({ type: 'image' })) },
    util: {
      enlivenObjects: jest.fn(async (items: Record<string, unknown>[]) => items.map(object)),
    },
  };
});

import WorkshopCanvas from '@/components/workshop/WorkshopCanvas';
import type { WorkshopCanvasControls } from '@/components/workshop/WorkshopCanvas';

const picture: TemplateLayer = {
  id: 'picture',
  key: 'base',
  displayName: 'Product picture',
  layerType: 'BASE',
  imageUrl: 'https://cdn.example.com/front.png',
  zIndex: 0,
  blendMode: 'NORMAL',
  opacity: 1,
  meta: null,
};
const PICTURES = [picture];

describe('WorkshopCanvas when the product picture is put back (TTW-291)', () => {
  it('reports no change of the artwork, and still reports the next one', async () => {
    (globalThis as { __canvases?: unknown[] }).__canvases = [];
    const controlRef: MutableRefObject<WorkshopCanvasControls | null> = { current: null };
    const onHistoryChange = jest.fn();
    const onLayersChange = jest.fn();
    const element = (effects: TemplateEffect[]) => (
      <WorkshopCanvas
        viewKey="front"
        printArea={null}
        templateLayers={PICTURES}
        activeEffects={effects}
        fabricJson={{ objects: [] }}
        controlRef={controlRef}
        onHistoryChange={onHistoryChange}
        onLayersChange={onLayersChange}
      />
    );
    const view = render(element([]));
    await waitFor(() => expect(controlRef.current).not.toBeNull());
    await act(() => controlRef.current!.addText({ text: 'Mine' }));
    expect(onHistoryChange).toHaveBeenLastCalledWith({ canUndo: true, canRedo: false });
    onHistoryChange.mockClear();
    onLayersChange.mockClear();
    const canvas = (globalThis as unknown as { __canvases: { objects: { type?: string }[] }[] })
      .__canvases[0]!;
    const before = canvas.objects.find((o) => o.type === 'image');

    // An option was picked: a new list of effects loads the product picture again.
    view.rerender(element([]));
    await waitFor(() => {
      const after = canvas.objects.find((o) => o.type === 'image');
      expect(after).toBeDefined();
      expect(after).not.toBe(before);
    });

    expect(onHistoryChange).not.toHaveBeenCalled();
    expect(onLayersChange).not.toHaveBeenCalled();

    await act(() => controlRef.current!.addText({ text: 'Another' }));
    expect(onHistoryChange).toHaveBeenCalled();
    expect(onLayersChange).toHaveBeenCalled();
  });
});
