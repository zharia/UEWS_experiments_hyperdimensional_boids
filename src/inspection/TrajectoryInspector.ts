/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import type { Boid4D, MicroFaunaEntity } from '../types';
import {
  CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF,
  CANONICAL_W_PERIOD,
  toroidalDistanceW,
} from '../space/Metric4D';

export const MIN_TRAJECTORY_CAPACITY = 16;
export const MAX_TRAJECTORY_CAPACITY = 512;
export const DEFAULT_TRAJECTORY_CAPACITY = 120;

export const MIN_SAMPLE_INTERVAL_SECONDS = 0.05;
export const MAX_SAMPLE_INTERVAL_SECONDS = 5.0;
export const DEFAULT_SAMPLE_INTERVAL_SECONDS = 0.25;

export interface TrajectorySample {
  simTime: number;
  x: number;
  y: number;
  z: number;
  w: number | null;
  vx: number;
  vy: number;
  vz: number;
  vw: number | null;
  speed: number;
  energy: number | null;
}

export interface TrajectorySummaryMetrics {
  sampleCount: number;
  capacity: number;
  sampleIntervalSeconds: number;
  durationSimSeconds: number;
  pathLength3D: number;
  netDisplacement3D: number;
  toroidalSpanW: number;
  tortuosityIndex: number;
  meanSpeed: number;
}

export interface ObservedDriveSnapshot {
  hunger: number;
  fear: number;
  curiosity: number;
  rest: number;
  exploration: number;
  socialisation: number;
  territoriality: number;
}

export interface ObservedStateFields {
  entityKind: 'boid' | 'agent' | 'microfauna' | 'sessile' | 'order';
  id: string;
  ecologicalAgentId: string | null;
  simulationTime: number;
  position: {
    x: number;
    y: number;
    z: number;
    w: number | null;
  };
  velocity: {
    vx: number;
    vy: number;
    vz: number;
    vw: number | null;
  };
  energy: {
    value: number | null;
    health: number | null;
    basalMetabolicRate: number | null;
    source: 'ecological_agent' | 'microfauna' | 'unbridged_none' | 'sessile_none';
  };
  drives: ObservedDriveSnapshot | null;
  drivesSource: 'ecological_agent' | 'boid_bridged_partial' | 'unavailable';
  perception: {
    visualRadius: number | null;
    auditoryRadius: number | null;
    fieldOfViewDeg: number | null;
    latentSensitivity: number | null;
    turbidityThreshold: number | null;
    flockingNeighborRadius: number | null;
    flockingSeparationRadius: number | null;
    foodSenseRadius: number | null;
  };
  behaviour: {
    mode: string | null;
    reason: string | null;
    source: 'ecological_agent' | 'boid_bridged' | 'boid_kinematic_only' | 'microfauna' | 'sessile';
  };
}

export interface DerivedStateFields {
  speed3D: number;
  velocityNorm4D: number | null;
  heading: {
    hx: number;
    hy: number;
    hz: number;
    azimuthDeg: number;
    pitchDeg: number;
    source: 'smoothed_visual_heading' | 'velocity_vector' | 'entity_orientation' | 'none';
  };
  effectiveVisualRadius: number | null;
  effectiveWeightedWCutoff: number | null;
  sliceDeltaW: number | null;
  temporalAlpha: number | null;
  syntheticEnergyFallback: number | null;
  trajectory: TrajectorySummaryMetrics;
}

export interface OrganismInspectionTelemetry {
  observed: ObservedStateFields;
  derived: DerivedStateFields;
}

export function clampTrajectoryCapacity(capacity: number): number {
  if (!Number.isFinite(capacity)) return DEFAULT_TRAJECTORY_CAPACITY;
  return Math.max(
    MIN_TRAJECTORY_CAPACITY,
    Math.min(MAX_TRAJECTORY_CAPACITY, Math.round(capacity))
  );
}

export function clampSampleIntervalSeconds(interval: number): number {
  if (!Number.isFinite(interval)) return DEFAULT_SAMPLE_INTERVAL_SECONDS;
  return Math.max(
    MIN_SAMPLE_INTERVAL_SECONDS,
    Math.min(MAX_SAMPLE_INTERVAL_SECONDS, interval)
  );
}

