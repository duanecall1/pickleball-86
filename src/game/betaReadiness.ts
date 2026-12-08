export type ReadinessBucket =
  | 'ready_for_playtest'
  | 'needs_integration_or_server'
  | 'needs_real_device_or_future';

export interface BetaFeatureCheck {
  id: string;
  title: string;
  bucket: ReadinessBucket;
  summary: string;
}

export interface BetaReadinessReport {
  readyCount: number;
  integrationCount: number;
  realDeviceOrFutureCount: number;
  checks: readonly BetaFeatureCheck[];
  headline: string;
}

export const V07_AND_BETA_CHECKS: readonly BetaFeatureCheck[] = [
  {
    id: 'singles_scoring',
    title: 'Computer singles scoring & side-outs',
    bucket: 'ready_for_playtest',
    summary:
      'Server-only points, side-outs without points, 11 win-by-two (11–10 continues, 12–10 wins), fixed You/CPU columns, and New game resetting to 0–0 with you serving.',
  },
  {
    id: 'presets_and_modes',
    title: 'Presets, Warm-up & Ball machine modes',
    bucket: 'ready_for_playtest',
    summary:
      'Friendly, Club, and Competitive presets, 0.8 m reach, gentle blocks without power charge, Warm-up auto-refeeds/counters, and Repeat easy feed (4 m/s, 3.5 s).',
  },
  {
    id: 'portrait_bounds',
    title: 'Portrait viewport checks (390×740 & 360×600)',
    bucket: 'ready_for_playtest',
    summary:
      'Keeps court, Pause/Resume, serve/status row, and both thumb pads accessible without horizontal overflow in tested portrait viewports.',
  },
  {
    id: 'doubles_handicap_contracts',
    title: '4-seat doubles, 0.0–1.0 court coords & handicap contracts',
    bucket: 'needs_integration_or_server',
    summary:
      'Core normalization, camera Y-flip for seats 2–3, AI bot fill, and Handicap Open vs. Pro/Scratch helpers exist, but live PartyKit rooms and /play/[invite_code] lobbies need wiring.',
  },
  {
    id: 'escrow_and_tournaments',
    title: 'Supabase RPC escrow, tokens, pro queues & cash brackets',
    bucket: 'needs_integration_or_server',
    summary:
      'Requires server-authoritative Supabase RPCs, Stripe webhooks, restricted US state checks, and live room enforcement before real-money or token play is live.',
  },
  {
    id: 'real_device_haptics_audio',
    title: 'Physical phone thumb comfort, audio & haptics',
    bucket: 'needs_real_device_or_future',
    summary:
      'Browser vibration support varies by device/OS and physical phone ergonomics, sound, and haptics require testing on an actual phone.',
  },
] as const;

export function evaluateBetaReadiness(
  checks: readonly BetaFeatureCheck[] = V07_AND_BETA_CHECKS
): BetaReadinessReport {
  const readyCount = checks.filter((c) => c.bucket === 'ready_for_playtest').length;
  const integrationCount = checks.filter(
    (c) => c.bucket === 'needs_integration_or_server'
  ).length;
  const realDeviceOrFutureCount = checks.filter(
    (c) => c.bucket === 'needs_real_device_or_future'
  ).length;

  return {
    readyCount,
    integrationCount,
    realDeviceOrFutureCount,
    checks,
    headline: `${readyCount} playtest-ready · ${integrationCount} need server/UI wiring · ${realDeviceOrFutureCount} real-device/future`,
  };
}
