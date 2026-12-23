/**
 * What the print shop reads on an admin order (TTW-101). Mirrors `AdminPrintFiles` in
 * apps/api/src/orders/order-item-design-snapshot.ts: the API builds it from the copy of
 * the design frozen when the order was placed, never from the live design.
 */
import { apiClient, apiFetch } from '@/lib/api';

/** The Design Workshop canvas is a 600 px square: layer positions are in those pixels. */
export const PRINT_CANVAS_SIZE = 600;

export interface PrintArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LayerGeometry {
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
}

export interface PrintFileFacts {
  mimeType: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  status: string;
}

export type PrintImageLayer = LayerGeometry & {
  kind: 'image';
  designAssetId: string;
  cropX?: number;
  cropY?: number;
  previewPath: string;
  originalLinkPath: string;
  file: PrintFileFacts | null;
};

export type PrintTextLayer = LayerGeometry & {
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

export type PrintLayer = PrintImageLayer | PrintTextLayer;

export interface PrintView {
  key: string;
  displayName: string;
  sortOrder: number;
  productViewId: string;
  printArea: PrintArea | null;
  layers: PrintLayer[];
  /** TTW-384: the print file frozen with the order for this side (design only, cropped). */
  printFile?: { sha256: string; width: number; height: number };
  /** Stable admin API path of that file, or null when the side has none. */
  printFilePath?: string | null;
}

export interface PrintFiles {
  designName: string;
  capturedAt: string;
  views: PrintView[];
}

/** TTW-305: one template layer of a side, already in the colour that was ordered. */
export interface PreviewTemplateLayer {
  id: string;
  blendMode: string;
  opacity: number;
  imageUrl: string;
  /** Hex colour the layer is tinted with, or null. */
  tintHex: string | null;
}

export interface PreviewView {
  productViewId: string;
  /** From the back to the front. */
  templateLayers: PreviewTemplateLayer[];
}

/** TTW-305: the product photo and the template of each side, read live from the product. */
export interface ProductPreview {
  photoUrl: string | null;
  views: PreviewView[];
}

/** The CSS `mix-blend-mode` of a template layer; the API sends the Prisma `BlendMode` names. */
export function cssBlendMode(blendMode: string): string {
  const known: Record<string, string> = {
    MULTIPLY: 'multiply',
    SCREEN: 'screen',
    OVERLAY: 'overlay',
    DARKEN: 'darken',
    LIGHTEN: 'lighten',
  };
  return known[blendMode] ?? 'normal';
}

/**
 * A tint colour the page may paint: `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` only, never free
 * text. The workshop accepts the same spellings (`isHexColor` in the API).
 */
export function safeTintHex(value: string | null): string | null {
  return value && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : null;
}

/**
 * Product pictures are drawn only from http(s) or root-relative addresses, or from a raster
 * `data:` image (the dev seed stores its pictures that way). Never SVG, never any other scheme.
 */
export function safeImageHref(value: string | null | undefined): string | null {
  if (!value) return null;
  const rasterData = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value);
  return rasterData ||
    /^https?:\/\//i.test(value) ||
    (value.startsWith('/') && !value.startsWith('//'))
    ? value
    : null;
}

const API_BASE_URL = () => process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/v1';

/** Address of a stable API path such as `/design-assets/<id>/file?variant=display`. */
export function apiPathHref(path: string): string | null {
  // Only our own stable paths: a stored value can never become a script or another host.
  if (!path.startsWith('/design-assets/') || path.startsWith('//')) return null;
  return `${API_BASE_URL()}${path}`;
}

/**
 * Print area as canvas pixels. Stored as fractions (0..1) or already in pixels. The two cannot
 * be told apart when every number is between 0 and 1, so such an area is read as fractions.
 */