/**
 * Fixed-capacity pre-allocated ring buffer for a single organism trajectory.
 * Uses typed arrays of length MAX_TRAJECTORY_CAPACITY (512) allocated once so
 * changing active capacity or sampling never allocates heap memory.
 */
export class TrajectoryRingBuffer {
  private readonly simTimes = new Float64Array(MAX_TRAJECTORY_CAPACITY);
  private readonly xs = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly ys = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly zs = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly ws = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly hasWFlags = new Uint8Array(MAX_TRAJECTORY_CAPACITY);
  private readonly vxs = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly vys = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly vzs = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly vws = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly hasVwFlags = new Uint8Array(MAX_TRAJECTORY_CAPACITY);
  private readonly speeds = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly energies = new Float32Array(MAX_TRAJECTORY_CAPACITY);
  private readonly hasEnergyFlags = new Uint8Array(MAX_TRAJECTORY_CAPACITY);

  private activeCapacity: number;
  private head: number = 0; // index of next slot to write
  private count: number = 0;
  private lastSampleTime: number = -Infinity;

  constructor(initialCapacity: number = DEFAULT_TRAJECTORY_CAPACITY) {
    this.activeCapacity = clampTrajectoryCapacity(initialCapacity);
  }

  public get length(): number {
    return this.count;
  }

  public get capacity(): number {
    return this.activeCapacity;
  }

  public get lastSampleSimTime(): number {
    return this.lastSampleTime;
  }

  public setCapacity(nextCapacity: number): number {
    const clamped = clampTrajectoryCapacity(nextCapacity);
    if (clamped === this.activeCapacity) return clamped;

    // Linearize current ordered samples before re-indexing within new active capacity
    if (this.count > 0) {
      const keep = Math.min(this.count, clamped);
      const drop = this.count - keep;
      const start = this.oldestIndex() + drop;
      const cap = this.activeCapacity;

      // Copy into temporary tail slices inside unused end of buffer? Simpler:
      // linearize into pre-allocated scratch only when capacity changes (rare UI command).
      const tmpT = new Float64Array(keep);
      const tmpX = new Float32Array(keep);
      const tmpY = new Float32Array(keep);
      const tmpZ = new Float32Array(keep);
      const tmpW = new Float32Array(keep);
      const tmpHasW = new Uint8Array(keep);
      const tmpVx = new Float32Array(keep);
      const tmpVy = new Float32Array(keep);
      const tmpVz = new Float32Array(keep);
      const tmpVw = new Float32Array(keep);
      const tmpHasVw = new Uint8Array(keep);
      const tmpSpd = new Float32Array(keep);
      const tmpEn = new Float32Array(keep);
      const tmpHasEn = new Uint8Array(keep);

      for (let i = 0; i < keep; i++) {
        const idx = (start + i) % cap;
        tmpT[i] = this.simTimes[idx];
        tmpX[i] = this.xs[idx];
        tmpY[i] = this.ys[idx];
        tmpZ[i] = this.zs[idx];
        tmpW[i] = this.ws[idx];
        tmpHasW[i] = this.hasWFlags[idx];
        tmpVx[i] = this.vxs[idx];
        tmpVy[i] = this.vys[idx];
        tmpVz[i] = this.vzs[idx];
        tmpVw[i] = this.vws[idx];
        tmpHasVw[i] = this.hasVwFlags[idx];
        tmpSpd[i] = this.speeds[idx];
        tmpEn[i] = this.energies[idx];
        tmpHasEn[i] = this.hasEnergyFlags[idx];
      }

      for (let i = 0; i < keep; i++) {
        this.simTimes[i] = tmpT[i];
        this.xs[i] = tmpX[i];
        this.ys[i] = tmpY[i];
        this.zs[i] = tmpZ[i];
        this.ws[i] = tmpW[i];
        this.hasWFlags[i] = tmpHasW[i];
        this.vxs[i] = tmpVx[i];
        this.vys[i] = tmpVy[i];
        this.vzs[i] = tmpVz[i];
        this.vws[i] = tmpVw[i];
        this.hasVwFlags[i] = tmpHasVw[i];
        this.speeds[i] = tmpSpd[i];
        this.energies[i] = tmpEn[i];
        this.hasEnergyFlags[i] = tmpHasEn[i];
      }

      this.count = keep;
      this.head = keep % clamped;
    } else {
      this.head = 0;
    }

    this.activeCapacity = clamped;
    return this.activeCapacity;
  }

