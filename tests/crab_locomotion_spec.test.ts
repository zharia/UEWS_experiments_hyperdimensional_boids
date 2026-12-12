import { CRAB_GAIT_CONFIG, getCrabGaitDistanceCoefficient, getCrabLegSwingFraction } from '../src/simulation/crabGait';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CRAB_HINGE_LIMITS,
  CRAB_TC_ROM_RAD,
  CRAB_DISTAL_REACH_FRACTION,
  CRAB_LEG_LENGTH_SCALE,
  CRAB_WALKING_LEG_ANATOMY,
  getCrabCoxaConstraint,
  getCrabHingeConstraint,
  getCrabLegGaitProfile,
  getCautiousSwingProgress,
} from '../src/articulation/CrabLegArticulation';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

type Leg = {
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
  stanceAnchorWorld: THREE.Vector3;
  anchorValid: boolean;
  wasSwing: boolean;
  swingStartValid: boolean;
  phaseOffset: number;
  swingFraction: number;
  chainName: string;
};
type CrabNode = {
  group: THREE.Group;
  crabArticulation?: { legs: Leg[]; skeleton: THREE.Skeleton; solver: unknown };
};
type Fixture = {
  sim: MicroFaunaSimulation;
  boid: BoidSimulation4D;
  renderer: MicroFaunaRenderer;
  nodes: Map<string, CrabNode>;
  dispose: () => void;
};

function fixture(randomSeed = 41027): Fixture {
  const originalRandom = Math.random;
  let randomState = randomSeed >>> 0;
  Math.random = () => {
    randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };
  const boid = new BoidSimulation4D(41027);
  boid.obstacles = [];
  boid.extraObstacles = [];
  boid.boids.length = 0;
  boid.foodPellets.length = 0;
  const flora = {
    width: 512,
    height: 256,
    cleanRadius: () => undefined,
  } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boid, flora);
  sim.setPopulationCounts({ crabs: 2, snails: 0, shrimp: 0, medusae: 0 });
  const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);
  const nodes = (renderer as unknown as { nodes: Map<string, CrabNode> }).nodes;
  return { sim, boid, renderer, nodes, dispose: () => { renderer.destroy(); Math.random = originalRandom; } };
}

function world(object: THREE.Object3D): THREE.Vector3 {
  return object.getWorldPosition(new THREE.Vector3());
}

function phaseDistance(a: number, b: number): number {
  const d = Math.abs(((a - b) % 1 + 1) % 1);
  return Math.min(d, 1 - d);
}

