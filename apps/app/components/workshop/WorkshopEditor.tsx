'use client';

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@tamiym/ui';
import ViewTabs from './ViewTabs';
import WorkshopToolRail, { type WorkshopTool } from './WorkshopToolRail';
import TextTool from './TextTool';
import ImageTool from './ImageTool';
import OptionPicker from './OptionPicker';
import SavePanel from './SavePanel';
import SharePanel from './SharePanel';
import { isLowResolutionImage, DEFAULT_CANVAS_SIZE } from '@/lib/image-resolution';
import { useMediaQuery } from '@/lib/use-media-query';
import { useLeaveWarning } from '@/lib/use-leave-warning';
import LayerList, { type LayerItem } from './LayerList';
import type { WorkshopCanvasControls, WorkshopHistoryState } from './WorkshopCanvas';
import {
  createDesign,
  getDesign,
  updateDesign,
  uploadThumbnail,
  type Design,
  type DesignData,
  type WorkshopContext,
  type TemplateEffect,
  type FabricJson,
} from '@/lib/designs';

/** How long a thumbnail waits for fonts before it is taken anyway (TTW-103). */
const FONTS_WAIT_MS = 3000;

// Load WorkshopCanvas client-side only (Fabric.js requires a DOM)
const WorkshopCanvas = dynamic(() => import('./WorkshopCanvas'), { ssr: false });

interface WorkshopEditorProps {
  workshopContext: WorkshopContext;
  /** Existing design when editing; undefined when creating */
  existingDesign?: Design;
}

const AUTOSAVE_DELAY_MS = 3000;
/** TTW-290: how many times a design changed during its preparation is saved before giving up. */
const ORDER_ATTEMPTS = 3;
/** A side that never loads, or a request that never answers, must not hold the order for ever. */
const ORDER_TIMEOUT_MS = 30_000;
const ORDER_FAILED_MESSAGE = 'We could not prepare your design for ordering. Please try again.';

/** Checking what must be saved, waiting for the canvas of a side, then saving. */
type OrderStage = 'checking' | 'waiting' | 'saving';

/**
 * Top-level Design Workshop editor shell.
 * Manages:
 * - `designData` with per-view Fabric.js JSON
 * - `selectedOptions` and derived active effects per view
 * - Save (create / update) with thumbnail capture
 * - Auto-save on inactivity
 */
