import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateBetaReadiness } from './betaReadiness';

describe("Pickleball '86 — Beta Readiness Summary", () => {
  it('categorizes playtest-ready items, server/UI integrations, and real-device/future items cleanly', () => {
    const report = evaluateBetaReadiness();
    assert.equal(report.readyCount, 3);
    assert.equal(report.integrationCount, 2);
    assert.equal(report.realDeviceOrFutureCount, 1);
    assert.ok(report.headline.includes('3 playtest-ready'));
  });
});