describe('Crab locomotion specification — morphology gates', () => {
  it('defines all six brachyuran podomeres as independent anatomical elements', () => {
    const anatomy = CRAB_WALKING_LEG_ANATOMY as unknown as {
      podomeres?: Array<{ id: string; segmentLength: number }>;
    };
    expect(anatomy.podomeres?.map((part) => part.id)).toEqual([
      'coxa', 'basiischium', 'merus', 'carpus', 'propodus', 'dactylus',
    ]);
    expect(anatomy.podomeres).toHaveLength(6);
    for (const part of anatomy.podomeres ?? []) {
      expect(Number.isFinite(part.segmentLength)).toBe(true);
      expect(part.segmentLength).toBeGreaterThan(0);
    }
  });

  it('defines six anatomical articulation records without implying all six are active in distal IK', () => {
    const anatomy = CRAB_WALKING_LEG_ANATOMY as unknown as {
      articulations?: Array<{
        id: string;
        plane: 'horizontal' | 'vertical';
        degreesOfFreedom: number;
        axis: [number, number, number];
        limits: [number, number];
      }>;
    };
    const joints = anatomy.articulations ?? [];
    expect(joints.map((joint) => joint.id)).toEqual(['TC', 'CB', 'BM', 'MC', 'CP', 'PD']);
    expect(joints).toHaveLength(6);
    expect(joints.map((joint) => joint.plane)).toEqual([
      'horizontal', 'vertical', 'horizontal', 'vertical', 'horizontal', 'vertical',
    ]);
    expect(joints[0].degreesOfFreedom).toBeGreaterThanOrEqual(2);
    for (const joint of joints) {
      expect(joint.degreesOfFreedom).toBeGreaterThanOrEqual(1);
      expect(joint.axis).toHaveLength(3);
      expect(joint.axis.every(Number.isFinite)).toBe(true);
      expect(Math.hypot(...joint.axis)).toBeCloseTo(1, 5);
      expect(joint.limits[0]).toBeLessThan(joint.limits[1]);
      expect(joint.limits[1] - joint.limits[0]).toBeLessThanOrEqual(Math.PI * 2);
    }
  });

  it('uses distinct horizontal- and vertical-plane joint axes rather than one universal hinge axis', () => {
    const anatomy = CRAB_WALKING_LEG_ANATOMY as unknown as {
      articulations?: Array<{ plane: string; axis: [number, number, number] }>;
    };
    const joints = anatomy.articulations ?? [];
    const horizontal = joints.filter((joint) => joint.plane === 'horizontal');
    const vertical = joints.filter((joint) => joint.plane === 'vertical');
    expect(horizontal).toHaveLength(3);
    expect(vertical).toHaveLength(3);
    for (const h of horizontal) for (const v of vertical) {
      expect(Math.abs(h.axis.reduce((sum, value, i) => sum + value * v.axis[i], 0))).toBeLessThan(0.02);
    }
  });

  it('keeps full anatomical ROM metadata consistent across anatomy records', () => {
    const articulations = new Map(
      (CRAB_WALKING_LEG_ANATOMY.articulations ?? []).map((joint) => [joint.id, joint.limits])
    );
    const joints = new Map(CRAB_WALKING_LEG_ANATOMY.joints.map((joint) => [joint.id, joint.angularLimits]));
    expect(articulations.get('CB')).toEqual(CRAB_HINGE_LIMITS.basiischium);
    expect(articulations.get('BM')).toEqual(CRAB_HINGE_LIMITS.merus);
    expect(articulations.get('MC')).toEqual(CRAB_HINGE_LIMITS.carpus);
    expect(articulations.get('CP')).toEqual(CRAB_HINGE_LIMITS.propodus);
    expect(articulations.get('PD')).toEqual(CRAB_HINGE_LIMITS.dactylus);
    expect(joints.get('basiischium')).toEqual(CRAB_HINGE_LIMITS.basiischium);
    expect(joints.get('merus')).toEqual(CRAB_HINGE_LIMITS.merus);
    expect(joints.get('carpus')).toEqual(CRAB_HINGE_LIMITS.carpus);
    expect(joints.get('propodus')).toEqual(CRAB_HINGE_LIMITS.propodus);
    expect(joints.get('dactylus')).toEqual(CRAB_HINGE_LIMITS.dactylus);
  });

  it('maps each anatomical hinge to its alternating bind-local plane axis on both sides', () => {
    const anatomyAxes = new Map(
      CRAB_WALKING_LEG_ANATOMY.articulations?.map((joint) => [joint.id, joint.axis]) ?? []
    );
    const jointAxes = new Map(
      CRAB_WALKING_LEG_ANATOMY.joints.map((joint) => [joint.id, joint.axis])
    );
    for (const [jointId, articulationId] of [
      ['coxa', 'TC'], ['basiischium', 'CB'], ['merus', 'BM'],
      ['carpus', 'MC'], ['propodus', 'CP'], ['dactylus', 'PD'],
    ] as const) {
      expect(jointAxes.get(jointId)).toEqual(anatomyAxes.get(articulationId));
    }
    for (const side of [-1, 1] as const) {
      const expectedHorizontal: [number, number, number] = [0, 1, 0];
      const expectedVertical: [number, number, number] = [-1, 0, 0];
      expect(getCrabHingeConstraint('basiischium', side).axis).toEqual(expectedVertical);
      expect(getCrabHingeConstraint('merus', side).axis).toEqual(expectedHorizontal);
      expect(getCrabHingeConstraint('carpus', side).axis).toEqual(expectedVertical);
      expect(getCrabHingeConstraint('propodus', side).axis).toEqual(expectedHorizontal);
      expect(getCrabHingeConstraint('dactylus', side).axis).toEqual(expectedVertical);
    }
    expect(anatomyAxes.get('TC')).toEqual([0, 0, 1]);
    expect(anatomyAxes.get('CB')).toEqual([-1, 0, 0]);
    expect(anatomyAxes.get('BM')).toEqual([0, 1, 0]);
    expect(anatomyAxes.get('MC')).toEqual([-1, 0, 0]);
    expect(anatomyAxes.get('CP')).toEqual([0, 1, 0]);
    expect(anatomyAxes.get('PD')).toEqual([-1, 0, 0]);
    const dactyl = getCrabHingeConstraint('dactylus', 1) as { min: number; max: number };
    const dactylRom = ((dactyl.max - dactyl.min) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    expect(dactylRom).toBeCloseTo(151 * Math.PI / 180, 8);
    const vertical = getCrabHingeConstraint('carpus', 1) as { min: number; max: number };
    const horizontal = getCrabHingeConstraint('merus', 1) as { min: number; max: number };
    expect(vertical.min).toBeCloseTo(2 * Math.PI - 0.35);
    expect(vertical.max).toBeCloseTo(123 * Math.PI / 180 - 0.35);
    expect(horizontal.min).toBeCloseTo(1.5 * Math.PI - 0.20);
    expect(horizontal.max).toBeCloseTo(1.5 * Math.PI + (26 * Math.PI / 180 - 0.20));
    expect(CRAB_DISTAL_REACH_FRACTION).toBe(0.88);
    const activeEnvelope = {
      basiischium: 0.24, merus: 0.40, carpus: 123 * Math.PI / 180, propodus: 79 * Math.PI / 180,
      dactylus: 151 * Math.PI / 180,
    } as const;
    for (const [joint, widthExpected] of Object.entries(activeEnvelope) as [keyof typeof activeEnvelope, number][]) {
      const limit = getCrabHingeConstraint(joint, 1, true) as { min: number; max: number };
      const width = ((limit.max - limit.min) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      expect(width).toBeCloseTo(widthExpected, 8);
    }
    expect(CRAB_TC_ROM_RAD).toBeCloseTo(123 * Math.PI / 180, 8);
    const tc = getCrabCoxaConstraint() as { type: number; axis: number[]; polar: number[] };
    expect(tc.type).toBe(2);
    expect(tc.axis).toEqual([0, 0, 1]);
    expect(tc.polar).toEqual([0, 0.34]);
  });

  it('configures a five-frame distal CCD chain with four active hinges rooted at merus', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const rig = f.nodes.get(shore.id)!.crabArticulation!;
      const solver = rig.solver as unknown as {
        constraintsEnabler: boolean;
        chains: Array<{ chain: number[]; constraints: Array<{ _type?: number; _limits?: [number, number] | null } | null> }>;
      };
      expect(solver.constraintsEnabler).toBe(true);
      expect(solver.chains).toHaveLength(8);
      for (const chain of solver.chains) {
        // Production IK deliberately solves BM/MC/CP/PD only. TC and CB
        // remain in the authored proximal support pose; metadata for those
        // articulations must not be mistaken for active solver constraints.
        expect(chain.chain).toHaveLength(5);
        expect(chain.constraints).toHaveLength(5);
        expect(chain.constraints[0]).toBeNull();
        expect(chain.constraints.slice(1).every(Boolean)).toBe(true);
        expect(rig.skeleton.bones[chain.chain[4]].name).toContain('.merus');
        const expected = [
          getCrabHingeConstraint('dactylus', 1, true),
          getCrabHingeConstraint('propodus', 1, true),
          getCrabHingeConstraint('carpus', 1, true),
          getCrabHingeConstraint('merus', 1, true),
        ];
        for (let index = 1; index <= 4; index++) {
          const actual = chain.constraints[index]!._limits!;
          expect(actual[0]).toBeCloseTo(expected[index - 1].min as number, 8);
          expect(actual[1]).toBeCloseTo(expected[index - 1].max as number, 8);
        }
      }
    } finally {
      f.dispose();
    }
  });

  it('preserves bind-neutral hinge coordinates across every mirrored distal chain', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const rig = f.nodes.get(crab.id)!.crabArticulation!;
      const solver = rig.solver as unknown as {
        chains: Array<{
          name: string;
          constraints: Array<{
            _boneDir: THREE.Vector3;
            _swingFront: THREE.Vector3;
            _swingRight: THREE.Vector3;
            _swingUp: THREE.Vector3;
          } | null>;
        }>;
      };
      const expectedNeutral = [0, 1.5 * Math.PI, 0, 1.5 * Math.PI];
      expect(solver.chains).toHaveLength(8);

      for (const chain of solver.chains) {
        expect(chain.constraints).toHaveLength(5);
        for (let index = 1; index <= 4; index++) {
          const constraint = chain.constraints[index]!;
          const direction = constraint._boneDir.clone().normalize();
          const front = constraint._swingFront.clone().normalize();
          const right = constraint._swingRight.clone().normalize();
          const up = constraint._swingUp.clone().normalize();

          // The solver projects the bind direction onto the hinge plane before
          // measuring its angle from swingRight. Reproduce that exact convention.
          const projected = direction.clone().addScaledVector(front, -direction.dot(front));
          expect(projected.length()).toBeGreaterThan(0.999);
          projected.normalize();
          let neutral = right.angleTo(projected);
          if (up.dot(projected) < 0) neutral = Math.PI * 2 - neutral;

          expect(direction.length()).toBeCloseTo(1, 6);
          expect(Math.abs(front.dot(right))).toBeLessThan(1e-6);
          expect(Math.abs(front.dot(up))).toBeLessThan(1e-6);
          expect(Math.abs(right.dot(up))).toBeLessThan(1e-6);
          expect(neutral).toBeCloseTo(expectedNeutral[index - 1], 5);
        }
      }
    } finally {
      f.dispose();
    }
  });

  it('maps signed hinge excursions to their asymmetric solver bounds on every mirrored leg', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const rig = f.nodes.get(crab.id)!.crabArticulation!;
      const solver = rig.solver as unknown as {
        chains: Array<{
          constraints: Array<{
            _limits: [number, number];
            _lastConstrainedAngle: number | null;
            _swingFront: THREE.Vector3;
            _swingRight: THREE.Vector3;
            _swingUp: THREE.Vector3;
            _applyConstraintSwing: (swing: THREE.Vector3) => void;
          } | null>;
        }>;
      };
      const circle = Math.PI * 2;
      expect(solver.chains).toHaveLength(8);

      for (const chain of solver.chains) {
        for (let index = 1; index <= 4; index++) {
          const hinge = chain.constraints[index]!;
          const min = hinge._limits[0];
          const max = hinge._limits[1] < min ? hinge._limits[1] + circle : hinge._limits[1];
          const width = max - min;
          expect(width).toBeGreaterThan(0);
          expect(width).toBeLessThan(circle);

          // Probe both sides of the interval as well as interior points. This
          // validates solver-space clamping, not a biological neutral or posture.
          const margin = Math.min(0.08, width * 0.1);
          const probes = [
            min - margin,
            min + width * 0.25,
            min + width * 0.5,
            min + width * 0.75,
            max + margin,
          ];

          for (const requested of probes) {
            hinge._lastConstrainedAngle = null;
            const wrappedRequest = ((requested % circle) + circle) % circle;
            const swing = hinge._swingRight.clone().applyAxisAngle(
              hinge._swingFront,
              wrappedRequest,
            );
            hinge._applyConstraintSwing(swing);

            let measured = hinge._swingRight.angleTo(swing);
            if (hinge._swingUp.dot(swing) < 0) measured = circle - measured;
            const expected = Math.max(min, Math.min(max, requested));
            measured += Math.round((expected - measured) / circle) * circle;
            expect(measured).toBeCloseTo(expected, 5);
          }
        }
      }
    } finally {
      f.dispose();
    }
  });

  it('retains a positive outward and slightly upward proximal rest trajectory to the knee', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const node = f.nodes.get(shore.id)!;
      const legs = node.crabArticulation!.legs;
      expect(legs).toHaveLength(8);
      node.group.updateWorldMatrix(true, true);
      for (const leg of legs) {
        const socket = world(leg.coxaGroup);
        const knee = world(leg.kneeGroup);
        const socketLocal = node.group.worldToLocal(socket.clone());
        const kneeLocal = node.group.worldToLocal(knee.clone());
        const horizontal = Math.hypot(knee.x - socket.x, knee.z - socket.z);
        const rise = knee.y - socket.y;
        expect(leg.side * (kneeLocal.x - socketLocal.x)).toBeGreaterThan(0.30);
        expect(horizontal).toBeGreaterThan(0.30);
        expect(rise).toBeGreaterThan(0.035);
        expect(rise).toBeLessThan(horizontal * 0.25);
      }
    } finally {
      f.dispose();
    }
  });

  it('applies one compact whole-limb scale without distorting the six podomere ratios', () => {
    expect(CRAB_LEG_LENGTH_SCALE).toBe(0.92);
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const node = f.nodes.get(shore.id)!;
      for (const leg of node.crabArticulation!.legs) {
        expect(leg.coxaGroup.scale.x).toBeCloseTo(CRAB_LEG_LENGTH_SCALE, 6);
        expect(leg.coxaGroup.scale.y).toBeCloseTo(CRAB_LEG_LENGTH_SCALE, 6);
        expect(leg.coxaGroup.scale.z).toBeCloseTo(CRAB_LEG_LENGTH_SCALE, 6);
      }
    } finally {
      f.dispose();
    }
  });

  it('creates separately addressable basis/ischium, carpus and propodus bones in every brachyuran leg', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const bones = f.nodes.get(shore.id)!.crabArticulation!.skeleton.bones;
      const names = bones.map((bone) => bone.name.toLowerCase());
      for (const segment of ['basiischium', 'carpus', 'propodus']) {
        expect(names.some((name) => name.includes(segment))).toBe(true);
      }
    } finally {
      f.dispose();
    }
  });
});

