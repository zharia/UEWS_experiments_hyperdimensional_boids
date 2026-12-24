/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type VolcanoPhase =
  | 'quiescent'
  | 'tremor'
  | 'vent_burp'
  | 'eruption'
  | 'cooling';

export type VolcanoEventKind =
  | 'none'
  | 'micro_burp'
  | 'vent_burp'
  | 'chimney_flare'
  | 'eruption_start'
  | 'lava_bomb_volley';

export type VolcanoAudioCue = 'none' | 'rumble' | 'burp' | 'eruption';

export type VolcanoOriginKind = 'caldera' | 'chimney';

export interface VolcanoActivityFrame {
  phase: VolcanoPhase;
  phaseProgress: number;     // [0..1]
  activityLevel: number;     // [0..1] smoothed overall excitement
  heatSurge: number;         // [0..0.65] additive surge on throat heat / lava drive
  throatSwell: number;       // [-0.08..0.38] dome inflation before & during eruptions
  chimneyFlare: number;      // [0..1] secondary flank chimney flare intensity
  tremorOffsetX: number;     // small world-unit shake offset
  tremorOffsetY: number;
  tremorOffsetZ: number;
  shockwavePulse: number;    // [0..1] rising pressure ring progression (0 = inactive)
  smokeRateMultiplier: number; // multiplier on continuous vent smoke cadence
  updraftMultiplier: number; // multiplier on hydrothermal updraft velocity
  // One-shot frame event (cleared at start of every step with dt > 0)
  eventKind: VolcanoEventKind;
  eventOrigin: VolcanoOriginKind;
  ejectaBurstCount: number;
  steamBurstCount: number;
  emberBurstCount: number;
  smokeBurstCount: number;
  vortexImpulse: number;
  rippleStrength: number;
  audioCue: VolcanoAudioCue;
}

