/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FluidVortex } from '../../types';

export interface FloraAnticPlantInput {
  id: string;
  x: number;
  y: number;
  z: number;
  growthScale: number;
  wiltAmount: number;
  bioluminescence: number;
  stage: string;
  isBladderTower?: boolean;
}

export interface FloraAnticFishInput {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  speed?: number;
  scale?: number;
  temporalAlpha?: number;
}

export interface FloraAnticEnvInput {
  dt: number;
  elapsedTime: number;
  daylight: number;          // [0..1]
  circadianNight: number;    // [0..1]
  thunderFlash?: number;     // [0..1]
  vortices?: readonly FluidVortex[];
  fish?: readonly FloraAnticFishInput[];
  shockOriginX?: number;
  shockOriginY?: number;
  shockOriginZ?: number;
  shockStrength?: number;    // > 0 when volcano burst/eruption fires this frame
}

export interface FloraPlantAnticState {
  id: string;
  bloomOpen: number;        // [0..1] circadian petal opening
  startleCurl: number;      // [0..1] defensive inward curl on disturbance
  effectiveOpen: number;    // bloomOpen * (1 - startleCurl * 0.92)
  shiver: number;           // [0..1] pre-sneeze flutter wobble
  bioWavePos: number;       // [-0.2..1.3] traveling root->tip pulse position
  bioWaveStrength: number;  // [0..1] intensity of traveling glow pulse
  impulseX: number;         // one-shot lateral rod kick (whip flick / volcano draft)
  impulseY: number;
  impulseZ: number;
  // One-shot frame events
  pollenBurstCount: number;
  pearlBubbleCount: number;
  vortexImpulse: number;
  // Internal timers
  nextPollenTimer: number;
  nextPearlTimer: number;
  nextWhipTimer: number;
  pendingCascadeDelay: number;
  shiverTimer: number;
  lastSeenStamp: number;
  phaseSeed: number;
  x: number;
  y: number;
  z: number;
}

export interface FloraAnticFrameEvents {
  coralSpawnTriggered: boolean;
  coralSpawnIntensity: number;
  pollenBursts: number;
  pearlBubbles: number;
  cascadeTriggers: number;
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

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Pure TypeScript, zero-allocation (steady-state) state machine for low-cost,
 * high-reward underwater flora antics:
 *  - Circadian bud-to-bloom flower opening (diurnal & nocturnal species)
 *  - Intermittent pollen "sneeze" puffs with brief pre-sneeze shiver
 *  - Defensive startle-curl on fast fish, fluid vortices, or volcano shockwaves
 *  - Midday oxygen pearling micro-bubble streams
 *  - Plant-to-plant traveling bioluminescent cascades
 *  - Springy eddy whip-flicks & volcano-draft leaning impulses
 *  - Rare synchronized night-time coral mass-spawning windows
 */
export class FloraAnticsController {
  private readonly states = new Map<string, FloraPlantAnticState>();
  private readonly rng: () => number;
  private frameStamp = 0;
  private coralSpawnCooldown = 14.0;
  private pendingManualCoralSpawn = false;
  public readonly events: FloraAnticFrameEvents = {
    coralSpawnTriggered: false,
    coralSpawnIntensity: 0,
    pollenBursts: 0,
    pearlBubbles: 0,
    cascadeTriggers: 0,
  };

  constructor(seed: number = 7331) {
    this.rng = mulberry32(seed);
  }

  private randRange(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }

  public getState(plantId: string): FloraPlantAnticState | undefined {
    return this.states.get(plantId);
  }

  public get size(): number {
    return this.states.size;
  }

  /** Manually kick off a bioluminescent ripple wave starting near `(x, z)`. */
  public triggerBioCascade(originX: number, originZ: number, radius: number = 18.0): number {
    let triggered = 0;
    for (const s of this.states.values()) {
      const dist = Math.hypot(s.x - originX, s.z - originZ);
      if (dist <= radius) {
        const delay = dist * 0.14;
        if (delay < 0.04) {
          s.bioWavePos = -0.05;
          s.bioWaveStrength = Math.max(s.bioWaveStrength, 1.0);
        } else if (s.pendingCascadeDelay < 0 || delay < s.pendingCascadeDelay) {
          s.pendingCascadeDelay = delay;
        }
        triggered++;
      }
    }
    this.events.cascadeTriggers += triggered;
    return triggered;
  }

  /** Manually forces a synchronized night-time coral spawning burst on the next step. */
  public triggerCoralSpawn(): void {
    this.coralSpawnCooldown = 0;
    this.pendingManualCoralSpawn = true;
    this.events.coralSpawnTriggered = true;
    this.events.coralSpawnIntensity = 1.0;
  }

