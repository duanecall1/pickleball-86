import {
  PlayableCourtState,
  createPlayableCourtState,
  handlePageLeaveAutoPause,
  stepPlayableCourt,
} from './playableHarness';
import { applyKeyboardKey, setCourtTapTarget } from './inputController';
import { CourtBounds, DEFAULT_COURT_BOUNDS, Vec2 } from './rules';

export interface BrowserPlaySessionOptions {
  bounds?: CourtBounds;
  onStateChange: (state: PlayableCourtState) => void;
}

export class PickleballBrowserSession {
  private state: PlayableCourtState;
  private rafId: number | null = null;
  private lastTimestampMs: number | null = null;
  private readonly bounds: CourtBounds;
  private readonly onStateChange: (state: PlayableCourtState) => void;

  constructor(options: BrowserPlaySessionOptions) {
    this.bounds = options.bounds ?? DEFAULT_COURT_BOUNDS;
    this.onStateChange = options.onStateChange;
    this.state = createPlayableCourtState(this.bounds);
  }

  public getState(): PlayableCourtState {
    return this.state;
  }

  public updateState(updater: (prev: PlayableCourtState) => PlayableCourtState): void {
    this.state = updater(this.state);
    this.onStateChange(this.state);
  }

  public onKeyEvent(key: string, isDown: boolean): void {
    const canServeNow =
      this.state.game.session.mode === 'singles' &&
      this.state.game.score.phase === 'awaiting_serve' &&
      this.state.game.score.server === 'player';

    this.updateState((prev) => ({
      ...prev,
      input: applyKeyboardKey(prev.input, key, isDown, canServeNow),
    }));
  }

  public onCourtTap(point: Vec2): void {
    const isOnPlayerHalf = point.y <= 0.1;
    this.updateState((prev) => ({
      ...prev,
      input: setCourtTapTarget(prev.input, point, isOnPlayerHalf),
    }));
  }

  public onPageLeave(): void {
    this.updateState((prev) => ({
      ...prev,
      game: handlePageLeaveAutoPause(prev.game),
    }));
  }

  public stepOnce(deltaSeconds: number): PlayableCourtState {
    this.state = stepPlayableCourt(this.state, deltaSeconds, this.bounds);
    this.onStateChange(this.state);
    return this.state;
  }

  public start(): void {
    if (typeof window === 'undefined' || this.rafId !== null) {
      return;
    }
    this.lastTimestampMs = performance.now();

    const tick = (nowMs: number) => {
      const rawDt =
        this.lastTimestampMs === null ? 0.016 : (nowMs - this.lastTimestampMs) / 1000;
      this.lastTimestampMs = nowMs;
      this.stepOnce(Math.max(0, Math.min(0.05, rawDt)));
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    if (typeof window !== 'undefined' && this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTimestampMs = null;
  }
}
