/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Boid4D, MicroFaunaEntity } from '../../types';

export type InterSpeciesEventKind =
  | 'jelly_sting_zap'
  | 'jelly_boop'
  | 'jelly_pulse_chain'
  | 'crab_bluff_scatter'
  | 'snail_shell_tap'
  | 'macro_wake_scatter';

export interface InterSpeciesEvent {
  kind: InterSpeciesEventKind;
  x: number;
  y: number;
  z: number;
  intensity: number;
}

export interface InterSpeciesStepResult {
  events: readonly InterSpeciesEvent[];
  eventCount: number;
  stingZaps: number;
  jellyBoops: number;
  jellyChains: number;
  crabBluffs: number;
  snailTaps: number;
  commensalDrifts: number;
}

const MAX_FRAME_EVENTS = 24;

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

function clampSpeed(b: Boid4D, maxSpeed: number): void {
  const sSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
  if (sSq > maxSpeed * maxSpeed && sSq > 1e-8) {
    const s = maxSpeed / Math.sqrt(sSq);
    b.vx *= s;
    b.vy *= s;
    b.vz *= s;
    b.speed = maxSpeed;
  } else {
    b.speed = Math.sqrt(sSq);
  }
}

/**
 * Pure TypeScript, zero-DOM, zero-steady-state-allocation engine driving lively
 * bidirectional inter-species antics inside the authoritative 60 Hz fixed step:
 *  - Boids × Jellyfish: tentacle curtain dodge/stinger zap, upper-bell curiosity & playful boops,
 *    commensal micro-fish shelter drifting, and pulsed jet-wake puffs
 *  - Jellyfish × Jellyfish: bell-bump bounce & contagious bioluminescent pulse cascade
 *  - Boids × Defensive Crabs: reared-up claw bluff genuinely scares low-cruising fish
 *  - Boids × Snails: curious shell-pecks tuck snails briefly into their shells
 *  - Macro Pelagic × Micro/Meso Fish: fast leviathan bow-wave scatter + slipstream wake
 */
export class InterSpeciesAnticsEngine {
  private readonly rng: () => number;
  private readonly cooldowns = new Map<string, number>();
  private readonly eventPool: InterSpeciesEvent[] = Array.from({ length: MAX_FRAME_EVENTS }, () => ({
    kind: 'jelly_boop',
    x: 0,
    y: 0,
    z: 0,
    intensity: 0,
  }));
  private readonly activeEvents: InterSpeciesEvent[] = [];
  private readonly medusaeScratch: MicroFaunaEntity[] = [];
  private readonly crabsScratch: MicroFaunaEntity[] = [];
  private readonly snailsScratch: MicroFaunaEntity[] = [];
  private readonly shrimpScratch: MicroFaunaEntity[] = [];
  private simTime = 0;
  private pruneCounter = 0;

  public readonly result: InterSpeciesStepResult = {
    events: this.activeEvents,
    eventCount: 0,
    stingZaps: 0,
    jellyBoops: 0,
    jellyChains: 0,
    crabBluffs: 0,
    snailTaps: 0,
    commensalDrifts: 0,
  };

  constructor(seed: number = 9001) {
    this.rng = mulberry32(seed);
  }

  private pushEvent(kind: InterSpeciesEventKind, x: number, y: number, z: number, intensity: number): void {
    const idx = this.activeEvents.length;
    if (idx >= MAX_FRAME_EVENTS) return;
    const slot = this.eventPool[idx];
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.intensity = intensity;
    this.activeEvents.push(slot);
  }

  private ready(key: string): boolean {
    const nextAllowed = this.cooldowns.get(key);
    return nextAllowed === undefined || this.simTime >= nextAllowed;
  }

  private setCooldown(key: string, seconds: number): void {
    this.cooldowns.set(key, this.simTime + seconds);
  }

  public reset(): void {
    this.cooldowns.clear();
    this.activeEvents.length = 0;
    this.simTime = 0;
    this.pruneCounter = 0;
    this.result.eventCount = 0;
    this.result.stingZaps = 0;
    this.result.jellyBoops = 0;
    this.result.jellyChains = 0;
    this.result.crabBluffs = 0;
    this.result.snailTaps = 0;
    this.result.commensalDrifts = 0;
  }

