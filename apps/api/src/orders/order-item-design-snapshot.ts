/**
 * What the print shop prints (TTW-101).
 *
 * `Design.designData` is editable, so an order cannot point at it: the moment the customer
 * edits the design, the order would print something else. When an order is placed, the
 * sides and layers are copied onto the order item, reduced to an allowlist, and never
 * touched again. The admin order screen reads only this copy.
 *
 * Images are not copied: uploads never change, so the layer keeps the asset id. They stay
 * readable because an account that ordered cannot be deleted today; TTW-120 (erase the files
 * of deleted accounts) must keep the uploads named here.
 *
 * Pure functions: no database, no storage. `OrdersService` reads the rows and calls them.
 * `printableTextsOf` is also what the moderation screening reads (TTW-287).
 */

import { layerKindOf } from '../designs/design-content.validator';
import { createHash } from 'node:crypto';
import { isSha256Hex } from '../designs/design-print-file';

export const DESIGN_SNAPSHOT_VERSION = 1;

/** Print area as stored on the product view (normalised or px, left as the admin entered it). */
export interface SnapshotPrintArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapshotProductView {
  id: string;
  key: string;
  displayName: string;
  sortOrder: number;
  printArea: SnapshotPrintArea | null;
}

export interface SnapshotDesignInput {
  id: string;
  name: string;
  productId: string;
  designData: unknown;
}

/** What every layer carries: where it is, how it is drawn. */
type Geometry = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  flipX?: boolean;
  flipY?: boolean;
  skewX?: number;
  skewY?: number;
  originX?: string;
  originY?: string;
  opacity?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  backgroundColor?: string;
};

export type SnapshotImageLayer = Geometry & {
  kind: 'image';
  designAssetId: string;
  cropX?: number;
  cropY?: number;
};

export type SnapshotTextLayer = Geometry & {
  kind: 'text';
  text: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: string;
  textAlign?: string;
  lineHeight?: number;
  charSpacing?: number;
  underline?: boolean;
  overline?: boolean;
  linethrough?: boolean;
  textBackgroundColor?: string;
};

export type SnapshotLayer = SnapshotImageLayer | SnapshotTextLayer;

/**
 * TTW-384: the print file of a face (design only, cropped to the print area), frozen with the
 * order. The bytes are content-addressed by `sha256`, so the object never changes.
 */
export interface SnapshotPrintFile {
  sha256: string;
  width: number;
  height: number;
}

/** A print file as stored for a design, with the fingerprint of the face it was drawn from. */
export interface StoredPrintFile extends SnapshotPrintFile {
  fingerprint: string | null;
}

export interface SnapshotView {
  key: string;
  displayName: string;
  sortOrder: number;
  productViewId: string;
  printArea: SnapshotPrintArea | null;
  layers: SnapshotLayer[];
  /** Absent when the customer's browser did not upload one for this face. */
  printFile?: SnapshotPrintFile;
}

