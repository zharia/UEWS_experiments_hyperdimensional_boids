import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationClock } from '../src/core/clock/SimulationClock';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { ProceduralFloraSimulation } from '../src/simulation/flora';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { PlantLifecycleSimulation } from '../src/simulation/plantLifecycle';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { ObserverModel } from '../src/observer/ObserverModel';

function createCanvasStub() {
  const noop = () => {};
  const fakeCtx = {
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(0) }),
    putImageData: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
  } as unknown as CanvasRenderingContext2D;

  return {
    width: 256,
    height: 128,
    getContext: () => fakeCtx,
  } as unknown as HTMLCanvasElement;
}

describe('Sprint M1.2: Three-clock separation (w, simulationTime, wallTime)', () => {
  const originalDocument = globalThis.document;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalDocument === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      globalThis.document = originalDocument;
    }
  });

  it('separates 4D hyperplane traversal (w) from monotonic simulationTime and wraps w bounds', () => {
    const sim = new BoidSimulation4D(1, 20, 30, 99);
    const startW = sim.currentTimeW;

    // 1. Pause w-traversal (direction = 0): simulationTime & kinematics still progress while w slice stays anchored
    sim.setTimeFlowDirection(0);
    const initialX = sim.boids[0].x;
    for (let i = 0; i < 10; i++) {
      sim.update(0.05);
    }
    expect(sim.currentTimeW).toBeCloseTo(startW, 8);
    expect(sim.simulationTime).toBeCloseTo(0.5, 8);
    expect(sim.waveElapsedTime).toBeCloseTo(0.5, 8);
    expect(sim.boids[0].x).not.toBe(initialX);

    // 2. Reverse w-traversal (direction = -1): w decreases monotonically (modulo 100) while simulationTime increases
    sim.setTimeSpeed(20);
    sim.setTimeFlowDirection(-1);
    sim.scrubTimeW(0.2);
    sim.update(0.05); // deltaW = -1.0 -> wraps 0.2 - 1.0 = -0.8 -> 99.2
    expect(sim.currentTimeW).toBeCloseTo(99.2, 6);
    expect(sim.simulationTime).toBeCloseTo(0.55, 8);

    // 3. Forward w-traversal wraps upper boundary 100 -> 0 while entity w coordinates also stay in [0, 100)
    sim.setTimeFlowDirection(1);
    sim.scrubTimeW(99.5);
    sim.boids[0].w = 99.95;
    sim.boids[0].vw = 5.0;
    sim.update(0.05);
    expect(sim.currentTimeW).toBeCloseTo(0.5, 6);
    expect(sim.boids[0].w).toBeGreaterThanOrEqual(sim.bounds.minW);
    expect(sim.boids[0].w).toBeLessThan(sim.bounds.maxW);
  });

  it('scrubs w and updates slice visibility while simulation is paused without advancing simulationTime or kinematics', () => {
    const sim = new BoidSimulation4D(1, 20, 30, 123);
    sim.pause();
    const xBefore = sim.boids.map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.w }));

    // Attempting updates while paused must produce zero drift
    for (let i = 0; i < 20; i++) {
      sim.update(0.05);
    }
    expect(sim.simulationTime).toBe(0);
    expect(sim.waveElapsedTime).toBe(0);
    sim.boids.forEach((b, idx) => {
      expect(b.x).toBe(xBefore[idx].x);
      expect(b.y).toBe(xBefore[idx].y);
      expect(b.z).toBe(xBefore[idx].z);
      expect(b.w).toBe(xBefore[idx].w);
    });

    // Scrubbing w wraps bounds and updates visibility slice without touching simulationTime or positions
    const farBoid = sim.boids[0];
    farBoid.w = 10.0;
    const wrapped = sim.scrubTimeW(160.0);
    expect(wrapped).toBeCloseTo(60.0, 8);
    expect(farBoid.temporalAlpha).toBe(0);
    expect(sim.scrubTimeW(10.0)).toBeCloseTo(10.0, 8);
    expect(farBoid.temporalAlpha).toBeGreaterThan(0.9);
    expect(sim.simulationTime).toBe(0);
    expect(farBoid.x).toBe(xBefore[0].x);
  });

  it('decouples food expiry, flora growth, microFauna, and ecology from wall-clock jumps', () => {
    let fakeNowMs = 1_000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNowMs);
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNowMs);

    globalThis.document = {
      createElement: () => createCanvasStub(),
    } as unknown as Document;

    const boidSim = new BoidSimulation4D(1, 15, 20, 77);
    const floraSim = new ProceduralFloraSimulation(256, 128);
    const microFauna = new MicroFaunaSimulation(boidSim, floraSim);
    const ecology = new EcologySimulation(77);
    const plantSim = new PlantLifecycleSimulation();

    // Entity IDs must not embed Date.now()
    expect(microFauna.entities.every((e) => !e.id.includes(String(fakeNowMs)))).toBe(true);

    // Pause everything, jump wall clock by +120s, and run updates
    boidSim.pause();
    floraSim.setPaused(true);
    microFauna.setPaused(true);
    ecology.pause();
    plantSim.setPaused(true);

    boidSim.addFood(0, 2, 0);
    expect(boidSim.foodPellets.length).toBe(1);

    fakeNowMs += 120_000;
    boidSim.update(0.05);
    floraSim.update(0.05);
    microFauna.update(0.05);
    ecology.update(0.05);
    plantSim.update(0.05);

    expect(boidSim.simulationTime).toBe(0);
    expect(boidSim.foodPellets.length).toBe(1);
    expect(floraSim.simulationTime).toBe(0);
    expect(floraSim.coverage).toBe(0);
    expect(microFauna.simulationTime).toBe(0);
    expect(ecology.clock.simulationTime).toBe(0);
    expect(plantSim.simulationTime).toBe(0);

    // Resume and advance only 1.0s of simulation time even though wall clock jumped 120s:
    // Food pellet must remain alive (< 35s simulationTime), whereas > 35s expires it.
    boidSim.resume();
    floraSim.setPaused(false);
    microFauna.setPaused(false);

    for (let i = 0; i < 20; i++) {
      boidSim.update(0.05); // +1.0s total
    }
    expect(boidSim.simulationTime).toBeCloseTo(1.0, 6);
    expect(boidSim.foodPellets.length).toBe(1);

    // Trigger flora growth solely via simulationTime cadence (> 3.5s; speed 5.0 => 100% spawn prob per tick)
    floraSim.setGrowthSpeed(5.0);
    for (let i = 0; i < 40; i++) {
      floraSim.update(0.1); // +4.0s
    }
    expect(floraSim.simulationTime).toBeCloseTo(4.0, 6);
    expect(floraSim.coverage).toBeGreaterThan(0);

    // Advance past 35s food pellet TTL cleanly without wall clock interference
    for (let i = 0; i < 720; i++) {
      boidSim.update(0.05); // +36.0s
    }
    expect(boidSim.foodPellets.length).toBe(0);
  });

  it('clamps background-tab throttling spikes, bounds catchUpIdleTime, and prevents detached wall-clock drift', () => {
    let fakeNowMs = 5_000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNowMs);
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNowMs);

    globalThis.document = {
      createElement: () => createCanvasStub(),
    } as unknown as Document;

    const clock = new SimulationClock(0, 1.0);
    // Explicit large rawDt (e.g. tab resume spike 30s) is clamped to MAX_RAW_DT_SECONDS (0.2s)
    const spikedStep = clock.advance(30.0);
    expect(spikedStep.simDt).toBeCloseTo(SimulationClock.MAX_RAW_DT_SECONDS, 8);

    // Wall-fallback dt after 90s idle jump is clamped to MAX_WALL_FALLBACK_DT_SECONDS (0.1s)
    fakeNowMs += 90_000;
    const fallbackStep = clock.advance();
    expect(fallbackStep.simDt).toBeCloseTo(SimulationClock.MAX_WALL_FALLBACK_DT_SECONDS, 8);

    // Idle catch-up respects upper cap (1800s) and skips when paused
    const eco = new EcologySimulation(42);
    eco.pause();
    eco.catchUpIdleTime(3600);
    expect(eco.clock.simulationTime).toBe(0);

    eco.resume();
    eco.catchUpIdleTime(99999);
    expect(eco.clock.simulationTime).toBeCloseTo(1800, 6);

    // Detached / unmounted renderer: advancing wall clock +60s produces zero ecological drift
    const boidSim = new BoidSimulation4D(2, 30, 40, 314);
    const floraSim = new ProceduralFloraSimulation(256, 128);
    const microFauna = new MicroFaunaSimulation(boidSim, floraSim);
    const detachedEco = new EcologySimulation(314);

    const beforeEcoTime = detachedEco.clock.simulationTime;
    const beforeBoidTime = boidSim.simulationTime;
    const beforeBoidW = boidSim.currentTimeW;
    const beforeMicroTime = microFauna.simulationTime;

    fakeNowMs += 60_000;

    expect(detachedEco.clock.simulationTime).toBe(beforeEcoTime);
    expect(boidSim.simulationTime).toBe(beforeBoidTime);
    expect(boidSim.currentTimeW).toBe(beforeBoidW);
    expect(microFauna.simulationTime).toBe(beforeMicroTime);
  });

  it('tracks wall-clock idle transitions explicitly inside ObserverModel boundary adapter', () => {
    const obs = new ObserverModel('WATCHING');
    obs.recordInteraction(100);
    obs.update(103);
    expect(obs.state).toBe('INTERACTING');
    obs.update(106);
    expect(obs.state).toBe('WATCHING');
    obs.update(160);
    expect(obs.state).toBe('INACTIVE');
    obs.recordBlur();
    expect(obs.state).toBe('ABSENT');
    obs.recordFocus();
    expect(obs.state).toBe('WATCHING');
  });

  it('enforces explicit command boundaries and guards UI modules against direct state mutations', () => {
    const boidSim = new BoidSimulation4D(1, 10, 10, 11);
    expect(boidSim.setTimeSpeed(50)).toBe(20);
    expect(boidSim.setTimeSpeed(Number.NaN)).toBe(20);
    expect(boidSim.setTimeFlowDirection(-3)).toBe(-1);
    expect(boidSim.setKuramotoCoupling(42)).toBe(10);
    expect(boidSim.setKuramotoEnabled(false)).toBe(false);

    const landscape = new LandscapeEvolutionSystem(1337);
    landscape.setConformalStrength(10);
    expect(landscape.conformalStrength).toBe(2);
    landscape.setQuasiConformalStrength(-1);
    expect(landscape.quasiConformalStrength).toBe(0);
    landscape.setCurvatureStrength(Number.NaN);
    expect(landscape.curvatureStrength).toBe(0.18);
    const activeBefore = landscape.getState().evolution.modes[0].active;
    expect(landscape.toggleModeActive('MODE_BREATHING')).toBe(!activeBefore);

    // Source contract check: no direct field mutations or interval-based ecology stepping in UI
    const root = process.cwd();
    const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    const controlsSrc = fs.readFileSync(path.join(root, 'src/components/AquariumControls.tsx'), 'utf8');
    const ecoModalSrc = fs.readFileSync(path.join(root, 'src/components/EcosystemInspectorModal.tsx'), 'utf8');
    const landscapeModalSrc = fs.readFileSync(path.join(root, 'src/components/LandscapeInspectorModal.tsx'), 'utf8');
    const sceneSrc = fs.readFileSync(path.join(root, 'src/rendering/aquariumScene.ts'), 'utf8');

    expect(appSrc).not.toMatch(/ecologySim\.update\(/);
    expect(appSrc).not.toMatch(/boidSim\.(currentTimeW|timeFlowDirection|timeSpeed|showTemporalEchoes)\s*=[^=]/);
    expect(controlsSrc).not.toMatch(/boidSim\.(kuramotoEnabled|kuramotoCoupling)\s*=[^=]/);
    expect(controlsSrc).not.toMatch(/boidSim\.chronoLens\.(offsetW|active)\s*=[^=]/);
    expect(controlsSrc).not.toMatch(/floraSim\.isAutoCleaning\s*=[^=]/);
    expect(ecoModalSrc).not.toMatch(/ecologySim\.clock\.(isPaused|timeScale|simulationTime)\s*=[^=]/);
    expect(ecoModalSrc).not.toMatch(/ecologySim\.phaseEngine\.currentPhase\s*=[^=]/);
    expect(landscapeModalSrc).not.toMatch(/landscapeSim\.(conformalStrength|quasiConformalStrength|curvatureStrength)\s*=[^=]/);

    // Verify AquariumSceneManager gates background tab delta and physics on pause state
    expect(sceneSrc).toMatch(/visibilitychange/);
    expect(sceneSrc).toMatch(/if\s*\(\s*this\.isTabHidden\s*\)/);
    expect(sceneSrc).toMatch(/simulationFrameClock\.advance\([^;]*isSimPaused/);
    expect(sceneSrc).toMatch(/const simDt = frameStep\.simDt;/);
  });
});