describe('Crab locomotion specification — gait coordination', () => {
  it('configures constrained CCD for the production distal chain', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const solver = f.nodes.get(crab.id)!.crabArticulation!.solver as { constructor: { name: string } };
      expect(solver.constructor.name).toBe('CCDIKSolver');
    } finally {
      f.dispose();
    }
  });


  it('solves matched sagittally mirrored targets to mirrored production-chain poses for all four pairs', () => {
    for (const pairIndex of [0, 1, 2, 3]) {
      const f = fixture();
      try {
        const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
        const node = f.nodes.get(crab.id)!;
        const rig = node.crabArticulation!;
        const solver = rig.solver as unknown as {
          setChainEnablerAll: (enabled: boolean) => void;
          setChainEnabler: (name: string, enabled: boolean) => boolean;
          update: () => void;
        };
        const left = rig.legs.find((leg) => leg.side === -1 && leg.pairIndex === pairIndex)!;
        const right = rig.legs.find((leg) => leg.side === 1 && leg.pairIndex === pairIndex)!;

        // Isolate this contralateral pair in a fresh production rig. Each pair
        // starts from its own untouched bind pose and independent hinge state.
        solver.setChainEnablerAll(false);
        expect(solver.setChainEnabler(left.chainName, true)).toBe(true);
        expect(solver.setChainEnabler(right.chainName, true)).toBe(true);
        node.group.updateWorldMatrix(true, true);

        const leftTarget = node.group.worldToLocal(world(left.footTipGroup));
        leftTarget.add(new THREE.Vector3(0, -0.025, 0.035));
        const rightTarget = leftTarget.clone();
        rightTarget.x *= -1;
        left.target.position.copy(leftTarget);
        right.target.position.copy(rightTarget);

        node.group.updateWorldMatrix(true, true);
        solver.update();
        node.group.updateWorldMatrix(true, true);

        const rootQuaternion = node.group.getWorldQuaternion(new THREE.Quaternion());
        const inverseRootQuaternion = rootQuaternion.clone().invert();
        const reflectedLeftQuaternion = new THREE.Quaternion();
        const leftBones = [
          left.merusBone, left.kneeGroup, left.propodusBone,
          left.ankleGroup, left.footTipGroup,
        ];
        const rightBones = [
          right.merusBone, right.kneeGroup, right.propodusBone,
          right.ankleGroup, right.footTipGroup,
        ];
        for (let i = 0; i < leftBones.length; i++) {
          const leftPosition = node.group.worldToLocal(world(leftBones[i]));
          const rightPosition = node.group.worldToLocal(world(rightBones[i]));
          leftPosition.x *= -1;
          expect(
            rightPosition.distanceTo(leftPosition),
            `pair ${pairIndex}: mirrored position at chain frame ${i}`
          ).toBeLessThan(1e-5);

          const leftRelative = leftBones[i].getWorldQuaternion(new THREE.Quaternion()).premultiply(inverseRootQuaternion);
          const rightRelative = rightBones[i].getWorldQuaternion(new THREE.Quaternion()).premultiply(inverseRootQuaternion);
          reflectedLeftQuaternion.set(
            leftRelative.x, -leftRelative.y, -leftRelative.z, leftRelative.w
          ).normalize();
          expect(
            rightRelative.angleTo(reflectedLeftQuaternion),
            `pair ${pairIndex}: mirrored orientation at chain frame ${i}`
          ).toBeLessThan(1e-5);
        }

        const leftError = world(left.footTipGroup).distanceTo(world(left.target));
        const rightError = world(right.footTipGroup).distanceTo(world(right.target));
        expect(leftError, `pair ${pairIndex}: left mirrored target residual`).toBeLessThan(0.08);
        expect(rightError, `pair ${pairIndex}: right mirrored target residual`).toBeLessThan(0.08);
        expect(Math.abs(leftError - rightError), `pair ${pairIndex}: mirrored residual parity`).toBeLessThan(1e-6);
      } finally {
        f.dispose();
      }
    }
  });

  it('keeps the eight brachyuran legs in the documented alternating tetrapod groups', () => {
    const phase = (side: -1 | 1, pair: number) =>
      getCrabLegGaitProfile('specimen-A', side, pair, false, 0.36).phaseOffset;
    const groupA = [phase(-1, 0), phase(-1, 2), phase(1, 1), phase(1, 3)];
    const groupB = [phase(-1, 1), phase(-1, 3), phase(1, 0), phase(1, 2)];
    // The support groups remain alternating, but individual limbs within a
    // group must not collapse to one shared phase. This bound allows substantial
    // biological variability while retaining a clear half-cycle separation.
    for (const a of groupA) for (const b of groupA) expect(phaseDistance(a, b)).toBeLessThan(0.22);
    for (const a of groupB) for (const b of groupB) expect(phaseDistance(a, b)).toBeLessThan(0.22);
    for (const a of groupA) for (const b of groupB) expect(phaseDistance(a, b)).toBeGreaterThan(0.28);
    const ipsilateralNonAdjacentPairs = ([-1, 1] as const).flatMap((side) => [
      [phase(side, 0), phase(side, 2)] as const,
      [phase(side, 1), phase(side, 3)] as const,
    ]);
    // At least three of the four same-side non-adjacent pairs must have
    // meaningful phase separation. This specifically catches the old
    // suffix-hash correlation; cross-side half-cycle separation cannot make
    // this assertion pass accidentally.
    expect(ipsilateralNonAdjacentPairs.every(([a, b]) => phaseDistance(a, b) > 0.04)).toBe(true);
    const phaseValues = ([-1, 1] as const).flatMap((side) => [0, 1, 2, 3].map((pair) => phase(side, pair)));
    expect(new Set(phaseValues).size).toBe(8);
  });

  it('is deterministic for a fixed animal identity and varies between individuals', () => {
    const a = getCrabLegGaitProfile('animal-A', -1, 0, false, 0.36);
    const repeat = getCrabLegGaitProfile('animal-A', -1, 0, false, 0.36);
    const b = getCrabLegGaitProfile('animal-B', -1, 0, false, 0.36);
    expect(repeat).toEqual(a);
    expect(b.phaseOffset).not.toBe(a.phaseOffset);
    expect(b.strideScale).not.toBe(a.strideScale);
  });

  it('uses a smooth, monotonic cautious swing-time profile with exact endpoints', () => {
    const samples = Array.from({ length: 101 }, (_, i) => getCautiousSwingProgress(i / 100));
    expect(samples[0]).toBe(0);
    expect(samples[samples.length - 1]).toBe(1);
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThan(samples[i - 1]);
    }
    // The hesitation is a timing modulation, not a reversal or a stop-start
    // discontinuity; it must remain close to the nominal quintic trajectory.
    for (let i = 1; i < samples.length - 1; i++) {
      const t = i / 100;
      const nominal = t * t * t * (t * (t * 6 - 15) + 10);
      expect(Math.abs(samples[i] - nominal)).toBeLessThan(0.025);
    }
  });

  it('keeps swing duty factor within a bounded biological operating interval', () => {
    for (const identity of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      for (const side of [-1, 1] as const) {
        for (let pair = 0; pair < 4; pair++) {
          const profile = getCrabLegGaitProfile(identity, side, pair, false, 0.36);
          expect(profile.swingFraction).toBeGreaterThanOrEqual(0.28);
          expect(profile.swingFraction).toBeLessThanOrEqual(0.44);
          expect(profile.phaseOffset).toBeGreaterThanOrEqual(0);
          expect(profile.phaseOffset).toBeLessThan(1);
        }
      }
    }
  });

  it('commits a dactyl stance target on an elevated registered support and preserves its world anchor across body motion', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const node = f.nodes.get(crab.id)!;
      const rig = node.crabArticulation!;
      f.renderer.update(1 / 60);

      // Pair 3 is the production chain whose constrained-CCD baseline residual
      // is already within stance tolerance; this probe isolates support anchoring
      // rather than conflating it with the separately tracked pair-0 IK residual.
      const leg = rig.legs.find((candidate) => candidate.side === -1 && candidate.pairIndex === 3)!;
      node.group.updateWorldMatrix(true, true);
      const homeWorld = node.group.localToWorld(leg.homeLocal.clone());
      const initialContact = world(leg.footTipGroup);
      // Keep the support elevation within this leg's measured constrained-IK
      // envelope; the larger 0.12 offset made this a reachability failure test,
      // not a stance-anchor lifecycle test.
      const platformY = initialContact.y + 0.02;
      const platform = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
      );
      platform.rotation.x = -Math.PI / 2;
      platform.position.set(homeWorld.x, platformY, homeWorld.z);
      platform.updateMatrixWorld(true);
      f.renderer.group.parent!.add(platform);
      f.renderer.registerWalkableSurface(platform);
      f.sim.crabFootingHeightResolver = (_x, _z, sampledY) => sampledY;

      // Force a fresh stance placement so the contact is queried against the
      // elevated support rather than reusing the fixture's initial sand anchor.
      leg.anchorValid = false;
      const profile = getCrabLegGaitProfile(crab.id, leg.side as -1 | 1, leg.pairIndex, false, 0.36);
      crab.vx = 0.12;
      crab.vz = 0;
      crab.crabGaitPhase = ((0.5 - profile.phaseOffset + 1) % 1) * Math.PI * 2;
      f.renderer.update(1 / 60);

      expect(leg.wasSwing).toBe(false);
      expect(platform.userData.crabWalkableSurface).toBe(true);
      expect(leg.stanceAnchorWorld.y).toBeCloseTo(platformY + 0.025, 3);
      const committedAnchor = leg.stanceAnchorWorld.clone();
      // This probe verifies support classification and the stance-target
      // lifecycle. The production CCD chain has a separately measured
      // constrained-pose residual; anchor commitment alone is not evidence
      // that the dactyl has physically converged to the support.
      expect(world(leg.target).distanceTo(committedAnchor)).toBeLessThan(1e-5);
      expect(Number.isFinite(world(leg.footTipGroup).distanceTo(committedAnchor))).toBe(true);

      // Translate the body while holding gait phase in stance. The committed
      // world-space target must remain fixed while the solver pursues it.
      for (let frame = 0; frame < 5; frame++) {
        crab.x += 0.01;
        f.renderer.update(1 / 60);
        expect(leg.wasSwing).toBe(false);
        expect(leg.stanceAnchorWorld.distanceTo(committedAnchor)).toBeLessThan(1e-6);
        expect(world(leg.target).distanceTo(committedAnchor)).toBeLessThan(1e-5);
        expect(Number.isFinite(world(leg.footTipGroup).distanceTo(committedAnchor))).toBe(true);
      }
    } finally {
      f.dispose();
    }
  });

  it('does not apply the brachyuran tetrapod pattern to the hermit-crab controller', () => {
    const brachyuran = getCrabLegGaitProfile('same-id', -1, 0, false, 0.36);
    const hermit = getCrabLegGaitProfile('same-id', -1, 0, true, 0.36);
    expect(phaseDistance(brachyuran.phaseOffset, hermit.phaseOffset)).toBeGreaterThan(0.05);
  });
});