export interface DesignSnapshot {
  version: typeof DESIGN_SNAPSHOT_VERSION;
  capturedAt: string;
  designId: string;
  designName: string;
  productId: string;
  views: SnapshotView[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const MAX_TEXT = 5000;
const MAX_SHORT = 200;

function pickNumber(source: Record<string, unknown>, key: string) {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function pickString(source: Record<string, unknown>, key: string, max: number) {
  const value = source[key];
  return typeof value === 'string' ? value.slice(0, max) : undefined;
}

function pickBoolean(source: Record<string, unknown>, key: string) {
  const value = source[key];
  return typeof value === 'boolean' ? value : undefined;
}

/** Keep only the keys that were set, so the stored JSON stays small and stable. */
function compact<T extends Record<string, unknown>>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as T;
}

/**
 * Every field the save-time check accepts on a layer is decided here (TTW-101). KEPT: copied
 * into the frozen design, or applied (`visible: false` skips the layer). DROPPED: left out on
 * purpose, with the reason. `order-item-design-snapshot.fields.spec.ts` fails when the
 * validator accepts a field that is in neither list, so nothing is lost by accident.
 */
const KEPT_BOTH = [
  'originX',
  'originY',
  'left',
  'top',
  'width',
  'height',
  'scaleX',
  'scaleY',
  'angle',
  'flipX',
  'flipY',
  'skewX',
  'skewY',
  'opacity',
  'fill',
  'stroke',
  'strokeWidth',
  'backgroundColor',
  'visible',
];
/** Not set from the workshop, not part of what is printed, or read elsewhere. */
const DROPPED_BOTH = [
  'type', // read to choose the kind of layer
  'version', // Fabric's own version string
  'strokeDashArray',
  'strokeLineCap',
  'strokeDashOffset',
  'strokeLineJoin',
  'strokeUniform',
  'strokeMiterLimit',
  'shadow', // only null is accepted
  'fillRule',
  'paintFirst',
  'globalCompositeOperation',
  'selectable', // editor state
];

export const SNAPSHOT_KEPT_FIELDS: Record<'text' | 'image', readonly string[]> =
  {
    text: [
      ...KEPT_BOTH,
      'text',
      'fontFamily',
      'fontSize',
      'fontWeight',
      'fontStyle',
      'textAlign',
      'lineHeight',
      'charSpacing',
      'underline',
      'overline',
      'linethrough',
      'textBackgroundColor',
    ],
    image: [...KEPT_BOTH, 'cropX', 'cropY'],
  };

export const SNAPSHOT_DROPPED_FIELDS: Record<
  'text' | 'image',
  readonly string[]
> = {
  text: [
    ...DROPPED_BOTH,
    'editable', // editor state
    // Per-character styles: the workshop only styles a whole text, so it saves none. Kept
    // out so the copy stays a flat, bounded list; revisit if the editor ever offers them.
    'styles',
    'pathStartOffset', // text on a path is not offered by the workshop
    'pathSide',
    'pathAlign',
    'direction',
    'textDecorationThickness',
    'minWidth',
    'splitByGrapheme',
  ],
  image: [
    ...DROPPED_BOTH,
    'filters', // only an empty list is accepted
  ],
};

function commonOf(layer: Record<string, unknown>): Geometry {
  return {
    left: pickNumber(layer, 'left'),
    top: pickNumber(layer, 'top'),
    width: pickNumber(layer, 'width'),
    height: pickNumber(layer, 'height'),
    scaleX: pickNumber(layer, 'scaleX'),
    scaleY: pickNumber(layer, 'scaleY'),
    angle: pickNumber(layer, 'angle'),
    flipX: pickBoolean(layer, 'flipX'),
    flipY: pickBoolean(layer, 'flipY'),
    skewX: pickNumber(layer, 'skewX'),
    skewY: pickNumber(layer, 'skewY'),
    originX: pickString(layer, 'originX', 20),
    originY: pickString(layer, 'originY', 20),
    opacity: pickNumber(layer, 'opacity'),
    fill: pickString(layer, 'fill', MAX_SHORT),
    stroke: pickString(layer, 'stroke', MAX_SHORT),
    strokeWidth: pickNumber(layer, 'strokeWidth'),
    backgroundColor: pickString(layer, 'backgroundColor', MAX_SHORT),
  };
}

function assetIdOf(layer: Record<string, unknown>): string | undefined {
  const data = layer['data'];
  const fromData = isRecord(data) ? data['designAssetId'] : undefined;
  const id = typeof fromData === 'string' ? fromData : layer['designAssetId'];
  return typeof id === 'string' && id.length > 0
    ? id.slice(0, MAX_SHORT)
    : undefined;
}

function toSnapshotLayer(raw: unknown): SnapshotLayer | null {
  if (!isRecord(raw)) return null;
  // A layer the customer hid is not printed.
  if (raw['visible'] === false) return null;
  // Same type rules as the save-time check: the workshop's text is an `IText`.
  const kind = layerKindOf(raw['type']);

  if (kind === 'image') {
    const designAssetId = assetIdOf(raw);
    // An image with no asset is something the print shop could not fetch: do not invent one.
    if (!designAssetId) return null;
    return compact({
      kind: 'image' as const,
      designAssetId,
      cropX: pickNumber(raw, 'cropX'),
      cropY: pickNumber(raw, 'cropY'),
      ...commonOf(raw),
    });
  }

  if (kind === 'text') {
    // A legacy text layer says `content` where the editor says `text`.
    const text =
      pickString(raw, 'text', MAX_TEXT) ?? pickString(raw, 'content', MAX_TEXT);
    if (text === undefined) return null;
    return compact({
      kind: 'text' as const,
      text,
      fontFamily: pickString(raw, 'fontFamily', MAX_SHORT),
      fontSize: pickNumber(raw, 'fontSize'),
      fontWeight: pickString(raw, 'fontWeight', 20),
      fontStyle: pickString(raw, 'fontStyle', 20),
      textAlign: pickString(raw, 'textAlign', 20),
      lineHeight: pickNumber(raw, 'lineHeight'),
      charSpacing: pickNumber(raw, 'charSpacing'),
      underline: pickBoolean(raw, 'underline'),
      overline: pickBoolean(raw, 'overline'),
      linethrough: pickBoolean(raw, 'linethrough'),
      textBackgroundColor: pickString(raw, 'textBackgroundColor', MAX_SHORT),
      ...commonOf(raw),
    });
  }

  return null;
}

function layersOfView(view: Record<string, unknown>): SnapshotLayer[] {
  const fabricJson = view['fabricJson'];
  const fromFabric =
    isRecord(fabricJson) && Array.isArray(fabricJson['objects'])
      ? fabricJson['objects']
      : [];
  // Legacy format, same rules per layer. Used when `fabricJson` has nothing to print.
  const legacy = Array.isArray(view['layers']) ? view['layers'] : [];
  for (const objects of [fromFabric, legacy]) {
    const layers = objects.flatMap((object) => {
      const layer = toSnapshotLayer(object);
      return layer ? [layer] : [];
    });
    if (layers.length > 0) return layers;
  }
  return [];
}

/**
 * TTW-287: the texts the print copy keeps, side by side as the document holds them, blank
 * ones left out. Moderation screens exactly these, so both follow one rule. Every side of
 * the document counts, even one the product does not have today: its sides can change
 * between the screening and the order.
 */
export function printableTextsOf(designData: unknown): string[] {
  const views = isRecord(designData) ? designData['views'] : undefined;
  if (!isRecord(views)) return [];
  return Object.values(views).flatMap((view) =>
    isRecord(view)
      ? layersOfView(view).flatMap((layer) =>
          layer.kind === 'text' && layer.text.trim() ? [layer.text.trim()] : [],
        )
      : [],
  );
}

/**
 * Copy what the print shop needs from a design, for the sides the product really has.
 * Sides appear in the product's order and only when they hold at least one printable layer.
 */
export function buildDesignSnapshot(
  design: SnapshotDesignInput,
  productViews: SnapshotProductView[],
  now: Date,
  printFiles?: ReadonlyMap<string, StoredPrintFile>,
): DesignSnapshot {
  const data = isRecord(design.designData) ? design.designData : {};
  const rawViews = isRecord(data['views']) ? data['views'] : {};

  // A side is found by the product view key, else by its product view id: an admin may
  // rename a product view after the customer saved, and the side must not vanish with it.
  const productKeys = new Set(productViews.map((v) => v.key));
  const rawFor = (productView: SnapshotProductView) => {
    const byKey = rawViews[productView.key];
    if (isRecord(byKey)) return byKey;
    return Object.entries(rawViews).find(
      ([key, value]) =>
        !productKeys.has(key) &&
        isRecord(value) &&
        value['productViewId'] === productView.id,
    )?.[1];
  };

  const views: SnapshotView[] = [];
  for (const productView of [...productViews].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  )) {
    const raw = rawFor(productView);
    if (!isRecord(raw)) continue;
    const layers = layersOfView(raw);
    if (layers.length === 0) continue;
    const stored = printFiles?.get(productView.key);
    // Only a file drawn from exactly this face, with this print area, is frozen: a design
    // edited after the upload must not get the picture of its older self.
    const printFile =
      stored &&
      stored.fingerprint ===
        faceFingerprint(layers, productView.printArea ?? null)
        ? stored
        : undefined;
    views.push({
      key: productView.key,
      displayName: productView.displayName,
      sortOrder: productView.sortOrder,
      productViewId: productView.id,
      printArea: productView.printArea ? { ...productView.printArea } : null,
      layers,
      ...(printFile
        ? {
            printFile: {
              sha256: printFile.sha256,
              width: printFile.width,
              height: printFile.height,
            },
          }
        : {}),
    });
  }

  return {
    version: DESIGN_SNAPSHOT_VERSION,
    capturedAt: now.toISOString(),
    designId: design.id,
    designName: design.name,
    productId: design.productId,
    views,
  };
}

/** Facts about an uploaded original, read from `MediaAsset`. Never a storage key or URL. */
export interface PrintFileFacts {
  mimeType: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  status: string;
}

export type AdminPrintImageLayer = SnapshotImageLayer & {
  /** Stable API path of the on-screen rendition (admin session needed). */
  previewPath: string;
  /** Stable API path that returns a fresh, short-lived signed link to the original. */
  originalLinkPath: string;
  /** Null when the file no longer exists. */
  file: PrintFileFacts | null;
};

export type AdminPrintLayer = AdminPrintImageLayer | SnapshotTextLayer;

export interface AdminPrintFiles {
  designName: string;
  capturedAt: string;
  views: Array<
    Omit<SnapshotView, 'layers'> & {
      layers: AdminPrintLayer[];
      /** TTW-384: stable admin API path of the print file of this face, or null. */
      printFilePath: string | null;
    }
  >;
}

/**
 * Fingerprint of one face: its layers as the order copy keeps them, and the print area. Two
 * drawings of the same face share it; any edit of a layer or of the print area changes it.
 */
export function faceFingerprint(
  layers: readonly SnapshotLayer[],
  printArea: SnapshotPrintArea | null,
): string {
  const area = printArea
    ? {
        x: printArea.x,
        y: printArea.y,
        width: printArea.width,
        height: printArea.height,
      }
    : null;
  return createHash('sha256')
    .update(JSON.stringify({ layers, printArea: area }))
    .digest('hex');
}

/** The same fingerprint, from the stored design document (what the upload route records). */
export function faceFingerprintOf(
  designData: unknown,
  viewKey: string,
  printArea: SnapshotPrintArea | null,
): string {
  const data = isRecord(designData) ? designData : {};
  const views = isRecord(data['views']) ? data['views'] : {};
  const raw = views[viewKey];
  return faceFingerprint(isRecord(raw) ? layersOfView(raw) : [], printArea);
}

/** Whether the stored design holds at least one printable layer on this face. */
export function hasFaceArtwork(designData: unknown, viewKey: string): boolean {
  const data = isRecord(designData) ? designData : {};
  const views = isRecord(data['views']) ? data['views'] : {};
  const raw = views[viewKey];
  return isRecord(raw) && layersOfView(raw).length > 0;
}

/** Ids of the uploads a stored snapshot uses, so the caller can read them in one query. */
export function designAssetIdsOf(snapshot: unknown): string[] {
  if (!isStoredSnapshot(snapshot)) return [];
  const ids = new Set<string>();
  for (const view of snapshot.views) {
    for (const layer of view.layers) {
      if (layer.kind === 'image') ids.add(layer.designAssetId);
    }
  }
  return [...ids];
}

/** Ids of the product sides a stored snapshot draws on (empty for no or an unknown snapshot). */
export function viewIdsOf(snapshot: unknown): string[] {
  if (!isStoredSnapshot(snapshot)) return [];
  return [...new Set(snapshot.views.map((view) => view.productViewId))];
}

function isStoredSnapshot(value: unknown): value is DesignSnapshot {
  return (
    isRecord(value) &&
    value['version'] === DESIGN_SNAPSHOT_VERSION &&
    Array.isArray(value['views'])
  );
}

/**
 * Admin view of a stored snapshot. Null for an item without one (no design, or placed
 * before TTW-101) and for a version this code does not know: the admin then says so rather
 * than read the live design.
 */
export function toAdminPrintFiles(
  snapshot: unknown,
  assets: ReadonlyMap<string, PrintFileFacts>,
  itemId?: string,
): AdminPrintFiles | null {
  if (!isStoredSnapshot(snapshot)) return null;
  return {
    designName: snapshot.designName,
    capturedAt: snapshot.capturedAt,
    views: snapshot.views.map((view) => ({
      ...view,
      printFilePath:
        view.printFile && itemId
          ? `/admin/orders/items/${encodeURIComponent(itemId)}/print-files/${encodeURIComponent(view.key)}`
          : null,
      layers: view.layers.map((layer): AdminPrintLayer => {
        if (layer.kind !== 'image') return layer;
        const id = encodeURIComponent(layer.designAssetId);
        return {
          ...layer,
          previewPath: `/design-assets/${id}/file?variant=display`,
          originalLinkPath: `/design-assets/${id}/link?variant=original`,
          file: assets.get(layer.designAssetId) ?? null,
        };
      }),
    })),
  };
}

/**
 * The frozen print file of one face of a stored snapshot, or null: no snapshot, an unknown
 * version, no such face, no file for it, or a hash that is not a SHA-256 (never trusted as a
 * storage key without that check).
 */
export function printFileOfSnapshot(
  snapshot: unknown,
  viewKey: string,
): SnapshotPrintFile | null {
  if (!isStoredSnapshot(snapshot)) return null;
  const file = snapshot.views.find((view) => view.key === viewKey)?.printFile;
  if (!file || !isSha256Hex(file.sha256)) return null;
  return file;
}
