'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getDesign, getPrintFileStatus } from '@/lib/designs';
import { useDesignFacePictures, useUploadPrintFiles } from './design-face-pictures';

/**
 * TTW-387: makes and sends the print files a design still lacks, out of sight. An order freezes
 * the files that exist when it is placed, and the product page is not the only way to an order,
 * so the checkout runs this for every design in the cart. It asks the API which faces are
 * missing or out of date first, so a design already prepared costs one small request.
 *
 * `onBusyChange` says whether this design is still being worked on; an error anywhere counts
 * as done (an order without a file is still an order, and the admin sees the face as missing).
 */
export function PrintFilesPreparer({
  designId,
  onBusyChange,
}: {
  designId: string;
  onBusyChange: (designId: string, busy: boolean) => void;
}) {
  const designQuery = useQuery({
    queryKey: ['print-files-design', designId],
    queryFn: () => getDesign(designId),
    retry: false,
  });
  const saved = designQuery.data;
  const statusQuery = useQuery({
    // A new save of the design is a new question.
    queryKey: ['print-files-status', designId, saved?.updatedAt],
    queryFn: () => getPrintFileStatus(designId),
    enabled: !!saved,
    retry: false,
  });

  const toMake = statusQuery.data?.faces
    .filter((face) => !face.current)
    .map((face) => face.viewKey);
  // Nothing is drawn before the API has said what is missing.
  const design = statusQuery.data ? saved : undefined;
  const { printFiles, busy: drawing, drawing: canvases } = useDesignFacePictures(design, toMake);
  const { pending: sending } = useUploadPrintFiles(design, printFiles);

  const working = designQuery.isLoading || (!!saved && statusQuery.isLoading) || drawing || sending;
  useEffect(() => {
    onBusyChange(designId, working);
  }, [designId, working, onBusyChange]);

  return <>{canvases}</>;
}