  /**
   * Advances inter-species reactions by one fixed simulation quantum `dt`.
   * Cleanly no-ops when `dt <= 0` or non-finite.
   */
  public step(
    dt: number,
    boids: Boid4D[],
    microFauna: MicroFaunaEntity[]
  ): InterSpeciesStepResult {
    const res = this.result;
    this.activeEvents.length = 0;
    res.eventCount = 0;
    res.stingZaps = 0;
    res.jellyBoops = 0;
    res.jellyChains = 0;
    res.crabBluffs = 0;
    res.snailTaps = 0;
    res.commensalDrifts = 0;

    if (!Number.isFinite(dt) || dt <= 0) {
      return res;
    }

    const stepDt = Math.min(0.05, dt);
    this.simTime += stepDt;

    // Bucket micro-fauna once (zero allocations via reused scratch arrays)
    const medusae = this.medusaeScratch;
    const crabs = this.crabsScratch;
    const snails = this.snailsScratch;
    const shrimp = this.shrimpScratch;
    medusae.length = 0;
    crabs.length = 0;
    snails.length = 0;
    shrimp.length = 0;

    for (let i = 0; i < microFauna.length; i++) {
      const e = microFauna[i];
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.z)) continue;
      if (e.category === 'medusa') medusae.push(e);
      else if (e.category === 'crab') crabs.push(e);
      else if (e.category === 'snail') snails.push(e);
      else if (e.category === 'shrimp') shrimp.push(e);
    }

    // 1. Jellyfish × Jellyfish: bell-bump bounce & contagious bioluminescent pulse chain
    for (let i = 0; i < medusae.length; i++) {
      const a = medusae[i];
      for (let j = i + 1; j < medusae.length; j++) {
        const b = medusae[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        const bumpDist = 1.65 * (a.sizeScale + b.sizeScale) * 0.5;
        if (dSq < bumpDist * bumpDist && dSq > 0.002) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const push = (bumpDist - d) * 1.45 * stepDt;
          a.vx -= nx * push;
          a.vy -= ny * push * 0.5;
          a.vz -= nz * push;
          b.vx += nx * push;
          b.vy += ny * push * 0.5;
          b.vz += nz * push;

          // Contagious pulse wave when one jelly is startled or strongly contracting
          const aHot = (a.alertness ?? 0) > 0.65 || (a.escapePulsesRemaining ?? 0) > 0;
          const bHot = (b.alertness ?? 0) > 0.65 || (b.escapePulsesRemaining ?? 0) > 0;
          if ((aHot || bHot) && this.ready(`jchain:${a.id}:${b.id}`)) {
            const receiver = aHot && !bHot ? b : bHot && !aHot ? a : null;
            if (receiver) {
              receiver.alertness = Math.max(receiver.alertness, 0.92);
              receiver.pulseIntensity = Math.max(receiver.pulseIntensity ?? 1.0, 1.48);
              receiver.state = 'contracting';
              receiver.stateTimer = Math.min(receiver.stateTimer, 0.28);
              this.setCooldown(`jchain:${a.id}:${b.id}`, 3.8);
              res.jellyChains++;
              this.pushEvent('jelly_pulse_chain', (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5, 0.72);
            }
          }
        }
      }
    }

    // 2. Boids × Jellyfish (tentacle zap, bell curiosity/boop, commensal shelter, jet push)
    for (let mIdx = 0; mIdx < medusae.length; mIdx++) {
      const m = medusae[mIdx];
      const mScale = Math.max(0.65, m.sizeScale);
      const wakeStr = m.jetWakeStrength ?? 0;
      const isCalm = m.alertness < 0.45 && (m.escapePulsesRemaining ?? 0) === 0;
      const isNettle = m.species === 'sea_nettle';
      const tentacleLen = isNettle ? 3.1 * mScale : 2.35 * mScale;
      const bellR = 1.05 * mScale;

      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const fish = boids[bIdx];
        if ((fish.physicalSliceAlpha ?? fish.temporalAlpha) <= 0.25) continue;
        if (!Number.isFinite(fish.x) || !Number.isFinite(fish.y) || !Number.isFinite(fish.z)) continue;

        const dx = fish.x - m.x;
        const dy = fish.y - m.y;
        const dz = fish.z - m.z;
        const horizSq = dx * dx + dz * dz;
        if (horizSq > 11.5 || dy < -tentacleLen - 1.2 || dy > 2.2) continue;

        const fishKey = fish.id ?? `b${bIdx}`;

        // 2a. Stinging tentacle curtain underneath the bell -> crisp dodge zap!
        if (dy < -0.12 && dy > -tentacleLen && horizSq < (bellR * 1.25) ** 2) {
          const hDist = Math.max(0.18, Math.sqrt(horizSq));
          const ox = dx / hDist;
          const oz = dz / hDist;
          const isMacro = fish.regime === 'macro_pelagic';

          if (!isMacro && (fish.scale ?? 1.0) >= 0.62) {
            // Sharp outward startle dart from stinger curtain
            const dodgeImpulse = isNettle ? 1.85 : 1.35;
            fish.vx += ox * dodgeImpulse * (0.45 + 0.55 * stepDt * 60.0) * 0.22;
            fish.vy -= 0.42 * dodgeImpulse * stepDt * 8.0;
            fish.vz += oz * dodgeImpulse * (0.45 + 0.55 * stepDt * 60.0) * 0.22;
            fish.bioluminescence = Math.min(1.0, fish.bioluminescence + 0.35);
            fish.fearDrive = Math.min(1.0, (fish.fearDrive ?? 0) + 0.55);
            fish.burstIntensity = Math.max(fish.burstIntensity ?? 0, 0.9);
            fish.isBursting = true;
            clampSpeed(fish, 4.6);

            const key = `zap:${m.id}:${fishKey}`;
            if (this.ready(key)) {
              m.alertness = Math.max(m.alertness, 0.92);
              m.pulseIntensity = Math.max(m.pulseIntensity ?? 1.0, 1.52);
              m.bellStrainVel = (m.bellStrainVel ?? 0) + 0.95;
              this.setCooldown(key, 2.8 + this.rng() * 1.8);
              res.stingZaps++;
              this.pushEvent('jelly_sting_zap', fish.x, fish.y, fish.z, isNettle ? 1.0 : 0.72);
            }
          } else if (isCalm && (fish.scale ?? 1.0) < 0.74) {
            // Commensal juvenile/tiny fish peacefully slipstream near the protective skirt
            fish.vx += (m.vx - fish.vx) * Math.min(1.0, stepDt * 2.4);
            fish.vy += (m.vy - fish.vy) * Math.min(1.0, stepDt * 1.8);
            fish.vz += (m.vz - fish.vz) * Math.min(1.0, stepDt * 2.4);
            // Hold a gentle radial cushion so they glide just outside tentacles
            const idealR = bellR * 1.08;
            if (hDist < idealR * 0.85) {
              fish.vx += ox * 0.8 * stepDt;
              fish.vz += oz * 0.8 * stepDt;
            }
            fish.wakeDraftFactor = Math.max(fish.wakeDraftFactor ?? 0, 0.7);
            res.commensalDrifts++;
          }
          continue;
        }

        // 2b. Pulsed downward jet wake directly beneath a hard-contracting jelly
        if (wakeStr > 0.65 && dy < 0.05 && dy > -tentacleLen - 1.1 && horizSq < (bellR * 1.75) ** 2) {
          const hDist = Math.max(0.25, Math.sqrt(horizSq));
          const puff = (wakeStr - 0.55) * 1.1 * stepDt;
          fish.vx += (dx / hDist) * puff * 0.7;
          fish.vy -= puff * 1.25;
          fish.vz += (dz / hDist) * puff * 0.7;
        }

        // 2c. Upper-bell playful boop or gentle orbital curiosity
        const distSq = horizSq + dy * dy;
        if (distSq < (bellR * 1.18) ** 2 && dy >= -0.25 && dy < 1.25 * mScale) {
          const key = `boop:${m.id}:${fishKey}`;
          if (this.ready(key)) {
            const d = Math.max(0.2, Math.sqrt(distSq));
            const nx = dx / d;
            const nz = dz / d;
            const weight = fish.regime === 'macro_pelagic' ? 1.55 : 0.85;
            // Playful bump pushes the jelly sideways and triggers 2 brisk escape pulses
            m.vx -= nx * 0.95 * weight;
            m.vy += 0.25 * weight;
            m.vz -= nz * 0.95 * weight;
            m.alertness = 1.0;
            m.pulseIntensity = Math.max(m.pulseIntensity ?? 1.0, 1.58);
            m.escapePulsesRemaining = Math.max(m.escapePulsesRemaining ?? 0, fish.regime === 'macro_pelagic' ? 3 : 2);
            m.state = 'contracting';
            m.stateTimer = 0.24;
            m.bellStrainVel = (m.bellStrainVel ?? 0) + 1.25;

            // Fish playfully rebounds upward/away with a bioluminescent twinkle
            fish.vx += nx * 1.1;
            fish.vy += 0.55;
            fish.vz += nz * 1.1;
            fish.bioluminescence = Math.min(1.0, fish.bioluminescence + 0.42);
            fish.curiosityTimer = 0;
            clampSpeed(fish, 4.4);

            this.setCooldown(key, 3.6 + this.rng() * 2.2);
            res.jellyBoops++;
            this.pushEvent('jelly_boop', m.x, m.y + 0.35 * mScale, m.z, fish.regime === 'macro_pelagic' ? 1.0 : 0.72);
          }
        } else if (
          isCalm &&
          fish.regime === 'meso_schooling' &&
          (fish.curiosityTimer ?? 0) <= 0 &&
          distSq > (bellR * 1.35) ** 2 &&
          distSq < 9.5 &&
          this.ready(`curious:${fishKey}`) &&
          this.rng() < 0.08 * stepDt * 60.0 * 0.08
        ) {
          // Draw a curious fish to circle above/around the drifting bell
          fish.curiosityTimer = 2.0 + this.rng() * 1.6;
          fish.curiosityTarget = {
            x: m.x,
            y: m.y + 0.45 * mScale,
            z: m.z,
          };
          this.setCooldown(`curious:${fishKey}`, 7.5 + this.rng() * 4.5);
        }
      }
    }

    // 3. Boids × Defensive / Sparring Crabs: claw bluff genuinely scatters low-cruising fish!
    for (let cIdx = 0; cIdx < crabs.length; cIdx++) {
      const crab = crabs[cIdx];
      if (crab.state !== 'defensive' && crab.state !== 'sparring') continue;

      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const fish = boids[bIdx];
        if (fish.regime === 'macro_pelagic' || (fish.physicalSliceAlpha ?? fish.temporalAlpha) <= 0.25) continue;
        const dx = fish.x - crab.x;
        const dy = fish.y - crab.y;
        const dz = fish.z - crab.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 4.6 && dy > -0.4 && dy < 1.9) {
          const d = Math.max(0.25, Math.sqrt(dSq));
          fish.vx += (dx / d) * 1.9 * stepDt * 6.0;
          fish.vy += 1.45 * stepDt * 5.0;
          fish.vz += (dz / d) * 1.9 * stepDt * 6.0;
          fish.fearDrive = Math.min(1.0, (fish.fearDrive ?? 0) + 0.5);
          fish.burstIntensity = Math.max(fish.burstIntensity ?? 0, 0.85);
          fish.isBursting = true;
          clampSpeed(fish, 4.5);

          const key = `crab:${crab.id}:${fish.id ?? bIdx}`;
          if (this.ready(key)) {
            this.setCooldown(key, 3.2);
            res.crabBluffs++;
            this.pushEvent('crab_bluff_scatter', crab.x, crab.y + 0.35, crab.z, 0.65);
          }
        }
      }
    }

    // 4. Boids × Snails: curious shell-pecking startles snail into a brief shell tuck
    for (let sIdx = 0; sIdx < snails.length; sIdx++) {
      const snail = snails[sIdx];
      if (snail.state === 'retracted') continue;

      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const fish = boids[bIdx];
        if ((fish.physicalSliceAlpha ?? fish.temporalAlpha) <= 0.25) continue;
        const dx = fish.x - snail.x;
        const dy = fish.y - snail.y;
        const dz = fish.z - snail.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 1.25 && fish.speed < 2.1) {
          const key = `snail:${snail.id}`;
          if (this.ready(key)) {
            snail.state = 'retracted';
            snail.stateTimer = 1.8 + this.rng() * 1.4;
            snail.alertness = 0.85;
            fish.vy += 0.35;
            fish.bioluminescence = Math.min(1.0, fish.bioluminescence + 0.2);
            this.setCooldown(key, 6.5 + this.rng() * 4.0);
            res.snailTaps++;
            this.pushEvent('snail_shell_tap', snail.x, snail.y + 0.16, snail.z, 0.45);
          }
          break;
        }
      }
    }

    // 5. Fast Macro Pelagic Fish × Smaller Schooling Fish & Shrimp (bow-wave scatter)
    for (let mIdx = 0; mIdx < boids.length; mIdx++) {
      const macro = boids[mIdx];
      if (macro.regime !== 'macro_pelagic' || macro.speed < 1.95) continue;
      if ((macro.physicalSliceAlpha ?? macro.temporalAlpha) <= 0.25) continue;

      for (let fIdx = 0; fIdx < boids.length; fIdx++) {
        if (fIdx === mIdx) continue;
        const small = boids[fIdx];
        if (small.regime !== 'meso_schooling') continue;
        const dx = small.x - macro.x;
        const dy = small.y - macro.y;
        const dz = small.z - macro.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 4.4 && dSq > 0.04) {
          const d = Math.sqrt(dSq);
          const falloff = (1.0 - d / 2.1) * Math.min(1.0, macro.speed / 3.0);
          small.vx += (dx / d) * falloff * 2.1 * stepDt * 6.0;
          small.vy += (dy / d) * falloff * 0.9 * stepDt * 4.0;
          small.vz += (dz / d) * falloff * 2.1 * stepDt * 6.0;
          small.wakeDraftFactor = Math.max(small.wakeDraftFactor ?? 0, falloff * 0.85);
          clampSpeed(small, 4.6);

          const key = `mwave:${macro.id ?? mIdx}`;
          if (falloff > 0.45 && this.ready(key)) {
            this.setCooldown(key, 3.0);
            this.pushEvent('macro_wake_scatter', (macro.x + small.x) * 0.5, (macro.y + small.y) * 0.5, (macro.z + small.z) * 0.5, 0.58);
          }
        }
      }

      // Nearby shrimp startle-dart if a fast macro fish sweeps directly overhead
      for (let shIdx = 0; shIdx < shrimp.length; shIdx++) {
        const sh = shrimp[shIdx];
        if (sh.state === 'escape_dart') continue;
        const dx = sh.x - macro.x;
        const dy = sh.y - macro.y;
        const dz = sh.z - macro.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 5.5 && Math.abs(dy) < 2.2) {
          const d = Math.max(0.25, Math.sqrt(dSq));
          sh.state = 'escape_dart';
          sh.stateTimer = 0.36;
          sh.alertness = 1.0;
          sh.abdomenFlex = 1.3;
          sh.vx = (dx / d) * 4.8;
          sh.vy = 1.45;
          sh.vz = (dz / d) * 4.8;
        }
      }
    }

    // Periodically prune expired cooldowns so Map stays tiny
    this.pruneCounter++;
    if ((this.pruneCounter & 255) === 0) {
      for (const [k, expiry] of this.cooldowns.entries()) {
        if (this.simTime > expiry + 1.0) {
          this.cooldowns.delete(k);
        }
      }
    }

    res.eventCount = this.activeEvents.length;
    return res;
  }
}
