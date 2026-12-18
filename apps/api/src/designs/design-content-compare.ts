/**
 * TTW-286: what changed between two saved designs, for moderation. Pure, no database.
 *
 * A stored design comes back from `jsonb` with its keys in another order, so documents are
 * compared independently of key order.
 */
import { printableTextsOf } from '../orders/order-item-design-snapshot';
import { layerKindOf } from './design-content.validator';

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** JSON with the keys of every object sorted: equal documents give equal strings. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (!isObject(value)) return JSON.stringify(value ?? null);
  const fields = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`);
  return `{${fields.join(',')}}`;
}

export function sameDocument(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

/** What a moderator judges in one layer: its words, or the upload it shows. */
function layerContent(layer: unknown): unknown {
  if (!isObject(layer)) return layer;
  const kind = layerKindOf(layer['type']);
  if (kind === 'text') return ['text', layer['text'] ?? layer['content']];
  if (kind === 'image') {
    const data = isObject(layer['data']) ? layer['data'] : {};
    const asset = data['designAssetId'] ?? layer['designAssetId'];
    return ['image', asset ?? layer['src']];
  }
  // Anything unknown counts as a whole: a change to it is a change of content.
  return layer;
}

/** Every text and image of a design, by side, whatever their order, place or style. */
function screenableContent(designData: unknown): string {
  const views = isObject(designData) ? designData['views'] : undefined;
  if (!isObject(views)) return canonical(views);
  const content: string[] = [];
  for (const [key, view] of Object.entries(views)) {
    if (!isObject(view)) continue;
    const fabricJson = view['fabricJson'];
    const lists = [
      isObject(fabricJson) ? fabricJson['objects'] : undefined,
      view['layers'],
    ];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const layer of list) {
        content.push(canonical([key, layerContent(layer)]));
      }
    }
  }
  return canonical(content.sort());
}

export function sameScreenableContent(a: unknown, b: unknown): boolean {
  return screenableContent(a) === screenableContent(b);
}

/**
 * TTW-287: whether both documents have the same texts to screen and print, whatever their
 * order. Showing a hidden layer changes them while the content above stays the same.
 */
export function samePrintedTexts(a: unknown, b: unknown): boolean {
  return sameDocument(printableTextsOf(a).sort(), printableTextsOf(b).sort());
}
