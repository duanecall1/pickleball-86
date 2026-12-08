import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TESTED_PORTRAIT_VIEWPORTS,
  evaluatePortraitLayout,
} from './portraitLayout';

describe("Pickleball '86 v0.7 — Portrait Layout & Overflow Checks", () => {
  it('fits 390x740 and 360x600 portrait viewports without horizontal overflow and keeps thumb pads accessible', () => {
    for (const vp of TESTED_PORTRAIT_VIEWPORTS) {
      const result = evaluatePortraitLayout({
        viewport: vp,
        contentWidthPx: vp.widthPx - 24,
        sections: {
          headerPx: 32,
          summaryCardPx: 0,
          courtPx: vp.heightPx === 740 ? 270 : 200,
          hudPx: 140,
          statusRowPx: 54,
          thumbPadsRowPx: 96,
        },
        gapPx: 8,
        paddingPx: 24,
        hasPauseControl: true,
        hasServeOrPrimaryAction: true,
        hasLeftMovePad: true,
        hasRightPaddlePad: true,
      });

      assert.equal(result.isPortrait, true);
      assert.equal(result.hasHorizontalOverflow, false);
      assert.equal(result.horizontalOverflowPx, 0);
      assert.equal(result.bothThumbPadsAccessible, true);
      assert.equal(result.pauseAndServeVisible, true);
      assert.equal(result.fitsWithoutVerticalScroll, true);
    }
  });

  it('flags horizontal overflow when content exceeds viewport width', () => {
    const result = evaluatePortraitLayout({
      viewport: { widthPx: 360, heightPx: 600 },
      contentWidthPx: 388,
      sections: {
        headerPx: 32,
        summaryCardPx: 0,
        courtPx: 210,
        hudPx: 140,
        statusRowPx: 52,
        thumbPadsRowPx: 96,
      },
      hasPauseControl: true,
      hasServeOrPrimaryAction: true,
      hasLeftMovePad: true,
      hasRightPaddlePad: true,
    });

    assert.equal(result.hasHorizontalOverflow, true);
    assert.equal(result.horizontalOverflowPx, 28);
    assert.equal(result.bothThumbPadsAccessible, false);
  });
});