export default function WorkshopEditor({ workshopContext, existingDesign }: WorkshopEditorProps) {
  const router = useRouter();
  // Tailwind `md`: below it the card is one column and the canvas comes first.
  const isMdUp = useMediaQuery('(min-width: 768px)', true);
  const { product, views } = workshopContext;
  const designableViews = views.filter((v) => v.isDesignable);

  // Use the first designable view as the default active view
  const defaultView = designableViews.find((v) => v.isDefault) ?? designableViews[0];

  const [activeViewKey, setActiveViewKey] = useState(defaultView?.key ?? '');
  const [designId, setDesignId] = useState<string | undefined>(existingDesign?.id);
  const [designName, setDesignName] = useState(existingDesign?.name ?? 'My Design');
  // TTW-291: the name as last saved.
  const savedNameRef = useRef(designName);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeEffects, setActiveEffects] = useState<TemplateEffect[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [activeTool, setActiveTool] = useState<WorkshopTool>('text');
  const tools: WorkshopTool[] =
    product.options.length > 0 ? ['upload', 'text', 'colors'] : ['upload', 'text'];

  // Initialise designData from existing design or empty
  const [designData, setDesignData] = useState<DesignData>(() => {
    if (existingDesign?.designData) {
      return existingDesign.designData as DesignData;
    }
    const views: DesignData['views'] = {};
    for (const view of designableViews) {
      views[view.key] = {
        productViewId: view.id,
        fabricJson: { objects: [] },
        isUsed: false,
        layerCount: 0,
      };
    }
    return { version: 1, productId: product.id, views };
  });

  // TTW-285: the same design, up to date as soon as a canvas reports a change: a Save that ends a
  // text being typed must send it before the next render.
  const designDataRef = useRef(designData);

  // Controls of the active canvas (add, delete, undo, ...), filled in by WorkshopCanvas
  const controlRef = useRef<WorkshopCanvasControls | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [history, setHistory] = useState<WorkshopHistoryState>({ canUndo: false, canRedo: false });

  // Auto-save timer
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest save handler, so the timer saves the current design rather than the one
  // captured when it was scheduled.
  const handleSaveRef = useRef<(withThumbnail?: boolean) => Promise<void>>(async () => {});

  // TTW-290: the order being prepared, if any.
  const [orderStage, setOrderStage] = useState<OrderStage | null>(null);
  const orderStageRef = useRef(orderStage);
  const [orderError, setOrderError] = useState<string | null>(null);
  // Changes with every order started or ended: a late answer of an ended one is ignored.
  const orderRunRef = useRef(0);
  const orderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The artwork of the open side could not be loaded.
  const sideFailedRef = useRef(false);
  // Artwork changes of the customer, and how many of them the saved picture shows.
  const changesRef = useRef(0);
  const picturedChangesRef = useRef(0);
  // A customer who left the editor during the preparation is not sent to the product page.
  const mountedRef = useRef(false);

  const scheduleAutoSave = useCallback(() => {
    if (!designId) return; // Only auto-save after first explicit save
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      // An order saves by itself: a second save could overtake it with an older design.
      if (!orderStageRef.current) void handleSaveRef.current(false);
    }, AUTOSAVE_DELAY_MS);
  }, [designId]);

  // Clear the timers on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (orderTimerRef.current) clearTimeout(orderTimerRef.current);
    };
  }, []);

  const moveToOrderStage = useCallback((stage: OrderStage | null) => {
    orderStageRef.current = stage;
    setOrderStage(stage);
  }, []);

  /** TTW-290: the customer stays in the workshop. */
  const endOrder = useCallback(
    (failed: boolean) => {
      orderRunRef.current += 1;
      if (orderTimerRef.current) clearTimeout(orderTimerRef.current);
      moveToOrderStage(null);
      setIsSaving(false);
      if (failed) setOrderError(ORDER_FAILED_MESSAGE);
      // What the order held back is still to be saved.
      if (mountedRef.current && changesRef.current !== picturedChangesRef.current) {
        scheduleAutoSave();
      }
    },
    [moveToOrderStage, scheduleAutoSave]
  );

  const handleHistoryChange = useCallback((state: WorkshopHistoryState) => {
    if (state.canUndo || state.canRedo) changesRef.current += 1;
    setHistory(state);
  }, []);

  const handleLayersChange = useCallback(
    (viewKey: string, fabricJson: FabricJson) => {
      // TTW-284: a side added to the product after the design was saved has no id in it yet.
      const productViewId = views.find((v) => v.key === viewKey)?.id;
      const prev = designDataRef.current;
      const next: DesignData = {
        ...prev,
        views: {
          ...prev.views,
          [viewKey]: {
            ...prev.views[viewKey],
            ...(productViewId ? { productViewId } : {}),
            fabricJson,
            isUsed: fabricJson.objects.length > 0,
            layerCount: fabricJson.objects.length,
          },
        },
      };
      designDataRef.current = next;
      setDesignData(next);
      scheduleAutoSave();
    },
    [scheduleAutoSave, views]
  );

  const handleOptionChange = useCallback(
    (optionId: string, optionValueId: string, newEffects: TemplateEffect[]) => {
      setSelectedOptions((prev) => ({ ...prev, [optionId]: optionValueId }));
      setActiveEffects(newEffects);
    },
    []
  );

  // TTW-103: a text is measured and drawn in the fallback font until its font has arrived.
  // A font request that never answers must not block saving: wait a few seconds at most.
  const waitForFonts = useCallback(async () => {
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all([controlRef.current?.fontsReady?.(), document.fonts?.ready]),
      new Promise((resolve) => {
        giveUp = setTimeout(resolve, FONTS_WAIT_MS);
      }),
    ]);
    clearTimeout(giveUp);
  }, []);

  const captureThumbnail = useCallback(async (): Promise<Blob | null> => {
    try {
      await waitForFonts();
      const dataUrl = controlRef.current?.toDataURL({
        format: 'webp',
        quality: 0.8,
      });
      if (!dataUrl) return null;
      const res = await fetch(dataUrl);
      return res.blob();
    } catch {
      return null;
    }
  }, [waitForFonts]);

  const handleSave = useCallback(
    async (withThumbnail = true) => {
      if (isSaving) return;
      setIsSaving(true);
      setSaveError(null);
      // TTW-285: a manual Save keeps what the canvas shows, a text still being typed included.
      // The auto-save leaves the customer typing.
      if (withThumbnail) controlRef.current?.finishTextEditing?.();
      const latest = designDataRef.current;
      // The changes `latest` holds: one made while the save runs is not counted as pictured.
      const changes = changesRef.current;

      try {
        let savedDesign: Design;

        if (designId) {
          savedDesign = await updateDesign(designId, {
            name: designName,
            designData: latest,
          });
        } else {
          savedDesign = await createDesign({
            name: designName,
            productId: product.id,
            designData: latest,
          });
          setDesignId(savedDesign.id);
          // Navigate to the edit route after first save
          router.replace(`/dashboard/design/${savedDesign.id}/edit`);
        }
        savedNameRef.current = designName;

        // Upload thumbnail from active canvas
        if (withThumbnail && savedDesign) {
          const blob = await captureThumbnail();
          if (blob) {
            try {
              await uploadThumbnail(savedDesign.id, blob);
              picturedChangesRef.current = changes;
            } catch {
              // Non-fatal — thumbnail upload failure should not block save
            }
          }
        }
      } catch (err: unknown) {
        const message =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Save failed';
        setSaveError(message);
      } finally {
        setIsSaving(false);
      }
    },
    [isSaving, designId, designName, product.id, router, captureThumbnail]
  );

  useEffect(() => {
    handleSaveRef.current = handleSave;
  }, [handleSave]);

  const openProductPage = useCallback(() => {
    if (orderTimerRef.current) clearTimeout(orderTimerRef.current);
    router.push(`/dashboard/products/${product.id}?designId=${designId}`);
  }, [router, product.id, designId]);

  /**
   * TTW-290: save what the canvas shows, picture it again, then open the product page. The order
   * link used to leave at once: a pending auto-save was cancelled, and the auto-save takes no
   * picture.
   */
  const saveAndOrder = useCallback(async () => {
    if (!designId) return;
    const run = orderRunRef.current;
    const wanted = () => mountedRef.current && orderRunRef.current === run;
    // A text being typed is reported only when its editing ends.
    const finishTyping = () => controlRef.current?.finishTextEditing?.();
    moveToOrderStage('saving');
    setIsSaving(true);
    setSaveError(null);
    try {
      // Again while the customer goes on changing the design.
      for (let attempt = 0; attempt < ORDER_ATTEMPTS; attempt += 1) {
        // The sizes of the texts are the real ones once their fonts are there.
        await waitForFonts();
        if (!wanted()) return;
        finishTyping();
        const sent = designDataRef.current;
        const changes = changesRef.current;
        await updateDesign(designId, {
          name: designName.trim() ? designName : undefined,
          designData: sent,
        });
        savedNameRef.current = designName;
        if (!wanted()) return;
        finishTyping();
        const blob = await captureThumbnail();
        if (!blob) throw new Error('The canvas could not be pictured');
        if (!wanted()) return;
        await uploadThumbnail(designId, blob);
        if (!wanted()) return;
        picturedChangesRef.current = changes;
        finishTyping();
        if (designDataRef.current === sent) {
          openProductPage();
          return;
        }
      }
      throw new Error('The design kept changing');
    } catch {
      if (wanted()) endOrder(true);
    }
  }, [
    designId,
    designName,
    waitForFonts,
    captureThumbnail,
    moveToOrderStage,
    openProductPage,
    endOrder,
  ]);

  const handleReadyChange = useCallback(
    (ready: boolean) => {
      setCanvasReady(ready);
      if (ready && orderStageRef.current === 'waiting') void saveAndOrder();
    },
    [saveAndOrder]
  );

  const handleLoadFailed = useCallback(() => {
    sideFailedRef.current = true;
    if (orderStageRef.current === 'waiting') endOrder(true);
  }, [endOrder]);

  // Artwork shows only inside the print area, so a new layer starts at its centre (a layer is
  // positioned by its centre). Without a print area the tool's own start position is kept.
  const placeAtPrintAreaCentre = useCallback(
    (layer: Record<string, unknown>): Record<string, unknown> => {
      const printArea = views.find((v) => v.key === activeViewKey)?.printArea;
      if (!printArea) return layer;
      return {
        ...layer,
        left: Math.round((printArea.x + printArea.width / 2) * DEFAULT_CANVAS_SIZE),
        top: Math.round((printArea.y + printArea.height / 2) * DEFAULT_CANVAS_SIZE),
      };
    },
    [views, activeViewKey]
  );

  const handleAddText = useCallback(
    (textObject: Record<string, unknown>) => {
      void controlRef.current?.addText(placeAtPrintAreaCentre(textObject));
    },
    [placeAtPrintAreaCentre]
  );

  const handleAddImage = useCallback(
    (imageObject: Record<string, unknown>) => {
      void controlRef.current?.addImage(placeAtPrintAreaCentre(imageObject));
    },
    [placeAtPrintAreaCentre]
  );

  const handleDelete = useCallback(() => {
    controlRef.current?.deleteSelected();
  }, []);
  const handleUndo = useCallback(() => {
    void controlRef.current?.undo();
  }, []);
  const handleRedo = useCallback(() => {
    void controlRef.current?.redo();
  }, []);

  // The canvas is rebuilt on every view change: selection and history start again.
  const handleViewChange = useCallback((viewKey: string) => {
    sideFailedRef.current = false;
    // TTW-284: a text still being typed is reported now, while its side is the open one.
    controlRef.current?.finishTextEditing?.();
    setSelectedLayerId(null);
    setHistory({ canUndo: false, canRedo: false });
    setActiveViewKey(viewKey);
  }, []);

  // Delete / Backspace remove the selected layer, Ctrl/Cmd+Z undoes, +Shift (or Y) redoes.
  // Never while typing in a field, including Fabric's own text editor (a hidden textarea).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedLayerId) {
        event.preventDefault();
        controlRef.current?.deleteSelected();
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey && history.canUndo) {
        event.preventDefault();
        void controlRef.current?.undo();
      } else if (((key === 'z' && event.shiftKey) || key === 'y') && history.canRedo) {
        event.preventDefault();
        void controlRef.current?.redo();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedLayerId, history]);

  const handleOrder = async () => {
    if (!designId || orderStageRef.current || isSaving) return;
    setOrderError(null);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    orderRunRef.current += 1;
    const run = orderRunRef.current;
    moveToOrderStage('checking');
    orderTimerRef.current = setTimeout(() => endOrder(true), ORDER_TIMEOUT_MS);
    controlRef.current?.finishTextEditing?.();

    // An approved design whose artwork did not change keeps its picture and is not saved: a
    // new picture would send it back to review (a picture can only tighten a status).
    if (changesRef.current === picturedChangesRef.current) {
      try {
        const current = await getDesign(designId);
        if (!mountedRef.current || orderRunRef.current !== run) return;
        if (current.moderationStatus === 'APPROVED' && current.thumbnailUrl) {
          if (designName.trim() && designName !== current.name) {
            await updateDesign(designId, { name: designName });
            savedNameRef.current = designName;
            if (!mountedRef.current || orderRunRef.current !== run) return;
          }
          // Still unchanged after those waits: otherwise it is saved like any other.
          controlRef.current?.finishTextEditing?.();
          if (changesRef.current === picturedChangesRef.current) {
            openProductPage();
            return;
          }
        }
      } catch {
        if (orderRunRef.current === run) endOrder(true);
        return;
      }
    }

    // The picture is of the open side: never of a blank one while another holds the design.
    const hasArtwork = (key: string) =>
      (designDataRef.current.views[key]?.fabricJson?.objects.length ?? 0) > 0;
    const other = hasArtwork(activeViewKey)
      ? undefined
      : designableViews.find((v) => hasArtwork(v.key));
    moveToOrderStage('waiting');
    if (other) handleViewChange(other.key);
    else if (sideFailedRef.current) endOrder(true);
    else if (controlRef.current) void saveAndOrder();
  };

  // A tab clicked before the saving starts gives up the order; once saving, the side stays.
  const handleViewTab = (viewKey: string) => {
    if (orderStageRef.current === 'saving') return;
    if (orderStageRef.current) endOrder(false);
    handleViewChange(viewKey);
  };

  // TTW-291: what "Save" has not kept: an artwork change since the last picture (the automatic
  // save takes none), a text still being typed, or a new name.
  useLeaveWarning(
    () => {
      controlRef.current?.finishTextEditing?.();
      return (
        changesRef.current !== picturedChangesRef.current || designName !== savedNameRef.current
      );
    },
    // Neither the automatic save still waiting nor an order being prepared may send what the
    // customer chose to leave, or take them to the product page afterwards.
    () => {
      if (orderStageRef.current) endOrder(false);
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    }
  );

  const activeView = designableViews.find((v) => v.key === activeViewKey);

  // A stable array: a new one on every render would make the canvas reload the template
  // layers each time the selection or the history changes.
  const activeViewEffects = useMemo(
    () => (activeView?.effects ?? []).filter((e) => activeEffects.some((ae) => ae.id === e.id)),
    [activeView, activeEffects]
  );

  const layerItems = useMemo<LayerItem[]>(() => {
    const objects = designData.views[activeViewKey]?.fabricJson?.objects ?? [];
    return objects.flatMap((o): LayerItem[] => {
      const layerId = (o.data as { layerId?: string } | undefined)?.layerId;
      if (!layerId) return [];
      // Fabric v7 writes "IText", "Textbox", "FabricImage"; older saves may hold "i-text".
      const type = String(o.type ?? '').toLowerCase();
      if (type.includes('text')) {
        return [
          { id: layerId, label: String(o.text ?? '').trim() || 'Text', kind: 'text' as const },
        ];
      }
      if (type.includes('image')) {
        return [
          {
            id: layerId,
            label: 'Image',
            kind: 'image' as const,
            lowResolution: isLowResolutionImage(
              o as { scaleX?: unknown; scaleY?: unknown },
              activeView?.printArea ?? null
            ),
          },
        ];
      }
      return [{ id: layerId, label: 'Layer', kind: 'other' as const }];
    });
  }, [designData, activeViewKey, activeView]);

  // The explanation next to the canvas is for the selected image only.
  const selectedLowResolution = layerItems.some((l) => l.id === selectedLayerId && l.lowResolution);

  // The open tool, then the parts that do not depend on the tool.
  const toolPanel = (
    <div
      key="tools"
      className="flex w-full flex-col gap-4 overflow-y-auto border-t border-border bg-background p-4 md:w-72 md:shrink-0 md:border-t-0 md:border-r"
    >
      {/* The tools stay mounted and are only hidden: what the customer typed or uploaded
            must survive a visit to another tool. */}
      <div hidden={activeTool !== 'upload'}>
        <ImageTool onAddImage={handleAddImage} disabled={!canvasReady} />
      </div>
      <div hidden={activeTool !== 'text'}>
        <TextTool onAddText={handleAddText} disabled={!canvasReady} />
      </div>
      {product.options.length > 0 && (
        <div hidden={activeTool !== 'colors'}>
          <OptionPicker
            options={product.options}
            allEffects={views.flatMap((v) => v.effects)}
            selectedOptions={selectedOptions}
            onChange={handleOptionChange}
          />
        </div>
      )}

      <hr className="border-border" />

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleUndo}
          disabled={!canvasReady || !history.canUndo}
        >
          Undo
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRedo}
          disabled={!canvasReady || !history.canRedo}
        >
          Redo
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleDelete}
          disabled={!canvasReady || !selectedLayerId}
        >
          Delete
        </Button>
      </div>

      <LayerList
        layers={layerItems}
        selectedId={selectedLayerId}
        disabled={!canvasReady}
        onSelect={(id) => controlRef.current?.selectLayer(id)}
        onDelete={(id) => controlRef.current?.deleteLayer(id)}
        onMove={(id, direction) => controlRef.current?.moveLayer(id, direction)}
      />

      <hr className="border-border" />

      <SavePanel
        designId={designId}
        productId={product.id}
        designName={designName}
        isSaving={isSaving}
        onNameChange={setDesignName}
        onSave={() => handleSave(true)}
        onOrder={() => void handleOrder()}
        isOrdering={orderStage !== null}
        orderError={orderError}
      />

      {/* Share (only after first save) */}
      {designId && <SharePanel designId={designId} />}
    </div>
  );

  // The canvas: the product photo (the template layers) sits behind the customer's layers.
  const canvasPane = (
    <div
      key="canvas"
      className="flex flex-1 flex-col items-center gap-3 overflow-x-auto bg-background p-4"
    >
      {activeView && (
        <WorkshopCanvas
          viewKey={activeViewKey}
          printArea={activeView.printArea}
          templateLayers={activeView.templateLayers}
          activeEffects={activeViewEffects}
          fabricJson={designData.views[activeViewKey]?.fabricJson ?? null}
          onLayersChange={(json) => handleLayersChange(activeViewKey, json)}
          onSelectionChange={setSelectedLayerId}
          onHistoryChange={handleHistoryChange}
          onReadyChange={handleReadyChange}
          onLoadFailed={handleLoadFailed}
          controlRef={controlRef}
        />
      )}
      {selectedLowResolution && (
        <p role="status" className="mt-3 text-sm text-warning">
          This image may print blurry. Make it smaller or upload a larger image.
        </p>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard/design"
          aria-label="Back to Design Workshop"
          className="rounded-full px-2 text-2xl leading-none text-foreground hover:bg-muted"
        >
          ‹
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Design Workshop</h1>
          <p className="text-xs text-muted-foreground">
            {designId ? 'Edit Design' : 'New Design'} · {product.name}
          </p>
        </div>
        {saveError && <p className="ml-auto text-xs font-medium text-destructive">{saveError}</p>}
      </div>

      {/* One card: tool rail, open tool, canvas (Figma) */}
      <div className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm md:flex-row">
        <WorkshopToolRail tools={tools} activeTool={activeTool} onSelectTool={setActiveTool}>
          <ViewTabs
            views={designableViews}
            activeViewKey={activeViewKey}
            designData={designData}
            onViewChange={handleViewTab}
          />
        </WorkshopToolRail>

        {/* Keyboard order follows the screen: tool panel then canvas from a tablet up,
            canvas then tool panel on a phone. */}
        {isMdUp ? [toolPanel, canvasPane] : [canvasPane, toolPanel]}
      </div>
    </div>
  );
}