  public clear(): void {
    this.head = 0;
    this.count = 0;
    this.lastSampleTime = -Infinity;
  }

  private oldestIndex(): number {
    if (this.count < this.activeCapacity) {
      return (this.head - this.count + this.activeCapacity) % this.activeCapacity;
    }
    return this.head;
  }

  public push(
    simTime: number,
    x: number,
    y: number,
    z: number,
    w: number | null,
    vx: number,
    vy: number,
    vz: number,
    vw: number | null,
    energy: number | null
  ): boolean {
    if (
      !Number.isFinite(simTime) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(vx) ||
      !Number.isFinite(vy) ||
      !Number.isFinite(vz)
    ) {
      return false;
    }

    const idx = this.head;
    this.simTimes[idx] = simTime;
    this.xs[idx] = x;
    this.ys[idx] = y;
    this.zs[idx] = z;

    if (w !== null && Number.isFinite(w)) {
      this.ws[idx] = w;
      this.hasWFlags[idx] = 1;
    } else {
      this.ws[idx] = 0;
      this.hasWFlags[idx] = 0;
    }

    this.vxs[idx] = vx;
    this.vys[idx] = vy;
    this.vzs[idx] = vz;

    if (vw !== null && Number.isFinite(vw)) {
      this.vws[idx] = vw;
      this.hasVwFlags[idx] = 1;
    } else {
      this.vws[idx] = 0;
      this.hasVwFlags[idx] = 0;
    }

    this.speeds[idx] = Math.hypot(vx, vy, vz);

    if (energy !== null && Number.isFinite(energy)) {
      this.energies[idx] = energy;
      this.hasEnergyFlags[idx] = 1;
    } else {
      this.energies[idx] = 0;
      this.hasEnergyFlags[idx] = 0;
    }

    this.head = (this.head + 1) % this.activeCapacity;
    if (this.count < this.activeCapacity) {
      this.count++;
    }
    this.lastSampleTime = simTime;
    return true;
  }

  /**
   * Zero-allocation export of 3D coordinates into a pre-allocated vertex buffer
   * (used by Three.js trajectory ribbon rendering). Returns written vertex count.
   */
  public copyPositions3D(outPositions: Float32Array): number {
    const maxVerts = Math.floor(outPositions.length / 3);
    const n = Math.min(this.count, maxVerts);
    if (n <= 0) return 0;

    const start = this.oldestIndex() + (this.count - n);
    const cap = this.activeCapacity;
    for (let i = 0; i < n; i++) {
      const idx = (start + i) % cap;
      const offset = i * 3;
      outPositions[offset] = this.xs[idx];
      outPositions[offset + 1] = this.ys[idx];
      outPositions[offset + 2] = this.zs[idx];
    }
    return n;
  }

  public getOrderedSamples(): TrajectorySample[] {
    const result: TrajectorySample[] = [];
    if (this.count === 0) return result;
    const start = this.oldestIndex();
    const cap = this.activeCapacity;
    for (let i = 0; i < this.count; i++) {
      const idx = (start + i) % cap;
      result.push({
        simTime: this.simTimes[idx],
        x: this.xs[idx],
        y: this.ys[idx],
        z: this.zs[idx],
        w: this.hasWFlags[idx] === 1 ? this.ws[idx] : null,
        vx: this.vxs[idx],
        vy: this.vys[idx],
        vz: this.vzs[idx],
        vw: this.hasVwFlags[idx] === 1 ? this.vws[idx] : null,
        speed: this.speeds[idx],
        energy: this.hasEnergyFlags[idx] === 1 ? this.energies[idx] : null,
      });
    }
    return result;
  }