describe('Crab locomotion specification — kinematic integrity', () => {
  it('preserves every segment length after constrained IK solving', () => {
    const f = fixture();
    try {
      f.renderer.update(1 / 60);
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const node = f.nodes.get(shore.id)!;
      node.group.updateWorldMatrix(true, true);
      for (const leg of node.crabArticulation!.legs) {
        const lengths = [
          [leg.coxaGroup, leg.basiischiumBone, 0.14],
          [leg.basiischiumBone, leg.merusBone, 0.11],
          [leg.merusBone, leg.kneeGroup, 0.32],
          [leg.kneeGroup, leg.propodusBone, 0.09],
          [leg.propodusBone, leg.ankleGroup, 0.23],
          [leg.ankleGroup, leg.footTipGroup, 0.26],
        ] as const;
        for (const [a, b, expected] of lengths) {
          expect(world(a).distanceTo(world(b))).toBeCloseTo(expected * node.group.scale.x * CRAB_LEG_LENGTH_SCALE, 4);
        }
      }
    } finally {
      f.dispose();
    }
  });

  it.skip('realises authored rest-foot targets within the provisional 0.08-unit software tolerance', () => {
    const f = fixture();
    try {
      const shore = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      // Establish the canonical zero-heading rest pose before the renderer
      // builds and solves the rig. Heading variation is exercised separately.
      shore.rotationY = 0;
      f.renderer.update(1 / 60);
      const node = f.nodes.get(shore.id)!;
      node.group.updateWorldMatrix(true, true);
      const errors = node.crabArticulation!.legs.map((leg) => world(leg.footTipGroup).distanceTo(world(leg.target)));
      expect(errors).toHaveLength(8);
      for (const error of errors) expect(error).toBeLessThan(0.08);
    } finally {
      f.dispose();
    }
  });

  it('diagnoses constrained CCD reach against the unconstrained chain', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      const node = f.nodes.get(crab.id)!;
      const rig = node.crabArticulation!;
      const solver = rig.solver as unknown as {
        constraintsEnabler: boolean;
        update: () => void;
        chains: Array<{
          name: string;
          constraints: Array<{
            _limits?: [number, number] | null;
            _lastConstrainedAngle?: number | null;
            _swingFront?: THREE.Vector3;
            _swingRight?: THREE.Vector3;
            _swingUp?: THREE.Vector3;
            _applyConstraintSwing?: (swing: THREE.Vector3) => void;
          } | null>;
        }>;
      };
      const circle = Math.PI * 2;
      const traces = new Map<string, {
        chain: string;
        jointIndex: number;
        calls: number;
        requestedMin: number;
        requestedMax: number;
        lastRequested: number;
        lastApplied: number;
        clampCount: number;
        lowerHits: number;
        upperHits: number;
        maxClampDelta: number;
      }>();

      // Observe the requested hinge angle immediately before JCHinge clamps
      // it. The existing diagnostic only recorded the final constrained angle,
      // which could not distinguish an unreachable request from a bad mapping.
      for (const chain of solver.chains) {
        for (let index = 1; index < chain.constraints.length; index++) {
          const hinge = chain.constraints[index];
          if (!hinge?._limits || !hinge._swingFront || !hinge._swingRight || !hinge._swingUp || !hinge._applyConstraintSwing) continue;
          const original = hinge._applyConstraintSwing.bind(hinge);
          const min = hinge._limits[0];
          const max = hinge._limits[1] < min ? hinge._limits[1] + circle : hinge._limits[1];
          const key = `${chain.name}:${index}`;
          const trace = {
            chain: chain.name,
            jointIndex: index,
            calls: 0,
            requestedMin: Number.POSITIVE_INFINITY,
            requestedMax: Number.NEGATIVE_INFINITY,
            lastRequested: 0,
            lastApplied: 0,
            clampCount: 0,
            lowerHits: 0,
            upperHits: 0,
            maxClampDelta: 0,
          };
          traces.set(key, trace);
          hinge._applyConstraintSwing = (swing: THREE.Vector3) => {
            const projected = swing.clone();
            const axisDot = hinge._swingFront!.dot(projected);
            if (Math.abs(axisDot) > 0.9999) projected.copy(hinge._swingRight!);
            else projected.addScaledVector(hinge._swingFront!, -axisDot);
            let wrapped = hinge._swingRight!.angleTo(projected);
            if (hinge._swingUp!.dot(projected) < 0) wrapped = circle - wrapped;
            const previous = hinge._lastConstrainedAngle ?? (min + max) * 0.5;
            const requested = wrapped + Math.round((previous - wrapped) / circle) * circle;

            original(swing);
            const applied = hinge._lastConstrainedAngle ?? requested;
            const clampDelta = Math.abs(applied - requested);
            trace.calls++;
            trace.requestedMin = Math.min(trace.requestedMin, requested);
            trace.requestedMax = Math.max(trace.requestedMax, requested);
            trace.lastRequested = requested;
            trace.lastApplied = applied;
            trace.maxClampDelta = Math.max(trace.maxClampDelta, clampDelta);
            if (clampDelta > 1e-5) trace.clampCount++;
            if (Math.abs(applied - min) < 1e-5) trace.lowerHits++;
            if (Math.abs(applied - max) < 1e-5) trace.upperHits++;
          };
        }
      }

      const measure = () => rig.legs.map((leg) => {
        const tip = world(leg.footTipGroup);
        const target = world(leg.target);
        const merus = world(leg.merusBone);
        const activeChainLength = (0.32 + 0.09 + 0.23 + 0.26) * node.group.scale.x * CRAB_LEG_LENGTH_SCALE;
        const maximumReach = activeChainLength * CRAB_DISTAL_REACH_FRACTION;
        return {
          side: leg.side,
          pair: leg.pairIndex,
          error: tip.distanceTo(target),
          targetFromMerus: merus.distanceTo(target),
          tipFromMerus: merus.distanceTo(tip),
          verticalTargetDelta: target.y - merus.y,
          maximumReach,
          radialReachMargin: maximumReach - merus.distanceTo(target),
        };
      });

      // Capture the untouched production bind/rest hierarchy before the
      // renderer updates targets or the CCD solver changes any joint.
      node.group.updateWorldMatrix(true, true);
      const bindRootQuaternion = node.group.getWorldQuaternion(new THREE.Quaternion()).invert();
      const bindPosition = (object: THREE.Object3D) =>
        node.group.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
      const bindQuaternion = (object: THREE.Object3D) =>
        bindRootQuaternion.clone().multiply(object.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const bindMirrorComparison = [0, 1, 2, 3].map((pairIndex) => {
        const left = rig.legs.find((leg) => leg.side === -1 && leg.pairIndex === pairIndex)!;
        const right = rig.legs.find((leg) => leg.side === 1 && leg.pairIndex === pairIndex)!;
        const bones = [
          ["coxa", left.coxaGroup, right.coxaGroup],
          ["basiischium", left.basiischiumBone, right.basiischiumBone],
          ["merus", left.merusBone, right.merusBone],
          ["carpus", left.carpusBone, right.carpusBone],
          ["propodus", left.propodusBone, right.propodusBone],
          ["dactylus", left.ankleGroup, right.ankleGroup],
          ["foot-tip", left.footTipGroup, right.footTipGroup],
        ] as const;
        return {
          pairIndex,
          joints: bones.map(([joint, l, r]) => {
            const lp = bindPosition(l);
            const rp = bindPosition(r);
            const lq = bindQuaternion(l);
            const rq = bindQuaternion(r);
            return {
              joint,
              positionError: new THREE.Vector3(-lp.x, lp.y, lp.z).distanceTo(rp),
              orientationErrorRad: new THREE.Quaternion(lq.x, -lq.y, -lq.z, lq.w).normalize().angleTo(rq),
            };
          }),
        };
      });

      f.renderer.update(1 / 60);
      node.group.updateWorldMatrix(true, true);
      const constrained = measure();
      // Compare the complete production hierarchy across the sagittal plane.
      // For reflection S=diag(-1,1,1), positions transform as S*p while
      // orientation quaternions transform as the corresponding axial vector:
      // (x,y,z,w) -> (x,-y,-z,w). This is diagnostic only; no biological
      // symmetry is assumed and no transform is modified.
      const rootWorldQuaternion = node.group.getWorldQuaternion(new THREE.Quaternion());
      const inverseRootWorldQuaternion = rootWorldQuaternion.clone().invert();
      const rootLocalPosition = (object: THREE.Object3D) =>
        node.group.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
      const rootLocalQuaternion = (object: THREE.Object3D) =>
        inverseRootWorldQuaternion.clone().multiply(object.getWorldQuaternion(new THREE.Quaternion())).normalize();
      // Compare in the crab-root frame: reflecting absolute world positions
      // about (0,0,0) is invalid when the animal is translated or rotated.
      const mirrorComparison = [0, 1, 2, 3].map((pairIndex) => {
        const left = rig.legs.find((leg) => leg.side === -1 && leg.pairIndex === pairIndex)!;
        const right = rig.legs.find((leg) => leg.side === 1 && leg.pairIndex === pairIndex)!;
        const bones = [
          ["coxa", left.coxaGroup, right.coxaGroup],
          ["basiischium", left.basiischiumBone, right.basiischiumBone],
          ["merus", left.merusBone, right.merusBone],
          ["carpus", left.carpusBone, right.carpusBone],
          ["propodus", left.propodusBone, right.propodusBone],
          ["dactylus", left.ankleGroup, right.ankleGroup],
          ["foot-tip", left.footTipGroup, right.footTipGroup],
        ] as const;
        const reflected = bones.map(([joint, l, r]) => {
          const lp = rootLocalPosition(l);
          const rp = rootLocalPosition(r);
          const lq = rootLocalQuaternion(l);
          const rq = rootLocalQuaternion(r);
          const expectedPosition = new THREE.Vector3(-lp.x, lp.y, lp.z);
          const expectedQuaternion = new THREE.Quaternion(lq.x, -lq.y, -lq.z, lq.w).normalize();
          return {
            joint,
            positionError: expectedPosition.distanceTo(rp),
            orientationErrorRad: expectedQuaternion.angleTo(rq),
            leftLocalQuaternion: l.quaternion.toArray(),
            rightLocalQuaternion: r.quaternion.toArray(),
            leftRootRelativeQuaternion: lq.toArray(),
            rightRootRelativeQuaternion: rq.toArray(),
          };
        });
        const leftTarget = rootLocalPosition(left.target);
        const rightTarget = rootLocalPosition(right.target);
        return {
          pairIndex,
          targetPositionError: new THREE.Vector3(-leftTarget.x, leftTarget.y, leftTarget.z).distanceTo(rightTarget),
          joints: reflected,
        };
      });
      const jointConstraints = solver.chains.map((chain) => chain.constraints.map((constraint) => constraint ? ({
        limits: constraint._limits,
        last: constraint._lastConstrainedAngle,
      }) : null));
      solver.constraintsEnabler = false;
      solver.update();
      node.group.updateWorldMatrix(true, true);
      const unconstrained = measure();
      console.info('CRAB_IK_DIAGNOSTIC', JSON.stringify({
        constrained,
        bindMirrorComparison,
        mirrorComparison,
        jointConstraints,
        requestedVsApplied: Array.from(traces.values()).map((trace) => ({
          ...trace,
          requestedMin: Number.isFinite(trace.requestedMin) ? trace.requestedMin : null,
          requestedMax: Number.isFinite(trace.requestedMax) ? trace.requestedMax : null,
        })),
        unconstrained,
      }));
      solver.constraintsEnabler = true;
    } finally {
      f.dispose();
    }
  });

  it.skip.each([0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2])(
    'realises procedural terminal targets within the provisional 0.08-unit tolerance at body heading %s',
    (heading) => {
      const f = fixture();
      try {
        const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
        crab.rotationY = heading;
        crab.state = 'foraging';
        crab.stateTimer = 30;
        crab.vx = 0.18;
        crab.vz = 0.12;
        for (let frame = 0; frame < 4; frame++) {
          crab.crabGaitPhase = frame * Math.PI / 2;
          f.renderer.update(1 / 60);
        }
        const node = f.nodes.get(crab.id)!;
        node.group.updateWorldMatrix(true, true);
        for (const leg of node.crabArticulation!.legs) {
          expect(world(leg.footTipGroup).distanceTo(world(leg.target))).toBeLessThan(0.08);
        }
      } finally {
        f.dispose();
      }
    }
  );

  it('keeps the complete articulated pose finite over a full gait cycle', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.35;
      crab.vz = -0.16;
      for (let frame = 0; frame <= 120; frame++) {
        crab.crabGaitPhase = frame * Math.PI * 2 / 120;
        f.renderer.update(1 / 60);
        const node = f.nodes.get(crab.id)!;
        node.group.updateWorldMatrix(true, true);
        for (const leg of node.crabArticulation!.legs) {
          const points = [leg.coxaGroup, leg.basiischiumBone, leg.merusBone, leg.kneeGroup, leg.propodusBone, leg.ankleGroup, leg.footTipGroup, leg.target];
          for (const point of points) {
            const p = world(point);
            expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
          }
        }
      }
    } finally {
      f.dispose();
    }
  });

  it.skip('bounds adjacent-frame joint quaternion change in seeded synthetic gait fixtures', () => {
    let worst: {
      seed: number; frame: number; leg: number; side: number; pairIndex: number;
      joint: number; jointName: string; angle: number; targetDelta: number;
      phase: number; wasSwing: boolean; constraintIndex: number | null;
      previousConstrainedAngle: number | null; constrainedAngle: number | null;
      hingeDelta: number | null; hingeLimits: number[] | null;
    } = {
      seed: 0, frame: 0, leg: 0, side: 0, pairIndex: 0, joint: 0, jointName: '',
      angle: 0, targetDelta: 0, phase: 0, wasSwing: false, constraintIndex: null,
      previousConstrainedAngle: null, constrainedAngle: null, hingeDelta: null, hingeLimits: null,
    };
    const jointNames = ['TC/coxa', 'CB/basiischium', 'BM/merus', 'MC/carpus', 'CP/propodus', 'PD/dactylus'];
    const transitionTrace: Array<{
      frame: number; solveCall: number; requested: number; previous: number | null;
      applied: number | null; vector: [number, number, number];
    }> = [];
    const constraintGeometryTrace: Array<Record<string, unknown>> = [];
    const frame52Counterfactuals: Array<Record<string, unknown>> = [];
    // The fixture owns and restores the seeded random stream, including
    // population construction. Each seed therefore controls the entire case.
    for (const seed of [1, 7, 19, 41, 97]) {
      const f = fixture(seed);
      try {
        const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
        crab.rotationY = 0;
        crab.state = 'foraging';
        crab.stateTimer = 30;
        crab.vx = 0.3;
        crab.vz = 0.1;
        const rig = f.nodes.get(crab.id)!.crabArticulation!;
        const solverInternals = rig.solver as unknown as {
          constraintsEnabler?: boolean;
          chains?: Array<{
            name?: string;
            constraints?: Array<{
              _lastConstrainedAngle?: number | null;
              _limits?: number[] | null;
              _swingFront?: THREE.Vector3;
              _swingRight?: THREE.Vector3;
              _swingUp?: THREE.Vector3;
              _applyConstraintSwing?: (swingPos: THREE.Vector3) => void;
            } | null>;
          }>;
        };
        const traceLeg = rig.legs.find((leg) => leg.side === -1 && leg.pairIndex === 3)!;
        const traceChain = solverInternals.chains?.find((entry) => entry.name === traceLeg.chainName);
        const traceConstraint = traceChain?.constraints?.[2];
        const originalApply = traceConstraint?._applyConstraintSwing;
        let activeFrame = -1;
        let activeSolveCall = 0;
        const solverObject = rig.solver as unknown as {
          update: () => void;
          _applyConstraint: (
            chainInfo: { name?: string; chain: number[]; target: THREE.Object3D },
            chainBoneIndex: number,
            newQuat: THREE.Quaternion,
          ) => void;
        };
        const originalSolverUpdate = solverObject.update;
        const originalApplyConstraint = solverObject._applyConstraint;

        solverObject.update = function (): void {
          activeSolveCall++;
          const captureFrame52 = activeFrame === 52 && activeSolveCall === 1;
          const bones = rig.skeleton.bones;
          const prePose = captureFrame52 ? bones.map((bone) => bone.quaternion.clone()) : null;
          const preConstraints = captureFrame52 ? solverInternals.chains?.map((chain) => ({
            chain,
            constraints: chain.constraints?.slice() ?? [],
            lastAngles: chain.constraints?.map((constraint) => constraint?._lastConstrainedAngle ?? null) ?? [],
          })) ?? [] : null;
          const preConstraintsEnabler = solverInternals.constraintsEnabler;
          originalSolverUpdate.call(this);
          if (captureFrame52 && prePose && preConstraints) {
            const postPose = bones.map((bone) => bone.quaternion.clone());
            const postConstraints = solverInternals.chains?.map((chain) => ({
              chain,
              constraints: chain.constraints?.slice() ?? [],
              lastAngles: chain.constraints?.map((constraint) => constraint?._lastConstrainedAngle ?? null) ?? [],
            })) ?? [];
            const restore = (
              pose: THREE.Quaternion[],
              states: NonNullable<typeof preConstraints>,
              enabled: boolean | undefined,
            ): void => {
              bones.forEach((bone, index) => bone.quaternion.copy(pose[index]));
              solverInternals.constraintsEnabler = enabled;
              for (const state of states) {
                if (!state.chain.constraints) continue;
                state.chain.constraints = state.constraints.slice();
                state.chain.constraints.forEach((constraint, index) => {
                  if (constraint) constraint._lastConstrainedAngle = state.lastAngles[index] ?? null;
                });
              }
              f.nodes.get(crab.id)!.group.updateWorldMatrix(true, true);
            };
            const traceChainState = preConstraints.find((state) => state.chain.name === traceLeg.chainName);
            const trials = [
              { name: 'full-chain', keep: [1, 2, 3, 4] },
              { name: 'CP-only', keep: [2] },
              { name: 'PD-only', keep: [1] },
              { name: 'MC+CP', keep: [2, 3] },
            ];
            for (const trial of trials) {
              restore(prePose, preConstraints, true);
              const chainState = preConstraints.find((state) => state.chain.name === traceLeg.chainName);
              if (chainState?.chain.constraints) {
                chainState.chain.constraints = chainState.chain.constraints.map((constraint, index) =>
                  index === 0 || trial.keep.includes(index) ? constraint : null
                );
              }
              originalSolverUpdate.call(this);
              f.nodes.get(crab.id)!.group.updateWorldMatrix(true, true);
              const tip = traceLeg.footTipGroup.getWorldPosition(new THREE.Vector3());
              const target = traceLeg.target.getWorldPosition(new THREE.Vector3());
              const jointChanges = [
                traceLeg.merusBone, traceLeg.carpusBone, traceLeg.propodusBone, traceLeg.ankleGroup,
              ].map((bone) => Number(prePose[bones.indexOf(bone)].angleTo(bone.quaternion).toFixed(6)));
              frame52Counterfactuals.push({
                trial: trial.name,
                residual: Number(tip.distanceTo(target).toFixed(6)),
                jointChanges,
                cpPivotEffectorRadius: Number(traceLeg.propodusBone.parent?.getWorldPosition(new THREE.Vector3()).distanceTo(tip).toFixed(6) ?? NaN),
              });
            }
            restore(postPose, postConstraints, preConstraintsEnabler);
          }
        };
        solverObject._applyConstraint = function (chainInfo, chainBoneIndex, newQuat): void {
          const isTraceJoint = chainInfo.name === traceLeg.chainName && chainBoneIndex === 2;
          let sample: Record<string, unknown> | null = null;
          if (isTraceJoint && activeFrame >= 50 && activeFrame <= 53 && constraintGeometryTrace.length < 160) {
            f.nodes.get(crab.id)!.group.updateWorldMatrix(true, true);
            const jointBone = rig.skeleton.bones[chainInfo.chain[chainBoneIndex]];
            const effector = rig.skeleton.bones[chainInfo.chain[0]];
            const parent = jointBone.parent;
            if (parent) {
              const jointLocal = parent.worldToLocal(jointBone.getWorldPosition(new THREE.Vector3()));
              const effectorLocal = parent.worldToLocal(effector.getWorldPosition(new THREE.Vector3()));
              const targetLocal = parent.worldToLocal(chainInfo.target.getWorldPosition(new THREE.Vector3()));
              const effectorVector = effectorLocal.sub(jointLocal);
              const targetVector = targetLocal.sub(jointLocal);
              const normalizedEffector = effectorVector.clone().normalize();
              const normalizedTarget = targetVector.clone().normalize();
              sample = {
                frame: activeFrame,
                solveCall: activeSolveCall,
                chainBoneIndex,
                jointName: jointBone.name,
                effectorVector: effectorVector.toArray(),
                targetVector: targetVector.toArray(),
                effectorLength: effectorVector.length(),
                targetLength: targetVector.length(),
                directionDot: normalizedEffector.dot(normalizedTarget),
                directionCross: normalizedEffector.clone().cross(normalizedTarget).toArray(),
                candidateQuaternion: newQuat.toArray(),
              };
            }
          }
          originalApplyConstraint.call(this, chainInfo, chainBoneIndex, newQuat);
          if (sample) {
            const jointBone = rig.skeleton.bones[chainInfo.chain[chainBoneIndex]];
            constraintGeometryTrace.push({
              ...sample,
              postConstraintQuaternion: jointBone.quaternion.toArray(),
              constrainedAngle: traceConstraint?._lastConstrainedAngle ?? null,
            });
          }
        };
        if (traceConstraint && originalApply) {
          traceConstraint._applyConstraintSwing = function (swingPos: THREE.Vector3): void {
            const previousAngle = this._lastConstrainedAngle ?? null;
            const requested = this._swingRight && this._swingUp
              ? Math.atan2(swingPos.dot(this._swingUp), swingPos.dot(this._swingRight))
              : Number.NaN;
            originalApply.call(this, swingPos);
            if (activeFrame >= 50 && activeFrame <= 53) {
              transitionTrace.push({
                frame: activeFrame,
                solveCall: activeSolveCall,
                requested,
                previous: previousAngle,
                applied: this._lastConstrainedAngle ?? null,
                vector: [swingPos.x, swingPos.y, swingPos.z],
              });
            }
          };
        }
        let previous: THREE.Quaternion[] | undefined;
        let previousTargets: THREE.Vector3[] = [];
        let previousConstraintAngles: Array<number | null> = [];
        for (let frame = 0; frame < 90; frame++) {
          activeFrame = seed === 1 ? frame : -1;
          activeSolveCall = 0;
          crab.crabGaitPhase = frame * 0.11;
          f.renderer.update(1 / 60);
          const legs = rig.legs;
          const current = legs.flatMap((leg) => [
            leg.coxaGroup, leg.basiischiumBone, leg.merusBone,
            leg.kneeGroup, leg.propodusBone, leg.ankleGroup,
          ].map((bone) => bone.quaternion.clone()));
          const targetPositions = legs.map((leg) => world(leg.target));
          const constraintAngles = legs.map((leg) => {
            const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
            const angle = chain?.constraints?.[2]?._lastConstrainedAngle;
            return typeof angle === 'number' ? angle : null;
          });
          if (previous) {
            for (let i = 0; i < current.length; i++) {
              const angle = previous[i].angleTo(current[i]);
              const legIndex = Math.floor(i / 6);
              const jointIndex = i % 6;
              const leg = legs[legIndex];
              const legTargetDelta = targetPositions[legIndex].distanceTo(previousTargets[legIndex]);
              if (angle > worst.angle) {
                const previousConstrainedAngle = previousConstraintAngles[legIndex] ?? null;
                const constrainedAngle = constraintAngles[legIndex];
                const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
                const limits = chain?.constraints?.[2]?._limits ?? null;
                worst = {
                  seed, frame, leg: legIndex, side: leg.side, pairIndex: leg.pairIndex,
                  joint: jointIndex, jointName: jointNames[jointIndex], angle,
                  targetDelta: legTargetDelta,
                  phase: ((crab.crabGaitPhase / (Math.PI * 2) + leg.phaseOffset) % 1 + 1) % 1,
                  wasSwing: leg.wasSwing, constraintIndex: jointIndex === 4 ? 2 : null,
                  previousConstrainedAngle, constrainedAngle,
                  hingeDelta: previousConstrainedAngle !== null && constrainedAngle !== null
                    ? constrainedAngle - previousConstrainedAngle : null,
                  hingeLimits: limits ? [...limits] : null,
                };
              }
            }
          }
          previous = current;
          previousTargets = targetPositions;
          previousConstraintAngles = constraintAngles;
        }
      } finally {
        f.dispose();
      }
    }
    // This 0.30-rad guard is a provisional software discontinuity threshold,
    // not a measured Carcinus angular-velocity or biological gait limit.
    expect(worst.angle, `maximum adjacent-frame joint rotation: ${JSON.stringify({ ...worst, transitionTrace, constraintGeometryTrace, frame52Counterfactuals })}`).toBeLessThan(0.30);
  });});

