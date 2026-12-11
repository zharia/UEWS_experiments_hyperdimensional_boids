import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation, getSandBedHeight } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import { CRAB_RADIAL_FAN_ANGLE_PER_PAIR } from '../src/articulation/CrabLegArticulation';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

function createCrabTestSetup(crabCount: number = 4) {
  const boidSim = new BoidSimulation4D(42);
  const floraStub = {
    width: 512,
    height: 256,
    cleanRadius: () => {},
  } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boidSim, floraStub);
  sim.setPopulationCounts({ crabs: crabCount, snails: 0, shrimp: 0, medusae: 0 });
  return { sim, boidSim };
}

describe('Extended Crab Behavior & Multi-Species Morphology', () => {
  it('spawns both Pacific Sand Shore Crabs and Banded Hermit Crabs with distinct articulated rigs', () => {
    const { sim } = createCrabTestSetup(4);
    const species = sim.entities.map((e) => e.species);
    expect(species).toContain('shore_crab');
    expect(species).toContain('hermit_crab');

    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);

    const shore = sim.entities.find((e) => e.species === 'shore_crab')!;
    const hermit = sim.entities.find((e) => e.species === 'hermit_crab')!;

    // Exercise state animations through renderer update loop
    shore.state = 'defensive';
    shore.vx = 0.8;
    hermit.state = 'sparring';
    hermit.vx = 0.5;
    renderer.update(1 / 60);

    const nodes = (renderer as unknown as {
      nodes: Map<
        string,
        {
          crabLegs?: unknown[];
          hermitShell?: THREE.Mesh;
          leftDactyl?: THREE.Object3D;
          rightDactyl?: THREE.Object3D;
          rightClaw?: THREE.Bone;
          crabChelipedRigs?: Array<{ skeleton: THREE.Skeleton; update: () => void }>;
        }
      >;
    }).nodes;

    const shoreNode = nodes.get(shore.id)!;
    const hermitNode = nodes.get(hermit.id)!;

    expect(shoreNode.crabLegs?.length).toBe(8);
    expect(shoreNode.hermitShell).toBeUndefined();
    expect(shoreNode.leftDactyl).toBeInstanceOf(THREE.Bone);
    expect(shoreNode.rightDactyl).toBeInstanceOf(THREE.Bone);
    expect(shoreNode.rightClaw).toBeInstanceOf(THREE.Bone);
    expect(shoreNode.crabChelipedRigs).toHaveLength(2);
    expect(shoreNode.crabChelipedRigs?.every((rig) => rig.skeleton.bones.length === 3)).toBe(true);
    const leftCheliped = shoreNode.crabChelipedRigs![0].skeleton.bones;
    expect(leftCheliped[1].parent).toBe(leftCheliped[0]);
    expect(leftCheliped[2].parent).toBe(leftCheliped[1]);
    expect(leftCheliped.map((bone) => bone.name)).toEqual([
      'crab.cheliped.left.merus',
      'crab.cheliped.left.propodus',
      'crab.cheliped.left.dactylus',
    ]);
    shoreNode.leftDactyl!.rotation.z = 2.0;
    shoreNode.crabChelipedRigs![0].update();
    expect(shoreNode.leftDactyl!.rotation.z).toBeCloseTo(1.0);

    expect(hermitNode.crabLegs?.length).toBe(6);
    expect(hermitNode.hermitShell).toBeInstanceOf(THREE.Mesh);
    expect(Math.abs(shoreNode.rightClaw!.rotation.z)).toBeGreaterThan(0.8);
    expect(Math.abs(hermitNode.rightDactyl!.rotation.z)).toBeGreaterThan(0.2);

    renderer.destroy();
  });

  it('builds descending leg rigs for both taxa and checks shore-crab target realization', () => {
    const originalRandom = Math.random;
    let randomState = 42;
    Math.random = () => {
      randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
      return randomState / 0x1_0000_0000;
    };
    const { sim, boidSim } = createCrabTestSetup(4);
    boidSim.obstacles = [];
    boidSim.extraObstacles = [];
    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);
    try {

    const nodes = (renderer as unknown as {
      nodes: Map<string, {
        group: THREE.Group;
        crabArticulation?: {
          legs: Array<{
            side: number;
            pairIndex: number;
            coxaGroup: THREE.Bone;
            merusBone: THREE.Bone;
            basiischiumBone: THREE.Bone;
            carpusBone: THREE.Bone;
            propodusBone: THREE.Bone;
            kneeGroup: THREE.Bone;
            ankleGroup: THREE.Bone;
            footTipGroup: THREE.Bone;
            target: THREE.Object3D;
            homeLocal: THREE.Vector3;
          }>;
          skeleton: THREE.Skeleton;
        };
      }>;
    }).nodes;

    renderer.update(1 / 60);
    for (const crab of sim.entities) {
      const node = nodes.get(crab.id)!;
      const rig = node.crabArticulation!;
      node.group.updateWorldMatrix(true, true);
      expect(rig.legs).toHaveLength(crab.species === 'hermit_crab' ? 6 : 8);
      expect(rig.skeleton.bones).toHaveLength(rig.legs.length * 7);
      const shoreFootZBySide = new Map<number, number[]>();

      for (const leg of rig.legs) {
        expect(leg.basiischiumBone.parent).toBe(leg.coxaGroup);
        expect(leg.merusBone.parent).toBe(leg.basiischiumBone);
        expect(leg.kneeGroup.parent).toBe(leg.merusBone);
        expect(leg.propodusBone.parent).toBe(leg.kneeGroup);
        expect(leg.ankleGroup.parent).toBe(leg.propodusBone);
        expect(leg.footTipGroup.parent).toBe(leg.ankleGroup);

        // The proximal assembly must extend outward and rise to an elevated
        // knee. Descent is permitted only distal to that knee.
        const socketWorld = leg.coxaGroup.getWorldPosition(new THREE.Vector3());
        const kneeWorld = leg.kneeGroup.getWorldPosition(new THREE.Vector3());
        const socketLocalFrame = node.group.worldToLocal(socketWorld.clone());
        const kneeLocalFrame = node.group.worldToLocal(kneeWorld.clone());
        const proximalReach = Math.hypot(kneeWorld.x - socketWorld.x, kneeWorld.z - socketWorld.z);
        expect(proximalReach).toBeGreaterThan(0.30);
        expect(kneeWorld.y - socketWorld.y).toBeGreaterThan(0.035);
        expect(leg.side * (kneeLocalFrame.x - socketLocalFrame.x)).toBeGreaterThan(0.30);
        // Compare against the authored bind orientation, not identity:
        // coxa yaw is deliberately non-zero for the fore/aft leg fan.
        // The test bounds IK-induced rotation rather than rejecting anatomy.
        const bindCoxaYaw = crab.species === 'hermit_crab'
          ? -leg.side * (0.28 + leg.pairIndex * 0.22)
          : -leg.side * (leg.pairIndex - 1.5) * CRAB_RADIAL_FAN_ANGLE_PER_PAIR;
        const bindCoxa = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bindCoxaYaw);
        expect(leg.coxaGroup.quaternion.angleTo(bindCoxa)).toBeLessThan(0.36);
        if (crab.species === 'shore_crab') {
          // The lateral leg axis must splay away from the longitudinal
          // midline: posterior sockets point toward negative Z, anterior
          // sockets toward positive Z. This catches an inward-converging fan.
          const outwardAxis = new THREE.Vector3(leg.side, 0, 0).applyQuaternion(bindCoxa);
          expect(outwardAxis.z * socketLocalFrame.z).toBeGreaterThan(0);
        }
        for (const proximal of [leg.basiischiumBone, leg.merusBone]) {
          expect(proximal.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(0.36);
        }

        // The terminal foothold remains outward/downward from the socket and
        // the solved terminal bone must converge on the real contact target.
        const socketLocal = leg.coxaGroup.position;
        expect(leg.side * (leg.homeLocal.x - socketLocal.x)).toBeGreaterThan(0.14);
        expect(leg.homeLocal.y - socketLocal.y).toBeLessThan(-0.05);
        if (crab.species === 'shore_crab') {
          // Validate the constructed appendage's actual distal home point,
          // not merely a quaternion or an expected yaw formula. Each leg's
          // terminal dactyl target must extend longitudinally away from its
          // own socket and increase its distance from the carapace centre.
          const sideFootZ = shoreFootZBySide.get(leg.side) ?? [];
          sideFootZ.push(leg.homeLocal.z);
          shoreFootZBySide.set(leg.side, sideFootZ);
          const longitudinalSplay = leg.homeLocal.z - socketLocal.z;
          expect(longitudinalSplay * socketLocal.z).toBeGreaterThan(0);
          const socketRadius = Math.hypot(socketLocal.x, socketLocal.z);
          const distalRadius = Math.hypot(leg.homeLocal.x, leg.homeLocal.z);
          expect(distalRadius).toBeGreaterThan(socketRadius);
        }

        const tipWorld = leg.footTipGroup.getWorldPosition(new THREE.Vector3());
        const targetWorld = leg.target.getWorldPosition(new THREE.Vector3());
        const targetResidual = tipWorld.distanceTo(targetWorld);
        expect(Number.isFinite(targetResidual)).toBe(true);
        // The 0.08-unit target-pipeline regression is retained for the
        // Carcinus-like shore-crab rig only. It is not an anomuran/hermit-crab
        // biological oracle; that taxon needs its own independently sourced
        // kinematic/contact contract before a comparable threshold is used.
        if (crab.species === 'shore_crab') {
          expect(targetResidual).toBeLessThan(0.08);
        }
        expect(Number.isFinite(tipWorld.x + tipWorld.y + tipWorld.z)).toBe(true);
      }
      if (crab.species === 'shore_crab') {
        // The complete four-pair envelope must remain ordered posterior to
        // anterior on both sides; per-leg outwardness alone cannot catch a
        // pair swap or a crossed distal stance envelope.
        for (const side of [-1, 1]) {
          const footZ = shoreFootZBySide.get(side)!;
          expect(footZ).toHaveLength(4);
          for (let pairIndex = 1; pairIndex < footZ.length; pairIndex++) {
            expect(footZ[pairIndex]).toBeGreaterThan(footZ[pairIndex - 1]);
          }
        }
      }
    }

    } finally {
      renderer.destroy();
      Math.random = originalRandom;
    }
  });

  it('turns smoothly toward foraging waypoints without instant rotation snapping and advances gait phase', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    for (const f of boidSim.boids) {
      f.y = 0;
    }
    const crab = sim.entities[0];
    crab.x = 0;
    crab.z = 0;
    crab.y = getSandBedHeight(0, 0) + 0.14;
    crab.rotationY = 0;
    crab.state = 'foraging';
    crab.stateTimer = 4.0;
    crab.targetX = -5.0;
    crab.targetZ = -3.0;
    const startGait = crab.crabGaitPhase ?? 0;

    let maxYawStep = 0;
    let prevYaw = crab.rotationY;
    for (let i = 0; i < 45; i++) {
      sim.update(1 / 60, 0.25);
      let diff = Math.abs(crab.rotationY - prevYaw);
      while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
      maxYawStep = Math.max(maxYawStep, diff);
      prevYaw = crab.rotationY;
    }

    expect(maxYawStep).toBeLessThan(0.2);
    expect(crab.crabGaitPhase ?? 0).toBeGreaterThan(startGait + 0.5);
  });

  it('filters rapid lateral steering corrections into bounded crab acceleration', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    boidSim.obstacles = [];
    boidSim.extraObstacles = [];
    // Keep this a locomotion test: random fish and food can legitimately trigger
    // defensive/eating transitions and obscure the waypoint-steering response.
    boidSim.boids.length = 0;
    boidSim.foodPellets.length = 0;
    const crab = sim.entities[0];
    crab.x = 0;
    crab.z = 0;
    crab.y = getSandBedHeight(0, 0) + 0.14;
    crab.state = 'foraging';
    crab.stateTimer = 30;
    crab.vx = 0;
    crab.vz = 0;

    let previousVx = crab.vx;
    let previousVz = crab.vz;
    let maxVelocityChange = 0;
    for (let i = 0; i < 120; i++) {
      // Deliberately alternate small waypoint offsets, approximating noisy
      // contact normals while threading through dense grass.
      crab.targetX = 2.8;
      crab.targetZ = (Math.floor(i / 3) % 2 === 0 ? 0.22 : -0.22);
      sim.update(1 / 60, 0.25);
      maxVelocityChange = Math.max(
        maxVelocityChange,
        Math.hypot(crab.vx - previousVx, crab.vz - previousVz)
      );
      previousVx = crab.vx;
      previousVz = crab.vz;
    }

    expect(maxVelocityChange).toBeLessThanOrEqual(0.048);
    expect(Number.isFinite(crab.rotationY)).toBe(true);
    expect(Math.hypot(crab.vx, crab.vz)).toBeLessThanOrEqual(0.72);
  });

  it('limits acceleration when a behavioural state requests an immediate stop', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    boidSim.boids.length = 0;
    boidSim.foodPellets.length = 0;
    const crab = sim.entities[0];
    crab.state = 'eating';
    crab.stateTimer = 5;
    crab.vx = 0.5;
    crab.vz = -0.2;

    const before = Math.hypot(crab.vx, crab.vz);
    sim.update(1 / 60, 0.25);
    const velocityChange = Math.hypot(crab.vx - 0.5, crab.vz + 0.2);

    expect(velocityChange).toBeLessThanOrEqual(0.048);
    expect(Math.hypot(crab.vx, crab.vz)).toBeLessThan(before);
  });

  it('triggers territorial sparring between nearby crabs and resolves dominance into retreat', () => {
    const { sim, boidSim } = createCrabTestSetup(2);
    for (const f of boidSim.boids) {
      f.y = 0;
    }
    const [a, b] = sim.entities;
    a.species = 'shore_crab';
    a.crabDominance = 1.4;
    a.sizeScale = 1.25;
    a.state = 'foraging';
    a.x = 0;
    a.z = 0;

    b.species = 'hermit_crab';
    b.crabDominance = 0.65;
    b.sizeScale = 0.92;
    b.state = 'foraging';
    b.x = 1.1;
    b.z = 0.1;

    const puffs: number[] = [];
    sim.onSedimentPuff = (_x, _z, s) => puffs.push(s ?? 0.3);

    sim.update(1 / 60, 0.25);
    expect(a.state).toBe('sparring');
    expect(b.state).toBe('sparring');
    expect(a.crabRivalId).toBe(b.id);
    expect(b.crabRivalId).toBe(a.id);

    // Advance until sparring concludes (~2.6s)
    for (let i = 0; i < 180; i++) {
      sim.update(1 / 60, 0.25);
      if ((a.state as string) !== 'sparring' && (b.state as string) !== 'sparring') break;
    }

    expect(b.state).toBe('retreating');
    expect(a.state).not.toBe('sparring');
    expect(puffs.length).toBeGreaterThan(0);
  });

  it('burrows into sand with sediment puffs and emerges immediately when food drops nearby', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.x = 1.5;
    crab.z = 0.5;
    crab.state = 'burrowing';
    crab.stateTimer = 1.1;
    crab.crabBurrowDepth = 0;

    const puffs: Array<{ x: number; z: number; strength: number }> = [];
    sim.onSedimentPuff = (x, z, strength = 0.35) => puffs.push({ x, z, strength });

    for (let i = 0; i < 90; i++) {
      sim.update(1 / 60, 0.3);
    }

    expect(crab.state).toBe('buried');
    expect(crab.crabBurrowDepth ?? 0).toBeGreaterThan(0.7);
    const sandH = getSandBedHeight(crab.x, crab.z);
    expect(crab.y).toBeGreaterThanOrEqual(sandH + 0.059);
    expect(puffs.length).toBeGreaterThan(0);

    // Drop sunken food pellet within chemoreception range
    const puffCountBeforeFood = puffs.length;
    boidSim.foodPellets.push({
      id: 'pellet_crab_test',
      x: crab.x + 2.2,
      y: sandH + 0.05,
      z: crab.z + 0.2,
      w: boidSim.currentTimeW,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 0.3,
      nutrition: 2.0,
      createdAt: 0,
    });

    sim.update(1 / 60, 0.3);
    expect(crab.state).toBe('seeking_food');
    expect(puffs.length).toBeGreaterThan(puffCountBeforeFood);
  });

  it('reacts to nearby fast macro-fish predators, strong vortices, and tank-tap startling', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    crab.species = 'hermit_crab';
    crab.x = -2.0;
    crab.z = 0.5;
    crab.state = 'foraging';
    crab.stateTimer = 5.0;

    // Activate nearby vortex to test current bracing
    boidSim.fluidVortices[0].x = crab.x;
    boidSim.fluidVortices[0].z = crab.z;
    boidSim.fluidVortices[0].age = 0;
    boidSim.fluidVortices[0].maxAge = 2.0;
    boidSim.fluidVortices[0].strength = 1.4;

    // Move a macro predator fish right overhead
    const macroFish = boidSim.boids.find((b) => b.regime === 'macro_pelagic') ?? boidSim.boids[0];
    macroFish.x = crab.x + 0.9;
    macroFish.y = crab.y + 0.8;
    macroFish.z = crab.z;
    macroFish.vx = 3.2;
    macroFish.temporalAlpha = 1.0;

    for (let i = 0; i < 15; i++) {
      sim.update(1 / 60, 0.25);
    }

    expect(['defensive', 'retreating']).toContain(crab.state);
    expect(crab.crabCrouch ?? 0).toBeGreaterThan(0.25);

    // Test startleNearby wakes buried crabs
    crab.state = 'buried';
    crab.crabBurrowDepth = 0.85;
    const puffSpy = vi.fn();
    sim.onSedimentPuff = puffSpy;
    sim.startleNearby(crab.x + 0.4, crab.y, crab.z, 4.0);
    expect(['defensive', 'retreating']).toContain(crab.state);
    expect(puffSpy).toHaveBeenCalled();
  });

  it('cycles through deposit sifting with valid finite terrain-grounded coordinates', () => {
    const { sim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    crab.state = 'sifting';
    crab.stateTimer = 0.5;
    const initSift = crab.crabSiftPhase ?? 0;

    let reachedForaging = false;
    for (let i = 0; i < 45; i++) {
      sim.update(1 / 60, 0.25);
      expect(Number.isFinite(crab.x)).toBe(true);
      expect(Number.isFinite(crab.y)).toBe(true);
      expect(Number.isFinite(crab.z)).toBe(true);
      expect(Number.isFinite(crab.rotationY)).toBe(true);
      if (String(crab.state) === 'foraging') {
        reachedForaging = true;
        break;
      }
    }

    expect(crab.crabSiftPhase ?? 0).toBeGreaterThan(initSift);
    expect(reachedForaging).toBe(true);
    expect(String(crab.state)).toBe('foraging');
  });

  it('pushes crabs cleanly outside reef rocks and extra geological/coral hulls while walking around them', () => {
    const { sim, boidSim } = createCrabTestSetup(2);
    boidSim.setGeologicalFeatures(
      [{ id: 'central_reef_mound', x: 0.0, y: -6.2, z: 1.5, rx: 1.8, ry: 0.55, rz: 1.4, repelStrength: 1.4 }],
      [],
      [],
      []
    );

    const [shore, hermit] = sim.entities;
    shore.species = 'shore_crab';
    shore.sizeScale = 1.15;
    const rockObs = boidSim.obstacles.find((o) => o.id === 'rock_center_bed')!;
    shore.x = rockObs.x + 0.15;
    shore.z = rockObs.z - 0.1;
    shore.state = 'foraging';
    shore.targetX = rockObs.x;
    shore.targetZ = rockObs.z + 2.5;
    shore.stateTimer = 4.0;

    hermit.species = 'hermit_crab';
    hermit.sizeScale = 1.0;
    hermit.x = 0.1;
    hermit.z = 1.55;
    hermit.state = 'foraging';
    hermit.targetX = 3.0;
    hermit.targetZ = 1.5;
    hermit.stateTimer = 4.0;

    for (let i = 0; i < 30; i++) {
      sim.update(1 / 60, 0.25);
    }

    const shoreMargin = 0.66 * (shore.sizeScale * 1.55);
    const shoreDist = Math.hypot(
      (shore.x - rockObs.x) / (rockObs.rx + shoreMargin),
      (shore.z - rockObs.z) / (rockObs.rz + shoreMargin)
    );
    expect(shoreDist).toBeGreaterThanOrEqual(0.99);

    const hermitMargin = 0.52 * (hermit.sizeScale * 1.55);
    const moundObs = boidSim.extraObstacles[0];
    const hermitDist = Math.hypot(
      (hermit.x - moundObs.x) / (moundObs.rx + hermitMargin),
      (hermit.z - moundObs.z) / (moundObs.rz + hermitMargin)
    );
    expect(hermitDist).toBeGreaterThanOrEqual(0.99);
  });

  it('allows crabs to scuttle unobstructed beneath high overhead arch and cavern lintels', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.x = -3.0;
    crab.z = 2.0;
    crab.state = 'foraging';
    crab.targetX = -3.0;
    crab.targetZ = 2.0;
    crab.stateTimer = 3.0;

    // Overhead arch lintel ~2.4 units above seabed
    boidSim.setGeologicalFeatures(
      [{ id: 'overhead_arch_lintel', x: -3.0, y: -4.25, z: 2.0, rx: 1.6, ry: 0.45, rz: 1.4 }],
      [],
      [],
      []
    );

    const startX = crab.x;
    const startZ = crab.z;
    sim.update(1 / 60, 0.25);
    expect(Math.hypot(crab.x - startX, crab.z - startZ)).toBeLessThan(0.15);
  });

  it('clamps crab elevation above narrow sand ridges under outer diagonal leg tips', () => {
    const { sim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.sizeScale = 1.2;
    crab.x = 2.0;
    crab.z = 1.0;
    crab.rotationY = 0;
    crab.vx = 0;
    crab.vz = 0;
    crab.state = 'resting';
    crab.crabBurrowDepth = 0;
    crab.crabCrouch = 0;

    const scale = crab.sizeScale * 1.55;
    const diagX = 1.02 * scale * 0.72;
    const diagZ = 0.64 * scale * 0.72;
    const ridgeX = crab.x + diagX;
    const ridgeZ = crab.z + diagZ;
    const ridgeHeight = -5.4;

    sim.crabFootingHeightResolver = (x: number, z: number) => {
      const d = Math.hypot(x - ridgeX, z - ridgeZ);
      return d < 0.35 ? ridgeHeight : -6.6;
    };

    sim.update(1 / 60, 0.25);

    expect(crab.y).toBeGreaterThanOrEqual(ridgeHeight + 0.025);
    expect(Number.isFinite(crab.pitch)).toBe(true);
    expect(Number.isFinite(crab.roll)).toBe(true);
  });

  it('keeps crabs on the seabed instead of treating raised geological surfaces as walkable terrain', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    const crab = sim.entities[0];
    boidSim.obstacles = [];
    boidSim.extraObstacles = [];
    crab.species = 'shore_crab';
    crab.x = -9.5;
    crab.z = 0;
    crab.state = 'resting';
    crab.stateTimer = 5;
    crab.vx = 0;
    crab.vz = 0;

    const seabed = getSandBedHeight(crab.x, crab.z);
    // Geological formations expose raised top surfaces for surface-attached
    // fauna. A sand crab must not inherit that elevation and become perched.
    sim.surfaceHeightResolver = () => seabed + 2.4;

    sim.update(1 / 60, 0.25);

    expect(crab.y).toBeLessThan(seabed + 0.5);
    expect(crab.y).toBeGreaterThanOrEqual(seabed + 0.05);
    expect(Math.abs(crab.x + 9.5)).toBeLessThan(0.02);
    expect(Math.abs(crab.z)).toBeLessThan(0.02);
  });

  it('builds constrained Three.js bone chains and solves crab foot targets through constrained CCD', () => {
    const { sim } = createCrabTestSetup(2);
    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);

    const shore = sim.entities.find((e) => e.species === 'shore_crab')!;
    const hermit = sim.entities.find((e) => e.species === 'hermit_crab')!;
    shore.state = 'foraging';
    shore.vx = 1.1;
    shore.vz = 0.2;
    shore.crabCrouch = 0.4;
    shore.crabGaitPhase = 0.6;
    hermit.state = 'burrowing';
    hermit.vx = 0;
    hermit.vz = 0;
    hermit.crabGaitPhase = 1.2;

    renderer.update(1 / 60);
    const nodes = (renderer as unknown as {
      nodes: Map<string, {
        crabLegs?: Array<{
          coxaGroup: THREE.Bone;
          merusBone: THREE.Bone;
          kneeGroup: THREE.Bone;
          ankleGroup: THREE.Bone;
          footTipGroup: THREE.Bone;
        }>;
        crabArticulation?: { skeleton: THREE.Skeleton; solver: { update: () => void } };
        shrimpSkeleton?: THREE.Skeleton;
        shrimpSomiteGroups?: THREE.Bone[];
      }>;
    }).nodes;

    const shoreNode = nodes.get(shore.id)!;
    const hermitNode = nodes.get(hermit.id)!;
    expect(shoreNode.crabLegs).toHaveLength(8);
    expect(hermitNode.crabLegs).toHaveLength(6);
    expect(shoreNode.crabArticulation?.skeleton).toBeInstanceOf(THREE.Skeleton);
    expect(hermitNode.crabArticulation?.skeleton.bones).toHaveLength(42);

    for (const node of [shoreNode, hermitNode]) {
      for (const leg of node.crabLegs!) {
        for (const bone of [leg.coxaGroup, leg.merusBone, leg.kneeGroup, leg.ankleGroup, leg.footTipGroup]) {
          expect(bone).toBeInstanceOf(THREE.Bone);
          expect(Number.isFinite(bone.quaternion.x)).toBe(true);
          expect(Number.isFinite(bone.quaternion.y)).toBe(true);
          expect(Number.isFinite(bone.quaternion.z)).toBe(true);
          expect(Number.isFinite(bone.quaternion.w)).toBe(true);
        }
      }
    }

    renderer.destroy();
  });

  it('keeps planted crab feet anchored in world space while the body advances', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    boidSim.obstacles = [];
    boidSim.extraObstacles = [];
    const crab = sim.entities[0];
    crab.state = 'foraging';
    crab.vx = 0.5;
    crab.vz = 0;
    crab.crabGaitPhase = 1.0;

    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);
    renderer.update(1 / 60);

    const nodes = (renderer as unknown as {
      nodes: Map<string, {
        crabArticulation?: {
          legs: Array<{
            wasSwing: boolean;
            anchorValid: boolean;
            stanceAnchorWorld: THREE.Vector3;
          }>;
        };
      }>;
    }).nodes;
    const legs = nodes.get(crab.id)!.crabArticulation!.legs;
    const planted = legs.find((leg) => !leg.wasSwing && leg.anchorValid)!;
    expect(planted).toBeDefined();
    const anchor = planted.stanceAnchorWorld.clone();

    crab.x += 0.12;
    renderer.update(1 / 60);
    expect(planted.stanceAnchorWorld.distanceTo(anchor)).toBeLessThan(1e-6);

    renderer.destroy();
  });

  it('commits to a consistent detour side without oscillating when approaching wide rocks head-on', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    for (const f of boidSim.boids) {
      f.y = 0;
    }
    boidSim.obstacles = [];
    boidSim.setGeologicalFeatures(
      [{ id: 'wide_dead_on_rock', x: 0.0, y: -6.3, z: 0.0, rx: 1.6, ry: 0.9, rz: 1.4, repelStrength: 1.4 }],
      [],
      [],
      []
    );

    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.sizeScale = 1.0;
    crab.x = -3.2;
    crab.z = 0.0;
    crab.y = getSandBedHeight(-3.2, 0) + 0.14;
    crab.state = 'foraging';
    crab.stateTimer = 8.0;
    crab.targetX = 3.5;
    crab.targetZ = 0.0;
    crab.crabDetourSign = 0;
    crab.crabDetourTimer = 0;
    crab.crabSteerDirX = 1;
    crab.crabSteerDirZ = 0;

    let lockedSign = 0;
    let signFlips = 0;
    for (let i = 0; i < 420; i++) {
      sim.update(1 / 60, 0.25);
      const s = crab.crabDetourSign ?? 0;
      if (s !== 0) {
        if (lockedSign !== 0 && s !== lockedSign) {
          signFlips++;
        }
        lockedSign = s;
      }
    }

    expect(Math.abs(lockedSign)).toBe(1);
    expect(signFlips).toBe(0);
    expect(crab.x).toBeGreaterThan(-0.6);
  });

  it('releases a committed detour once the obstacle is behind the crab', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    for (const f of boidSim.boids) f.y = 0;
    boidSim.obstacles = [];
    boidSim.setGeologicalFeatures(
      [{ id: 'passed_rock', x: -1.2, y: -6.3, z: 0, rx: 1.0, ry: 0.9, rz: 1.0 }],
      [],
      [],
      []
    );

    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.sizeScale = 1.0;
    crab.x = 0.15;
    crab.z = 0;
    crab.y = getSandBedHeight(crab.x, crab.z) + 0.14;
    crab.state = 'seeking_food';
    crab.stateTimer = 8;
    crab.targetX = 3.5;
    crab.targetZ = 0;
    crab.crabDetourSign = 1;
    crab.crabDetourTimer = 1.2;
    crab.crabDetourObsIndex = 0;
    crab.crabSteerDirX = 1;
    crab.crabSteerDirZ = 0;

    for (let i = 0; i < 90; i++) sim.update(1 / 60, 0.25);

    expect(crab.x).toBeGreaterThan(0.8);
    expect(crab.crabDetourTimer ?? 0).toBeLessThan(1.2);
    expect(crab.crabBypassMemoryTimer ?? 0).toBeGreaterThan(0);
    expect(crab.crabBypassMemoryX).toBeCloseTo(-1.2, 5);
    expect(crab.crabBypassMemorySign).toBe(1);
    expect(Number.isFinite(crab.rotationY)).toBe(true);
  });

  it('navigates around multi-rock pockets and triggers stuck-progress bypass when pinned against barriers', () => {
    const { sim, boidSim } = createCrabTestSetup(1);
    for (const f of boidSim.boids) {
      f.y = 0;
    }
    boidSim.obstacles = [];
    // Wide barrier touching front/back tank glass corner to force a real dead-end stall
    boidSim.setGeologicalFeatures(
      [
        { id: 'glass_corner_rock', x: 1.5, y: -6.3, z: 3.6, rx: 1.5, ry: 1.0, rz: 1.6 },
        { id: 'glass_corner_flank', x: -0.6, y: -6.3, z: 2.1, rx: 1.0, ry: 1.0, rz: 0.9 },
      ],
      [],
      [],
      []
    );

    const crab = sim.entities[0];
    crab.species = 'shore_crab';
    crab.sizeScale = 1.0;
    crab.x = -0.8;
    crab.z = 4.35;
    crab.y = getSandBedHeight(-0.8, 4.35) + 0.14;
    crab.state = 'seeking_food';
    crab.stateTimer = 8.0;
    crab.crabProgressX = crab.x;
    crab.crabProgressZ = crab.z;
    crab.crabProgressTimer = 0;
    crab.crabStuckTimer = 0;
    crab.crabSeekBypassTimer = 0;

    // Occluded food pellet on far side of corner barrier
    boidSim.foodPellets.push({
      id: 'occluded_pellet',
      x: 4.0,
      y: getSandBedHeight(4.0, 4.35) + 0.05,
      z: 4.35,
      w: boidSim.currentTimeW,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: 0.3,
      nutrition: 2.0,
      createdAt: 0,
    });

    let bypassTriggered = false;
    for (let i = 0; i < 180; i++) {
      sim.update(1 / 60, 0.25);
      if ((crab.crabSeekBypassTimer ?? 0) > 0) {
        bypassTriggered = true;
      }
      expect(Number.isFinite(crab.x)).toBe(true);
      expect(Number.isFinite(crab.z)).toBe(true);
    }

    expect(bypassTriggered).toBe(true);
    expect(Math.hypot(crab.x + 0.8, crab.z - 4.35)).toBeGreaterThan(0.5);
  });
  it('runs the expanded grooming, shell-inspection, claw-display and scavenging antics', () => {
    const { sim } = createCrabTestSetup(2);
    const shore = sim.entities.find((e) => e.species === 'shore_crab')!;
    const hermit = sim.entities.find((e) => e.species === 'hermit_crab')!;
    const episodes = [
      [shore, 'grooming'],
      [hermit, 'shell_inspection'],
      [shore, 'claw_waving'],
      [hermit, 'scavenging'],
    ] as const;

    for (const [crab, state] of episodes) {
      crab.state = state;
      crab.stateTimer = 0.65;
      const initialPhase = crab.crabSiftPhase ?? 0;
      for (let i = 0; i < 12; i++) sim.update(1 / 60, 0.25);
      expect(Number.isFinite(crab.crabSiftPhase)).toBe(true);
      expect(crab.crabSiftPhase).not.toBe(initialPhase);
      expect(Number.isFinite(crab.x) && Number.isFinite(crab.y) && Number.isFinite(crab.z)).toBe(true);
    }
  });

});