  /**
   * Computes derived kinematic summary metrics across buffered samples with zero heap allocations.
   */
  public computeMetrics(
    sampleIntervalSeconds: number,
    wPeriod: number = CANONICAL_W_PERIOD
  ): TrajectorySummaryMetrics {
    const n = this.count;
    if (n === 0) {
      return {
        sampleCount: 0,
        capacity: this.activeCapacity,
        sampleIntervalSeconds,
        durationSimSeconds: 0,
        pathLength3D: 0,
        netDisplacement3D: 0,
        toroidalSpanW: 0,
        tortuosityIndex: 1.0,
        meanSpeed: 0,
      };
    }

    const cap = this.activeCapacity;
    const start = this.oldestIndex();
    const firstIdx = start % cap;
    const lastIdx = (start + n - 1) % cap;

    let pathLength3D = 0;
    let toroidalSpanW = 0;
    let speedSum = this.speeds[firstIdx];

    let prevX = this.xs[firstIdx];
    let prevY = this.ys[firstIdx];
    let prevZ = this.zs[firstIdx];
    let prevHasW = this.hasWFlags[firstIdx] === 1;
    let prevW = this.ws[firstIdx];

    for (let i = 1; i < n; i++) {
      const idx = (start + i) % cap;
      const cx = this.xs[idx];
      const cy = this.ys[idx];
      const cz = this.zs[idx];
      pathLength3D += Math.hypot(cx - prevX, cy - prevY, cz - prevZ);

      const curHasW = this.hasWFlags[idx] === 1;
      const curW = this.ws[idx];
      if (prevHasW && curHasW) {
        toroidalSpanW += toroidalDistanceW(prevW, curW, wPeriod);
      }

      speedSum += this.speeds[idx];
      prevX = cx;
      prevY = cy;
      prevZ = cz;
      prevHasW = curHasW;
      prevW = curW;
    }

    const netDisplacement3D = Math.hypot(
      this.xs[lastIdx] - this.xs[firstIdx],
      this.ys[lastIdx] - this.ys[firstIdx],
      this.zs[lastIdx] - this.zs[firstIdx]
    );
    const durationSimSeconds = Math.max(0, this.simTimes[lastIdx] - this.simTimes[firstIdx]);
    const tortuosityIndex =
      netDisplacement3D > 0.01 ? pathLength3D / netDisplacement3D : pathLength3D > 0.01 ? 99.9 : 1.0;

    return {
      sampleCount: n,
      capacity: this.activeCapacity,
      sampleIntervalSeconds,
      durationSimSeconds,
      pathLength3D,
      netDisplacement3D,
      toroidalSpanW,
      tortuosityIndex,
      meanSpeed: speedSum / n,
    };
  }
}

export interface BoidInspectionContext {
  simulationTime: number;
  currentTimeW: number;
  wPeriod?: number;
  neighborRadius?: number;
  separationRadius?: number;
  foodSenseRadius?: number;
  waterTurbidity?: number;
  linkedAgent?: EcologicalAgent | null;
}

export interface MicroFaunaInspectionContext {
  simulationTime: number;
  waterTurbidity?: number;
}

export interface AgentInspectionContext {
  simulationTime: number;
  currentTimeW?: number;
  wPeriod?: number;
  waterTurbidity?: number;
  linkedBoid?: Boid4D | null;
}

function computeHeadingAngles(hx: number, hy: number, hz: number): {
  hx: number;
  hy: number;
  hz: number;
  azimuthDeg: number;
  pitchDeg: number;
} {
  const norm = Math.hypot(hx, hy, hz);
  if (!Number.isFinite(norm) || norm <= 1e-6) {
    return { hx: 1, hy: 0, hz: 0, azimuthDeg: 0, pitchDeg: 0 };
  }
  const ux = hx / norm;
  const uy = hy / norm;
  const uz = hz / norm;
  const azimuthDeg = (Math.atan2(uz, ux) * 180) / Math.PI;
  const clampedUy = Math.max(-1, Math.min(1, uy));
  const pitchDeg = (Math.asin(clampedUy) * 180) / Math.PI;
  return {
    hx: ux,
    hy: uy,
    hz: uz,
    azimuthDeg,
    pitchDeg,
  };
}

function extractAgentDrives(agent: EcologicalAgent): ObservedDriveSnapshot {
  return {
    hunger: agent.drives.get('hunger'),
    fear: agent.drives.get('fear'),
    curiosity: agent.drives.get('curiosity'),
    rest: agent.drives.get('rest'),
    exploration: agent.drives.get('exploration'),
    socialisation: agent.drives.get('socialisation'),
    territoriality: agent.drives.get('territoriality'),
  };
}

function computeEffectiveVisualRadius(agent: EcologicalAgent, turbidity: number): number {
  const safeTurb = Number.isFinite(turbidity) ? Math.max(0, turbidity) : 0;
  const threshold = Math.max(1e-4, agent.perception.config.turbidityThreshold);
  return agent.perception.config.visualRadius / (1.0 + safeTurb / threshold);
}