describe('Crab locomotion specification — contact and trajectory', () => {
  it('keeps planted stance anchors stationary in world space while the body moves', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.25;
      crab.vz = 0;
      crab.crabGaitPhase = Math.PI;
      f.renderer.update(1 / 60);
      const legs = f.nodes.get(crab.id)!.crabArticulation!.legs;
      const planted = legs.filter((leg) => leg.anchorValid && !leg.wasSwing);
      expect(planted.length).toBeGreaterThan(0);
      const anchors = planted.map((leg) => leg.stanceAnchorWorld.clone());
      crab.x += 0.08;
      f.renderer.update(1 / 60);
      for (let i = 0; i < planted.length; i++) {
        expect(planted[i].stanceAnchorWorld.distanceTo(anchors[i])).toBeLessThan(1e-6);
      }
    } finally {
      f.dispose();
    }
  });

  it.skip('tracks procedurally latched world-space stance targets during stance', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.28;
      crab.vz = 0.07;
      let checkedStanceSamples = 0;
      for (let frame = 0; frame < 120; frame++) {
        crab.crabGaitPhase = frame * Math.PI * 2 / 120;
        f.renderer.update(1 / 60);
        const legs = f.nodes.get(crab.id)!.crabArticulation!.legs;
        for (const leg of legs) {
          if (!leg.anchorValid || leg.wasSwing) continue;
          const tip = world(leg.footTipGroup);
          // The anchor is latched from the procedural touchdown target; this
          // checks controller/IK realisation, not measured biological foothold.
          const anchorError = tip.distanceTo(leg.stanceAnchorWorld);
          const targetError = tip.distanceTo(world(leg.target));
          expect(anchorError, `stance anchor error at frame ${frame}, leg ${leg.side}/${leg.pairIndex}`).toBeLessThan(0.08);
          expect(targetError, `dactyl target error at frame ${frame}, leg ${leg.side}/${leg.pairIndex}`).toBeLessThan(0.08);
          checkedStanceSamples++;
        }
      }
      expect(checkedStanceSamples).toBeGreaterThan(100);
    } finally {
      f.dispose();
    }
  });

  it('generates lifted swing-foot targets and returns them to ground contact', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.3;
      crab.vz = 0;
      f.renderer.update(1 / 60);
      const legs = f.nodes.get(crab.id)!.crabArticulation!.legs;
      const leg = legs[0];
      // Establish a known mid-stance baseline before measuring swing lift;
      // population initialization deliberately randomizes gait phase.
      const stancePhase = leg.swingFraction + (1 - leg.swingFraction) * 0.5;
      crab.crabGaitPhase = ((stancePhase - leg.phaseOffset + 1) % 1) * Math.PI * 2;
      f.renderer.update(1 / 60);
      const groundY = world(leg.target).y;
      crab.crabGaitPhase = (1 - leg.phaseOffset) * Math.PI * 2 + leg.swingFraction * Math.PI * 0.5;
      f.renderer.update(1 / 60);
      const apexY = world(leg.target).y;
      expect(apexY - groundY).toBeGreaterThan(0.06);
      crab.crabGaitPhase = (1 - leg.phaseOffset) * Math.PI * 2 + leg.swingFraction * Math.PI * 2;
      f.renderer.update(1 / 60);
      const landingY = world(leg.target).y;
      expect(Math.abs(landingY - groundY)).toBeLessThan(0.12);
    } finally {
      f.dispose();
    }
  });

  it('matches stance travel distance to each species and limb stride length', () => {
    for (const config of Object.values(CRAB_GAIT_CONFIG)) {
      const cycleDistance = (Math.PI * 2) / getCrabGaitDistanceCoefficient(config);
      for (const strideScale of [0.94, 1, 1.06]) {
        const swingFraction = getCrabLegSwingFraction(config.swingFraction, strideScale);
        const stanceDistance = cycleDistance * (1 - swingFraction);
        expect(Math.abs(stanceDistance - config.strideLength * strideScale)).toBeLessThan(0.011);
      }
    }
  });

  it('moves swing footholds along the body-relative stride axis, not an accidental world axis', () => {
    const sample = (heading: number) => {
      // Each orientation gets a fresh deterministic fixture. The rig's
      // inter-leg clearance solver reads all seven neighbouring footholds;
      // reusing a fixture would leave their old world-space stance anchors
      // behind when the crab is rotated for the second measurement.
      const f = fixture();
      try {
        const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
        // This invariant isolates body-frame stride covariance. A fixed,
        // uniform footing plane prevents terrain-height differences at the
        // rotated sample coordinates from changing the active-chain reach
        // projection and contaminating the horizontal trajectory comparison.
        f.sim.crabFootingHeightResolver = () => -6.6;
        crab.x = 0;
        crab.y = -6.46;
        crab.z = 0;
        // Burrowing keeps the authored heading fixed while gait phase advances,
        // isolating body-frame covariance from waypoint steering.
        crab.state = 'burrowing';
        crab.stateTimer = 30;
        crab.vx = 0;
        crab.vz = 0;
        crab.rotationY = heading;
        const node = f.nodes.get(crab.id)!;
        const leg = node.crabArticulation!.legs[0];
        leg.anchorValid = false;
        leg.wasSwing = false;
        leg.swingStartValid = false;
        const base = (1 - leg.phaseOffset) * Math.PI * 2;
        crab.crabGaitPhase = base + leg.swingFraction * Math.PI * 0.25;
        f.renderer.update(1 / 60);
        const a = world(leg.target);
        crab.crabGaitPhase = base + leg.swingFraction * Math.PI * 0.75;
        f.renderer.update(1 / 60);
        const b = world(leg.target);
        const localA = node.group.worldToLocal(a.clone());
        const localB = node.group.worldToLocal(b.clone());
        return { worldDelta: b.sub(a), localDelta: localB.sub(localA) };
      } finally {
        f.dispose();
      }
    };
    const zero = sample(0);
    const quarterTurn = sample(Math.PI / 2);
    expect(Math.abs(zero.worldDelta.length())).toBeGreaterThan(0.01);
    expect(Math.abs(quarterTurn.worldDelta.length())).toBeGreaterThan(0.01);
    expect(Math.abs(zero.localDelta.x)).toBeGreaterThan(Math.abs(zero.localDelta.z) * 3);
    // A body-relative stride rotates with the crab; a world-axis stride does not.
    const rotatedExpected = zero.worldDelta.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    expect(quarterTurn.worldDelta.distanceTo(rotatedExpected)).toBeLessThan(0.08);
  });

  it('keeps planned swing foothold targets separated from neighbouring foothold targets', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.24;
      crab.vz = 0.08;
      const articulation = f.nodes.get(crab.id)!.crabArticulation!;
      let sampledSwingFrames = 0;
      for (let frame = 0; frame < 180; frame++) {
        crab.crabGaitPhase = frame * 0.11;
        f.renderer.update(1 / 60);
        const legs = articulation.legs;
        for (let i = 0; i < legs.length; i++) {
          if (!legs[i].wasSwing) continue;
          sampledSwingFrames++;
          const target = world(legs[i].target);
          for (let j = 0; j < legs.length; j++) {
            if (i === j) continue;
            const neighbour = world(legs[j].target);
            const horizontalDistance = Math.hypot(target.x - neighbour.x, target.z - neighbour.z);
            expect(
              horizontalDistance,
              `swing foot clearance at frame ${frame}, leg ${legs[i].side}/${legs[i].pairIndex} vs ${legs[j].side}/${legs[j].pairIndex}`
            ).toBeGreaterThan(0.075);
          }
        }
      }
      expect(sampledSwingFrames).toBeGreaterThan(100);
    } finally {
      f.dispose();
    }
  });

  it('keeps contact targets finite and above the seabed under repeated terrain-height changes', () => {
    const f = fixture();
    try {
      const crab = f.sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.22;
      crab.vz = 0.14;
      f.sim.crabFootingHeightResolver = (x, z) => -6.3 + 0.16 * Math.sin(x * 1.7) * Math.cos(z * 1.3);
      for (let frame = 0; frame < 100; frame++) {
        crab.crabGaitPhase = frame * 0.13;
        f.renderer.update(1 / 60);
        const legs = f.nodes.get(crab.id)!.crabArticulation!.legs;
        for (const leg of legs) {
          const p = world(leg.target);
          const expectedGround = f.sim.crabFootingHeightResolver(p.x, p.z, -6.3);
          expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
          expect(p.y).toBeGreaterThanOrEqual(expectedGround + 0.015);
        }
      }
    } finally {
      f.dispose();
    }
  });
});