export function printAreaInCanvas(area: PrintArea | null): PrintArea | null {
  if (!area) return null;
  const fractional = [area.x, area.y, area.width, area.height].every((n) => n >= 0 && n <= 1);
  if (!fractional) return area;
  return {
    x: area.x * PRINT_CANVAS_SIZE,
    y: area.y * PRINT_CANVAS_SIZE,
    width: area.width * PRINT_CANVAS_SIZE,
    height: area.height * PRINT_CANVAS_SIZE,
  };
}

/** Size, top-left corner and turn of a layer, in canvas pixels, whatever its origin. */
export function layerBox(layer: LayerGeometry) {
  const width = (layer.width ?? 0) * (layer.scaleX ?? 1);
  const height = (layer.height ?? 0) * (layer.scaleY ?? 1);
  const left = layer.left ?? 0;
  const top = layer.top ?? 0;
  const x =
    layer.originX === 'center' ? left - width / 2 : layer.originX === 'right' ? left - width : left;
  const y =
    layer.originY === 'center' ? top - height / 2 : layer.originY === 'bottom' ? top - height : top;
  // Fabric turns a layer around its origin point (left, top), not around a corner of the box.
  return { x, y, width, height, angle: layer.angle ?? 0, pivotX: left, pivotY: top };
}

/** SVG transform that mirrors a layer inside its box, as Fabric's flipX and flipY do. */
export function flipTransform(layer: LayerGeometry): string | undefined {
  const box = layerBox(layer);
  const parts: string[] = [];
  if (layer.flipX) parts.push(`translate(${2 * box.x + box.width} 0) scale(-1 1)`);
  if (layer.flipY) parts.push(`translate(0 ${2 * box.y + box.height}) scale(1 -1)`);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export interface PrintLink {
  url: string;
  expiresInSeconds: number;
}

/** A fresh short-lived signed link to an original file. Asked on click: never stored or shown. */
export async function getOriginalFileLink(originalLinkPath: string): Promise<PrintLink> {
  if (!originalLinkPath.startsWith('/design-assets/')) {
    throw new Error('Unexpected file address.');
  }
  return apiClient.get<PrintLink>(originalLinkPath);
}

/** Only our own admin print file paths are ever fetched (TTW-384). */
const PRINT_FILE_PATH = /^\/admin\/orders\/items\/[^/?#]+\/print-files\/[^/?#]+$/;

/** The PNG of a print file, read with the admin session. */
export async function fetchPrintFile(path: string): Promise<Blob> {
  if (!PRINT_FILE_PATH.test(path)) throw new Error('Unexpected file address.');
  const response = await apiFetch(path);
  if (!response.ok) throw new Error('We could not get the print file.');
  const blob = await response.blob();
  if (blob.type !== 'image/png') throw new Error('We could not get the print file.');
  return blob;
}

/** Save a print file with the browser's download, named after its side. */
export function savePrintFile(blob: Blob, viewKey: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `print-file-${viewKey.replace(/[^a-z0-9_-]/gi, '_')}.png`;
  anchor.rel = 'noopener';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Open the print dialog on a print file, from this page: the picture goes in a hidden frame
 * that fills the page with no margin, so the print area keeps its proportions.
 */
export function printPrintFile(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.setAttribute('data-print-frame', '');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;';
  let done = false;
  const cleanup = () => {
    frame.remove();
    URL.revokeObjectURL(url);
  };
  frame.addEventListener('load', () => {
    if (done) return;
    done = true;
    const win = frame.contentWindow;
    if (!win) return cleanup();
    win.addEventListener?.('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    // A browser that never reports the end of printing: do not keep the frame forever.
    setTimeout(cleanup, 5 * 60_000);
  });
  frame.srcdoc =
    '<!doctype html><html><head><style>@page{margin:0}html,body{margin:0;height:100%}' +
    'img{display:block;width:100%;height:100%;object-fit:contain}</style></head>' +
    `<body><img src="${url}" alt=""></body></html>`;
  document.body.appendChild(frame);
}