  /**
   * Advances all plant antics states by `env.dt`. Cleanly freezes when `dt <= 0`.
   */
  public step(plants: readonly FloraAnticPlantInput[], env: FloraAnticEnvInput): FloraAnticFrameEvents {
    const e = this.events;
    e.pollenBursts = 0;
    e.pearlBubbles = 0;
    e.cascadeTriggers = 0;

    if (!Number.isFinite(env.dt) || env.dt <= 0) {
      return e;
    }

    const manualCoralPending = this.pendingManualCoralSpawn;
    this.pendingManualCoralSpawn = false;
    e.coralSpawnTriggered = false;
    e.coralSpawnIntensity = 0;

    const dt = Math.min(0.05, env.dt);
    this.frameStamp++;
    const daylight = Math.max(0, Math.min(1, env.daylight));
    const night = Math.max(0, Math.min(1, env.circadianNight));
    const thunder = env.thunderFlash ?? 0;
    const shockStr = env.shockStrength ?? 0;
    const hasShock = shockStr > 0.05 && env.shockOriginX !== undefined && env.shockOriginZ !== undefined;

    // Update coral spawning cooldown & trigger rare synchronized night spawning
    if (manualCoralPending) {
      e.coralSpawnTriggered = true;
      e.coralSpawnIntensity = 1.0;
      this.coralSpawnCooldown = this.randRange(26.0, 42.0);
    } else if (this.coralSpawnCooldown > 0) {
      this.coralSpawnCooldown -= dt;
    } else if (night > 0.62) {
      e.coralSpawnTriggered = true;
      e.coralSpawnIntensity = 0.72 + night * 0.28;
      this.coralSpawnCooldown = this.randRange(26.0, 44.0);
    }

    const vortices = env.vortices;
    const fish = env.fish;
    let rippleOriginX = 0;
    let rippleOriginZ = 0;
    let triggerGlobalRipple = false;

    if (hasShock && env.shockOriginX !== undefined && env.shockOriginZ !== undefined) {
      rippleOriginX = env.shockOriginX;
      rippleOriginZ = env.shockOriginZ;
      triggerGlobalRipple = true;
    } else if (thunder > 0.45 && this.rng() < 0.35) {
      rippleOriginX = this.randRange(-6.0, 6.0);
      rippleOriginZ = this.randRange(-3.0, 3.0);
      triggerGlobalRipple = true;
    }

    for (let i = 0; i < plants.length; i++) {
      const p = plants[i];
      let s = this.states.get(p.id);
      if (!s) {
        const seedHash = hashString(p.id);
        s = {
          id: p.id,
          bloomOpen: 0.25 + seedHash * 0.45,
          startleCurl: 0,
          effectiveOpen: 0.25,
          shiver: 0,
          bioWavePos: 1.4,
          bioWaveStrength: 0,
          impulseX: 0,
          impulseY: 0,
          impulseZ: 0,
          pollenBurstCount: 0,
          pearlBubbleCount: 0,
          vortexImpulse: 0,
          nextPollenTimer: 3.5 + seedHash * 5.0,
          nextPearlTimer: 1.4 + seedHash * 2.8,
          nextWhipTimer: 4.0 + seedHash * 7.5,
          pendingCascadeDelay: -1,
          shiverTimer: 0,
          lastSeenStamp: this.frameStamp,
          phaseSeed: seedHash * Math.PI * 2,
          x: p.x,
          y: p.y,
          z: p.z,
        };
        this.states.set(p.id, s);
      }

      s.lastSeenStamp = this.frameStamp;
      s.x = p.x;
      s.y = p.y;
      s.z = p.z;
      s.pollenBurstCount = 0;
      s.pearlBubbleCount = 0;
      s.vortexImpulse = 0;
      s.impulseX = 0;
      s.impulseY = 0;
      s.impulseZ = 0;

      // 1. Circadian bud-to-bloom opening (nocturnal species open at night; diurnal open in daylight)
      const isNocturnal = p.bioluminescence >= 0.45;
      const lightDrive = isNocturnal ? 0.15 + night * 0.85 : 0.18 + daylight * 0.82;
      const healthMask =
        p.growthScale > 0.58 && p.wiltAmount < 0.35
          ? Math.min(1.0, (p.growthScale - 0.58) / 0.28) * (1.0 - p.wiltAmount * 1.4)
          : 0.0;
      const stageBoost = p.stage === 'flourishing' ? 1.0 : p.stage === 'growing' ? 0.65 : 0.2;
      const targetBloom = Math.max(0, Math.min(1, lightDrive * healthMask * stageBoost));
      s.bloomOpen += (targetBloom - s.bloomOpen) * (1.0 - Math.exp(-dt * 1.6));

      // 2. Startle-curl & vortex/volcano shock detection
      let startled = false;
      if (hasShock && env.shockOriginX !== undefined && env.shockOriginZ !== undefined) {
        const dx = p.x - env.shockOriginX;
        const dz = p.z - env.shockOriginZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 11.5) {
          const falloff = 1.0 - dist / 11.5;
          if (shockStr * falloff > 0.45) {
            startled = true;
          }
          const invD = dist > 0.01 ? 1.0 / dist : 1.0;
          const kick = falloff * shockStr * 2.2;
          s.impulseX += dx * invD * kick;
          s.impulseZ += dz * invD * kick;
        }
      }

      if (!startled && vortices && vortices.length > 0) {
        for (let vi = 0; vi < vortices.length; vi++) {
          const v = vortices[vi];
          if (v.age >= v.maxAge) continue;
          const dx = p.x - v.x;
          const dz = p.z - v.z;
          const r = v.radius * 1.15;
          if (dx * dx + dz * dz < r * r) {
            startled = true;
            if (s.bioWaveStrength < 0.2 && s.pendingCascadeDelay < 0) {
              s.bioWavePos = -0.05;
              s.bioWaveStrength = 0.85;
              rippleOriginX = p.x;
              rippleOriginZ = p.z;
              triggerGlobalRipple = true;
            }
            break;
          }
        }
      }

      if (!startled && fish && fish.length > 0) {
        for (let fi = 0; fi < fish.length; fi++) {
          const b = fish[fi];
          if (b.temporalAlpha !== undefined && b.temporalAlpha <= 0.15) continue;
          const spd = b.speed ?? Math.hypot(b.vx ?? 0, b.vy ?? 0, b.vz ?? 0);
          if (spd < 1.65) continue;
          const dx = p.x - b.x;
          const dz = p.z - b.z;
          if (dx * dx + dz * dz < 4.6) {
            startled = true;
            break;
          }
        }
      }

      const targetCurl = startled ? 0.92 : 0.0;
      const curlRate = startled ? 5.2 : 0.52;
      s.startleCurl += (targetCurl - s.startleCurl) * Math.min(1.0, dt * curlRate);
      s.effectiveOpen = Math.max(0, Math.min(1, s.bloomOpen * (1.0 - s.startleCurl * 0.92)));

      // 3. Delayed plant-to-plant bioluminescent cascade propagation
      if (s.pendingCascadeDelay >= 0) {
        s.pendingCascadeDelay -= dt;
        if (s.pendingCascadeDelay <= 0) {
          s.pendingCascadeDelay = -1;
          s.bioWavePos = -0.05;
          s.bioWaveStrength = Math.max(s.bioWaveStrength, 0.92);
        }
      }
      if (s.bioWaveStrength > 0.01) {
        s.bioWavePos += dt * 1.15;
        if (s.bioWavePos > 1.25) {
          s.bioWaveStrength *= Math.exp(-dt * 4.5);
          if (s.bioWaveStrength < 0.02) s.bioWaveStrength = 0;
        }
      }

      // 4. Pollen sneeze shiver & puff bursts (only when open & calm enough)
      if (s.shiverTimer > 0) {
        s.shiverTimer -= dt;
        s.shiver = Math.max(0, Math.sin(s.shiverTimer * 28.0) * 0.5 + 0.5);
        if (s.shiverTimer <= 0) {
          s.shiver = 0;
          if (s.effectiveOpen > 0.35) {
            s.pollenBurstCount = 10 + Math.floor(this.rng() * 8);
            s.vortexImpulse = 0.55;
            e.pollenBursts++;
          }
          s.nextPollenTimer = this.randRange(6.5, 13.5);
        }
      } else {
        s.shiver = 0;
        if (s.effectiveOpen > 0.42) {
          s.nextPollenTimer -= dt;
          if (s.nextPollenTimer <= 0) {
            s.shiverTimer = 0.42;
          }
        }
      }

      // 5. Oxygen pearling micro-bubbles under bright light (boosted for bladder towers)
      if (daylight > 0.52 && p.growthScale > 0.55 && p.wiltAmount < 0.3) {
        const pearlRate = p.isBladderTower ? 1.8 : 1.0;
        s.nextPearlTimer -= dt * daylight * pearlRate;
        if (s.nextPearlTimer <= 0) {
          s.pearlBubbleCount = p.isBladderTower ? 2 : 1;
          e.pearlBubbles += s.pearlBubbleCount;
          s.nextPearlTimer = this.randRange(1.8, 4.4);
        }
      }

      // 6. Occasional springy eddy whip-flick into the Verlet rod solver
      s.nextWhipTimer -= dt;
      if (s.nextWhipTimer <= 0 && p.growthScale > 0.5) {
        const angle = this.rng() * Math.PI * 2;
        const mag = this.randRange(1.6, 3.8);
        s.impulseX += Math.cos(angle) * mag;
        s.impulseZ += Math.sin(angle) * mag;
        s.nextWhipTimer = this.randRange(5.5, 12.0);
      }
    }

    if (triggerGlobalRipple) {
      this.triggerBioCascade(rippleOriginX, rippleOriginZ, 20.0);
    }

    // Periodically prune removed plants
    if ((this.frameStamp & 127) === 0) {
      for (const [id, entry] of this.states.entries()) {
        if (this.frameStamp - entry.lastSeenStamp > 180) {
          this.states.delete(id);
        }
      }
    }

    return e;
  }

  public reset(): void {
    this.states.clear();
    this.frameStamp = 0;
    this.coralSpawnCooldown = 14.0;
    this.pendingManualCoralSpawn = false;
    this.events.coralSpawnTriggered = false;
    this.events.coralSpawnIntensity = 0;
    this.events.pollenBursts = 0;
    this.events.pearlBubbles = 0;
    this.events.cascadeTriggers = 0;
  }
}
