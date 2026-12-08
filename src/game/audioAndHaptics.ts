export type ShotKind = 'BLOCK' | 'SOFT' | 'MEDIUM' | 'FIRM';
export type ContactQuality = 'sweet' | 'edge' | 'miss';

export interface FeedbackCapabilities {
  webAudioAvailable: boolean;
  vibrationSupported: boolean;
  vibrationNote: string;
}

export interface ContactFeedbackRequest {
  shotKind: ShotKind | null;
  contactQuality: ContactQuality;
  horizontalSpeedMps: number;
  vibrationRequested?: boolean;
}

export function detectFeedbackCapabilities(env?: {
  hasAudioContext?: boolean;
  hasVibrate?: boolean;
}): FeedbackCapabilities {
  const hasAudioContext =
    env?.hasAudioContext ??
    (typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { AudioContext?: unknown }).AudioContext ||
          (window as unknown as { webkitAudioContext?: unknown })
            .webkitAudioContext
      ));

  const hasVibrate =
    env?.hasVibrate ??
    (typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function');

  return {
    webAudioAvailable: Boolean(hasAudioContext),
    vibrationSupported: Boolean(hasVibrate),
    vibrationNote: hasVibrate
      ? 'Optional vibration requested when supported; device or OS settings may suppress it.'
      : 'Vibration unsupported in this browser.',
  };
}

export function computeContactToneParams(req: ContactFeedbackRequest): {
  frequencyHz: number;
  durationSeconds: number;
  gainPeak: number;
} {
  if (req.contactQuality === 'miss' || !req.shotKind) {
    return {
      frequencyHz: 155,
      durationSeconds: 0.055,
      gainPeak: 0.06,
    };
  }

  const speedFactor = Math.max(0, Math.min(1, (req.horizontalSpeedMps - 3) / 6));
  const edgeBoost = req.contactQuality === 'edge' ? 110 : 0;
  const kindBase =
    req.shotKind === 'FIRM'
      ? 310
      : req.shotKind === 'MEDIUM'
        ? 265
        : req.shotKind === 'SOFT'
          ? 225
          : 205;

  return {
    frequencyHz: Math.round(kindBase + speedFactor * 140 + edgeBoost),
    durationSeconds: req.shotKind === 'FIRM' ? 0.08 : 0.06,
    gainPeak: Number((0.08 + speedFactor * 0.14).toFixed(3)),
  };
}

export class PickleballAudioHapticsController {
  private soundEnabled = false;
  private audioCtx: AudioContext | null = null;
  private readonly capabilities: FeedbackCapabilities;

  constructor(capabilities?: FeedbackCapabilities) {
    this.capabilities = capabilities ?? detectFeedbackCapabilities();
  }

  public isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = Boolean(enabled);
    if (
      this.soundEnabled &&
      this.capabilities.webAudioAvailable &&
      !this.audioCtx &&
      typeof window !== 'undefined'
    ) {
      const Ctor =
        (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor) {
        this.audioCtx = new Ctor();
      }
    }
  }

  public getCapabilities(): FeedbackCapabilities {
    return this.capabilities;
  }

  public triggerContactFeedback(req: ContactFeedbackRequest): {
    playedSound: boolean;
    requestedVibration: boolean;
    vibrationNote: string;
  } {
    let playedSound = false;

    if (this.soundEnabled && this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const tone = computeContactToneParams(req);
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = req.contactQuality === 'edge' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(tone.frequencyHz, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + tone.durationSeconds);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(tone.gainPeak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.durationSeconds);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + tone.durationSeconds + 0.01);
      playedSound = true;
    }

    let requestedVibration = false;
    if (
      req.vibrationRequested &&
      this.capabilities.vibrationSupported &&
      typeof navigator !== 'undefined'
    ) {
      const pattern =
        req.contactQuality === 'miss'
          ? 12
          : req.shotKind === 'FIRM'
            ? 28
            : 16;
      requestedVibration = Boolean(navigator.vibrate(pattern));
    }

    return {
      playedSound,
      requestedVibration,
      vibrationNote: this.capabilities.vibrationNote,
    };
  }
}
