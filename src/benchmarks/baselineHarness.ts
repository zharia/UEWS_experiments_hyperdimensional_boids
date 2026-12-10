/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import { EcologySimulation } from '../simulation/EcologySimulation';
import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { Vector3D } from '../space/physical/Vector3D';
import { BoidMorphologyManager } from '../morphology/BoidMorphologyManager';
import { VolumetricEcologyField } from '../space/fields/VolumetricEcologyField';
import { LandscapeEvolutionSystem } from '../landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { createEmptyBiomeSample, sampleBiomeAt } from '../biome/BiomeField4D';
import type { ProceduralFloraSimulation } from '../simulation/flora';
import { WorkloadFixture, WorkloadTier, WORKLOAD_FIXTURES } from './workloadFixtures';
import { signedDeltaW } from '../space/Metric4D';

export interface TimingStats {
  samples: number;
  totalMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  minMs: number;
  maxMs: number;
  stdDevMs: number;
}

export interface NeighborQueryProfile {
  boidCount: number;
  gridDimensions: [number, number, number];
  gridCells: number;
  passes: number;
  gridBuildMeanMs: number;
  spatialQueryMeanMs: number;
  bruteForceMeanMs: number;
  spatialTotalMeanMs: number;
  spatialSpeedupVsBruteForce: number;
  avgCellsVisitedPerBoid: number;
  avgCandidateTestsPerBoid: number;
  avgMatchedNeighborsPerBoid: number;
  bruteForcePairChecksPerPass: number;
}

export interface MemoryProfile {
  source: 'node_process' | 'browser_performance_memory' | 'unavailable';
  gcForcedBeforeRun: boolean;
  gcEventsObserved: number;
  gcPauseTotalMs: number;
  startHeapUsedMb: number | null;
  endHeapUsedMb: number | null;
  peakHeapUsedMb: number | null;
  heapGrowthMb: number | null;
  estimatedKbPerTick: number | null;
  rssEndMb: number | null;
}

export interface EnvironmentMetadata {
  runtime: string;
  deviceClass: string;
  cpuModel: string;
  cpuCores: number | null;
  totalMemoryGb: number | null;
  platform: string;
  buildMode: string;
  rendererBackend: string;
  timestampIso: string;
}

export interface FixtureBenchmarkResult {
  fixture: WorkloadFixture;
  wallDurationMs: number;
  simulatedSeconds: number;
  stages: {
    boidsSim: TimingStats;
    morphologyAndBuffers: TimingStats;
    volumetricField: TimingStats;
    volumetricFieldOnStepTicks: TimingStats;
    landscapeProjection: TimingStats;
    microFauna: TimingStats;
    ecologySim: TimingStats;
    totalCpuStep: TimingStats;
  };
  neighborQuery: NeighborQueryProfile;
  memory: MemoryProfile;
  budget60HzUtilizationPct: number;
  syntheticCpuFpsUpperBound: number;
  notes: string[];
}

export interface BaselineSuiteReport {
  environment: EnvironmentMetadata;
  results: FixtureBenchmarkResult[];
}

export interface HarnessMemorySample {
  source: 'node_process' | 'browser_performance_memory';
  heapUsedBytes: number;
  rssBytes?: number;
}

export interface HarnessRuntimeHooks {
  environment?: Partial<EnvironmentMetadata>;
  sampleMemory?: () => HarnessMemorySample | null;
  forceGc?: () => boolean;
  getGcCounters?: () => { count: number; pauseMs: number };
}