/**
 * Bounded, read-only trajectory recorder & authoritative state snapshot builder.
 * Never mutates simulation entities, clocks, or fields.
 */
export class TrajectoryInspector {
  private readonly buffers = new Map<string, TrajectoryRingBuffer>();
  private readonly insertionOrder: string[] = [];
  private readonly maxTrackedEntities: number;
  private sampleIntervalSeconds: number;
  private capacity: number;
  private enabled: boolean = true;

  constructor(options?: {
    capacity?: number;
    sampleIntervalSeconds?: number;
    maxTrackedEntities?: number;
  }) {
    this.capacity = clampTrajectoryCapacity(options?.capacity ?? DEFAULT_TRAJECTORY_CAPACITY);
    this.sampleIntervalSeconds = clampSampleIntervalSeconds(
      options?.sampleIntervalSeconds ?? DEFAULT_SAMPLE_INTERVAL_SECONDS
    );
    this.maxTrackedEntities = Math.max(1, Math.min(64, Math.round(options?.maxTrackedEntities ?? 16)));
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): boolean {
    this.enabled = Boolean(enabled);
    return this.enabled;
  }

  public getCapacity(): number {
    return this.capacity;
  }

  public setCapacity(capacity: number): number {
    this.capacity = clampTrajectoryCapacity(capacity);
    for (const buf of this.buffers.values()) {
      buf.setCapacity(this.capacity);
    }
    return this.capacity;
  }

  public getSampleIntervalSeconds(): number {
    return this.sampleIntervalSeconds;
  }

  public setSampleIntervalSeconds(interval: number): number {
    this.sampleIntervalSeconds = clampSampleIntervalSeconds(interval);
    return this.sampleIntervalSeconds;
  }

  public getTrackedEntityIds(): string[] {
    return [...this.buffers.keys()];
  }

  public getBuffer(id: string): TrajectoryRingBuffer | undefined {
    return this.buffers.get(id);
  }

  public clear(id?: string): void {
    if (id) {
      this.buffers.get(id)?.clear();
      return;
    }
    this.buffers.clear();
    this.insertionOrder.length = 0;
  }

  private getOrCreateBuffer(id: string): TrajectoryRingBuffer {
    let existing = this.buffers.get(id);
    if (existing) return existing;

    if (this.buffers.size >= this.maxTrackedEntities && this.insertionOrder.length > 0) {
      const oldestId = this.insertionOrder.shift()!;
      this.buffers.delete(oldestId);
    }

    existing = new TrajectoryRingBuffer(this.capacity);
    this.buffers.set(id, existing);
    this.insertionOrder.push(id);
    return existing;
  }

  public sampleIfDue(
    id: string,
    simTime: number,
    x: number,
    y: number,
    z: number,
    w: number | null,
    vx: number,
    vy: number,
    vz: number,
    vw: number | null,
    energy: number | null
  ): boolean {
    if (!this.enabled || !id || !Number.isFinite(simTime)) return false;

    const buf = this.getOrCreateBuffer(id);
    const lastT = buf.lastSampleSimTime;

    // Reset track if simulation restarted backwards in time
    if (Number.isFinite(lastT) && simTime + 1e-6 < lastT) {
      buf.clear();
    }

    const elapsed = simTime - buf.lastSampleSimTime;
    if (buf.length > 0 && elapsed < this.sampleIntervalSeconds - 1e-9) {
      return false;
    }

    return buf.push(simTime, x, y, z, w, vx, vy, vz, vw, energy);
  }

  public sampleBoidIfDue(
    id: string,
    boid: Readonly<Boid4D>,
    simTime: number,
    linkedAgent?: EcologicalAgent | null
  ): boolean {
    const energy =
      linkedAgent !== undefined && linkedAgent !== null
        ? linkedAgent.energy
        : boid.energyLevel !== undefined
        ? boid.energyLevel
        : null;

    return this.sampleIfDue(
      id,
      simTime,
      boid.x,
      boid.y,
      boid.z,
      boid.w,
      boid.vx,
      boid.vy,
      boid.vz,
      boid.vw,
      energy
    );
  }

  public sampleMicroFaunaIfDue(entity: Readonly<MicroFaunaEntity>, simTime: number): boolean {
    return this.sampleIfDue(
      entity.id,
      simTime,
      entity.x,
      entity.y,
      entity.z,
      null,
      entity.vx,
      entity.vy,
      entity.vz,
      null,
      entity.energy
    );
  }

