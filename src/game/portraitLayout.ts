export interface ViewportMetrics {
  widthPx: number;
  heightPx: number;
}

export interface VerticalSectionHeightsPx {
  headerPx: number;
  summaryCardPx: number;
  courtPx: number;
  hudPx: number;
  statusRowPx: number;
  thumbPadsRowPx: number;
}

export interface PortraitLayoutCheckResult {
  viewport: ViewportMetrics;
  isPortrait: boolean;
  horizontalOverflowPx: number;
  hasHorizontalOverflow: boolean;
  totalVerticalHeightPx: number;
  verticalOverflowPx: number;
  fitsWithoutVerticalScroll: boolean;
  bothThumbPadsAccessible: boolean;
  pauseAndServeVisible: boolean;
  recommendation: string;
}

export const TESTED_PORTRAIT_VIEWPORTS: readonly ViewportMetrics[] = [
  { widthPx: 390, heightPx: 740 },
  { widthPx: 360, heightPx: 600 },
] as const;

/**
 * Evaluates whether a portrait layout fits within the target viewport without
 * horizontal overflow and keeps primary controls + thumb pads accessible.
 */
export function evaluatePortraitLayout(params: {
  viewport: ViewportMetrics;
  contentWidthPx: number;
  sections: VerticalSectionHeightsPx;
  gapPx?: number;
  paddingPx?: number;
  hasPauseControl: boolean;
  hasServeOrPrimaryAction: boolean;
  hasLeftMovePad: boolean;
  hasRightPaddlePad: boolean;
}): PortraitLayoutCheckResult {
  const gapPx = Math.max(0, params.gapPx ?? 8);
  const paddingPx = Math.max(0, params.paddingPx ?? 24);
  const isPortrait = params.viewport.heightPx >= params.viewport.widthPx;

  const horizontalOverflowPx = Math.max(
    0,
    Math.round(params.contentWidthPx - params.viewport.widthPx)
  );
  const hasHorizontalOverflow = horizontalOverflowPx > 0;

  const visibleSections = [
    params.sections.headerPx,
    params.sections.summaryCardPx,
    params.sections.courtPx,
    params.sections.hudPx,
    params.sections.statusRowPx,
    params.sections.thumbPadsRowPx,
  ].filter((h) => h > 0);

  const gapsTotalPx =
    visibleSections.length > 1 ? (visibleSections.length - 1) * gapPx : 0;

  const totalVerticalHeightPx = Math.round(
    visibleSections.reduce((sum, h) => sum + h, 0) + gapsTotalPx + paddingPx
  );

  const verticalOverflowPx = Math.max(
    0,
    totalVerticalHeightPx - params.viewport.heightPx
  );
  const fitsWithoutVerticalScroll = verticalOverflowPx === 0;

  const bothThumbPadsAccessible =
    params.hasLeftMovePad &&
    params.hasRightPaddlePad &&
    !hasHorizontalOverflow;

  const pauseAndServeVisible =
    params.hasPauseControl &&
    params.hasServeOrPrimaryAction &&
    !hasHorizontalOverflow;

  let recommendation =
    'Layout fits cleanly within portrait bounds with no horizontal overflow.';
  if (hasHorizontalOverflow) {
    recommendation = `Reduce horizontal width by ${horizontalOverflowPx}px to eliminate overflow.`;
  } else if (!isPortrait) {
    recommendation =
      'Landscape orientation detected per PRD; vertical scrolling may be needed.';
  } else if (!fitsWithoutVerticalScroll) {
    recommendation = `Tighten vertical spacing or court height by ~${verticalOverflowPx}px for zero-scroll fit.`;
  }

  return {
    viewport: params.viewport,
    isPortrait,
    horizontalOverflowPx,
    hasHorizontalOverflow,
    totalVerticalHeightPx,
    verticalOverflowPx,
    fitsWithoutVerticalScroll,
    bothThumbPadsAccessible,
    pauseAndServeVisible,
    recommendation,
  };
}
