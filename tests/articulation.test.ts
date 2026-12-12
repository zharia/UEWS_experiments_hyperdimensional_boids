import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { validateSkeletalAnatomy } from '../src/articulation/Anatomy';
import { CRAB_HINGE_LIMITS, CRAB_REST_ANGLES, CRAB_WALKING_LEG_ANATOMY, computeObstacleAwareSwingClearance, getCrabHingeConstraint, getCrabLegGaitProfile } from '../src/articulation/CrabLegArticulation';
import { applyShrimpPereiopodPose, SHRIMP_PEREIOPOD_ANATOMY } from '../src/articulation/ShrimpArticulation';
import { createIKSolver } from '../src/articulation/IKSolverFactory';
import { isCrabWalkableSurfaceHit, TerrainContactIndex } from '../src/articulation/TerrainContact';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

describe('Reusable skeletal articulation architecture', () => {
  it('preserves the upstream solver iteration default when optional configuration is omitted', () => {
    const skeleton = new THREE.Skeleton([new THREE.Bone()]);
    const solver = createIKSolver(skeleton, 'fabrik');
    expect((solver as unknown as { iterations: number }).iterations).toBe(1);
    solver.removeAllChains();
  });

  it('validates shrimp pereiopod anatomy and bounds procedural gait poses', () => {
    expect(validateSkeletalAnatomy(SHRIMP_PEREIOPOD_ANATOMY)).toEqual([]);
    const joints = [new THREE.Bone(), new THREE.Bone(), new THREE.Bone()];
    applyShrimpPereiopodPose(joints, { coxa: 2, merus: -1, dactylus: -2 });
    expect(joints[0].rotation.x).toBeCloseTo(0.62);
    expect(joints[1].rotation.x).toBeCloseTo(-0.05);
    expect(joints[2].rotation.x).toBeCloseTo(-0.68);

    applyShrimpPereiopodPose(joints, { coxa: Number.NaN, merus: Number.POSITIVE_INFINITY, dactylus: 0 });
    expect(joints.map((joint) => joint.rotation.x)).toEqual([0, 0, 0]);
    expect(() => applyShrimpPereiopodPose(joints.slice(0, 2), { coxa: 0, merus: 0, dactylus: 0 })).toThrow(RangeError);
  });


  it('assigns deterministic, staggered gait profiles to individual crab legs', () => {
    const profiles = [-1, 1].flatMap((side) =>
      [0, 1, 2, 3].map((pairIndex) =>
        getCrabLegGaitProfile('crab-test', side as -1 | 1, pairIndex, false, 0.36)
      )
    );
    const phase = (side: -1 | 1, pair: number) => getCrabLegGaitProfile('crab-test', side, pair, false, 0.36).phaseOffset;
    const phaseDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
    // Carcinus-like alternating tetrapod groups: L2/L4/R3/R5 and
    // L3/L5/R2/R4. Verify every leg, not merely one diagonal pair.
    const groupA = [phase(-1, 0), phase(-1, 2), phase(1, 1), phase(1, 3)];
    const groupB = [phase(-1, 1), phase(-1, 3), phase(1, 0), phase(1, 2)];
    for (const a of groupA) for (const b of groupA) expect(phaseDistance(a, b)).toBeLessThan(0.22);
    for (const a of groupB) for (const b of groupB) expect(phaseDistance(a, b)).toBeLessThan(0.22);
    for (const a of groupA) for (const b of groupB) expect(phaseDistance(a, b)).toBeGreaterThan(0.28);
    for (const side of [-1, 1] as const) {
      expect(phaseDistance(phase(side, 0), phase(side, 2))).toBeGreaterThan(0.04);
      expect(phaseDistance(phase(side, 1), phase(side, 3))).toBeGreaterThan(0.04);
    }
    const repeated = getCrabLegGaitProfile('crab-test', -1, 0, false, 0.36);
    expect(repeated).toEqual(profiles[0]);
    expect(new Set(profiles.map((profile) => profile.phaseOffset)).size).toBe(8);
    expect(new Set(profiles.map((profile) => profile.strideScale)).size).toBeGreaterThan(1);
    for (const profile of profiles) {
      expect(profile.phaseOffset).toBeGreaterThanOrEqual(0);
      expect(profile.phaseOffset).toBeLessThan(1);
      expect(profile.strideScale).toBeGreaterThanOrEqual(0.94);
      expect(profile.strideScale).toBeLessThanOrEqual(1.06);
      expect(profile.swingScale).toBeGreaterThanOrEqual(0.84);
      expect(profile.swingScale).toBeLessThanOrEqual(1.16);
      expect(profile.swingFraction).toBeGreaterThanOrEqual(0.40);
      expect(profile.swingFraction).toBeLessThanOrEqual(0.44);
    }
  });

  it('validates the project-owned crab anatomy independently of render geometry', () => {
    expect(validateSkeletalAnatomy(CRAB_WALKING_LEG_ANATOMY)).toEqual([]);
    const right = getCrabHingeConstraint('carpus', 1);
    const left = getCrabHingeConstraint('carpus', -1);
    expect(right.axis).toEqual([-1, 0, 0]);
    expect(left.axis).toEqual(right.axis);
    expect(left.min).toBeCloseTo(right.min as number);
    expect(left.max).toBeCloseTo(right.max as number);
    expect(CRAB_HINGE_LIMITS.merus[1]).toBeGreaterThanOrEqual(Math.abs(CRAB_HINGE_LIMITS.merus[0]));
    expect(CRAB_HINGE_LIMITS.carpus[1]).toBeGreaterThan(Math.abs(CRAB_HINGE_LIMITS.carpus[0]));
    expect(CRAB_HINGE_LIMITS.dactylus[1]).toBeGreaterThan(Math.abs(CRAB_HINGE_LIMITS.dactylus[0]));
    expect(CRAB_REST_ANGLES.merus).toBeGreaterThan(CRAB_REST_ANGLES.carpus);
    expect(CRAB_REST_ANGLES.carpus).toBeGreaterThan(CRAB_REST_ANGLES.dactylus);
    // The proximal coxa/thigh rise from the carapace to an elevated knee;
    // the next segment reverses and descends towards the foot.
    expect(Math.cos(CRAB_REST_ANGLES.coxa)).toBeLessThan(0);
    expect(Math.cos(CRAB_REST_ANGLES.merus)).toBeLessThan(0);
    expect(Math.cos(CRAB_REST_ANGLES.carpus)).toBeGreaterThan(0);
    expect(Math.sin(CRAB_REST_ANGLES.merus)).toBeGreaterThan(0.96);
    // The proximal span must gain more horizontal reach than vertical rise:
    // a raised knee, but not a steeply ascending thigh.
    const proximalRise =
      0.14 * -Math.cos(CRAB_REST_ANGLES.coxa) +
      0.32 * -Math.cos(CRAB_REST_ANGLES.merus);
    const proximalReach =
      0.14 * Math.sin(CRAB_REST_ANGLES.coxa) +
      0.32 * Math.sin(CRAB_REST_ANGLES.merus);
    expect(proximalRise).toBeGreaterThan(0);
    expect(proximalRise).toBeLessThan(proximalReach * 0.25);
    expect(proximalReach).toBeGreaterThan(0.42);
    // Anatomy axes are expressed in each joint's authored frame; the solver
    // adapter separately converts them to IK-threejs' canonical bind frame.
    // Assert valid axes here, and assert the alternating solver-frame axes in
    // the dedicated crab locomotion specification.
    expect(CRAB_WALKING_LEG_ANATOMY.joints.filter((joint) => joint.kind === 'hinge').every((joint) =>
      joint.axis?.length === 3 && Math.abs(Math.hypot(...joint.axis) - 1) < 1e-6
    )).toBe(true);

    const invalid = {
      ...CRAB_WALKING_LEG_ANATOMY,
      joints: [
        { id: 'root', parentId: null, segmentLength: 0, kind: 'fixed' as const },
        { id: 'a', parentId: 'b', segmentLength: 1, kind: 'hinge' as const, axis: [0, 0, 1] as const },
        { id: 'b', parentId: 'a', segmentLength: 1, kind: 'hinge' as const, axis: [0, 0, 1] as const },
      ],
    };
    expect(validateSkeletalAnatomy(invalid).some((error) => error.includes('cycle'))).toBe(true);
  });

  it.each(['fabrik', 'ccd'] as const)('exposes the %s solver through the project adapter', (algorithm) => {
    const root = new THREE.Bone();
    const middle = new THREE.Bone();
    middle.position.y = 0.75;
    const effector = new THREE.Bone();
    effector.position.y = 0.75;
    root.add(middle);
    middle.add(effector);

    const scene = new THREE.Scene();
    scene.add(root);
    const target = new THREE.Object3D();
    target.position.set(0.65, 0.75, 0.2);
    scene.add(target);
    root.updateWorldMatrix(true, true);

    const skeleton = new THREE.Skeleton([root, middle, effector]);
    const solver = createIKSolver(skeleton, algorithm, {
      iterations: 2,
      thresholdTargetSq: 0.0001,
      constraintsEnabler: true,
    });
    solver.createChain([2, 1, 0], null, target, `test-${algorithm}`);
    root.updateWorldMatrix(true, true);
    solver.update();
    root.updateWorldMatrix(true, true);

    const solved = new THREE.Vector3();
    effector.getWorldPosition(solved);
    expect(Number.isFinite(solved.x) && Number.isFinite(solved.y) && Number.isFinite(solved.z)).toBe(true);
    solver.removeAllChains();
  });

  it('uses BVH-accelerated raycasts only against explicitly registered walkable surfaces', () => {
    const scene = new THREE.Scene();
    const geometry = new THREE.PlaneGeometry(8, 8);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial();
    const floor = new THREE.Mesh(geometry, material);
    floor.position.y = -2.5;
    scene.add(floor);
    floor.updateMatrixWorld(true);

    const index = new TerrainContactIndex();
    index.register(floor);
    const hit = index.raycastDown(0.25, 0, -0.4, 5);
    expect(hit).not.toBeNull();
    expect(hit!.point.y).toBeCloseTo(-2.5, 4);
    expect(hit!.normal.y).toBeGreaterThan(0.99);
    expect(hit!.object).toBe(floor);

    // The production sand mesh deforms as the 4D landscape evolves. A BVH
    // refit must track vertex movement without rebuilding the hierarchy.
    geometry.translate(0, 1.25, 0);
    geometry.attributes.position.needsUpdate = true;
    floor.updateMatrixWorld(true);
    index.refit(floor);
    const movedHit = index.raycastDown(0.25, 0, -0.4, 5);
    expect(movedHit).not.toBeNull();
    expect(movedHit!.point.y).toBeCloseTo(-1.25, 4);

    index.unregister(floor);
    expect(index.raycastDown(0.25, 0, -0.4, 5)).toBeNull();
    index.dispose();
    geometry.dispose();
    material.dispose();
  });

  it('selects the highest explicitly registered support while ignoring decorative geometry', () => {
    const scene = new THREE.Scene();
    const makeFloor = (size: number, y: number, x = 0, z = 0) => {
      const geometry = new THREE.PlaneGeometry(size, size);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.position.set(x, y, z);
      scene.add(mesh);
      return mesh;
    };
    const sand = makeFloor(8, -1);
    const walkableRock = makeFloor(1.4, -0.58);
    const decorativeLedge = makeFloor(1.2, -0.2, 2.2, 2.2);
    const index = new TerrainContactIndex();
    index.register(sand);
    index.register(walkableRock);

    const rockHit = index.raycastDown(0.1, 1, 0.1, 3);
    expect(rockHit).not.toBeNull();
    expect(rockHit!.object).toBe(walkableRock);
    expect(rockHit!.point.y).toBeCloseTo(-0.58, 4);
    const originalSupport = rockHit!.object;

    // A reach correction that samples the adjacent sand plane must be
    // recognised as a different support, not accepted as the same foothold.
    const adjacentSurfaceHit = index.raycastDown(2.0, 1, 0.1, 3);
    expect(adjacentSurfaceHit).not.toBeNull();
    expect(adjacentSurfaceHit!.object).toBe(sand);
    expect(adjacentSurfaceHit!.object).not.toBe(originalSupport);

    // Returning to the rock retains the exact mesh identity required by the
    // articulation layer's support-preserving reach correction.
    const sameSupportHit = index.raycastDown(0.2, 1, 0.2, 3);
    expect(sameSupportHit).not.toBeNull();
    expect(sameSupportHit!.object).toBe(originalSupport);

    // The higher decorative ledge is deliberately absent from the registry.
    const decorativeHit = index.raycastDown(2.2, 1, 2.2, 3);
    expect(decorativeHit).not.toBeNull();
    expect(decorativeHit!.object).toBe(sand);
    expect(decorativeHit!.point.y).toBeCloseTo(-1, 4);

    index.dispose();
    for (const mesh of [sand, walkableRock, decorativeLedge]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });

  it('raises only the swing arc needed to clear sampled rock height', () => {
    const flat = computeObstacleAwareSwingClearance(0, 0, [
      { progress: 0.25, surfaceY: 0 },
      { progress: 0.5, surfaceY: 0 },
      { progress: 0.75, surfaceY: 0 },
    ], 0.18);
    expect(flat).toBeCloseTo(0.18, 6);

    const overRock = computeObstacleAwareSwingClearance(0, 0, [
      { progress: 0.5, surfaceY: 0.35 },
    ], 0.18);
    expect(overRock).toBeCloseTo(0.42, 6);
    expect(Math.pow(Math.sin(Math.PI * 0.5), 0.85) * overRock).toBeGreaterThanOrEqual(0.42);

    // The swing's eased path parameter locates the foot on the terrain;
    // gait phase independently determines the vertical sine-arc height.
    const phase = 0.25;
    const pathProgress = 0.5;
    const arc = Math.pow(Math.sin(phase * Math.PI), 0.85);
    const easedPath = computeObstacleAwareSwingClearance(0, 1, [
      { progress: phase, pathProgress, surfaceY: 0.6 },
    ], 0.1);
    expect(easedPath).toBeCloseTo((0.6 + 0.07 - 0.5) / arc, 6);
  });

  it('rejects steep surfaces as foot support', () => {
    const geometry = new THREE.PlaneGeometry(4, 4);
    geometry.rotateX(-Math.PI / 4);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.updateMatrixWorld(true);
    const index = new TerrainContactIndex();
    index.register(mesh);

    expect(index.raycastDown(0, 1, 0, 4, 0.8)).toBeNull();

    index.dispose();
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });

  it('represents the shrimp abdominal chain with native Three.js bones', () => {
    const boidSim = new BoidSimulation4D(17);
    const floraStub = { width: 512, height: 256, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
    const sim = new MicroFaunaSimulation(boidSim, floraStub);
    sim.setPopulationCounts({ crabs: 0, snails: 0, shrimp: 1, medusae: 0 });

    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);
    renderer.update(1 / 60);
    const nodes = (renderer as unknown as {
      nodes: Map<string, { shrimpSkeleton?: THREE.Skeleton; shrimpSomiteGroups?: THREE.Bone[]; shrimpPereiopods?: THREE.Bone[]; shrimpPereiopodJoints?: THREE.Bone[][]; shrimpPleopods?: THREE.Bone[]; shrimpUropods?: THREE.Bone[] }>;
    }).nodes;
    const shrimp = sim.entities[0];
    const rig = nodes.get(shrimp.id)!;

    expect(rig.shrimpSkeleton).toBeInstanceOf(THREE.Skeleton);
    expect(rig.shrimpSkeleton!.bones).toHaveLength(50);
    expect(rig.shrimpPereiopods).toHaveLength(10);
    expect(rig.shrimpPereiopodJoints).toHaveLength(10);
    expect(rig.shrimpPereiopodJoints!.every((chain) => chain.length === 3)).toBe(true);
    expect(rig.shrimpPereiopodJoints!.every((chain) => chain[1].parent === chain[0] && chain[2].parent === chain[1])).toBe(true);
    expect(rig.shrimpPleopods).toHaveLength(10);
    expect(rig.shrimpUropods).toHaveLength(4);
    expect(rig.shrimpPereiopods!.every((bone) => bone instanceof THREE.Bone)).toBe(true);
    expect(rig.shrimpPleopods!.every((bone) => bone instanceof THREE.Bone)).toBe(true);
    expect(rig.shrimpUropods!.every((bone) => bone instanceof THREE.Bone)).toBe(true);
    expect(rig.shrimpPleopods![0].parent).toBe(rig.shrimpSomiteGroups![0]);
    expect(rig.shrimpUropods![0].parent).toBe(rig.shrimpSomiteGroups![5]);
    expect(new Set(rig.shrimpSkeleton!.bones).size).toBe(50);
    expect(rig.shrimpSomiteGroups!.every((bone) => bone instanceof THREE.Bone)).toBe(true);

    renderer.destroy();
  });

  it('requires explicit support registration and resolved-height agreement for crab footholds', () => {
    const geometry = new THREE.PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const hit = {
      point: new THREE.Vector3(0, 0, 0),
      normal: new THREE.Vector3(0, 1, 0),
      object: mesh,
      distance: 1,
    };
    expect(isCrabWalkableSurfaceHit(hit, 0)).toBe(false);
    mesh.userData.crabWalkableSurface = true;
    expect(isCrabWalkableSurfaceHit(hit, 0)).toBe(true);
    expect(isCrabWalkableSurfaceHit(hit, 0.061)).toBe(false);
    expect(isCrabWalkableSurfaceHit(hit, 0.05, 0.06)).toBe(true);
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });

  it('reuses terrain hit storage and honours ray distance and surface-normal bounds', () => {
    const geometry = new THREE.PlaneGeometry(8, 8);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial();
    const floor = new THREE.Mesh(geometry, material);
    floor.position.y = -2.5;
    floor.updateMatrixWorld(true);

    const index = new TerrainContactIndex();
    index.register(floor);

    const first = index.raycastDown(0.25, 0, -0.4, 5);
    expect(first).not.toBeNull();
    const hitRecord = first!;
    const hitPoint = first!.point;
    const hitNormal = first!.normal;

    const second = index.raycastDown(0.75, 0, 0.4, 5);
    expect(second).toBe(hitRecord);
    expect(second!.point).toBe(hitPoint);
    expect(second!.normal).toBe(hitNormal);
    expect(second!.point.x).toBeCloseTo(0.75, 4);
    expect(second!.point.z).toBeCloseTo(0.4, 4);

    expect(index.raycastDown(0.25, 0, -0.4, 1)).toBeNull();
    expect(index.raycastDown(0.25, 0, -0.4, 5, 1.01)).toBeNull();

    index.dispose();
    geometry.dispose();
    material.dispose();
  });
  it('accepts walkable inclines and rejects surfaces beyond the support-normal limit', () => {
    const makeIncline = (angle: number) => {
      const geometry = new THREE.PlaneGeometry(4, 4);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.rotation.z = angle;
      mesh.userData.crabWalkableSurface = true;
      mesh.updateMatrixWorld(true);
      return mesh;
    };

    const walkable = makeIncline(Math.PI / 6);
    const index = new TerrainContactIndex();
    index.register(walkable);
    const hit = index.raycastDown(0, 2, 0, 4);
    expect(hit).not.toBeNull();
    expect(hit!.normal.y).toBeGreaterThan(0.55);
    expect(hit!.object).toBe(walkable);
    index.dispose();
    walkable.geometry.dispose();
    (walkable.material as THREE.Material).dispose();

    const tooSteep = makeIncline(Math.PI / 3);
    const steepIndex = new TerrainContactIndex();
    steepIndex.register(tooSteep);
    expect(steepIndex.raycastDown(0, 2, 0, 4)).toBeNull();
    steepIndex.dispose();
    tooSteep.geometry.dispose();
    (tooSteep.material as THREE.Material).dispose();
  });

  it('finds a bounded reachable foothold only on the exact registered support mesh', () => {
    const makeFloor = (width: number, depth: number, x = 0) => {
      const geometry = new THREE.PlaneGeometry(width, depth);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.position.x = x;
      mesh.userData.crabWalkableSurface = true;
      mesh.updateMatrixWorld(true);
      return mesh;
    };

    const support = makeFloor(4, 4);
    const index = new TerrainContactIndex();
    index.register(support);
    const reachable = index.findReachablePointOnSupport(
      0, 0, support, new THREE.Vector3(0.95, 0, 0), 0.9
    );
    expect(reachable).not.toBeNull();
    expect(reachable!.object).toBe(support);
    expect(reachable!.point.x).toBeCloseTo(0.08, 5);
    expect(reachable!.point.distanceTo(new THREE.Vector3(0.95, 0, 0))).toBeLessThanOrEqual(0.9);
    expect(index.findReachablePointOnSupport(
      0, 0, support, new THREE.Vector3(5, 0, 0), 0.9
    )).toBeNull();
    index.dispose();
    support.geometry.dispose();
    (support.material as THREE.Material).dispose();

    // The only geometrically nearby candidates towards the anchor belong to
    // the adjacent mesh. Points remaining on the original narrow support are
    // still outside reach, so the planner must reject rather than switch mesh.
    const narrowSupport = makeFloor(0.3, 0.3);
    const adjacent = makeFloor(0.8, 4, 0.55);
    const adjacentIndex = new TerrainContactIndex();
    adjacentIndex.register(narrowSupport);
    adjacentIndex.register(adjacent);
    expect(adjacentIndex.findReachablePointOnSupport(
      0.14, 0, narrowSupport, new THREE.Vector3(1.2, 0, 0), 0.9
    )).toBeNull();
    adjacentIndex.dispose();
    for (const mesh of [narrowSupport, adjacent]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });

});