export function computeTimingStats(values: ArrayLike<number>, length: number): TimingStats {
  if (length <= 0) {
    return {
      samples: 0,
      totalMs: 0,
      meanMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      minMs: 0,
      maxMs: 0,
      stdDevMs: 0,
    };
  }

  const sorted = new Float64Array(length);
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;

  for (let i = 0; i < length; i++) {
    const v = values[i];
    sorted[i] = v;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  sorted.sort();
  const mean = sum / length;
  const quantile = (q: number) =>
    sorted[Math.min(length - 1, Math.max(0, Math.ceil(q * length) - 1))];
  const p50 = quantile(0.5);
  const p95 = quantile(0.95);
  const p99 = quantile(0.99);

  let varSum = 0;
  for (let i = 0; i < length; i++) {
    const d = sorted[i] - mean;
    varSum += d * d;
  }
  const stdDev = Math.sqrt(varSum / length);

  return {
    samples: length,
    totalMs: round4(sum),
    meanMs: round4(mean),
    p50Ms: round4(p50),
    p95Ms: round4(p95),
    p99Ms: round4(p99),
    minMs: round4(min),
    maxMs: round4(max),
    stdDevMs: round4(stdDev),
  };
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function createHeadlessFloraStub(): ProceduralFloraSimulation {
  return {
    width: 512,
    height: 256,
    coverage: 0,
    cleanRadius: () => {},
    update: () => false,
  } as unknown as ProceduralFloraSimulation;
}

function scaleEcologyAgentsToTarget(ecologySim: EcologySimulation, targetCount: number): void {
  if (targetCount < ecologySim.agents.length) {
    ecologySim.agents.length = Math.max(1, targetCount);
    ecologySim.populations.synchronize(ecologySim.agents, ecologySim.clock.simulationTime);
    return;
  }

  const speciesPool = ['neon_tetra', 'golden_guppy', 'bioluminescent_tang', 'azure_discus'];
  let idx = ecologySim.agents.length;
  while (ecologySim.agents.length < targetCount) {
    const sp = speciesPool[idx % speciesPool.length];
    const pos = new Vector3D(
      (ecologySim.random.next() - 0.5) * 20.0,
      -2.0 + (ecologySim.random.next() - 0.5) * 5.0,
      (ecologySim.random.next() - 0.5) * 8.0
    );
    const vel = new Vector3D(
      (ecologySim.random.next() - 0.5) * 1.4,
      (ecologySim.random.next() - 0.5) * 0.6,
      (ecologySim.random.next() - 0.5) * 1.4
    );
    const agent = new EcologicalAgent(
      `bench_agent_${idx + 1}`,
      sp,
      pos,
      50.0 + (ecologySim.random.next() - 0.5) * 20.0,
      vel,
      ecologySim.random.next() * Math.PI * 2
    );
    agent.drives.set('socialisation', 0.7);
    agent.drives.set('curiosity', 0.55);
    ecologySim.agents.push(agent);
    idx++;
  }
  ecologySim.populations.synchronize(ecologySim.agents, ecologySim.clock.simulationTime);
}

/**
 * Isolated neighbor-query cost audit matching BoidSimulation4D's 2.25-unit spatial partition
 * and 4D toroidal distance kernel, compared against an all-pairs brute-force 4D scan.
 * Executed separately after the main simulation loop so production BoidSimulation4D.update()
 * carries zero measurement branches.
 */
export function measureNeighborQueryCost(
  boidSim: BoidSimulation4D,
  passes: number = 25
): NeighborQueryProfile {
  const boids = boidSim.boids;
  const boidCount = boids.length;
  const cellSize = 2.25;
  const invCellSize = 1.0 / cellSize;
  const minX = boidSim.bounds.minX;
  const maxX = boidSim.bounds.maxX;
  const minY = boidSim.bounds.minY;
  const maxY = boidSim.bounds.maxY;
  const minZ = boidSim.bounds.minZ;
  const maxZ = boidSim.bounds.maxZ;
  const wSpan = boidSim.bounds.maxW - boidSim.bounds.minW;

  const colsX = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const colsY = Math.max(1, Math.ceil((maxY - minY) / cellSize));
  const colsZ = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const totalCells = colsX * colsY * colsZ;
  const grid: number[][] = Array.from({ length: totalCells }, () => []);

  const neighborDistSq = boidSim.neighborRadius * boidSim.neighborRadius;
  const gammaW = boidSim.temporalWeight;

  let gridBuildTotalMs = 0;
  let spatialQueryTotalMs = 0;
  let bruteForceTotalMs = 0;
  let totalCellsVisited = 0;
  let totalCandidateTests = 0;
  let totalMatchedNeighbors = 0;
  let accumulatorSink = 0;

  for (let p = 0; p < passes; p++) {
    const tBuildStart = performance.now();
    for (let c = 0; c < totalCells; c++) {
      grid[c].length = 0;
    }
    for (let i = 0; i < boidCount; i++) {
      const b = boids[i];
      const cx = Math.max(0, Math.min(colsX - 1, Math.floor((b.x - minX) * invCellSize)));
      const cy = Math.max(0, Math.min(colsY - 1, Math.floor((b.y - minY) * invCellSize)));
      const cz = Math.max(0, Math.min(colsZ - 1, Math.floor((b.z - minZ) * invCellSize)));
      grid[(cx * colsY + cy) * colsZ + cz].push(i);
    }
    gridBuildTotalMs += performance.now() - tBuildStart;

    const tSpatialStart = performance.now();
    for (let i = 0; i < boidCount; i++) {
      const b = boids[i];
      const isMacro = b.regime === 'macro_pelagic';
      const maxNeighbors = isMacro ? 8 : 18;
      const nRadius = isMacro ? 6.0 : boidSim.neighborRadius;
      const bcx = Math.max(0, Math.min(colsX - 1, Math.floor((b.x - minX) * invCellSize)));
      const bcy = Math.max(0, Math.min(colsY - 1, Math.floor((b.y - minY) * invCellSize)));
      const bcz = Math.max(0, Math.min(colsZ - 1, Math.floor((b.z - minZ) * invCellSize)));
      let neighborCount = 0;

      const cellRange = Math.ceil(nRadius * invCellSize);
      cellLoop:
      for (let ox = -cellRange; ox <= cellRange; ox++) {
        const nx = bcx + ox;
        if (nx < 0 || nx >= colsX) continue;
        for (let oy = -cellRange; oy <= cellRange; oy++) {
          const ny = bcy + oy;
          if (ny < 0 || ny >= colsY) continue;
          for (let oz = -cellRange; oz <= cellRange; oz++) {
            const nz = bcz + oz;
            if (nz < 0 || nz >= colsZ) continue;

            if (p === 0) totalCellsVisited++;
            const cell = grid[(nx * colsY + ny) * colsZ + nz];
            const cLen = cell.length;
            for (let k = 0; k < cLen; k++) {
              const j = cell[k];
              if (i === j) continue;
              if (p === 0) totalCandidateTests++;
              const other = boids[j];
              if (isMacro && other.regime !== 'macro_pelagic') continue;

              const dx = other.x - b.x;
              if (dx > nRadius || dx < -nRadius) continue;
              const dy = other.y - b.y;
              if (dy > nRadius || dy < -nRadius) continue;
              const dz = other.z - b.z;
              if (dz > nRadius || dz < -nRadius) continue;

              const dw = signedDeltaW(b.w, other.w, wSpan);
              if (dw * dw * gammaW > neighborDistSq) continue;

              const distSq4D = dx * dx + dy * dy + dz * dz + gammaW * dw * dw;
              if (distSq4D < neighborDistSq && distSq4D > 0.0001) {
                accumulatorSink += distSq4D;
                neighborCount++;
                if (p === 0) totalMatchedNeighbors++;
                if (neighborCount >= maxNeighbors) break cellLoop;
              }
            }
          }
        }
      }
    }
    spatialQueryTotalMs += performance.now() - tSpatialStart;

    const tBruteStart = performance.now();
    for (let i = 0; i < boidCount; i++) {
      const b = boids[i];
      const isMacro = b.regime === 'macro_pelagic';
      const nRadius = isMacro ? 6.0 : boidSim.neighborRadius;
      for (let j = 0; j < boidCount; j++) {
        if (i === j) continue;
        const other = boids[j];
        if (isMacro && other.regime !== 'macro_pelagic') continue;
        const dx = other.x - b.x;
        if (dx > nRadius || dx < -nRadius) continue;
        const dy = other.y - b.y;
        if (dy > nRadius || dy < -nRadius) continue;
        const dz = other.z - b.z;
        if (dz > nRadius || dz < -nRadius) continue;
        const dw = signedDeltaW(b.w, other.w, wSpan);
        const distSq4D = dx * dx + dy * dy + dz * dz + gammaW * dw * dw;
        if (distSq4D < neighborDistSq && distSq4D > 0.0001) {
          accumulatorSink += distSq4D;
        }
      }
    }
    bruteForceTotalMs += performance.now() - tBruteStart;
  }

  // Prevent dead-code elimination of accumulatorSink
  if (accumulatorSink < 0) {
    throw new Error('Unexpected negative squared distance accumulator');
  }

  const gridBuildMeanMs = gridBuildTotalMs / passes;
  const spatialQueryMeanMs = spatialQueryTotalMs / passes;
  const spatialTotalMeanMs = gridBuildMeanMs + spatialQueryMeanMs;
  const bruteForceMeanMs = bruteForceTotalMs / passes;

  return {
    boidCount,
    gridDimensions: [colsX, colsY, colsZ],
    gridCells: totalCells,
    passes,
    gridBuildMeanMs: round4(gridBuildMeanMs),
    spatialQueryMeanMs: round4(spatialQueryMeanMs),
    bruteForceMeanMs: round4(bruteForceMeanMs),
    spatialTotalMeanMs: round4(spatialTotalMeanMs),
    spatialSpeedupVsBruteForce:
      spatialTotalMeanMs > 0 ? round4(bruteForceMeanMs / spatialTotalMeanMs) : 0,
    avgCellsVisitedPerBoid: boidCount > 0 ? round4(totalCellsVisited / boidCount) : 0,
    avgCandidateTestsPerBoid: boidCount > 0 ? round4(totalCandidateTests / boidCount) : 0,
    avgMatchedNeighborsPerBoid: boidCount > 0 ? round4(totalMatchedNeighbors / boidCount) : 0,
    bruteForcePairChecksPerPass: boidCount * Math.max(0, boidCount - 1),
  };
}

function defaultMemorySampler(): HarnessMemorySample | null {
  if (typeof process !== 'undefined' && typeof process.memoryUsage === 'function') {
    const mem = process.memoryUsage();
    return {
      source: 'node_process',
      heapUsedBytes: mem.heapUsed,
      rssBytes: mem.rss,
    };
  }
  const perfMem = (
    performance as unknown as {
      memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
    }
  ).memory;
  if (perfMem && typeof perfMem.usedJSHeapSize === 'number') {
    return {
      source: 'browser_performance_memory',
      heapUsedBytes: perfMem.usedJSHeapSize,
    };
  }
  return null;
}

export function detectEnvironmentMetadata(
  overrides?: Partial<EnvironmentMetadata>
): EnvironmentMetadata {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);

  return {
    runtime:
      overrides?.runtime ??
      (isNode ? `Node.js ${process.version}` : nav?.userAgent ?? 'Unknown JS runtime'),
    deviceClass: overrides?.deviceClass ?? (isNode ? 'Headless Node CPU host' : 'Browser host'),
    cpuModel: overrides?.cpuModel ?? 'Unknown CPU',
    cpuCores:
      overrides?.cpuCores ??
      (nav && 'hardwareConcurrency' in nav ? nav.hardwareConcurrency : null),
    totalMemoryGb: overrides?.totalMemoryGb ?? null,
    platform:
      overrides?.platform ??
      (isNode ? `${process.platform}/${process.arch}` : nav?.platform ?? 'browser'),
    buildMode: overrides?.buildMode ?? 'tsx/TypeScript ESM (unminified)',
    rendererBackend:
      overrides?.rendererBackend ?? 'Headless CPU (no WebGL2 context; see browser B-HUD)',
    timestampIso: overrides?.timestampIso ?? new Date().toISOString(),
  };
}

/**
 * Executes a single repeatable workload fixture outside the production React/RAF loop.
 * Measures simulation step cost, CPU render-projection/buffer prep, neighbor query cost,
 * and memory growth without contaminating production telemetry.
 */
export function runWorkloadBenchmark(
  fixture: WorkloadFixture,
  hooks?: HarnessRuntimeHooks
): FixtureBenchmarkResult {
  const boidSim = new BoidSimulation4D(
    fixture.macroCount,
    fixture.mesoCount,
    fixture.fireflyCount,
    fixture.seed
  );
  // Keep firefly swarm size strictly invariant across the benchmark window
  boidSim.fireflyCycle.enabled = false;

  const morphologyManager = new BoidMorphologyManager(
    Math.max(1000, fixture.macroCount + fixture.mesoCount + 16),
    fixture.seed
  );
  const volumetricField = new VolumetricEcologyField();
  const landscapeSim = new LandscapeEvolutionSystem(4242);
  const landscapeProjection = new LandscapeProjection(landscapeSim);
  landscapeProjection.attachVolumetricField(volumetricField);

  const sandGeo = new THREE.PlaneGeometry(
    fixture.landscapeMesh.width,
    fixture.landscapeMesh.depth,
    fixture.landscapeMesh.widthSegments,
    fixture.landscapeMesh.heightSegments
  );
  const sandMesh = new THREE.Mesh(sandGeo);
  sandMesh.position.y = -6.8;

  const floraStub = createHeadlessFloraStub();
  const microFaunaSim = new MicroFaunaSimulation(boidSim, floraStub);
  microFaunaSim.setPopulationCounts(fixture.microFauna);

  const ecologySim = new EcologySimulation(fixture.seed);
  scaleEcologyAgentsToTarget(ecologySim, fixture.ecologyAgentCount);

  // Pre-allocated CPU projection scratch buffers mirroring aquariumScene.ts
  const maxFish = Math.max(1000, fixture.macroCount + fixture.mesoCount);
  const fishMatrices = new Float32Array(maxFish * 16);
  const boidStateBuffer = new Float32Array(maxFish * 4);
  const maxFireflies = Math.max(650, fixture.fireflyCount);
  const fireflyMatrices = new Float32Array(maxFireflies * 16);
  const ffFlashArr = new Float32Array(maxFireflies);
  const ffAlphaArr = new Float32Array(maxFireflies);
  const ffColorArr = new Float32Array(maxFireflies);

  const dummyObj = new THREE.Object3D();
  const tmpHeading = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpLookUp = new THREE.Vector3();
  const tmpRotMat = new THREE.Matrix4();
  const targetQuat = new THREE.Quaternion();
  const tmpBankQuat = new THREE.Quaternion();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpAltUp = new THREE.Vector3(0, 0, 1);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const biomeSample = createEmptyBiomeSample();

  const dt = fixture.dt;
  const clampedOrientDt = Math.max(0.001, Math.min(0.05, dt));
  const mesoHeadingAlpha = 1.0 - Math.exp(-6.8 * clampedOrientDt);
  const macroHeadingAlpha = 1.0 - Math.exp(-4.2 * clampedOrientDt);

  const stepOneTick = (
    tickIndex: number,
    record: boolean,
    outBoids?: Float64Array,
    outMorph?: Float64Array,
    outVol?: Float64Array,
    outVolOnly?: number[],
    outLand?: Float64Array,
    outMicro?: Float64Array,
    outEco?: Float64Array,
    outTotal?: Float64Array
  ) => {
    const elapsedTime = tickIndex * dt;
    const tTickStart = record ? performance.now() : 0;

    // 1. Boids 4D + Internal Wave + Kuramoto firefly simulation
    const flowVec = ecologySim.environment.water.flow;
    const t0 = record ? performance.now() : 0;
    boidSim.update(dt, flowVec);
    const t1 = record ? performance.now() : 0;

    // 2. Landscape 4D evolution & sand mesh vertex/normal projection
    landscapeSim.time4D = boidSim.currentTimeW;
    landscapeSim.setRenderTime4D(boidSim.currentTimeW, tickIndex % 16 === 0);
    landscapeProjection.projectOntoMesh(sandMesh);
    const t2 = record ? performance.now() : 0;

    // 3. Morphology + CPU instanced matrix & buffer packing (mirrors aquariumScene.ts stage 4)
    const boids = boidSim.boids;
    const boidCount = boids.length;
    const biome = sampleBiomeAt(boidSim.currentTimeW, biomeSample);
    boidSim.biomeFireflyMultiplier = biome.fireflyScale;
    morphologyManager.update(boids, dt, flowVec, biome.abyssalGlow);

    for (let i = 0; i < boidCount; i++) {
      const b = boids[i];
      dummyObj.position.set(b.x, b.y, b.z);
      const vSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (vSq > 0.0001) {
        const invV = 1.0 / Math.sqrt(vSq);
        const dirX = b.vx * invV;
        const dirY = b.vy * invV;
        const dirZ = b.vz * invV;
        if (b.headingX === undefined || b.headingY === undefined || b.headingZ === undefined) {
          b.headingX = dirX;
          b.headingY = dirY;
          b.headingZ = dirZ;
        } else {
          const alpha = b.regime === 'macro_pelagic' ? macroHeadingAlpha : mesoHeadingAlpha;
          b.headingX += (dirX - b.headingX) * alpha;
          b.headingY += (dirY - b.headingY) * alpha;
          b.headingZ += (dirZ - b.headingZ) * alpha;
        }
        tmpHeading.set(b.headingX, b.headingY, b.headingZ);
        if (tmpHeading.lengthSq() > 0.0001) {
          tmpHeading.normalize();
          b.headingX = tmpHeading.x;
          b.headingY = tmpHeading.y;
          b.headingZ = tmpHeading.z;
          const refUp = Math.abs(tmpHeading.y) < 0.985 ? upVec : tmpAltUp;
          tmpRight.crossVectors(tmpHeading, refUp).normalize();
          tmpLookUp.crossVectors(tmpRight, tmpHeading).normalize();
          tmpRotMat.makeBasis(tmpHeading, tmpLookUp, tmpRight);
          targetQuat.setFromRotationMatrix(tmpRotMat);
          const bank = Math.max(-0.68, Math.min(0.68, -(b.smoothBank ?? 0) * 0.85));
          if (Math.abs(bank) > 0.0005) {
            tmpBankQuat.setFromAxisAngle(xAxis, bank);
            targetQuat.multiply(tmpBankQuat);
          }
        } else {
          targetQuat.identity();
        }
      } else {
        targetQuat.identity();
      }
      dummyObj.quaternion.copy(targetQuat);
      dummyObj.scale.set(b.scale, b.scale, b.scale);
      dummyObj.updateMatrix();
      dummyObj.matrix.toArray(fishMatrices, i * 16);

      const i4 = i * 4;
      boidStateBuffer[i4 + 0] = b.speed;
      boidStateBuffer[i4 + 1] = b.temporalAlpha;
      boidStateBuffer[i4 + 2] = b.speciesIndex;
      boidStateBuffer[i4 + 3] = b.bioluminescence;
    }

    const fireflies = boidSim.fireflies;
    const ffCount = Math.min(fireflies.length, maxFireflies);
    for (let i = 0; i < ffCount; i++) {
      const ff = fireflies[i];
      dummyObj.position.set(ff.x, ff.y, ff.z);
      dummyObj.quaternion.identity();
      dummyObj.scale.set(ff.scale, ff.scale, ff.scale);
      dummyObj.updateMatrix();
      dummyObj.matrix.toArray(fireflyMatrices, i * 16);
      ffFlashArr[i] = ff.flashIntensity;
      ffAlphaArr[i] = ff.temporalAlpha;
      ffColorArr[i] = ff.colorType;
    }
    const t3 = record ? performance.now() : 0;

    // 4. Volumetric 3D Biogeochemistry Field (runs at 30 Hz = every 2nd 60Hz tick)
    const steppedVolumetric = tickIndex % 2 === 0;
    if (steppedVolumetric) {
      volumetricField.step({
        dt: dt * 2,
        timeW: boidSim.currentTimeW,
        elapsedTime,
        globalFlow: flowVec,
        turbidity: biome.turbidity,
        abyssalGlow: biome.abyssalGlow,
        circadianNight: 0.25,
        lightIntensity: 1.0,
        deskLampEnabled: boidSim.deskLampState.active,
        schoolCenter: boidSim.schoolCenter,
        schoolActivity: boidSim.schoolActivity,
        boids,
        foodPellets: boidSim.foodPellets,
        biome,
        landscapeField: landscapeSim.field4D,
        vortices: boidSim.fluidVortices,
        chronoLens: boidSim.chronoLens,
        internalWaveField: boidSim.internalWaveField,
      });
    }
    const t4 = record ? performance.now() : 0;

    // 5. MicroFauna soft-body & benthic state physics
    microFaunaSim.update(dt, 0.25);
    const t5 = record ? performance.now() : 0;

    // 6. Cognitive EcologySimulation tick
    ecologySim.update(dt);
    const t6 = record ? performance.now() : 0;

    if (record) {
      const idx = tickIndex - fixture.warmupTicks;
      const volMs = t4 - t3;
      outBoids![idx] = t1 - t0;
      outLand![idx] = t2 - t1;
      outMorph![idx] = t3 - t2;
      outVol![idx] = volMs;
      if (steppedVolumetric) outVolOnly!.push(volMs);
      outMicro![idx] = t5 - t4;
      outEco![idx] = t6 - t5;
      outTotal![idx] = t6 - tTickStart;
    }
  };

  // Warmup phase (unmeasured)
  for (let w = 0; w < fixture.warmupTicks; w++) {
    stepOneTick(w, false);
  }

  // Optional forced GC before measured window
  const gcForcedBeforeRun = hooks?.forceGc ? hooks.forceGc() : false;
  const sampler = hooks?.sampleMemory ?? defaultMemorySampler;
  const startGc = hooks?.getGcCounters ? hooks.getGcCounters() : { count: 0, pauseMs: 0 };
  const startMem = sampler();
  let peakHeapBytes = startMem ? startMem.heapUsedBytes : 0;

  const n = fixture.measureTicks;
  const boidSamples = new Float64Array(n);
  const morphSamples = new Float64Array(n);
  const volSamples = new Float64Array(n);
  const volStepOnlySamples: number[] = [];
  const landSamples = new Float64Array(n);
  const microSamples = new Float64Array(n);
  const ecoSamples = new Float64Array(n);
  const totalSamples = new Float64Array(n);

  const wallStart = performance.now();
  for (let step = 0; step < n; step++) {
    stepOneTick(
      fixture.warmupTicks + step,
      true,
      boidSamples,
      morphSamples,
      volSamples,
      volStepOnlySamples,
      landSamples,
      microSamples,
      ecoSamples,
      totalSamples
    );
    if (step % 60 === 59) {
      const midMem = sampler();
      if (midMem && midMem.heapUsedBytes > peakHeapBytes) {
        peakHeapBytes = midMem.heapUsedBytes;
      }
    }
  }
  const wallDurationMs = performance.now() - wallStart;

  const endMem = sampler();
  if (endMem && endMem.heapUsedBytes > peakHeapBytes) {
    peakHeapBytes = endMem.heapUsedBytes;
  }
  const endGc = hooks?.getGcCounters ? hooks.getGcCounters() : { count: 0, pauseMs: 0 };

  const totalCpuStep = computeTimingStats(totalSamples, n);
  const neighborQuery = measureNeighborQueryCost(boidSim, 20);

  // Dispose Three.js scratch geometry cleanly
  sandGeo.dispose();

  const startHeapMb = startMem ? round4(startMem.heapUsedBytes / (1024 * 1024)) : null;
  const endHeapMb = endMem ? round4(endMem.heapUsedBytes / (1024 * 1024)) : null;
  const peakHeapMb = endMem ? round4(peakHeapBytes / (1024 * 1024)) : null;
  const heapGrowthMb =
    startMem && endMem
      ? round4((endMem.heapUsedBytes - startMem.heapUsedBytes) / (1024 * 1024))
      : null;
  const estimatedKbPerTick =
    startMem && endMem && n > 0
      ? round4((endMem.heapUsedBytes - startMem.heapUsedBytes) / 1024 / n)
      : null;
  const rssEndMb =
    endMem?.rssBytes !== undefined ? round4(endMem.rssBytes / (1024 * 1024)) : null;

  const budget60HzUtilizationPct = round4((totalCpuStep.meanMs / 16.6667) * 100);
  const syntheticCpuFpsUpperBound =
    totalCpuStep.meanMs > 0 ? Math.round(1000 / totalCpuStep.meanMs) : 0;

  return {
    fixture,
    wallDurationMs: round4(wallDurationMs),
    simulatedSeconds: round4(n * dt),
    stages: {
      boidsSim: computeTimingStats(boidSamples, n),
      morphologyAndBuffers: computeTimingStats(morphSamples, n),
      volumetricField: computeTimingStats(volSamples, n),
      volumetricFieldOnStepTicks: computeTimingStats(
        volStepOnlySamples,
        volStepOnlySamples.length
      ),
      landscapeProjection: computeTimingStats(landSamples, n),
      microFauna: computeTimingStats(microSamples, n),
      ecologySim: computeTimingStats(ecoSamples, n),
      totalCpuStep,
    },
    neighborQuery,
    memory: {
      source: endMem ? endMem.source : 'unavailable',
      gcForcedBeforeRun,
      gcEventsObserved: Math.max(0, endGc.count - startGc.count),
      gcPauseTotalMs: round4(Math.max(0, endGc.pauseMs - startGc.pauseMs)),
      startHeapUsedMb: startHeapMb,
      endHeapUsedMb: endHeapMb,
      peakHeapUsedMb: peakHeapMb,
      heapGrowthMb,
      estimatedKbPerTick,
      rssEndMb,
    },
    budget60HzUtilizationPct,
    syntheticCpuFpsUpperBound,
    notes: [
      'VolumetricEcologyField runs at 30 Hz (every 2nd 60 Hz tick); volumetricField reports all-tick amortized cost while volumetricFieldOnStepTicks reports cost on active field-step ticks.',
      'WebGL GPU draw calls, procedural canvas micro-flora draws, GPU lava ping-pong shaders, and ScreenSpaceDisplacement post-processing require a browser WebGL2 context and are measured separately via BenchmarkPanel (B key).',
    ],
  };
}

export function runAllBaselineFixtures(
  tiers: readonly WorkloadTier[] = ['small', 'nominal', 'stress'],
  hooks?: HarnessRuntimeHooks
): BaselineSuiteReport {
  const environment = detectEnvironmentMetadata(hooks?.environment);
  const results = tiers.map((tier) => runWorkloadBenchmark(WORKLOAD_FIXTURES[tier], hooks));
  return { environment, results };
}

export function formatBaselineMarkdownReport(report: BaselineSuiteReport): string {
  const env = report.environment;
  const lines: string[] = [
    '# Chronos Aquarium — Baseline Performance Profile (M0.2)',
    '',
    '## Runtime & Device Metadata',
    '',
    `- Timestamp: \`${env.timestampIso}\``,
    `- Runtime: \`${env.runtime}\``,
    `- Platform / Arch: \`${env.platform}\``,
    `- Device Class: ${env.deviceClass}`,
    `- CPU Model: ${env.cpuModel}`,
    `- Logical Cores: ${env.cpuCores ?? 'N/A'}`,
    `- System RAM (GB): ${env.totalMemoryGb ?? 'N/A'}`,
    `- Build / Execution Mode: ${env.buildMode}`,
    `- Renderer Backend: ${env.rendererBackend}`,
    '',
    '## Fixture Summary (CPU Simulation + Projection Buffer Prep)',
    '',
    '| Fixture | Seed | Fish (Macro+Meso) | Fireflies | MicroFauna | Ecology Agents | Ticks (Warmup + Measured) | Mean Step (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Max (ms) | 60Hz CPU Budget % | Heap Growth (MB) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const r of report.results) {
    const f = r.fixture;
    const mfTotal =
      f.microFauna.crabs + f.microFauna.snails + f.microFauna.shrimp + f.microFauna.medusae;
    const t = r.stages.totalCpuStep;
    lines.push(
      `| ${f.id} | ${f.seed} | ${f.macroCount + f.mesoCount} (${f.macroCount}+${f.mesoCount}) | ${f.fireflyCount} | ${mfTotal} | ${f.ecologyAgentCount} | ${f.warmupTicks} + ${f.measureTicks} | ${t.meanMs.toFixed(3)} | ${t.p50Ms.toFixed(3)} | ${t.p95Ms.toFixed(3)} | ${t.p99Ms.toFixed(3)} | ${t.maxMs.toFixed(3)} | ${r.budget60HzUtilizationPct.toFixed(1)}% | ${r.memory.heapGrowthMb !== null ? r.memory.heapGrowthMb.toFixed(2) : 'N/A'} |`
    );
  }

  lines.push('', '## Subsystem Breakdown (Mean / P95 ms per tick)', '');
  lines.push(
    '| Fixture | Boids 4D | Morphology + Buffers | Volumetric Field (Amortized / Step) | Landscape 4D Proj | MicroFauna | EcologySim |'
  );
  lines.push('|---|---:|---:|---:|---:|---:|---:|');

  for (const r of report.results) {
    const s = r.stages;
    lines.push(
      `| ${r.fixture.id} | ${s.boidsSim.meanMs.toFixed(3)} / ${s.boidsSim.p95Ms.toFixed(3)} | ${s.morphologyAndBuffers.meanMs.toFixed(3)} / ${s.morphologyAndBuffers.p95Ms.toFixed(3)} | ${s.volumetricField.meanMs.toFixed(3)} / ${s.volumetricFieldOnStepTicks.meanMs.toFixed(3)} | ${s.landscapeProjection.meanMs.toFixed(3)} / ${s.landscapeProjection.p95Ms.toFixed(3)} | ${s.microFauna.meanMs.toFixed(3)} / ${s.microFauna.p95Ms.toFixed(3)} | ${s.ecologySim.meanMs.toFixed(3)} / ${s.ecologySim.p95Ms.toFixed(3)} |`
    );
  }

  lines.push('', '## Neighbor-Query Cost Breakdown (2.25-unit Spatial Grid vs All-Pairs Brute Force)', '');
  lines.push(
    '| Fixture | Boids | Grid Build (ms) | Spatial Lookup (ms) | Spatial Total (ms) | Brute-Force O(N^2) (ms) | Speedup | Candidates / Boid | Matched Neighbors / Boid |'
  );
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');

  for (const r of report.results) {
    const nq = r.neighborQuery;
    lines.push(
      `| ${r.fixture.id} | ${nq.boidCount} | ${nq.gridBuildMeanMs.toFixed(4)} | ${nq.spatialQueryMeanMs.toFixed(4)} | ${nq.spatialTotalMeanMs.toFixed(4)} | ${nq.bruteForceMeanMs.toFixed(4)} | ${nq.spatialSpeedupVsBruteForce.toFixed(2)}x | ${nq.avgCandidateTestsPerBoid.toFixed(1)} | ${nq.avgMatchedNeighborsPerBoid.toFixed(1)} |`
    );
  }

  lines.push('', '## Memory & GC Telemetry', '');
  lines.push(
    '| Fixture | Source | Forced Pre-Run GC | Start Heap (MB) | End Heap (MB) | Peak Heap (MB) | Delta (MB) | Est KB / Tick | GC Events | GC Pause (ms) | RSS End (MB) |'
  );
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');

  for (const r of report.results) {
    const m = r.memory;
    lines.push(
      `| ${r.fixture.id} | ${m.source} | ${m.gcForcedBeforeRun ? 'yes' : 'no'} | ${m.startHeapUsedMb?.toFixed(2) ?? 'N/A'} | ${m.endHeapUsedMb?.toFixed(2) ?? 'N/A'} | ${m.peakHeapUsedMb?.toFixed(2) ?? 'N/A'} | ${m.heapGrowthMb?.toFixed(2) ?? 'N/A'} | ${m.estimatedKbPerTick?.toFixed(2) ?? 'N/A'} | ${m.gcEventsObserved} | ${m.gcPauseTotalMs.toFixed(2)} | ${m.rssEndMb?.toFixed(2) ?? 'N/A'} |`
    );
  }

  return lines.join('\n');
}