  public sampleAgentIfDue(
    agent: EcologicalAgent,
    simTime: number,
    linkedBoid?: Readonly<Boid4D> | null
  ): boolean {
    const x = linkedBoid ? linkedBoid.x : agent.position.x;
    const y = linkedBoid ? linkedBoid.y : agent.position.y;
    const z = linkedBoid ? linkedBoid.z : agent.position.z;
    const w = linkedBoid ? linkedBoid.w : agent.latentState.temporalW;
    const vx = linkedBoid ? linkedBoid.vx : agent.velocity.x;
    const vy = linkedBoid ? linkedBoid.vy : agent.velocity.y;
    const vz = linkedBoid ? linkedBoid.vz : agent.velocity.z;
    const vw = linkedBoid ? linkedBoid.vw : null;

    return this.sampleIfDue(
      agent.id,
      simTime,
      x,
      y,
      z,
      w,
      vx,
      vy,
      vz,
      vw,
      agent.energy
    );
  }

  public copyTrailPositions3D(id: string, outPositions: Float32Array): number {
    const buf = this.buffers.get(id);
    if (!buf) return 0;
    return buf.copyPositions3D(outPositions);
  }

  public getSamples(id: string): TrajectorySample[] {
    return this.buffers.get(id)?.getOrderedSamples() ?? [];
  }

  public getMetrics(id: string, wPeriod: number = CANONICAL_W_PERIOD): TrajectorySummaryMetrics {
    const buf = this.buffers.get(id);
    if (!buf) {
      return {
        sampleCount: 0,
        capacity: this.capacity,
        sampleIntervalSeconds: this.sampleIntervalSeconds,
        durationSimSeconds: 0,
        pathLength3D: 0,
        netDisplacement3D: 0,
        toroidalSpanW: 0,
        tortuosityIndex: 1.0,
        meanSpeed: 0,
      };
    }
    return buf.computeMetrics(this.sampleIntervalSeconds, wPeriod);
  }

