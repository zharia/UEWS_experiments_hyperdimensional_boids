/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MicroFaunaCategory,
  MicroFaunaEntity,
  MicroFaunaPopulationConfig,
  MicroFaunaSpecies,
  MicroFaunaState,
} from '../types';
import { BoidSimulation4D } from './boids4D';
import { ProceduralFloraSimulation } from './flora';
import { aquariumAudio } from '../audio/aquariumAudio';
import { LandscapeProjection } from '../landscape/LandscapeProjection';

/**
 * Calculates the exact seabed height at (x, z) to match the procedural sand dunes
 * or live 4D evolving landscape projection.
 */
export function getSandBedHeight(x: number, z: number): number {
  const activeProj = LandscapeProjection.getActive();
  if (activeProj) {
    return activeProj.getHeightAt(x, z);
  }
  const macroDunes = Math.sin(x * 0.25) * 0.35 + Math.cos(z * 0.4) * 0.25;
  const currentRipples = Math.sin(x * 1.6 + z * 0.8) * 0.12 + Math.cos(x * 2.4 - z * 1.2) * 0.06;
  const microHollows = Math.sin(x * 4.0 + z * 3.0) * 0.03;
  return -6.72 + macroDunes + currentRipples + microHollows;
}

export class MicroFaunaSimulation {
  public entities: MicroFaunaEntity[] = [];
  public boidSim: BoidSimulation4D;
  public floraSim: ProceduralFloraSimulation;

  // Configuration counts
  public config: MicroFaunaPopulationConfig = {
    crabs: 4,
    snails: 2,
    shrimp: 4,
    medusae: 4,
  };

  // Callbacks for visual micro-effects (bubbles, particles)
  public onSpawnBubble?: (x: number, y: number, z: number, count?: number) => void;
  public surfaceHeightResolver?: (x: number, z: number, baseSandY: number) => number;

  private lastGrazeTime: Map<string, number> = new Map();

  constructor(boidSim: BoidSimulation4D, floraSim: ProceduralFloraSimulation) {
    this.boidSim = boidSim;
    this.floraSim = floraSim;
    this.initPopulation();
  }

  private sampleTerrainY(x: number, z: number): number {
    const sandY = getSandBedHeight(x, z);
    return this.surfaceHeightResolver ? this.surfaceHeightResolver(x, z, sandY) : sandY;
  }

  public initPopulation() {
    this.entities = [];

    // 1. Crabs (High-fidelity Pacific Sand Shore Crabs)
    for (let i = 0; i < this.config.crabs; i++) {
      const x = -10 + (i * 5.2) + (Math.random() - 0.5) * 2;
      const z = -3.5 + Math.random() * 7;
      const y = getSandBedHeight(x, z) + 0.25;

      this.entities.push({
        id: `crab_${i}_${Date.now()}`,
        category: 'crab',
        species: 'shore_crab',
        name: 'Pacific Sand Shore Crab',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: Math.random() * Math.PI * 2,
        pitch: 0,
        roll: 0,
        targetX: x,
        targetY: y,
        targetZ: z,
        state: 'foraging',
        stateTimer: 2 + Math.random() * 4,
        energy: 85,
        sizeScale: 1.15,
        attachedSurface: 'sand',
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
      });
    }

    // 2. Snails (Zebra Nerite & Golden Mystery Snails)
    for (let i = 0; i < this.config.snails; i++) {
      const isNerite = i % 2 === 0;
      const onGlass = i === 1; // First snail crawls on substrate, second grazes on glass
      const surface: 'sand' | 'front_glass' = onGlass ? 'front_glass' : 'sand';
      const x = onGlass ? 4.0 : -6.0 + i * 5.0;
      const z = onGlass ? 5.95 : -1.5 + (Math.random() - 0.5) * 3;
      const y = onGlass ? -1.5 : getSandBedHeight(x, z) + 0.04;

      const targetX = x + (Math.random() - 0.5) * 3;
      const targetY = onGlass ? y + (Math.random() - 0.5) * 2 : y;
      const targetZ = onGlass ? z : z + (Math.random() - 0.5) * 2;
      const initAngle = onGlass
        ? Math.atan2(targetY - y, targetX - x)
        : Math.atan2(targetZ - z, targetX - x);

      this.entities.push({
        id: `snail_${i}_${Date.now()}`,
        category: 'snail',
        species: isNerite ? 'nerite_snail' : 'mystery_snail',
        name: isNerite ? 'Zebra Nerite Snail' : 'Golden Mystery Snail',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: onGlass ? 0 : initAngle,
        pitch: onGlass ? -Math.PI * 0.5 : 0,
        roll: onGlass ? initAngle : 0,
        targetX,
        targetY,
        targetZ,
        state: 'gliding',
        stateTimer: 4 + Math.random() * 5,
        energy: 90,
        sizeScale: isNerite ? 0.32 : 0.38,
        attachedSurface: surface,
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
      });
    }

    // 3. Bioluminescent Hydromedusae (Soft-Body Pelagic Hydrozoans)
    for (let i = 0; i < this.config.medusae; i++) {
      const x = -8 + i * 4.8 + (Math.random() - 0.5) * 2;
      const y = -1.2 + Math.random() * 4.8;
      const z = -3.5 + Math.random() * 7;

      const isInitiallyContracting = Math.random() > 0.65;
      const initYaw = Math.random() * Math.PI * 2;
      const tiltMag = 0.12 + Math.random() * 0.14;
      const hx = Math.sin(initYaw) * tiltMag;
      const hz = Math.cos(initYaw) * tiltMag;
      const hy = Math.sqrt(Math.max(0.1, 1.0 - hx * hx - hz * hz));

      this.entities.push({
        id: `medusa_${i}_${Date.now()}`,
        category: 'medusa',
        species: 'hydromedusa',
        name: 'Bioluminescent Hydromedusa',
        x,
        y,
        z,
        vx: hx * 0.18,
        vy: 0.08,
        vz: hz * 0.18,
        rotationY: initYaw,
        pitch: Math.asin(Math.max(-0.99, Math.min(0.99, hz))),
        roll: -Math.asin(Math.max(-0.99, Math.min(0.99, hx))),
        targetX: Math.max(-10, Math.min(10, x + hx * 4.0)),
        targetY: y,
        targetZ: Math.max(-3.8, Math.min(3.8, z + hz * 4.0)),
        state: isInitiallyContracting ? 'contracting' : 'relaxing',
        stateTimer: isInitiallyContracting ? (0.18 + Math.random() * 0.20) : (0.6 + Math.random() * 1.1),
        energy: 100,
        sizeScale: 0.85 + Math.random() * 0.3,
        attachedSurface: 'free_water',
        animCycle: Math.random() * Math.PI * 2,
        secondaryCycle: Math.random() * Math.PI * 2,
        alertness: 0,
        constriction: isInitiallyContracting ? 0.35 : -0.05,
        constrictionVel: 0,
        bellTarget: isInitiallyContracting ? 0.9 : 0,
        bellStrain: 0,
        bellStrainVel: 0,
        jetWakeStrength: isInitiallyContracting ? 0.45 : 0.1,
        swimHeadingX: hx,
        swimHeadingY: hy,
        swimHeadingZ: hz,
        strokePhase: 0,
        pulseIntensity: 1.0,
        escapePulsesRemaining: 0,
      });
    }

    // 4. Ghost Shrimp (Delicate translucent glass scavengers)
    for (let i = 0; i < this.config.shrimp; i++) {
      const onRock = i % 2 === 0;
      const x = onRock ? (-3.5 + i * 2.2 + (Math.random() - 0.5) * 1.5) : (-7 + i * 3.5 + (Math.random() - 0.5) * 2);
      const z = -2.5 + Math.random() * 5.0;
      const y = onRock ? (getSandBedHeight(x, z) + 0.8 + Math.random() * 0.5) : (getSandBedHeight(x, z) + 0.18);

      this.entities.push({
        id: `shrimp_${i}_${Date.now()}`,
        category: 'shrimp',
        species: 'ghost_shrimp',
        name: 'Crystal Ghost Shrimp',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: Math.random() * Math.PI * 2,
        pitch: 0,
        roll: 0,
        targetX: x,
        targetY: y,
        targetZ: z,
        state: onRock ? 'perched' : 'foraging',
        stateTimer: 3 + Math.random() * 4,
        energy: 90,
        sizeScale: 0.38 + Math.random() * 0.08,
        attachedSurface: onRock ? 'rock' : 'sand',
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
        pleopodPhase: Math.random() * Math.PI * 2,
        abdomenFlex: 0.2,
      });
    }
  }

