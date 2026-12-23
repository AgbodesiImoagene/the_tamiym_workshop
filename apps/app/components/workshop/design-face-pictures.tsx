'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getProductWorkshop,
  uploadPrintFile,
  type Design,
  type FabricJson,
  type WorkshopView,
} from '@/lib/designs';
import { isWorkshopFont, loadFontsForObjects } from '@/lib/workshop-fonts';
import type { WorkshopCanvasControls } from './WorkshopCanvas';

// Fabric.js needs a DOM.
const WorkshopCanvas = dynamic(() => import('./WorkshopCanvas'), { ssr: false });

// Stable: a new array would load the product picture again.
const NO_EFFECTS: never[] = [];

/** The picture of one side of a design. */
export interface DesignFace {
  key: string;
  label: string;
  url: string;
}

/** The print file of a drawn side, or null: it never stops the picture of the side. */
function printFileOf(controls: WorkshopCanvasControls): string | null {
  try {
    return controls.toPrintFileDataURL();
  } catch {
    return null;
  }
}

/** A `data:` URL of a PNG as a Blob, or null when it is not one. */
function pngBlobOf(dataUrl: string): Blob | null {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  try {
    const binary = atob(match[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  } catch {
    return null;
  }
}

/**
 * Draws one side with the canvas of the workshop and takes its picture, or null when it would not
 * show the side as saved. Nothing limits the wait: the stored picture shows meanwhile.
 */
function FaceDrawing({
  view,
  fabricJson,
  onDrawn,
}: {
  view: WorkshopView;
  fabricJson: FabricJson;
  onDrawn: (url: string | null, printFile: string | null) => void;
}) {
  const controlRef = useRef<WorkshopCanvasControls | null>(null);
  const productMissingRef = useRef(false);

  const takePicture = useCallback(
    async (ready: boolean) => {
      const controls = controlRef.current;
      if (!ready || !controls) return;
      if (productMissingRef.current) return onDrawn(null, null);
      try {
        // TTW-103: a text is drawn in a fallback font until its own has arrived. A font that
        // cannot be downloaded leaves the fallback: that is not a picture of the design.
        const texts = fabricJson.objects.filter((o) => isWorkshopFont(o.fontFamily));
        const fontsThere = texts.length === 0 || (await loadFontsForObjects(texts));
        // The canvas draws its texts again once the fonts are there.
        await controls.fontsReady();
        // The canvas may be gone by now.
        if (controlRef.current !== controls) return;
        onDrawn(
          fontsThere ? controls.toDataURL({ format: 'webp', quality: 0.9 }) : null,
          // TTW-384: the print file of the side, from the same drawing.
          fontsThere ? printFileOf(controls) : null
        );
      } catch {
        onDrawn(null, null);
      }
    },
    [fabricJson, onDrawn]
  );

  return (
    <WorkshopCanvas
      viewKey={view.key}
      printArea={view.printArea}
      templateLayers={view.templateLayers}
      activeEffects={NO_EFFECTS}
      fabricJson={fabricJson}
      controlRef={controlRef}
      onReadyChange={(ready) => void takePicture(ready)}
      onLoadFailed={() => onDrawn(null, null)}
      onTemplateFailed={() => {
        productMissingRef.current = true;
      }}
    />
  );
}

/**
 * TTW-292: a picture of every side of `design` that holds artwork, in the order of the sides. A
 * design stores one picture only, so the sides are drawn again from what is saved.
 *
 * `faces` stays empty until every side is drawn, and when one cannot be: an incomplete design is
 * never shown as the whole one. `drawing` must be rendered, out of sight, for them to be taken.
 */
export function useDesignFacePictures(design: Design | undefined): {
  faces: DesignFace[];
  /** TTW-384: the print file (PNG data URL) of each side drawn so far, by side key. */
  printFiles: Record<string, string>;
  drawing: ReactNode;
} {
  const artworkOf = (key: string) => {
    const fabricJson = design?.designData?.views?.[key]?.fabricJson;
    // A saved side may list no object at all.
    return fabricJson?.objects?.length ? fabricJson : null;
  };
  const artworkKeys = Object.keys(design?.designData?.views ?? {}).filter((key) => artworkOf(key));
  const hasArtwork = artworkKeys.length > 0;

  const workshopQuery = useQuery({
    queryKey: ['product-workshop', design?.productId],
    queryFn: () => getProductWorkshop(design!.productId),
    enabled: !!design && hasArtwork,
    retry: false,
    // Read once for the page: new layers during a drawing would be pictured half loaded.
    staleTime: Infinity,
  });

  // The pictures of one saved version of one design: a newer one is drawn again.
  const version = design ? `${design.id} ${design.updatedAt}` : '';
  const [drawn, setDrawn] = useState<{
    version: string;
    urls: Record<string, string | null>;
    printFiles: Record<string, string | null>;
  }>({
    version: '',
    urls: {},
    printFiles: {},
  });
  const urls = drawn.version === version ? drawn.urls : {};
  const printFiles = drawn.version === version ? drawn.printFiles : {};

  const sides = (workshopQuery.data?.views ?? [])
    .filter((view) => view.isDesignable && artworkOf(view.key))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const pending = sides.filter((view) => urls[view.key] === undefined);
  // Every side with artwork, the ones the product no longer offers included.
  const complete = artworkKeys.every(
    (key) => sides.some((view) => view.key === key) && !!urls[key]
  );

  const keep = (key: string, url: string | null, printFile: string | null) =>
    setDrawn((previous) => ({
      version,
      urls: { ...(previous.version === version ? previous.urls : {}), [key]: url },
      printFiles: {
        ...(previous.version === version ? previous.printFiles : {}),
        [key]: printFile,
      },
    }));

  return {
    printFiles: Object.fromEntries(
      Object.entries(printFiles).filter((entry): entry is [string, string] => !!entry[1])
    ),
    faces: complete
      ? sides.map((view) => ({ key: view.key, label: view.displayName, url: urls[view.key]! }))
      : [],
    drawing:
      pending.length > 0 ? (
        <div aria-hidden="true" inert className="pointer-events-none fixed top-0 -left-[9999px]">
          {pending.map((view) => (
            <FaceDrawing
              key={`${version} ${view.key}`}
              view={view}
              fabricJson={artworkOf(view.key)!}
              onDrawn={(url, printFile) => keep(view.key, url, printFile)}
            />
          ))}
        </div>
      ) : null,
  };
}

/**
 * TTW-384: send the print file of each side of `design` to the API, once per saved version.
 * The files come from the same drawing as the pictures, so they always show what is saved. A
 * failed upload is not shown to the customer: the admin sees the side as having no print file.
 */
export function useUploadPrintFiles(
  design: Design | undefined,
  printFiles: Record<string, string>
) {
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!design) return;
    for (const [key, dataUrl] of Object.entries(printFiles)) {
      const id = `${design.id} ${design.updatedAt} ${key}`;
      if (sent.current.has(id)) continue;
      const blob = pngBlobOf(dataUrl);
      if (!blob) continue;
      sent.current.add(id);
      void (async () => {
        try {
          await uploadPrintFile(design.id, key, blob);
        } catch {
          // Tried again the next time the page draws this saved version.
          sent.current.delete(id);
        }
      })();
    }
  }, [design, printFiles]);
}