export function createEmptyVolcanoActivityFrame(): VolcanoActivityFrame {
  return {
    phase: 'quiescent',
    phaseProgress: 0,
    activityLevel: 0.12,
    heatSurge: 0,
    throatSwell: 0,
    chimneyFlare: 0,
    tremorOffsetX: 0,
    tremorOffsetY: 0,
    tremorOffsetZ: 0,
    shockwavePulse: 0,
    smokeRateMultiplier: 1.0,
    updraftMultiplier: 1.0,
    eventKind: 'none',
    eventOrigin: 'caldera',
    ejectaBurstCount: 0,
    steamBurstCount: 0,
    emberBurstCount: 0,
    smokeBurstCount: 0,
    vortexImpulse: 0,
    rippleStrength: 0,
    audioCue: 'none',
  };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Deterministic intermittent state machine driving submarine volcanic antics:
 *   quiescent -> tremor -> (vent_burp | chimney_flare | eruption) -> cooling -> quiescent
 *
 * Pure TypeScript with zero DOM/Three.js dependencies and zero per-frame allocations.
 */
export class VolcanoActivityController {
  public readonly state: VolcanoActivityFrame = createEmptyVolcanoActivityFrame();

  private readonly rng: () => number;
  private phaseTimer = 0;
  private phaseDuration = 5.5;
  private internalTime = 0;
  private subEventTimer = 2.4;
  private shockwaveAge = -1;
  private shockwaveDuration = 1.6;
  private pendingAntic: 'burp' | 'chimney' | 'eruption' = 'burp';
  private activeOrigin: VolcanoOriginKind = 'caldera';
  private burpStreak = 0;
  private tremorIntensity = 0;
  private pendingManualEvent = false;

  constructor(seed: number = 4079) {
    this.rng = mulberry32(seed);
    // Start fairly lively so viewers see an antic soon after launch (~4–6s).
    this.phaseDuration = 4.2 + this.rng() * 2.4;
    this.subEventTimer = 1.6 + this.rng() * 1.4;
  }

  private randRange(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }

  private clearFrameEvents(): void {
    const s = this.state;
    s.eventKind = 'none';
    s.ejectaBurstCount = 0;
    s.steamBurstCount = 0;
    s.emberBurstCount = 0;
    s.smokeBurstCount = 0;
    s.vortexImpulse = 0;
    s.rippleStrength = 0;
    s.audioCue = 'none';
  }

  private enterPhase(next: VolcanoPhase): void {
    const s = this.state;
    s.phase = next;
    this.phaseTimer = 0;

    if (next === 'quiescent') {
      this.activeOrigin = 'caldera';
      this.phaseDuration = this.randRange(5.5, 10.5);
      this.subEventTimer = this.randRange(2.0, 3.8);
    } else if (next === 'tremor') {
      // Guarantee an eruption every 2–3 cycles so big spectacles happen regularly.
      const roll = this.rng();
      if (this.burpStreak >= 2 || roll < 0.42) {
        this.pendingAntic = 'eruption';
        this.activeOrigin = 'caldera';
        this.burpStreak = 0;
        this.phaseDuration = this.randRange(2.4, 3.8);
      } else if (roll < 0.72) {
        this.pendingAntic = 'chimney';
        this.activeOrigin = 'chimney';
        this.burpStreak++;
        this.phaseDuration = this.randRange(1.0, 1.8);
      } else {
        this.pendingAntic = 'burp';
        this.activeOrigin = 'caldera';
        this.burpStreak++;
        this.phaseDuration = this.randRange(1.1, 2.0);
      }
      this.subEventTimer = 0.55;
      s.eventOrigin = this.activeOrigin;
      s.audioCue = 'rumble';
      s.steamBurstCount = Math.max(s.steamBurstCount, 5);
    } else if (next === 'vent_burp') {
      this.phaseDuration = this.randRange(1.15, 2.1);
      this.subEventTimer = 0.45;
      this.shockwaveAge = 0;
      this.shockwaveDuration = 1.15;
      s.eventOrigin = this.activeOrigin;
      s.eventKind = this.activeOrigin === 'chimney' ? 'chimney_flare' : 'vent_burp';
      s.ejectaBurstCount = this.activeOrigin === 'chimney' ? 12 : 16;
      s.steamBurstCount = 14;
      s.emberBurstCount = 12;
      s.smokeBurstCount = 6;
      s.vortexImpulse = this.activeOrigin === 'chimney' ? 1.85 : 2.35;
      s.rippleStrength = 0.34;
      s.audioCue = 'burp';
    } else if (next === 'eruption') {
      this.activeOrigin = 'caldera';
      this.phaseDuration = this.randRange(3.2, 5.4);
      this.subEventTimer = this.randRange(0.42, 0.72);
      this.shockwaveAge = 0;
      this.shockwaveDuration = 1.75;
      s.eventOrigin = 'caldera';
      s.eventKind = 'eruption_start';
      s.ejectaBurstCount = 28;
      s.steamBurstCount = 22;
      s.emberBurstCount = 20;
      s.smokeBurstCount = 9;
      s.vortexImpulse = 3.4;
      s.rippleStrength = 0.58;
      s.audioCue = 'eruption';
    } else {
      // cooling
      this.phaseDuration = this.randRange(3.0, 4.8);
      this.subEventTimer = this.randRange(0.75, 1.3);
      this.activeOrigin = 'caldera';
    }
  }

  /** Immediately jumps to a snappy caldera burp or flank chimney flare. */
  public triggerBurp(origin: VolcanoOriginKind = 'caldera'): void {
    this.activeOrigin = origin;
    this.pendingAntic = origin === 'chimney' ? 'chimney' : 'burp';
    this.enterPhase('vent_burp');
    this.pendingManualEvent = true;
  }

  /** Immediately launches a full intermittent eruption cycle. */
  public triggerEruption(): void {
    this.pendingAntic = 'eruption';
    this.burpStreak = 0;
    this.enterPhase('eruption');
    this.pendingManualEvent = true;
  }

  public step(rawDt: number, volcanoPresence: number = 1.0): VolcanoActivityFrame {
    if (this.pendingManualEvent) {
      this.pendingManualEvent = false;
    } else {
      this.clearFrameEvents();
    }

    const s = this.state;
    const presence = Math.max(0, Math.min(1, volcanoPresence));
    if (!Number.isFinite(rawDt) || rawDt <= 0 || presence <= 0.08) {
      if (presence <= 0.08) {
        s.activityLevel = 0;
        s.heatSurge = 0;
        s.throatSwell = 0;
        s.chimneyFlare = 0;
        s.tremorOffsetX = 0;
        s.tremorOffsetY = 0;
        s.tremorOffsetZ = 0;
        s.shockwavePulse = 0;
        s.smokeRateMultiplier = 1.0;
        s.updraftMultiplier = 1.0;
      }
      return s;
    }

    const dt = Math.min(0.05, rawDt);
    this.internalTime += dt;
    this.phaseTimer += dt;
    this.subEventTimer -= dt;

    // Advance shockwave pressure ring independently of phase transitions
    if (this.shockwaveAge >= 0) {
      this.shockwaveAge += dt;
      if (this.shockwaveAge >= this.shockwaveDuration) {
        this.shockwaveAge = -1;
        s.shockwavePulse = 0;
      } else {
        s.shockwavePulse = this.shockwaveAge / this.shockwaveDuration;
      }
    } else {
      s.shockwavePulse = 0;
    }

    // Handle phase advancement
    if (this.phaseTimer >= this.phaseDuration) {
      if (s.phase === 'quiescent') {
        this.enterPhase('tremor');
      } else if (s.phase === 'tremor') {
        if (this.pendingAntic === 'eruption') {
          this.enterPhase('eruption');
        } else {
          this.enterPhase('vent_burp');
        }
      } else if (s.phase === 'vent_burp') {
        this.enterPhase('cooling');
      } else if (s.phase === 'eruption') {
        this.enterPhase('cooling');
      } else {
        this.enterPhase('quiescent');
      }
    }

    const progress = Math.max(0, Math.min(1, this.phaseTimer / Math.max(0.1, this.phaseDuration)));
    s.phaseProgress = progress;

    // Per-phase targets and sub-events (periodic volleys, micro-burps, hiss puffs)
    let targetActivity = 0.14;
    let targetHeatSurge = 0.0;
    let targetSwell = 0.0;
    let targetChimney = 0.0;
    let targetTremor = 0.0;
    let targetSmokeMult = 1.0;
    let targetUpdraftMult = 1.0;

    if (s.phase === 'quiescent') {
      targetActivity = 0.14 + 0.06 * Math.sin(this.internalTime * 0.9);
      targetHeatSurge = 0.02 + 0.04 * Math.sin(this.internalTime * 0.7);
      targetSwell = 0.02 * Math.sin(this.internalTime * 1.1);
      targetChimney = 0.08 + 0.06 * Math.sin(this.internalTime * 1.7 + 1.1);
      targetSmokeMult = 1.0;
      targetUpdraftMult = 1.0;

      if (this.subEventTimer <= 0 && s.eventKind === 'none') {
        this.subEventTimer = this.randRange(2.4, 4.6);
        const isChimney = this.rng() < 0.35;
        s.eventKind = 'micro_burp';
        s.eventOrigin = isChimney ? 'chimney' : 'caldera';
        s.ejectaBurstCount = 3 + Math.floor(this.rng() * 4);
        s.steamBurstCount = 5;
        s.emberBurstCount = 3;
        s.smokeBurstCount = 2;
        s.vortexImpulse = 0.75;
      }
    } else if (s.phase === 'tremor') {
      const ramp = smoothstep01(progress);
      targetActivity = 0.22 + 0.44 * ramp;
      targetHeatSurge = 0.10 + 0.24 * ramp;
      targetSwell = 0.04 + 0.24 * ramp + 0.05 * Math.sin(this.internalTime * 11.0) * ramp;
      targetChimney = this.activeOrigin === 'chimney' ? 0.35 + 0.55 * ramp : 0.18 + 0.25 * ramp;
      targetTremor = (this.pendingAntic === 'eruption' ? 1.0 : 0.5) * ramp;
      targetSmokeMult = 1.3 + 1.1 * ramp;
      targetUpdraftMult = 1.15 + 0.45 * ramp;

      if (this.subEventTimer <= 0 && s.eventKind === 'none') {
        this.subEventTimer = this.randRange(0.45, 0.85);
        s.eventKind = 'micro_burp';
        s.eventOrigin = this.activeOrigin;
        s.ejectaBurstCount = 4 + Math.floor(this.rng() * 4);
        s.steamBurstCount = 6;
        s.emberBurstCount = 5;
        s.smokeBurstCount = 2;
      }
    } else if (s.phase === 'vent_burp') {
      const decay = 1.0 - progress;
      const punch = Math.sin(Math.min(1, progress * 1.35) * Math.PI);
      targetActivity = 0.55 + 0.32 * punch;
      targetHeatSurge = 0.22 + 0.28 * decay;
      targetSwell = 0.18 * decay - 0.04 * (1 - decay);
      targetChimney = this.activeOrigin === 'chimney' ? 0.95 * (0.45 + 0.55 * decay) : 0.24;
      targetTremor = 0.55 * decay;
      targetSmokeMult = 1.8 + 1.6 * decay;
      targetUpdraftMult = 1.35 + 0.65 * decay;

      if (this.subEventTimer <= 0 && s.eventKind === 'none') {
        this.subEventTimer = this.randRange(0.35, 0.6);
        s.eventKind = 'lava_bomb_volley';
        s.eventOrigin = this.activeOrigin;
        s.ejectaBurstCount = 8 + Math.floor(this.rng() * 5);
        s.steamBurstCount = 6;
        s.emberBurstCount = 6;
        s.smokeBurstCount = 3;
      }
    } else if (s.phase === 'eruption') {
      const envelope = 0.65 + 0.35 * Math.sin(progress * Math.PI);
      const sputter = 0.82 + 0.18 * Math.sin(this.internalTime * 9.5 + Math.cos(this.internalTime * 4.3));
      targetActivity = Math.min(1.0, envelope * (0.9 + 0.12 * sputter));
      targetHeatSurge = 0.42 + 0.23 * envelope * sputter;
      targetSwell = 0.26 * envelope + 0.08 * Math.sin(this.internalTime * 13.5);
      targetChimney = 0.42 + 0.48 * Math.max(0, Math.sin(this.internalTime * 3.8 + 0.7));
      targetTremor = 0.95 * envelope;
      targetSmokeMult = 2.6 + 1.5 * envelope;
      targetUpdraftMult = 1.75 + 0.75 * envelope;

      if (this.subEventTimer <= 0 && s.eventKind === 'none') {
        this.subEventTimer = this.randRange(0.32, 0.62);
        const sideShot = this.rng() < 0.28;
        s.eventKind = sideShot ? 'chimney_flare' : 'lava_bomb_volley';
        s.eventOrigin = sideShot ? 'chimney' : 'caldera';
        s.ejectaBurstCount = sideShot ? 10 : 16 + Math.floor(this.rng() * 8);
        s.steamBurstCount = 10;
        s.emberBurstCount = 12;
        s.smokeBurstCount = 4;
        s.vortexImpulse = sideShot ? 1.5 : 2.1;
        s.rippleStrength = sideShot ? 0.2 : 0.32;
      }
    } else {
      // cooling
      const fade = 1.0 - smoothstep01(progress);
      targetActivity = 0.14 + 0.58 * fade;
      targetHeatSurge = 0.34 * fade;
      targetSwell = -0.05 * Math.sin(progress * Math.PI) + 0.06 * fade;
      targetChimney = 0.12 + 0.38 * fade;
      targetTremor = 0.18 * fade;
      targetSmokeMult = 1.0 + 1.2 * fade;
      targetUpdraftMult = 1.0 + 0.4 * fade;

      if (this.subEventTimer <= 0 && s.eventKind === 'none') {
        this.subEventTimer = this.randRange(0.9, 1.5);
        s.eventKind = 'micro_burp';
        s.eventOrigin = this.rng() < 0.4 ? 'chimney' : 'caldera';
        s.ejectaBurstCount = 2 + Math.floor(this.rng() * 3);
        s.steamBurstCount = 7;
        s.emberBurstCount = 4;
        s.smokeBurstCount = 2;
      }
    }

    const blend = 1.0 - Math.exp(-dt * 4.2);
    s.activityLevel += (targetActivity * presence - s.activityLevel) * blend;
    s.heatSurge += (targetHeatSurge * presence - s.heatSurge) * blend;
    s.throatSwell += (targetSwell * presence - s.throatSwell) * (1.0 - Math.exp(-dt * 6.5));
    s.chimneyFlare += (targetChimney * presence - s.chimneyFlare) * (1.0 - Math.exp(-dt * 5.8));
    s.smokeRateMultiplier += (targetSmokeMult - s.smokeRateMultiplier) * blend;
    s.updraftMultiplier += (targetUpdraftMult - s.updraftMultiplier) * blend;
    this.tremorIntensity += (targetTremor * presence - this.tremorIntensity) * (1.0 - Math.exp(-dt * 7.5));

    // Deterministic high-frequency micro-tremor jitter (kept subtle: <= 0.036m)
    const t = this.internalTime;
    const amp = this.tremorIntensity * 0.032;
    s.tremorOffsetX = amp * (Math.sin(t * 43.0) * 0.65 + Math.sin(t * 71.3) * 0.35);
    s.tremorOffsetY = amp * 0.55 * Math.cos(t * 53.7);
    s.tremorOffsetZ = amp * (Math.cos(t * 37.9) * 0.65 + Math.sin(t * 64.1) * 0.35);

    return s;
  }
}