  public setPopulationCounts(counts: Partial<MicroFaunaPopulationConfig>) {
    if (counts.crabs !== undefined) this.config.crabs = Math.max(0, Math.min(12, counts.crabs));
    if (counts.snails !== undefined) this.config.snails = Math.max(0, Math.min(6, counts.snails));
    if (counts.shrimp !== undefined) this.config.shrimp = Math.max(0, Math.min(12, counts.shrimp));
    if (counts.medusae !== undefined) this.config.medusae = Math.max(0, Math.min(10, counts.medusae));
    this.initPopulation();
  }

  public update(dt: number, dayNightPhase: number = 0.25) {
    const clampedDt = Math.min(dt, 0.05);

    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      e.animCycle += clampedDt * 3.5;
      e.secondaryCycle += clampedDt * 2.0;

      // Relax alertness gradually
      if (e.alertness > 0) {
        e.alertness = Math.max(0, e.alertness - clampedDt * 0.6);
      }

      switch (e.category) {
        case 'crab':
          this.updateCrab(e, clampedDt);
          break;
        case 'snail':
          this.updateSnail(e, clampedDt);
          break;
        case 'shrimp':
          this.updateShrimp(e, clampedDt);
          break;
        case 'medusa':
          this.updateMedusa(e, clampedDt, dayNightPhase);
          break;
      }
    }
  }

  // ==================== CRAB BEHAVIOR ====================
  private updateCrab(crab: MicroFaunaEntity, dt: number) {
    crab.stateTimer -= dt;

    // Conspecific Proximity Reactions: Standoff and lateral yield
    for (let j = 0; j < this.entities.length; j++) {
      const other = this.entities[j];
      if (other.category === 'crab' && other.id !== crab.id) {
        const cdx = crab.x - other.x;
        const cdz = crab.z - other.z;
        const cDistSq = cdx * cdx + cdz * cdz;
        if (cDistSq < 1.6 && cDistSq > 0.001) {
          const cDist = Math.sqrt(cDistSq);
          crab.alertness = Math.min(1.0, crab.alertness + 0.35);
          const push = (1.26 - cDist) * 0.8;
          crab.vx += (cdx / cDist) * push;
          crab.vz += (cdz / cDist) * push;
        }
      }
    }

    // Check for sunken food flakes on the seabed
    if (crab.state !== 'eating' && crab.state !== 'defensive') {
      const nearbyPellet = this.findNearestSunkenFood(crab.x, crab.z, 7.5);
      if (nearbyPellet) {
        crab.state = 'seeking_food';
        crab.targetX = nearbyPellet.x;
        crab.targetZ = nearbyPellet.z;
      }
    }

    if (crab.state === 'seeking_food') {
      const dx = crab.targetX - crab.x;
      const dz = crab.targetZ - crab.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist < 0.65) {
        // Grabbed the food!
        crab.state = 'eating';
        crab.stateTimer = 2.8;
        aquariumAudio.playCrabSnap();
        this.onSpawnBubble?.(crab.x, crab.y + 0.3, crab.z, 3);

        // Remove the eaten pellet from boidSim
        const pellet = this.findNearestSunkenFood(crab.x, crab.z, 1.2);
        if (pellet) {
          this.boidSim.removeFoodPellet(pellet.id);
        }
      } else {
        // Scuttle toward food with sideways orientation
        const moveSpeed = 1.4;
        const angle = Math.atan2(dz, dx);
        crab.rotationY = angle + Math.PI * 0.5; // Scuttle sideways
        crab.vx = (dx / dist) * moveSpeed;
        crab.vz = (dz / dist) * moveSpeed;
      }
    } else if (crab.state === 'foraging') {
      if (crab.stateTimer <= 0) {
        if (Math.random() < 0.4) {
          crab.state = 'resting';
          crab.stateTimer = 1.8 + Math.random() * 3.5;
          crab.vx = 0;
          crab.vz = 0;
        } else {
          // Pick a new foraging destination on sand
          crab.targetX = Math.max(-12, Math.min(12, crab.x + (Math.random() - 0.5) * 5));
          crab.targetZ = Math.max(-4.8, Math.min(4.8, crab.z + (Math.random() - 0.5) * 5));
          crab.stateTimer = 2.5 + Math.random() * 3;
        }
      }

      const dx = crab.targetX - crab.x;
      const dz = crab.targetZ - crab.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.4) {
        const moveSpeed = 0.65;
        const angle = Math.atan2(dz, dx);
        // Crabs prefer scuttling sideways (+/- 90 degrees to heading)
        crab.rotationY = angle + (Math.PI * 0.5);
        crab.vx = (dx / dist) * moveSpeed;
        crab.vz = (dz / dist) * moveSpeed;

        // Substrate sifting: claws stir sand, occasionally ejecting micro-detritus
        if (Math.random() < 0.012) {
          this.onSpawnBubble?.(crab.x, crab.y + 0.12, crab.z, 1);
        }
      } else {
        crab.vx *= 0.8;
        crab.vz *= 0.8;
      }
    } else if (crab.state === 'eating') {
      crab.vx = 0;
      crab.vz = 0;
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 3 + Math.random() * 4;
      }
    } else if (crab.state === 'defensive') {
      crab.vx = 0;
      crab.vz = 0;
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 2;
      }
    } else if (crab.state === 'resting') {
      crab.vx = 0;
      crab.vz = 0;
      // Eyestalk flick & maxilliped grooming timer
      crab.eyestalkFlick = ((crab.eyestalkFlick ?? 0) + dt) % 4.5;

      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 3 + Math.random() * 3;
      }
    }

    // Apply motion and conform strictly to seabed topography
    crab.x = Math.max(-12.5, Math.min(12.5, crab.x + crab.vx * dt));
    crab.z = Math.max(-4.8, Math.min(4.8, crab.z + crab.vz * dt));

    const sandH = this.sampleTerrainY(crab.x, crab.z);
    // Measure local terrain gradient across crab width (delta = 0.35)
    const delta = 0.35;
    const hR = this.sampleTerrainY(crab.x + delta, crab.z);
    const hL = this.sampleTerrainY(crab.x - delta, crab.z);
    const hF = this.sampleTerrainY(crab.x, crab.z + delta);
    const hB = this.sampleTerrainY(crab.x, crab.z - delta);

    const slopeX = (hR - hL) / (2 * delta);
    const slopeZ = (hF - hB) / (2 * delta);

    // Sample terrain across the crab leg span to ensure legs never clip into sloped dunes or basalt steps
    const legSpan = 0.95 * (crab.sizeScale ?? 1.0);
    const cosY = Math.cos(crab.rotationY);
    const sinY = Math.sin(crab.rotationY);
    const sandRight = this.sampleTerrainY(crab.x + cosY * legSpan, crab.z - sinY * legSpan);
    const sandLeft = this.sampleTerrainY(crab.x - cosY * legSpan, crab.z + sinY * legSpan);
    const sandFront = this.sampleTerrainY(crab.x + sinY * (legSpan * 0.6), crab.z + cosY * (legSpan * 0.6));
    const sandBack = this.sampleTerrainY(crab.x - sinY * (legSpan * 0.6), crab.z - cosY * (legSpan * 0.6));
    const highestSubstrate = Math.max(sandH, sandRight, sandLeft, sandFront, sandBack);

    // Height offset: keep body sufficiently elevated above local peaks so all leg segments remain visible
    crab.y = Math.max(sandH + 0.25, highestSubstrate + 0.16);

    // Align crab orientation to the substrate slope
    const localSlopeZ = slopeX * sinY + slopeZ * cosY;
    const localSlopeX = slopeX * cosY - slopeZ * sinY;

    // Smoothly tilt crab pitch and roll to follow dunes without jitter
    const targetPitch = -Math.atan(Math.max(-0.6, Math.min(0.6, localSlopeZ)));
    const targetRoll = Math.atan(Math.max(-0.6, Math.min(0.6, localSlopeX)));
    crab.pitch += (targetPitch - crab.pitch) * Math.min(1, dt * 8.0);
    crab.roll += (targetRoll - crab.roll) * Math.min(1, dt * 8.0);
  }

  // ==================== SNAIL BEHAVIOR ====================
  private updateSnail(snail: MicroFaunaEntity, dt: number) {
    snail.stateTimer -= dt;

    if (snail.state === 'retracted') {
      // Retracted within shell: strictly stationary
      snail.vx = 0;
      snail.vy = 0;
      snail.vz = 0;
      if (snail.stateTimer <= 0) {
        snail.state = 'gliding';
        snail.stateTimer = 5 + Math.random() * 5;
      }
      return;
    }

    // Radula Scraping Cycle: Crawl forward -> rasp radula -> hesitation check
    snail.radulaPhase = ((snail.radulaPhase ?? 0) + dt * 0.9) % 1.0;
    let radulaSpeedFactor = 1.0;
    if (snail.radulaPhase > 0.45 && snail.radulaPhase <= 0.85) {
      radulaSpeedFactor = 0.24; // Head dips down, rasping radula against biofilm
    } else if (snail.radulaPhase > 0.85) {
      radulaSpeedFactor = 0.55; // Micro-hesitation before next thrust
    }

    if (snail.attachedSurface === 'front_glass') {
      // Front glass pane grazing: slow, steady, authentic gastropod glide
      const crawlSpeed = 0.06 * radulaSpeedFactor;
      const dx = snail.targetX - snail.x;
      const dy = snail.targetY - snail.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 0.25) {
        let targetAngle = Math.atan2(dy, dx);

        // Avert glass perimeter
        if (snail.x < -11.0) targetAngle = 0;
        else if (snail.x > 11.0) targetAngle = Math.PI;
        if (snail.y < -4.5) targetAngle = Math.PI * 0.5;
        else if (snail.y > 4.5) targetAngle = -Math.PI * 0.5;

        // Smoothly interpolate roll angle (crawl heading in the XY plane) without snapping
        let diff = targetAngle - snail.roll;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        snail.roll += diff * Math.min(1.0, dt * 1.6);

        snail.vx = Math.cos(snail.roll) * crawlSpeed;
        snail.vy = Math.sin(snail.roll) * crawlSpeed;
        snail.x += snail.vx * dt;
        snail.y += snail.vy * dt;
      } else {
        snail.vx = 0;
        snail.vy = 0;
        if (snail.stateTimer <= 0) {
          // Pick next gentle grazing destination on glass
          snail.targetX = Math.max(-11.0, Math.min(11.0, snail.x + (Math.random() - 0.5) * 3.5));
          snail.targetY = Math.max(-4.8, Math.min(4.8, snail.y + (Math.random() - 0.5) * 2.5));
          snail.stateTimer = 4 + Math.random() * 5;
        }
      }

      // Proper glass alignment: sole (-Y) against glass pane, shell (+Y) visible into tank
      snail.pitch = -Math.PI * 0.5;
      snail.rotationY = 0;
      snail.z = 5.95;
      snail.x = Math.max(-12.0, Math.min(12.0, snail.x));
      snail.y = Math.max(-5.2, Math.min(5.2, snail.y));

      // Active Algae Grazing!
      const now = performance.now();
      const lastGraze = this.lastGrazeTime.get(snail.id) ?? 0;
      if (now - lastGraze > 1200 && snail.radulaPhase > 0.45 && snail.radulaPhase < 0.85) {
        this.lastGrazeTime.set(snail.id, now);
        const canvasX = ((snail.x - -14.2) / 28.4) * this.floraSim.width;
        const canvasY = ((7.2 - snail.y) / 14.4) * this.floraSim.height;
        this.floraSim.cleanRadius(canvasX, canvasY, 10);
        aquariumAudio.playSnailGraze();
        this.onSpawnBubble?.(snail.x, snail.y + 0.05, snail.z - 0.05, 1);
      }
    } else {
      // Substrate / Sand bed crawling: calm, continuous glide following terrain contours
      const crawlSpeed = 0.07 * radulaSpeedFactor;
      const dx = snail.targetX - snail.x;
      const dz = snail.targetZ - snail.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.25) {
        const targetAngle = Math.atan2(dz, dx);
        // Smoothly interpolate yaw rotation without angular snapping
        let diff = targetAngle - snail.rotationY;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        snail.rotationY += diff * Math.min(1.0, dt * 1.8);

        snail.vx = Math.cos(snail.rotationY) * crawlSpeed;
        snail.vz = Math.sin(snail.rotationY) * crawlSpeed;
        snail.x += snail.vx * dt;
        snail.z += snail.vz * dt;
      } else {
        snail.vx = 0;
        snail.vz = 0;
        if (snail.stateTimer <= 0) {
          snail.targetX = Math.max(-11.5, Math.min(11.5, snail.x + (Math.random() - 0.5) * 4.0));
          snail.targetZ = Math.max(-4.2, Math.min(4.2, snail.z + (Math.random() - 0.5) * 3.0));
          snail.stateTimer = 4 + Math.random() * 5;
        }
      }

      snail.x = Math.max(-12.0, Math.min(12.0, snail.x));
      snail.z = Math.max(-4.5, Math.min(4.5, snail.z));
      const targetY = this.sampleTerrainY(snail.x, snail.z) + 0.04;
      snail.y += (targetY - snail.y) * Math.min(1.0, dt * 6.0); // Smooth vertical adherence
      snail.pitch = 0;
      snail.roll = 0;
    }
  }

  // ==================== GHOST SHRIMP BEHAVIOR ====================
  private updateShrimp(shrimp: MicroFaunaEntity, dt: number) {
    shrimp.stateTimer -= dt;
    shrimp.animCycle += dt * 3.0;

    // Pleopod flutter frequency
    const isHovering = shrimp.state === 'hovering' || shrimp.state === 'escape_dart';
    const pleopodRate = shrimp.state === 'escape_dart' ? 32.0 : (isHovering ? 16.0 : 4.0);
    shrimp.pleopodPhase = ((shrimp.pleopodPhase ?? 0) + dt * pleopodRate) % (Math.PI * 2);

    // Threat detection: Crab approaching or fast fish triggers Caridoid Escape Reaction
    if (shrimp.state !== 'escape_dart') {
      for (let j = 0; j < this.entities.length; j++) {
        const other = this.entities[j];
        if (other.category === 'crab' || (other.category === 'shrimp' && other.id !== shrimp.id)) {
          const dx = shrimp.x - other.x;
          const dz = shrimp.z - other.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < (other.category === 'crab' ? 2.5 : 0.8) && dSq > 0.001) {
            const dist = Math.sqrt(dSq);
            this.triggerShrimpEscape(shrimp, dx / dist, dz / dist);
            break;
          }
        }
      }
    }

    if (shrimp.state === 'escape_dart') {
      // Rapid retro-propulsion with hydrodynamic decay
      shrimp.x += shrimp.vx * dt;
      shrimp.y += shrimp.vy * dt;
      shrimp.z += shrimp.vz * dt;

      shrimp.vx *= (1.0 - 2.2 * dt);
      shrimp.vz *= (1.0 - 2.2 * dt);
      shrimp.vy -= 1.4 * dt;

      // Abdomen flex: curled under cephalothorax, then opening
      shrimp.abdomenFlex = Math.max(0.2, (shrimp.abdomenFlex ?? 1.2) - dt * 2.0);

      if (shrimp.stateTimer <= 0) {
        shrimp.state = 'hovering';
        shrimp.stateTimer = 1.6 + Math.random() * 2.0;
      }
    } else if (shrimp.state === 'hovering') {
      // Graceful midwater hovering with neutral buoyancy
      shrimp.abdomenFlex = 0.22;

      const dx = shrimp.targetX - shrimp.x;
      const dz = shrimp.targetZ - shrimp.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.3) {
        const hoverSpd = 0.65;
        const targetHeading = Math.atan2(dz, dx);
        let diff = targetHeading - shrimp.rotationY;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        shrimp.rotationY += diff * Math.min(1.0, dt * 2.5);

        shrimp.vx = Math.cos(shrimp.rotationY) * hoverSpd;
        shrimp.vz = Math.sin(shrimp.rotationY) * hoverSpd;
      } else {
        shrimp.vx *= 0.85;
        shrimp.vz *= 0.85;
      }

      // Neutral buoyancy gentle undulating
      shrimp.vy = Math.sin(shrimp.animCycle * 1.8) * 0.25;

      shrimp.x += shrimp.vx * dt;
      shrimp.y += shrimp.vy * dt;
      shrimp.z += shrimp.vz * dt;

      if (shrimp.stateTimer <= 0) {
        if (Math.random() < 0.5) {
          shrimp.state = 'perched';
          shrimp.stateTimer = 2.5 + Math.random() * 4.0;
        } else {
          shrimp.targetX = Math.max(-10, Math.min(10, shrimp.x + (Math.random() - 0.5) * 4.0));
          shrimp.targetZ = Math.max(-4, Math.min(4, shrimp.z + (Math.random() - 0.5) * 3.5));
          shrimp.stateTimer = 2.0 + Math.random() * 3.0;
        }
      }
    } else if (shrimp.state === 'foraging') {
      // Substrate / Rock foraging with chelae plucking
      shrimp.abdomenFlex = 0.32;
      const dx = shrimp.targetX - shrimp.x;
      const dz = shrimp.targetZ - shrimp.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.25) {
        const scuttleSpd = 0.55;
        const targetHeading = Math.atan2(dz, dx);
        let diff = targetHeading - shrimp.rotationY;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        shrimp.rotationY += diff * Math.min(1.0, dt * 3.5);

        shrimp.vx = Math.cos(shrimp.rotationY) * scuttleSpd;
        shrimp.vz = Math.sin(shrimp.rotationY) * scuttleSpd;
      } else {
        shrimp.vx = 0;
        shrimp.vz = 0;
        if (shrimp.stateTimer <= 0) {
          if (Math.random() < 0.4) {
            shrimp.state = 'hovering';
            shrimp.stateTimer = 2.0 + Math.random() * 3.0;
          } else {
            shrimp.targetX = Math.max(-11, Math.min(11, shrimp.x + (Math.random() - 0.5) * 3.0));
            shrimp.targetZ = Math.max(-4.2, Math.min(4.2, shrimp.z + (Math.random() - 0.5) * 3.0));
            shrimp.stateTimer = 2.0 + Math.random() * 3.0;
          }
        }
      }

      shrimp.x += shrimp.vx * dt;
      shrimp.z += shrimp.vz * dt;
      const sandY = getSandBedHeight(shrimp.x, shrimp.z) + 0.18;
      shrimp.y += (sandY - shrimp.y) * Math.min(1.0, dt * 5.0);
    } else {
      // Perched
      shrimp.vx = 0;
      shrimp.vy = 0;
      shrimp.vz = 0;
      shrimp.abdomenFlex = 0.28;

      if (shrimp.stateTimer <= 0) {
        shrimp.state = Math.random() < 0.6 ? 'foraging' : 'hovering';
        shrimp.stateTimer = 2.5 + Math.random() * 3.5;
        shrimp.targetX = Math.max(-10, Math.min(10, shrimp.x + (Math.random() - 0.5) * 4.0));
        shrimp.targetZ = Math.max(-4, Math.min(4, shrimp.z + (Math.random() - 0.5) * 3.5));
      }
    }

    // Boundaries
    shrimp.x = Math.max(-12, Math.min(12, shrimp.x));
    shrimp.z = Math.max(-4.5, Math.min(4.5, shrimp.z));
    const minY = getSandBedHeight(shrimp.x, shrimp.z) + 0.16;
    if (shrimp.y < minY) {
      shrimp.y = minY;
      if (shrimp.state === 'escape_dart') shrimp.vy = Math.abs(shrimp.vy) * 0.4;
    }
    if (shrimp.y > 4.8) {
      shrimp.y = 4.8;
      if (shrimp.state === 'escape_dart') shrimp.vy = -0.2;
    }
  }

  private triggerShrimpEscape(shrimp: MicroFaunaEntity, repelDirX: number, repelDirZ: number) {
    shrimp.state = 'escape_dart';
    shrimp.stateTimer = 0.38;
    shrimp.alertness = 1.0;
    shrimp.abdomenFlex = 1.35; // Instant tail curl snap
    const dartSpeed = 5.4;
    shrimp.vx = repelDirX * dartSpeed;
    shrimp.vz = repelDirZ * dartSpeed;
    shrimp.vy = 1.7 + Math.random() * 0.6;
    shrimp.rotationY = Math.atan2(-repelDirZ, -repelDirX);
    this.onSpawnBubble?.(shrimp.x, shrimp.y, shrimp.z, 2);
  }

  // ==================== BIOLUMINESCENT HYDROMEDUSA SOFT-BODY PHYSICS ====================
  private updateMedusa(medusa: MicroFaunaEntity, dt: number, dayNightPhase: number = 0.25) {
    if (dt <= 0) return;
    medusa.stateTimer -= dt;

    // Initialize soft-body state defensively (handles externally constructed entities)
    let c = medusa.constriction ?? 0;
    let cVel = medusa.constrictionVel ?? 0;
    let strain = medusa.bellStrain ?? 0;
    let strainVel = medusa.bellStrainVel ?? 0;
    let wake = medusa.jetWakeStrength ?? 0;
    let hx = medusa.swimHeadingX ?? 0;
    let hy = medusa.swimHeadingY ?? 1;
    let hz = medusa.swimHeadingZ ?? 0;
    const pulseIntensity = medusa.pulseIntensity ?? 1.0;

    // 1. Diel Vertical Migration: Phototaxis preferred water column layer
    const isDaylight = dayNightPhase >= 0.15 && dayNightPhase <= 0.45;
    const isNight = dayNightPhase >= 0.65 || dayNightPhase < 0.10;
    let preferredDepth = -0.4;
    if (isDaylight) {
      preferredDepth = -2.4 + Math.sin(medusa.secondaryCycle * 0.25) * 0.85;
    } else if (isNight) {
      preferredDepth = 2.1 + Math.sin(medusa.secondaryCycle * 0.25) * 1.05;
    } else {
      preferredDepth = -0.3 + Math.sin(medusa.secondaryCycle * 0.25) * 0.95;
    }

    // 2. Bioluminescent Startle Flash & Escape Trigger from fast fish wakes
    if (this.boidSim && this.boidSim.boids) {
      const boids = this.boidSim.boids;
      for (let bIdx = 0; bIdx < boids.length; bIdx += 4) {
        const fish = boids[bIdx];
        const fdx = medusa.x - fish.x;
        const fdy = medusa.y - fish.y;
        const fdz = medusa.z - fish.z;
        const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz;
        if (fDistSq < 4.2 && fish.speed > 2.2) {
          medusa.alertness = 1.0;
          medusa.pulseIntensity = 1.65;
          medusa.escapePulsesRemaining = Math.max(medusa.escapePulsesRemaining ?? 0, 3);
          const fDist = Math.max(0.25, Math.sqrt(fDistSq));
          // Steer escape waypoint smoothly away from fish
          medusa.targetX = Math.max(-10.5, Math.min(10.5, medusa.x + (fdx / fDist) * 4.5));
          medusa.targetZ = Math.max(-3.8, Math.min(3.8, medusa.z + (fdz / fDist) * 4.5));
          if (medusa.state !== 'contracting') {
            medusa.state = 'contracting';
            medusa.stateTimer = 0.28;
          }
          break;
        }
      }
    }

    // 3. Smooth 3D Heading Steering (wander, diel depth, soft tank margins, conspecific avoidance)
    const sandFloor = this.sampleTerrainY(medusa.x, medusa.z) + 1.25;
    const isEscaping = (medusa.escapePulsesRemaining ?? 0) > 0;

    // Gentle wandering target shift continuously over time (no discrete velocity snapping!)
    const wanderAngle = medusa.secondaryCycle * 0.22 + (medusa.id.charCodeAt(medusa.id.length - 1) || 0);
    const toTargetX = (medusa.targetX - medusa.x) * 0.14 + Math.cos(wanderAngle) * 0.18;
    const toTargetZ = (medusa.targetZ - medusa.z) * 0.14 + Math.sin(wanderAngle * 0.87) * 0.18;
    let desiredX = toTargetX;
    let desiredZ = toTargetZ;

    // Vertical desire balances upright buoyancy posture + diel layer + seabed/surface cushion
    let desiredY = 0.72 + (preferredDepth - medusa.y) * 0.14;

    // Soft glass & terrain boundary turn-away steering
    if (medusa.x > 9.4) desiredX -= (medusa.x - 9.4) * 0.55;
    if (medusa.x < -9.4) desiredX += (-9.4 - medusa.x) * 0.55;
    if (medusa.z > 3.2) desiredZ -= (medusa.z - 3.2) * 0.65;
    if (medusa.z < -3.2) desiredZ += (-3.2 - medusa.z) * 0.65;
    if (medusa.y > 4.2) desiredY -= (medusa.y - 4.2) * 0.75;
    if (medusa.y < sandFloor + 1.0) desiredY += (sandFloor + 1.0 - medusa.y) * 1.15;

    // Conspecific gentle avoidance so medusae weave smoothly around each other
    for (let j = 0; j < this.entities.length; j++) {
      const other = this.entities[j];
      if (other.category === 'medusa' && other.id !== medusa.id) {
        const odx = medusa.x - other.x;
        const ody = medusa.y - other.y;
        const odz = medusa.z - other.z;
        const oDistSq = odx * odx + ody * ody + odz * odz;
        if (oDistSq < 3.6 && oDistSq > 0.001) {
          const oDist = Math.sqrt(oDistSq);
          const rep = (1.0 - oDist / 1.9) * 0.55;
          desiredX += (odx / oDist) * rep;
          desiredY += (ody / oDist) * rep * 0.6;
          desiredZ += (odz / oDist) * rep;
        }
      }
    }

    // Clamp max natural bell tilt angle (~42 deg normally, ~60 deg when escaping/avoiding)
    const minUpY = isEscaping ? 0.35 : 0.62;
    const desHoriz = Math.sqrt(desiredX * desiredX + desiredZ * desiredZ);
    const desLen = Math.sqrt(desiredX * desiredX + desiredY * desiredY + desiredZ * desiredZ) || 1.0;
    let normDesX = desiredX / desLen;
    let normDesY = desiredY / desLen;
    let normDesZ = desiredZ / desLen;
    if (normDesY < minUpY && desHoriz > 0.0001) {
      normDesY = minUpY;
      const scaleH = Math.sqrt(Math.max(0, 1.0 - minUpY * minUpY)) / (desHoriz / desLen);
      normDesX *= scaleH;
      normDesZ *= scaleH;
    } else if (normDesY < minUpY) {
      normDesX = 0;
      normDesY = 1;
      normDesZ = 0;
    }

    // Steer heading smoothly (stronger turning torque during active stroke, gentle passive rotation during glide)
    const turnRate = medusa.state === 'contracting' ? (isEscaping ? 4.2 : 2.3) : 1.05;
    const turnAlpha = 1.0 - Math.exp(-dt * turnRate);
    hx += (normDesX - hx) * turnAlpha;
    hy += (normDesY - hy) * turnAlpha;
    hz += (normDesZ - hz) * turnAlpha;
    const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1.0;
    hx /= hLen;
    hy /= hLen;
    hz /= hLen;

    // 4. Phase State Machine Driving Continuous Muscular Target (No Discontinuous Jumps)
    let bellTarget = 0;
    if (medusa.state === 'contracting') {
      const duration = isEscaping ? 0.28 : 0.42;
      const progress = Math.max(0, Math.min(1.0, 1.0 - medusa.stateTimer / duration));
      // Smooth raised-cosine neuromuscular activation envelope: 0 -> peak -> release
      const envelope = Math.sin(progress * Math.PI * 0.65);
      bellTarget = envelope * (0.95 * pulseIntensity);
      medusa.strokePhase = progress * 0.35;

      if (medusa.stateTimer <= 0) {
        medusa.state = 'relaxing';
        if (medusa.escapePulsesRemaining && medusa.escapePulsesRemaining > 0) {
          medusa.escapePulsesRemaining--;
          medusa.stateTimer = 0.46; // Rapid escape cadence
        } else {
          medusa.stateTimer = 1.25 + Math.random() * 0.95;
          medusa.pulseIntensity = 1.0;
        }
        // Pick next gentle drift waypoint smoothly (zero velocity jump!)
        medusa.targetX = Math.max(-10.5, Math.min(10.5, medusa.x + (Math.random() - 0.5) * 4.2));
        medusa.targetZ = Math.max(-3.6, Math.min(3.6, medusa.z + (Math.random() - 0.5) * 3.4));
      }
    } else {
      const relaxDuration = isEscaping ? 0.46 : 1.75;
      const progress = Math.max(0, Math.min(1.0, 1.0 - medusa.stateTimer / relaxDuration));
      bellTarget = 0;
      medusa.strokePhase = 0.35 + progress * 0.65;

      if (medusa.stateTimer <= 0) {
        medusa.state = 'contracting';
        const nextEscaping = (medusa.escapePulsesRemaining ?? 0) > 0;
        medusa.stateTimer = nextEscaping ? 0.28 : 0.42;
        if (!nextEscaping) {
          medusa.pulseIntensity = 1.0;
        }
        aquariumAudio.playMedusaPulse();
      }
    }
    medusa.bellTarget = bellTarget;

    // 5. 2nd-Order Viscoelastic Bell Spring-Damper + Mesoglea Rim Strain ODE (2 substeps for unconditional stability)
    const subSteps = 2;
    const subDt = dt / subSteps;
    let totalThrustImpulse = 0;
    let totalRefillBoost = 0;

    // Stiffer neuromuscular contraction during systole; springy mesoglea elastic recoil during diastole
    const kSpring = medusa.state === 'contracting' ? (isEscaping ? 125.0 : 88.0) : 44.0;
    const cDamp = medusa.state === 'contracting' ? 12.0 : 5.4; // Underdamped diastole gives natural elastic flare overshoot!
    const kStrain = 115.0;
    const cStrainDamp = 4.8;

    for (let s = 0; s < subSteps; s++) {
      const prevCVel = cVel;
      // Nonlinear stiffening at extreme compression/flare
      const elasticRestoring = kSpring * (bellTarget - c) - 18.0 * c * c * c;
      const accC = elasticRestoring - cDamp * cVel;
      cVel += accC * subDt;
      c += cVel * subDt;
      c = Math.max(-0.52, Math.min(1.85, c));

      // Secondary gelatinous rim flutter excited by constriction snap & recoil jerk
      const cJerk = (cVel - prevCVel) / Math.max(1e-4, subDt);
      const accStrain = -kStrain * strain - cStrainDamp * strainVel - cJerk * 0.022;
      strainVel += accStrain * subDt;
      strain += strainVel * subDt;
      strain = Math.max(-0.5, Math.min(0.5, strain));

      // Hydrodynamic jet propulsion: expelled water momentum proportional to positive radial squeeze rate
      if (cVel > 0.02) {
        const squeezeEff = cVel * (0.45 + 0.55 * Math.max(0, c));
        totalThrustImpulse += squeezeEff * 1.15 * subDt;
      } else if (cVel < -0.05 && c > -0.18) {
        // Stopping-vortex energy recovery during early elastic bell expansion (passive coast boost)
        totalRefillBoost += (-cVel) * 0.24 * subDt;
      }
    }

    // Apply jet thrust + stopping-vortex boost along true 3D tilted bell axis (hx, hy, hz)
    const axialPush = totalThrustImpulse + totalRefillBoost;
    medusa.vx += hx * axialPush;
    medusa.vy += hy * axialPush;
    medusa.vz += hz * axialPush;

    // Smooth vortex wake energy accumulator (drives tentacle downwash & toroidal curl)
    const activeSqueeze = Math.max(0, cVel);
    wake = wake * Math.exp(-dt * 2.1) + activeSqueeze * dt * 0.95;
    wake = Math.min(2.6, wake);

    // 6. Mild Negative Buoyancy + Ambient Water Eddies + Painted Fluid Vortices + Hydrodynamic Drag
    medusa.vy -= 0.24 * dt;

    // Gentle ambient water column circulation
    const flowPhase = medusa.secondaryCycle * 0.35;
    medusa.vx += Math.sin(flowPhase + medusa.y * 0.3) * 0.045 * dt;
    medusa.vz += Math.cos(flowPhase * 0.8 + medusa.x * 0.2) * 0.045 * dt;

    // Couple nearby fluid vortices & stir disturbances from BoidSimulation4D
    if (this.boidSim) {
      const vortices = this.boidSim.fluidVortices;
      for (let vp = 0; vp < vortices.length; vp++) {
        const vor = vortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const vdx = medusa.x - vor.x;
        const vdy = medusa.y - vor.y;
        const vdz = medusa.z - vor.z;
        const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
        const r2 = vor.radius * vor.radius;
        if (d2 < r2 && d2 > 0.04) {
          const decay = 1.0 - vor.age / vor.maxAge;
          const falloff = (1.0 - d2 / r2) * decay * vor.strength * 0.95;
          medusa.vx += (vor.vx - vdy * 0.45) * falloff * dt;
          medusa.vy += (vor.vy + vdx * 0.45) * falloff * dt;
          medusa.vz += vor.vz * falloff * dt;
          // Vortex shear gently perturbs heading & rim flutter
          hx += (vor.vx - vdy * 0.25) * falloff * 0.18 * dt;
          hz += vor.vz * falloff * 0.18 * dt;
          strainVel += falloff * 0.35 * dt;
        }
      }
      if (this.boidSim.disturbance) {
        const distObj = this.boidSim.disturbance;
        const ddx = medusa.x - distObj.x;
        const ddy = medusa.y - distObj.y;
        const ddz = medusa.z - distObj.z;
        const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d2 < 16.0 && d2 > 0.02) {
          const d = Math.sqrt(d2);
          const f = (1.0 - d / 4.0) * distObj.strength * 2.2 * dt;
          medusa.vx += (ddx / d) * f;
          medusa.vy += (ddy / d) * f;
          medusa.vz += (ddz / d) * f;
        }
      }
    }

    // Soft cushion near upper water surface & seabed before hard bounds
    if (medusa.y > 4.6) {
      medusa.vy -= (medusa.y - 4.6) * 1.4 * dt;
    }
    if (medusa.y < sandFloor + 0.35) {
      medusa.vy += (sandFloor + 0.35 - medusa.y) * 2.2 * dt;
      if (medusa.state !== 'contracting' && medusa.y < sandFloor + 0.1) {
        medusa.state = 'contracting';
        medusa.stateTimer = 0.42;
        aquariumAudio.playMedusaPulse();
      }
    }

    // Frame-rate independent added-mass & quadratic hydrodynamic drag
    const speed = Math.sqrt(medusa.vx * medusa.vx + medusa.vy * medusa.vy + medusa.vz * medusa.vz);
    // Lateral profile drag is higher than axial streamlined glide drag
    const dragCoeff = 0.62 + 0.85 * speed + Math.max(0, -c) * 0.35;
    const dragFactor = Math.exp(-dt * dragCoeff);
    medusa.vx *= dragFactor;
    medusa.vy *= dragFactor;
    medusa.vz *= dragFactor;

    medusa.x += medusa.vx * dt;
    medusa.y += medusa.vy * dt;
    medusa.z += medusa.vz * dt;

    // Outer safety boundary clamp (only engaged under extreme external push)
    if (medusa.y > 5.2) {
      medusa.y = 5.2;
      medusa.vy = Math.min(0, medusa.vy);
    }
    if (medusa.y < sandFloor) {
      medusa.y = sandFloor;
      medusa.vy = Math.max(0, medusa.vy);
    }
    if (medusa.x > 12) { medusa.x = 12; medusa.vx = Math.min(0, medusa.vx); }
    if (medusa.x < -12) { medusa.x = -12; medusa.vx = Math.max(0, medusa.vx); }
    if (medusa.z > 4.5) { medusa.z = 4.5; medusa.vz = Math.min(0, medusa.vz); }
    if (medusa.z < -4.5) { medusa.z = -4.5; medusa.vz = Math.max(0, medusa.vz); }

    // 7. Smooth Hydrodynamic Bell Orientation Aligned to World (hx, hy, hz) in 'YXZ' Euler Frame
    medusa.rotationY += dt * 0.14;
    const cy = Math.cos(medusa.rotationY);
    const sy = Math.sin(medusa.rotationY);
    const localHx = hx * cy - hz * sy;
    const localHz = hx * sy + hz * cy;
    const targetRoll = Math.max(-0.85, Math.min(0.85, -Math.asin(Math.max(-0.98, Math.min(0.98, localHx)))));
    const targetPitch = Math.max(-0.85, Math.min(0.85, Math.atan2(localHz, Math.max(0.1, hy))));
    const rotAlpha = 1.0 - Math.exp(-dt * 6.5);
    medusa.pitch += (targetPitch - medusa.pitch) * rotAlpha;
    medusa.roll += (targetRoll - medusa.roll) * rotAlpha;

    // Persist updated soft-body state
    medusa.constriction = c;
    medusa.constrictionVel = cVel;
    medusa.bellStrain = strain;
    medusa.bellStrainVel = strainVel;
    medusa.jetWakeStrength = wake;
    medusa.swimHeadingX = hx;
    medusa.swimHeadingY = hy;
    medusa.swimHeadingZ = hz;
  }

  // ==================== INTERACTIONS & EVENTS ====================
  public startleNearby(worldX: number, worldY: number, worldZ: number, radius: number = 4.5) {
    const rSq = radius * radius;

    for (const e of this.entities) {
      const dx = e.x - worldX;
      const dy = e.y - worldY;
      const dz = e.z - worldZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < rSq) {
        e.alertness = 1.0;

        if (e.category === 'crab') {
          // Threat display: both claws up!
          e.state = 'defensive';
          e.stateTimer = 2.8;
          aquariumAudio.playCrabSnap();
          this.onSpawnBubble?.(e.x, e.y + 0.3, e.z, 2);
        } else if (e.category === 'snail') {
          // Retract foot into shell
          e.state = 'retracted';
          e.stateTimer = 2.2;
        } else if (e.category === 'shrimp') {
          // Instant caridoid tail flip retro-propulsion!
          const dist = Math.max(0.3, Math.sqrt(distSq));
          this.triggerShrimpEscape(e, dx / dist, dz / dist);
        } else if (e.category === 'medusa') {
          // Smooth escape steering & rapid contraction burst
          e.state = 'contracting';
          e.stateTimer = 0.28;
          e.pulseIntensity = 1.65;
          e.escapePulsesRemaining = 3;
          const dist = Math.max(0.3, Math.sqrt(distSq));
          const rx = dx / dist;
          const ry = Math.max(0.35, dy / dist + 0.45);
          const rz = dz / dist;
          const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
          e.swimHeadingX = rx / rLen;
          e.swimHeadingY = ry / rLen;
          e.swimHeadingZ = rz / rLen;
          e.targetX = Math.max(-10.5, Math.min(10.5, e.x + rx * 4.5));
          e.targetZ = Math.max(-3.6, Math.min(3.6, e.z + rz * 4.5));
          e.vx += (rx / rLen) * 0.85;
          e.vy += (ry / rLen) * 0.85;
          e.vz += (rz / rLen) * 0.85;
          aquariumAudio.playMedusaPulse();
          this.onSpawnBubble?.(e.x, e.y - 0.2, e.z, 2);
        }
      }
    }
  }

  public dropSubstrateWafer(screenX?: number, screenZ?: number) {
    const x = screenX ?? (Math.random() - 0.5) * 16;
    const z = screenZ ?? (Math.random() - 0.5) * 6;
    const y = getSandBedHeight(x, z) + 0.1;

    // Drop as sinking food pellet into the tank
    this.boidSim.foodPellets.push({
      id: `wafer_${Date.now()}_${Math.random()}`,
      x,
      y: -5.8,
      z,
      w: this.boidSim.currentTimeW,
      vx: 0,
      vy: -0.8,
      vz: 0,
      radius: 0.35,
      nutrition: 2.5,
      createdAt: performance.now(),
    });

    aquariumAudio.playFoodDrop();
    this.onSpawnBubble?.(x, y + 0.2, z, 3);
  }

  private findNearestSunkenFood(x: number, z: number, maxDist: number) {
    let nearest = null;
    let minDist = maxDist;

    for (const p of this.boidSim.foodPellets) {
      if (p.y < -5.0) {
        const dx = p.x - x;
        const dz = p.z - z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < minDist) {
          minDist = dist;
          nearest = p;
        }
      }
    }
    return nearest;
  }
}