  /**
   * Builds a strict Observed vs. Derived telemetry snapshot for a Boid4D
   * (optionally paired with its authoritative EcologicalAgent mind).
   */
  public inspectBoidState(
    id: string,
    boid: Readonly<Boid4D>,
    ctx: BoidInspectionContext
  ): OrganismInspectionTelemetry {
    const wPeriod = ctx.wPeriod ?? CANONICAL_W_PERIOD;
    const agent = ctx.linkedAgent ?? null;
    const speed3D = Math.hypot(boid.vx, boid.vy, boid.vz);
    const velocityNorm4D = Math.hypot(boid.vx, boid.vy, boid.vz, boid.vw);

    const hasSmoothedHeading =
      boid.headingX !== undefined &&
      boid.headingY !== undefined &&
      boid.headingZ !== undefined &&
      Number.isFinite(boid.headingX) &&
      Number.isFinite(boid.headingY) &&
      Number.isFinite(boid.headingZ);

    const headingAngles = hasSmoothedHeading
      ? computeHeadingAngles(boid.headingX!, boid.headingY!, boid.headingZ!)
      : computeHeadingAngles(boid.vx, boid.vy, boid.vz);

    const hasObservedEnergy = agent !== null || boid.energyLevel !== undefined;
    const observedEnergy = agent !== null
      ? agent.energy
      : boid.energyLevel !== undefined
      ? boid.energyLevel
      : null;

    const syntheticFallback = hasObservedEnergy
      ? null
      : Math.min(100, Math.max(0, 65 + Math.sin(boid.swimPhase) * 20));

    let drives: ObservedDriveSnapshot | null = null;
    let drivesSource: ObservedStateFields['drivesSource'] = 'unavailable';
    if (agent) {
      drives = extractAgentDrives(agent);
      drivesSource = 'ecological_agent';
    } else if (boid.hungerDrive !== undefined || boid.fearDrive !== undefined) {
      drives = {
        hunger: boid.hungerDrive ?? 0,
        fear: boid.fearDrive ?? 0,
        curiosity: 0,
        rest: 0,
        exploration: 0,
        socialisation: 0,
        territoriality: 0,
      };
      drivesSource = 'boid_bridged_partial';
    }

    const mode = agent
      ? agent.behaviour.currentBehaviour.type
      : boid.behaviourType ?? null;
    const reason = agent ? agent.behaviour.currentBehaviour.reason : null;
    const behaviourSource: ObservedStateFields['behaviour']['source'] = agent
      ? 'ecological_agent'
      : boid.behaviourType
      ? 'boid_bridged'
      : 'boid_kinematic_only';

    const fovDeg = agent
      ? (agent.perception.config.fieldOfViewRad * 180) / Math.PI
      : null;

    const effectiveVisualRadius = agent
      ? computeEffectiveVisualRadius(agent, ctx.waterTurbidity ?? 0)
      : null;

    const effectiveWeightedWCutoff = agent
      ? CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF /
        Math.max(1e-4, agent.perception.config.latentSensitivity)
      : null;

    return {
      observed: {
        entityKind: 'boid',
        id,
        ecologicalAgentId: agent?.id ?? boid.ecologicalAgentId ?? null,
        simulationTime: ctx.simulationTime,
        position: {
          x: boid.x,
          y: boid.y,
          z: boid.z,
          w: boid.w,
        },
        velocity: {
          vx: boid.vx,
          vy: boid.vy,
          vz: boid.vz,
          vw: boid.vw,
        },
        energy: {
          value: observedEnergy,
          health: agent ? agent.health : null,
          basalMetabolicRate: agent
            ? (agent.speciesTraits?.traits?.resourceRequirements?.metabolicRate ?? null)
            : null,
          source: hasObservedEnergy ? 'ecological_agent' : 'unbridged_none',
        },
        drives,
        drivesSource,
        perception: {
          visualRadius: agent ? agent.perception.config.visualRadius : null,
          auditoryRadius: agent ? agent.perception.config.auditoryRadius : null,
          fieldOfViewDeg: fovDeg,
          latentSensitivity: agent ? agent.perception.config.latentSensitivity : null,
          turbidityThreshold: agent ? agent.perception.config.turbidityThreshold : null,
          flockingNeighborRadius: ctx.neighborRadius ?? null,
          flockingSeparationRadius: ctx.separationRadius ?? null,
          foodSenseRadius: ctx.foodSenseRadius ?? null,
        },
        behaviour: {
          mode,
          reason,
          source: behaviourSource,
        },
      },
      derived: {
        speed3D,
        velocityNorm4D,
        heading: {
          ...headingAngles,
          source: hasSmoothedHeading ? 'smoothed_visual_heading' : 'velocity_vector',
        },
        effectiveVisualRadius,
        effectiveWeightedWCutoff,
        sliceDeltaW: toroidalDistanceW(boid.w, ctx.currentTimeW, wPeriod),
        temporalAlpha: boid.temporalAlpha,
        syntheticEnergyFallback: syntheticFallback,
        trajectory: this.getMetrics(id, wPeriod),
      },
    };
  }

