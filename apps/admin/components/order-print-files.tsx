'use client';

import { formatAdminDate } from '@/components/admin-shell';
import { formatBytes } from '@/lib/media';
import {
  PRINT_CANVAS_SIZE,
  apiPathHref,
  flipTransform,
  fetchPrintFile,
  getOriginalFileLink,
  printPrintFile,
  savePrintFile,
  cssBlendMode,
  layerBox,
  printAreaInCanvas,
  safeImageHref,
  safeTintHex,
  type PreviewView,
  type ProductPreview,
  type PrintFiles,
  type PrintImageLayer,
  type PrintLayer,
  type PrintTextLayer,
  type PrintView,
} from '@/lib/print-files';
import { Button } from '@tamiym/ui';
import { useId, useState } from 'react';

function toTextAlign(value: string | undefined): 'left' | 'center' | 'right' | 'justify' {
  return value === 'center' || value === 'right' || value === 'justify' ? value : 'left';
}

/** Fabric draws a line of text about 1.13 times its font size high, on top of `lineHeight`. */
const FABRIC_FONT_HEIGHT_FACTOR = 1.13;

function textDecoration(layer: PrintTextLayer): string | undefined {
  const lines = [
    layer.underline ? 'underline' : null,
    layer.overline ? 'overline' : null,
    layer.linethrough ? 'line-through' : null,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join(' ') : undefined;
}

/**
 * One side of the design, drawn from the frozen layers on the template of the product in the
 * ordered colour (TTW-305): a layout preview, not a render. Like the customer's workshop, the
 * design layers are clipped to the print area and sit above the template layers.
 */
function SidePreview({ view, template }: { view: PrintView; template: PreviewView | undefined }) {
  const area = printAreaInCanvas(view.printArea);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const uid = useId().replace(/:/g, '');
  const clipId = `clip-${uid}`;
  const templateLayers = template?.templateLayers ?? [];
  // The note is about what is really drawn: layers whose address is refused or whose picture
  // failed to load leave the layout alone on white, and the page says so.
  const drawnTemplate = templateLayers.filter(
    (layer) => safeImageHref(layer.imageUrl) && !failed.has(`template-${layer.id}`)
  );

  return (
    <>
      <svg
        role="img"
        aria-label={`Layout preview of the ${view.displayName} side`}
        viewBox={`0 0 ${PRINT_CANVAS_SIZE} ${PRINT_CANVAS_SIZE}`}
        className="aspect-square w-full max-w-[320px] rounded-2xl border border-black/8 bg-white"
      >
        {templateLayers.map((layer) => {
          const href = safeImageHref(layer.imageUrl);
          if (!href || failed.has(`template-${layer.id}`)) return null;
          const tint = safeTintHex(layer.tintHex);
          const filterId = `tint-${uid}-${layer.id}`;
          return (
            <g key={layer.id}>
              {tint ? (
                <filter id={filterId} colorInterpolationFilters="sRGB">
                  <feFlood floodColor={tint} result="tint" />
                  {/* The workshop blends the colour over the photo at 60%, keeping its shape. */}
                  <feComposite
                    in="SourceGraphic"
                    in2="tint"
                    operator="arithmetic"
                    k1="0"
                    k2="0.4"
                    k3="0.6"
                    k4="0"
                    result="mixed"
                  />
                  <feComposite in="mixed" in2="SourceAlpha" operator="in" />
                </filter>
              ) : null}
              <image
                href={href}
                x={0}
                y={0}
                width={PRINT_CANVAS_SIZE}
                height={PRINT_CANVAS_SIZE}
                preserveAspectRatio="none"
                opacity={layer.opacity}
                filter={tint ? `url(#${filterId})` : undefined}
                style={{ mixBlendMode: cssBlendMode(layer.blendMode) as 'normal' }}
                onError={() => setFailed((prev) => new Set(prev).add(`template-${layer.id}`))}
              />
            </g>
          );
        })}
        {area ? (
          <clipPath id={clipId}>
            <rect x={area.x} y={area.y} width={area.width} height={area.height} />
          </clipPath>
        ) : null}
        <g clipPath={area ? `url(#${clipId})` : undefined}>
          {view.layers.map((layer, index) => {
            const box = layerBox(layer);
            const transform = `rotate(${box.angle} ${box.pivotX} ${box.pivotY})`;
            if (layer.kind === 'image') {
              const href = apiPathHref(layer.previewPath);
              const broken = failed.has(layer.designAssetId);
              return (
                <g key={`${layer.designAssetId}-${index}`} transform={transform}>
                  <g transform={flipTransform(layer)} opacity={layer.opacity}>
                    {href && !broken ? (
                      <image
                        href={href}
                        x={box.x}
                        y={box.y}
                        width={box.width}
                        height={box.height}
                        preserveAspectRatio="none"
                        onError={() => setFailed((prev) => new Set(prev).add(layer.designAssetId))}
                      />
                    ) : (
                      <rect
                        x={box.x}
                        y={box.y}
                        width={box.width}
                        height={box.height}
                        fill="none"
                        stroke="currentColor"
                        className="text-black/45"
                      />
                    )}
                  </g>
                </g>
              );
            }
            const fontSize = (layer.fontSize ?? 24) * (layer.scaleY ?? 1);
            // The browser wraps the text inside the stored width, like the editor did, and
            // honours the alignment; a text with no width grows to its content.
            return (
              <g key={`text-${index}`} transform={transform}>
                <g transform={flipTransform(layer)} opacity={layer.opacity}>
                  <foreignObject
                    x={box.x}
                    y={box.y}
                    width={box.width > 0 ? box.width : PRINT_CANVAS_SIZE}
                    height={Math.max(box.height, fontSize * 1.3)}
                    overflow="visible"
                  >
                    <div
                      style={{
                        fontSize,
                        lineHeight: (layer.lineHeight ?? 1.16) * FABRIC_FONT_HEIGHT_FACTOR,
                        fontFamily: layer.fontFamily,
                        fontWeight: layer.fontWeight,
                        fontStyle: layer.fontStyle === 'italic' ? 'italic' : undefined,
                        textDecoration: textDecoration(layer),
                        // Fabric's charSpacing is in thousandths of an em.
                        letterSpacing: layer.charSpacing
                          ? `${layer.charSpacing / 1000}em`
                          : undefined,
                        color: layer.fill ?? 'inherit',
                        backgroundColor: layer.textBackgroundColor ?? layer.backgroundColor,
                        textAlign: toTextAlign(layer.textAlign),
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {layer.text}
                    </div>
                  </foreignObject>
                </g>
              </g>
            );
          })}
        </g>
        {area ? (
          <rect
            x={area.x}
            y={area.y}
            width={area.width}
            height={area.height}
            fill="none"
            stroke="currentColor"
            strokeDasharray="8 6"
            className="text-black/35"
          />
        ) : null}
      </svg>
      {drawnTemplate.length > 0 ? null : (
        <p data-testid="print-side-no-product" className="text-xs text-black/55">
          No product picture for this side: the layout is shown on its own.
        </p>
      )}
    </>
  );
}

function OriginalFile({ layer }: { layer: PrintImageLayer }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    // The tab is opened while the click is still fresh: some browsers (Safari) block a tab
    // opened after an await. It is pointed at the signed link once we have it.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const { url } = await getOriginalFileLink(layer.originalLinkPath);
      // A storage link is http(s). Anything else (a script scheme) is never opened.
      if (!/^https?:$/.test(new URL(url).protocol)) {
        throw new Error('The file link is not valid.');
      }
      if (tab) {
        tab.location.href = url;
      } else {
        // Tab blocked up front: fall back to a link click.
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.click();
      }
    } catch (cause) {
      tab?.close();
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'We could not get the original file.'
      );
    } finally {
      setBusy(false);
    }
  }

  const file = layer.file;
  return (
    <div className="space-y-2">
      <p className="text-xs text-black/60">
        {file
          ? [
              file.mimeType,
              file.width && file.height ? `${file.width} × ${file.height} px` : null,
              file.bytes != null ? formatBytes(file.bytes) : null,
            ]
              .filter(Boolean)
              .join(' · ')
          : 'This file is no longer available.'}
      </p>
      {file ? (
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={download}>
          {busy ? 'Preparing link...' : 'Open original file'}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function layerPosition(layer: PrintLayer) {
  const box = layerBox(layer);
  const round = (n: number) => Math.round(n);
  const turn = box.angle ? `, turned ${round(box.angle)}°` : '';
  const flips = [layer.flipX ? 'mirrored left to right' : null, layer.flipY ? 'upside down' : null]
    .filter(Boolean)
    .join(', ');
  const faded =
    layer.opacity !== undefined && layer.opacity < 1
      ? `, ${round(layer.opacity * 100)}% opaque`
      : '';
  return `x ${round(box.x)}, y ${round(box.y)} · ${round(box.width)} × ${round(box.height)} px${turn}${flips ? `, ${flips}` : ''}${faded}`;
}

/** The look of a text in words, so the print shop does not depend on the preview font. */
function textLook(layer: PrintTextLayer) {
  return [
    layer.fontFamily,
    layer.fontSize ? `${Math.round(layer.fontSize * (layer.scaleY ?? 1))} px` : null,
    layer.fontWeight && layer.fontWeight !== 'normal' ? layer.fontWeight : null,
    layer.fontStyle === 'italic' ? 'italic' : null,
    layer.underline ? 'underlined' : null,
    layer.overline ? 'overlined' : null,
    layer.linethrough ? 'struck through' : null,
    layer.charSpacing ? `letter spacing ${layer.charSpacing}` : null,
    layer.textAlign ? `${layer.textAlign} aligned` : null,
    layer.fill ? `colour ${layer.fill}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Photo of the ordered variant next to the item (TTW-305); a grey tile when there is none. */
export function ItemPhoto({ url, alt }: { url: string | null | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  const href = safeImageHref(url);
  return (
    <div
      data-testid="item-photo"
      className="size-16 shrink-0 overflow-hidden rounded-xl border border-black/8 bg-white"
    >
      {href && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- the address comes from the API, any host
        <img
          src={href}
          alt={alt}
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : null}
    </div>
  );
}

/** The print shop section of an admin order item (TTW-101). */
/**
 * TTW-384: the print file of one side (design only, cropped to the print area) as frozen with
 * the order: download it, or print it from here.
 */
function PrintFileActions({ view }: { view: PrintView }) {
  const [busy, setBusy] = useState<'download' | 'print' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!view.printFilePath) {
    return <p className="text-xs text-black/55">No print file was recorded for this side.</p>;
  }
  const path = view.printFilePath;

  async function run(action: 'download' | 'print') {
    setBusy(action);
    setError(null);
    try {
      const blob = await fetchPrintFile(path);
      if (action === 'download') savePrintFile(blob, view.key);
      else printPrintFile(blob);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message ? cause.message : 'We could not get the print file.'
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-1">
      <p className="text-xs text-black/60">
        Print file: design only, cropped to the print area
        {view.printFile ? ` (${view.printFile.width} × ${view.printFile.height} px)` : ''}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy !== null}
          aria-label={`Download print file (${view.displayName})`}
          onClick={() => void run('download')}
        >
          {busy === 'download' ? 'Preparing…' : 'Download print file'}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy !== null}
          aria-label={`Print (${view.displayName})`}
          onClick={() => void run('print')}
        >
          {busy === 'print' ? 'Preparing…' : 'Print'}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function OrderPrintFiles({
  printFiles,
  productPreview,
}: {
  printFiles: PrintFiles | null | undefined;
  productPreview?: ProductPreview | null;
}) {
  if (!printFiles) {
    return (
      <p data-testid="print-files-missing" className="text-xs text-black/55">
        Print files were not recorded for this item.
      </p>
    );
  }

  return (
    <section
      aria-label={`Print files for ${printFiles.designName}`}
      data-testid="print-files"
      className="mt-4 space-y-4 border-t border-black/8 pt-4"
    >
      <div>
        <h3 className="text-sm font-semibold text-tamiym-blue">Print files</h3>
        <p className="text-xs text-black/55">
          {printFiles.designName} · frozen when the order was placed (
          {formatAdminDate(printFiles.capturedAt)}). Later edits to the design do not change it.
        </p>
      </div>
      {printFiles.views.length === 0 ? (
        <p className="text-xs text-black/55">The design had no printable layer.</p>
      ) : (
        printFiles.views.map((view) => (
          <div
            key={view.key}
            data-testid={`print-side-${view.key}`}
            className="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]"
          >
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-black/80">{view.displayName}</h4>
              <SidePreview
                view={view}
                template={productPreview?.views.find((v) => v.productViewId === view.productViewId)}
              />
              {view.printArea ? null : (
                <p className="text-xs text-black/55">No print area is set for this side.</p>
              )}
              <PrintFileActions view={view} />
            </div>
            <ul className="space-y-3">
              {view.layers.map((layer, index) => (
                <li
                  key={index}
                  className="rounded-2xl border border-black/8 bg-white p-3 text-sm text-black/75"
                >
                  <p className="font-semibold">
                    {layer.kind === 'image' ? 'Image' : `Text: “${layer.text}”`}
                  </p>
                  <p className="text-xs text-black/60">{layerPosition(layer)}</p>
                  {layer.kind === 'text' ? (
                    <p className="text-xs text-black/60">{textLook(layer)}</p>
                  ) : null}
                  {layer.kind === 'image' ? <OriginalFile layer={layer} /> : null}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
