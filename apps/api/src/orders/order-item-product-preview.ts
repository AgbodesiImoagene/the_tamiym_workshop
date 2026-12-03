/**
 * What the admin order page draws behind the frozen design (TTW-305): the product photo of the
 * ordered variant and, per side, the template layers with the effect of the ordered colour.
 *
 * Mirrors what the customer's workshop does (`WorkshopCanvas`): layers from the back, an effect
 * is looked up per layer among the option values of the ordered variant, and a TINT or a
 * REPLACE_IMAGE changes only that layer. Pure functions: `OrdersService` reads the rows.
 */

export interface PreviewImageRow {
  id: string;
  variantId: string | null;
  sortOrder: number;
  url: string | null;
}

export interface PreviewTemplateLayerRow {
  id: string;
  blendMode: string;
  opacity: number;
  zIndex: number;
  imageUrl: string | null;
}

export interface PreviewEffectRow {
  optionValueId: string;
  templateLayerId: string;
  /** 'TINT' or 'REPLACE_IMAGE'; any other value changes nothing. */
  effectType: string;
  tintHex: string | null;
  replacementImageUrl: string | null;
}

export interface PreviewViewRow {
  id: string;
  templateLayers: PreviewTemplateLayerRow[];
  effects: PreviewEffectRow[];
}

export interface AdminPreviewLayer {
  id: string;
  blendMode: string;
  opacity: number;
  imageUrl: string;
  tintHex: string | null;
}

export interface AdminPreviewView {
  productViewId: string;
  templateLayers: AdminPreviewLayer[];
}

export interface AdminProductPreview {
  photoUrl: string | null;
  views: AdminPreviewView[];
}

/**
 * Photo of the ordered variant, else a photo of another size of the same colour, else a photo
 * that belongs to no variant. Never a photo of another colour. Photos are often uploaded on one
 * variant per colour, which is why the same-colour step exists (as in the customer's page).
 */
export function pickProductPhoto(
  images: PreviewImageRow[],
  variantId: string,
  sameColourVariantIds: string[] = [],
): string | null {
  const usable = images
    .filter((image) => typeof image.url === 'string' && image.url.length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const own = usable.find((image) => image.variantId === variantId);
  if (own) return own.url;
  const sameColour = new Set(sameColourVariantIds);
  const ofColour = usable.find(
    (image) => image.variantId !== null && sameColour.has(image.variantId),
  );
  if (ofColour) return ofColour.url;
  return usable.find((image) => image.variantId === null)?.url ?? null;
}

export function buildProductPreview(input: {
  views: PreviewViewRow[];
  optionValueIds: string[];
  images: PreviewImageRow[];
  variantId: string;
  /** Variants of the ordered colour (the ordered one included). */
  sameColourVariantIds?: string[];
  /** Only these sides are returned (those of the frozen design); all of them when omitted. */
  onlyViewIds?: string[];
}): AdminProductPreview {
  const chosen = new Set(input.optionValueIds);
  const only = input.onlyViewIds ? new Set(input.onlyViewIds) : null;
  return {
    photoUrl: pickProductPhoto(
      input.images,
      input.variantId,
      input.sameColourVariantIds,
    ),
    views: input.views
      .filter((view) => !only || only.has(view.id))
      .map((view) => {
        const templateLayers: AdminPreviewLayer[] = [];
        for (const layer of [...view.templateLayers].sort(
          (a, b) => a.zIndex - b.zIndex,
        )) {
          const effect = view.effects.find(
            (e) =>
              e.templateLayerId === layer.id && chosen.has(e.optionValueId),
          );
          const replaced =
            effect?.effectType === 'REPLACE_IMAGE' && effect.replacementImageUrl
              ? effect.replacementImageUrl
              : null;
          const imageUrl = replaced ?? layer.imageUrl;
          if (!imageUrl) continue;
          templateLayers.push({
            id: layer.id,
            blendMode: layer.blendMode,
            opacity: layer.opacity,
            imageUrl,
            tintHex:
              effect?.effectType === 'TINT' && effect.tintHex
                ? effect.tintHex
                : null,
          });
        }
        return { productViewId: view.id, templateLayers };
      }),
  };
}