  /**
   * Builds Observed vs. Derived telemetry directly for an EcologicalAgent
   * (used in the Ecosystem Inspector Agent Cognition view).
   */
  public inspectAgentState(
    agent: EcologicalAgent,
    ctx: AgentInspectionContext
  ): OrganismInspectionTelemetry {
    const wPeriod = ctx.wPeriod ?? CANONICAL_W_PERIOD;
    const boid = ctx.linkedBoid ?? null;
    const pos = boid
      ? { x: boid.x, y: boid.y, z: boid.z, w: boid.w }
      : { x: agent.position.x, y: agent.position.y, z: agent.position.z, w: agent.latentState.temporalW };
    const vel = boid
      ? { vx: boid.vx, vy: boid.vy, vz: boid.vz, vw: boid.vw }
      : { vx: agent.velocity.x, vy: agent.velocity.y, vz: agent.velocity.z, vw: null };

    const speed3D = Math.hypot(vel.vx, vel.vy, vel.vz);
    const velocityNorm4D =
      vel.vw !== null ? Math.hypot(vel.vx, vel.vy, vel.vz, vel.vw) : null;

    const headingAngles = computeHeadingAngles(vel.vx, vel.vy, vel.vz);
    const currentTimeW = ctx.currentTimeW ?? pos.w;

    return {
      observed: {
        entityKind: 'agent',
        id: agent.id,
        ecologicalAgentId: agent.id,
        simulationTime: ctx.simulationTime,
        position: pos,
        velocity: vel,
        energy: {
          value: agent.energy,
          health: agent.health,
          basalMetabolicRate:
            agent.speciesTraits?.traits?.resourceRequirements?.metabolicRate ?? null,
          source: 'ecological_agent',
        },
        drives: extractAgentDrives(agent),
        drivesSource: 'ecological_agent',
        perception: {
          visualRadius: agent.perception.config.visualRadius,
          auditoryRadius: agent.perception.config.auditoryRadius,
          fieldOfViewDeg: (agent.perception.config.fieldOfViewRad * 180) / Math.PI,
          latentSensitivity: agent.perception.config.latentSensitivity,
          turbidityThreshold: agent.perception.config.turbidityThreshold,
          flockingNeighborRadius: null,
          flockingSeparationRadius: null,
          foodSenseRadius: null,
        },
        behaviour: {
          mode: agent.behaviour.currentBehaviour.type,
          reason: agent.behaviour.currentBehaviour.reason,
          source: 'ecological_agent',
        },
      },
      derived: {
        speed3D,
        velocityNorm4D,
        heading: {
          ...headingAngles,
          source: 'velocity_vector',
        },
        effectiveVisualRadius: computeEffectiveVisualRadius(agent, ctx.waterTurbidity ?? 0),
        effectiveWeightedWCutoff:
          CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF /
          Math.max(1e-4, agent.perception.config.latentSensitivity),
        sliceDeltaW:
          currentTimeW !== null && pos.w !== null
            ? toroidalDistanceW(pos.w, currentTimeW, wPeriod)
            : null,
        temporalAlpha: boid ? boid.temporalAlpha : null,
        syntheticEnergyFallback: null,
        trajectory: this.getMetrics(agent.id, wPeriod),
      },
    };
  }

  /**
   * Builds Observed vs. Derived telemetry for a 3D microfauna organism (crab/snail/shrimp/medusa).
   */
  public inspectMicroFaunaState(
    entity: Readonly<MicroFaunaEntity>,
    ctx: MicroFaunaInspectionContext
  ): OrganismInspectionTelemetry {
    const speed3D = Math.hypot(entity.vx, entity.vy, entity.vz);

    let hx = entity.vx;
    let hy = entity.vy;
    let hz = entity.vz;
    let headingSource: DerivedStateFields['heading']['source'] = 'velocity_vector';

    if (
      entity.swimHeadingX !== undefined &&
      entity.swimHeadingY !== undefined &&
      entity.swimHeadingZ !== undefined
    ) {
      hx = entity.swimHeadingX;
      hy = entity.swimHeadingY;
      hz = entity.swimHeadingZ;
      headingSource = 'entity_orientation';
    } else if (speed3D < 0.02) {
      hx = Math.cos(entity.rotationY);
      hy = 0;
      hz = -Math.sin(entity.rotationY);
      headingSource = 'entity_orientation';
    }

    return {
      observed: {
        entityKind: 'microfauna',
        id: entity.id,
        ecologicalAgentId: null,
        simulationTime: ctx.simulationTime,
        position: {
          x: entity.x,
          y: entity.y,
          z: entity.z,
          w: null,
        },
        velocity: {
          vx: entity.vx,
          vy: entity.vy,
          vz: entity.vz,
          vw: null,
        },
        energy: {
          value: entity.energy,
          health: null,
          basalMetabolicRate: null,
          source: 'microfauna',
        },
        drives: null,
        drivesSource: 'unavailable',
        perception: {
          visualRadius: null,
          auditoryRadius: null,
          fieldOfViewDeg: null,
          latentSensitivity: null,
          turbidityThreshold: null,
          flockingNeighborRadius: null,
          flockingSeparationRadius: null,
          foodSenseRadius: null,
        },
        behaviour: {
          mode: entity.state,
          reason: null,
          source: 'microfauna',
        },
      },
      derived: {
        speed3D,
        velocityNorm4D: null,
        heading: {
          ...computeHeadingAngles(hx, hy, hz),
          source: headingSource,
        },
        effectiveVisualRadius: null,
        effectiveWeightedWCutoff: null,
        sliceDeltaW: null,
        temporalAlpha: null,
        syntheticEnergyFallback: null,
        trajectory: this.getMetrics(entity.id, CANONICAL_W_PERIOD),
      },
    };
  }
}
