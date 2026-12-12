import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { classifyJointLimitedWorkspaceTarget } from '../src/articulation/JointLimitedWorkspace';
import {
  hasUnitAngularSpeedSwingIntervalBound,
  hingeCoordinateAngularVelocityWorld,
  writeCrabHingePose,
  readCrabHingeCoordinate,
  readCrabHingeTwistCoordinate,
  type CrabHingeCoordinateFrame,
} from '../src/articulation/CrabHingeCoordinates';

type ProductionHinge = {
  _boneDir: THREE.Vector3;
  _swingFront: THREE.Vector3;
  _swingRight: THREE.Vector3;
  _swingUp: THREE.Vector3;
  _limits: [number, number] | null;
};

type ProductionChain = {
  chain: number[];
  constraints: Array<ProductionHinge | null>;
  name: string;
};

type ProductionSolver = {
  chains: ProductionChain[];
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
};

let disposeFixture: (() => void) | undefined;

afterEach(() => {
  disposeFixture?.();
  disposeFixture = undefined;
});

function makeProductionRig(): { solver: ProductionSolver; skeleton: THREE.Skeleton; legs: Array<{ coxaGroup: THREE.Bone; basiischiumBone: THREE.Bone; merusBone: THREE.Bone; kneeGroup: THREE.Bone; propodusBone: THREE.Bone; ankleGroup: THREE.Bone; footTipGroup: THREE.Bone; chainName: string }> } {
  const originalRandom = Math.random;
  let randomState = 41027;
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
  sim.setPopulationCounts({ crabs: 1, snails: 0, shrimp: 0, medusae: 0 });
  const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);
  const crab = sim.entities.find((entity) => entity.species === 'shore_crab')!;
  const nodes = (renderer as unknown as {
    nodes: Map<string, { group: THREE.Group; crabArticulation?: { solver: unknown } }>;
  }).nodes;
  const node = nodes.get(crab.id)!;
  if (!node?.crabArticulation) {
    renderer.destroy();
    Math.random = originalRandom;
    throw new Error('Production shore-crab articulation rig was not constructed');
  }
  const articulation = node.crabArticulation as unknown as { solver: ProductionSolver; skeleton: THREE.Skeleton; legs: Array<{ coxaGroup: THREE.Bone; basiischiumBone: THREE.Bone; merusBone: THREE.Bone; kneeGroup: THREE.Bone; propodusBone: THREE.Bone; ankleGroup: THREE.Bone; footTipGroup: THREE.Bone; chainName: string }> };
  const solver = articulation.solver;
  disposeFixture = () => {
    renderer.destroy();
    Math.random = originalRandom;
  };
  return { solver, skeleton: articulation.skeleton, legs: articulation.legs };
}

function intervalFor(limits: [number, number]): [number, number] {
  const lower = limits[0];
  const upper = limits[0] > limits[1] ? limits[1] + Math.PI * 2 : limits[1];
  return [lower, upper];
}

function distanceToPeriodicAngle(angle: number, reference: number): number {
  return Math.abs(angle - reference - Math.round((angle - reference) / (Math.PI * 2)) * Math.PI * 2);
}


type WorkspacePoint = readonly [number, number, number];

function solveDampedCartesianSystem(matrix: number[][], rhs: number[], damping: number): number[] | null {
  const augmented = matrix.map((row, index) => [...row, rhs[index]!]);
  for (let index = 0; index < 3; index++) augmented[index]![index] += damping * damping;
  for (let pivot = 0; pivot < 3; pivot++) {
    let best = pivot;
    for (let row = pivot + 1; row < 3; row++) {
      if (Math.abs(augmented[row]![pivot]!) > Math.abs(augmented[best]![pivot]!)) best = row;
    }
    if (Math.abs(augmented[best]![pivot]!) < 1e-12) return null;
    [augmented[pivot], augmented[best]] = [augmented[best]!, augmented[pivot]!];
    const divisor = augmented[pivot]![pivot]!;
    for (let column = pivot; column < 4; column++) augmented[pivot]![column] /= divisor;
    for (let row = 0; row < 3; row++) {
      if (row === pivot) continue;
      const factor = augmented[row]![pivot]!;
      for (let column = pivot; column < 4; column++) {
        augmented[row]![column] -= factor * augmented[pivot]![column]!;
      }
    }
  }
  return augmented.map((row) => row[3]!);
}

/**
 * Test-only candidate generator: multi-start from known in-bound samples,
 * followed by damped least-squares with a bounded backtracking line search.
 * Every objective/Jacobian call is an actual production-rig FK evaluation.
 */
function generateDlsWorkspaceCandidates(
  seeds: number[][],
  lower: number[],
  upper: number[],
  target: WorkspacePoint,
  evaluate: (coordinates: number[]) => WorkspacePoint,
  evaluationBudget = 96,
  residualTolerance = 0.015,
): { candidates: number[][]; bestResidual: number; bestCoordinates: number[]; evaluations: number; acceptedSteps: number } {
  let evaluations = 0;
  const residualAt = (coordinates: number[]) => {
    if (evaluations >= evaluationBudget) return Number.POSITIVE_INFINITY;
    const point = evaluate(coordinates);
    evaluations++;
    return Math.hypot(point[0] - target[0], point[1] - target[1], point[2] - target[2]);
  };
  const candidates: number[][] = [];
  let current = seeds[0]!.slice();
  let bestResidual = Number.POSITIVE_INFINITY;
  let bestCoordinates = current.slice();
  for (const seed of seeds) {
    const residual = residualAt(seed);
    if (residual < bestResidual) {
      bestResidual = residual;
      current = seed.slice();
      bestCoordinates = seed.slice();
    }
  }
  let acceptedSteps = 0;
  let damping = 0.025;
  for (let iteration = 0; iteration < 8 && evaluations < evaluationBudget; iteration++) {
    if (evaluations >= evaluationBudget) break;
    const point = evaluate(current);
    evaluations++;
    const base = Math.hypot(point[0] - target[0], point[1] - target[1], point[2] - target[2]);
    if (base < bestResidual) { bestResidual = base; bestCoordinates = current.slice(); }
    if (!Number.isFinite(base) || base <= residualTolerance) break;
    if (evaluations + 2 * current.length >= evaluationBudget) break;
    const jacobian = Array.from({ length: 3 }, () => new Array<number>(current.length).fill(0));
    const step = 1e-4;
    for (let column = 0; column < current.length; column++) {
      const plus = current.slice(), minus = current.slice();
      plus[column] = Math.min(upper[column]!, current[column]! + step);
      minus[column] = Math.max(lower[column]!, current[column]! - step);
      const positive = evaluate(plus), negative = evaluate(minus);
      evaluations += 2;
      const span = plus[column]! - minus[column]!;
      for (let axis = 0; axis < 3; axis++) {
        jacobian[axis]![column] = span > 1e-12 ? (positive[axis]! - negative[axis]!) / span : 0;
      }
    }
    const error = [target[0] - point[0], target[1] - point[1], target[2] - point[2]];
    const gram = Array.from({ length: 3 }, (_, row) =>
      Array.from({ length: 3 }, (_, column) =>
        jacobian[row]!.reduce((sum, value, index) => sum + value * jacobian[column]![index]!, 0)
      )
    );
    const dualStep = solveDampedCartesianSystem(gram, error, damping);
    if (!dualStep) { damping *= 4; continue; }
    const direction = current.map((_, index) =>
      jacobian.reduce((sum, row, axis) => sum + row[index]! * dualStep[axis]!, 0)
    );
    let accepted: number[] | null = null;
    let acceptedResidual = base;
    for (const scale of [1, 0.5, 0.25, 0.125, 0.0625]) {
      if (evaluations >= evaluationBudget) break;
      const candidate = current.map((value, index) =>
        THREE.MathUtils.clamp(value + scale * direction[index]!, lower[index]!, upper[index]!)
      );
      const residual = residualAt(candidate);
      if (residual + 1e-9 < acceptedResidual) {
        accepted = candidate;
        acceptedResidual = residual;
      }
    }
    if (!accepted) {
      damping *= 4;
      if (damping > 4) break;
      continue;
    }
    current = accepted;
    candidates.push(current.slice());
    if (acceptedResidual < bestResidual) { bestResidual = acceptedResidual; bestCoordinates = accepted.slice(); }
    acceptedSteps++;
    damping = Math.max(0.005, damping * 0.5);
    if (bestResidual <= residualTolerance) break;
  }
  return { candidates, bestResidual, bestCoordinates, evaluations, acceptedSteps };
}

describe('production crab hinge workspace certificates', () => {
  it('validates every active distal hinge frame and its operational angular-speed interval', () => {
    const { solver } = makeProductionRig();
    const reports: Array<{
      chain: string;
      coordinateIndex: number;
      lower: number;
      upper: number;
      certified: boolean;
      singularCoordinate: number | null;
    }> = [];

    for (const chain of solver.chains) {
      // The production active chain is dactyl tip -> PD -> CP -> MC -> BM.
      expect(chain.constraints).toHaveLength(chain.chain.length);
      for (let coordinateIndex = 1; coordinateIndex < chain.chain.length; coordinateIndex++) {
        const constraint = chain.constraints[coordinateIndex];
        expect(constraint, `${chain.name} coordinate ${coordinateIndex} must be a hinge`).not.toBeNull();
        if (!constraint?._limits) throw new Error(`${chain.name} coordinate ${coordinateIndex} has no hinge limits`);

        const boneIndex = chain.chain[coordinateIndex];
        const frame: CrabHingeCoordinateFrame = {
          boneDirection: constraint._boneDir.clone(),
          swingFront: constraint._swingFront.clone(),
          swingRight: constraint._swingRight.clone(),
          swingUp: constraint._swingUp.clone(),
          bindRotation: solver._bindQuats[boneIndex].clone(),
          inverseBindRotation: solver._invBindQuats[boneIndex].clone(),
        };
        const vectors = [
          frame.boneDirection,
          frame.swingFront,
          frame.swingRight,
          frame.swingUp,
        ];
        for (const vector of vectors) {
          expect(vector.length()).toBeCloseTo(1, 5);
        }
        expect(Math.abs(frame.boneDirection.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingRight.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingUp.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingRight.dot(frame.swingUp))).toBeLessThan(1e-5);

        const [lower, upper] = intervalFor(constraint._limits);
        const certified = hasUnitAngularSpeedSwingIntervalBound(frame, lower, upper);
        const antipodal = Math.atan2(
          -frame.boneDirection.dot(frame.swingUp),
          -frame.boneDirection.dot(frame.swingRight),
        );
        const firstEquivalent = Math.ceil((lower - antipodal - 1e-8) / (Math.PI * 2));
        const lastEquivalent = Math.floor((upper - antipodal + 1e-8) / (Math.PI * 2));
        const containsAntipode = firstEquivalent <= lastEquivalent;
        expect(certified).toBe(!containsAntipode);

        // Exercise the coordinate derivative from several bind-relative
        // swing/twist baselines and parent-world orientations. This is a
        // pose-rotated coordinate-map audit, not a full-leg workspace proof.
        const parentRotations = [
          new THREE.Quaternion(),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0.31, -0.47, 0.22)),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.62, 0.18, 0.51)),
        ];
        const baselineFractions = [0.2, 0.5, 0.8];
        const twistBaselines = [-0.35, 0, 0.35];

        for (const baselineFraction of baselineFractions) {
          const baselineCoordinate = THREE.MathUtils.lerp(lower, upper, baselineFraction);
          for (const twist of twistBaselines) {
            const baselineRotation = writeCrabHingePose(
              frame.bindRotation,
              frame,
              baselineCoordinate,
              twist,
            );
            for (const parentWorldRotation of parentRotations) {
              for (let sample = 0; sample <= 8; sample++) {
                const coordinate = THREE.MathUtils.lerp(lower, upper, sample / 8);
                if (distanceToPeriodicAngle(coordinate, antipodal) < 0.02) continue;
                const angularVelocity = hingeCoordinateAngularVelocityWorld(
                  baselineRotation,
                  frame,
                  coordinate,
                  parentWorldRotation,
                  1e-5,
                );
                expect(angularVelocity.length()).toBeCloseTo(1, 3);
              }
            }
          }
        }

        reports.push({
          chain: chain.name,
          coordinateIndex,
          lower: Number(lower.toFixed(6)),
          upper: Number(upper.toFixed(6)),
          certified,
          singularCoordinate: containsAntipode ? Number(antipodal.toFixed(6)) : null,
        });
      }
    }

    expect(reports).toHaveLength(8 * 4);
    expect(reports.some((entry) => entry.certified)).toBe(true);
    process.stdout.write('[CRAB_PRODUCTION_SWING_BOUNDS] ' + JSON.stringify(reports) + '\n');
  });

  it('samples proximal TC/CB forward-kinematic influence without treating it as a workspace certificate', () => {
    const { legs } = makeProductionRig();
    const leg = legs.find((candidate) => candidate.coxaGroup.name.includes('.leg.-1.1.'))!;
    expect(leg).toBeDefined();

    const worldPosition = (bone: THREE.Bone) => {
      bone.updateWorldMatrix(true, true);
      return bone.getWorldPosition(new THREE.Vector3());
    };
    const segmentLengths = () => {
      const joints = [
        leg.coxaGroup,
        leg.basiischiumBone,
        leg.merusBone,
        leg.kneeGroup,
        leg.propodusBone,
        leg.ankleGroup,
        leg.footTipGroup,
      ];
      return joints.slice(0, -1).map((joint, index) =>
        worldPosition(joint).distanceTo(worldPosition(joints[index + 1]!))
      );
    };

    const originalCoxa = leg.coxaGroup.quaternion.clone();
    const originalCb = leg.basiischiumBone.quaternion.clone();
    const baselineLengths = segmentLengths();
    const baselineTip = worldPosition(leg.footTipGroup);

    // TC is a two-DOF socket whose authored polar axis is bind-local +Z.
    // Sample both signs about two orthogonal polar directions plus a diagonal
    // direction. Each 0.10 rad excursion remains inside the 0.34 rad cone.
    // These are FK perturbations, not claims that the gait controller actuates TC.
    const tcPolarAxis = new THREE.Vector3(0, 0, 1);
    const tcPolarDirections = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(1, 1, 0).normalize(),
    ];
    for (const direction of tcPolarDirections) {
      for (const angle of [-0.10, 0.10]) {
        const candidateRotation = originalCoxa.clone().multiply(
          new THREE.Quaternion().setFromAxisAngle(direction, angle),
        );
        const candidatePolarAxis = tcPolarAxis.clone().applyQuaternion(
          originalCoxa.clone().invert().multiply(candidateRotation),
        );
        expect(candidatePolarAxis.angleTo(tcPolarAxis)).toBeLessThanOrEqual(0.34);
        leg.coxaGroup.quaternion.copy(candidateRotation);
        const tcTip = worldPosition(leg.footTipGroup);
        expect(tcTip.distanceTo(baselineTip)).toBeGreaterThan(1e-4);
        segmentLengths().forEach((length, index) => expect(length).toBeCloseTo(baselineLengths[index]!, 5));
      }
    }

    // CB is authored about local -X with an operational interval [-0.12,
    // 0.12] rad. Sample both signs at 0.10 rad.
    for (const angle of [-0.10, 0.10]) {
      leg.coxaGroup.quaternion.copy(originalCoxa);
      leg.basiischiumBone.quaternion.copy(originalCb)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0), angle));
      const cbTip = worldPosition(leg.footTipGroup);
      expect(cbTip.distanceTo(baselineTip)).toBeGreaterThan(1e-4);
      segmentLengths().forEach((length, index) => expect(length).toBeCloseTo(baselineLengths[index]!, 5));
    }

    // This verifies production hierarchy/FK sensitivity and rigid segment
    // preservation only. It does not establish joint-limit coverage,
    // target reachability, solver actuation, or global infeasibility.
  });

  it('screens distal reachability independently at representative production TC/CB poses', () => {
    const { solver, skeleton, legs } = makeProductionRig();
    const leg = legs.find((candidate) => candidate.coxaGroup.name.includes('.leg.-1.1.'))!;
    expect(leg).toBeDefined();
    const chain = solver.chains.find((candidate) => candidate.name === leg.chainName)!;
    expect(chain).toBeDefined();
    expect(chain.chain).toHaveLength(5);
    const originalCoxa = leg.coxaGroup.quaternion.clone();
    const originalCb = leg.basiischiumBone.quaternion.clone();
    const distalBones = chain.chain.slice(1).map((index) => skeleton.bones[index]!);
    const originalDistal = distalBones.map((bone) => bone.quaternion.clone());
    const worldPosition = (bone: THREE.Bone) => { bone.updateWorldMatrix(true, true); return bone.getWorldPosition(new THREE.Vector3()); };
    const baselineTip = worldPosition(leg.footTipGroup);
    const target = baselineTip.clone().add(new THREE.Vector3(0.018, 0.012, -0.009));
    const frames: CrabHingeCoordinateFrame[] = [];
    const lower: number[] = [], upper: number[] = [], leverArms: number[] = [], seed: number[] = [], twists: number[] = [];
    for (let index = 1; index < chain.chain.length; index++) {
      const constraint = chain.constraints[index];
      if (!constraint?._limits) throw new Error(chain.name + ' coordinate ' + index + ' lacks hinge limits');
      const boneIndex = chain.chain[index]!;
      const frame: CrabHingeCoordinateFrame = { boneDirection: constraint._boneDir.clone(), swingFront: constraint._swingFront.clone(), swingRight: constraint._swingRight.clone(), swingUp: constraint._swingUp.clone(), bindRotation: solver._bindQuats[boneIndex]!.clone(), inverseBindRotation: solver._invBindQuats[boneIndex]!.clone() };
      const [lo, hi] = intervalFor(constraint._limits), bone = skeleton.bones[boneIndex]!;
      frames.push(frame); lower.push(lo); upper.push(hi);
      seed.push(readCrabHingeCoordinate(bone.quaternion, frame, (lo + hi) * 0.5));
      twists.push(readCrabHingeTwistCoordinate(bone.quaternion, frame, 0));
      leverArms.push(worldPosition(leg.footTipGroup).distanceTo(worldPosition(bone)));
    }
    // Reuse the captured bind-pose coordinates as the centre of a small,
    // deterministic local seed bank. The classifier's subdivision budget is
    // not a substitute for good initial samples: proximal perturbations move
    // the endpoint while the old single seed remains unchanged. These are
    // valid in-bound FK samples, not solver-produced or certified solutions.
    const seedCandidates: number[][] = [seed.slice()];
    const seedKeys = new Set<string>([seed.map((value) => value.toFixed(6)).join(',')]);
    const addSeed = (offsets: number[]) => {
      const candidate = seed.map((value, index) =>
        THREE.MathUtils.clamp(value + offsets[index]!, lower[index]!, upper[index]!));
      const key = candidate.map((value) => value.toFixed(6)).join(',');
      if (!seedKeys.has(key)) {
        seedKeys.add(key);
        seedCandidates.push(candidate);
      }
    };
    const localOffset = 0.08;
    for (let first = 0; first < seed.length; first++) {
      for (const sign of [-1, 1]) {
        const offsets = new Array<number>(seed.length).fill(0);
        offsets[first] = sign * localOffset;
        addSeed(offsets);
      }
    }
    for (let first = 0; first < seed.length; first++) {
      for (let second = first + 1; second < seed.length; second++) {
        for (const firstSign of [-1, 1]) {
          for (const secondSign of [-1, 1]) {
            const offsets = new Array<number>(seed.length).fill(0);
            offsets[first] = firstSign * localOffset;
            offsets[second] = secondSign * localOffset;
            addSeed(offsets);
          }
        }
      }
    }

    const proximalSamples = [
      { name: 'bind', axis: null as THREE.Vector3 | null, tc: 0, cb: 0 },
      { name: 'TC+x', axis: new THREE.Vector3(1, 0, 0), tc: 0.10, cb: 0 },
      { name: 'TC-x', axis: new THREE.Vector3(1, 0, 0), tc: -0.10, cb: 0 },
      { name: 'TC+y', axis: new THREE.Vector3(0, 1, 0), tc: 0.10, cb: 0 },
      { name: 'TC-y', axis: new THREE.Vector3(0, 1, 0), tc: -0.10, cb: 0 },
      { name: 'CB+', axis: null, tc: 0, cb: 0.10 },
      { name: 'CB-', axis: null, tc: 0, cb: -0.10 },
      { name: 'TC+x/CB+', axis: new THREE.Vector3(1, 0, 0), tc: 0.10, cb: 0.10 },
    ];
    const reports: Array<{ pose: string; status: string; residual: number; evaluations: number; boxes: number; dlsResidual: number; dlsEvaluations: number; dlsAcceptedSteps: number }> = [];
    try {
      for (const pose of proximalSamples) {
        leg.coxaGroup.quaternion.copy(originalCoxa);
        if (pose.axis) leg.coxaGroup.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(pose.axis, pose.tc));
        leg.basiischiumBone.quaternion.copy(originalCb).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0), pose.cb));
        leg.coxaGroup.updateWorldMatrix(true, true);
        const evaluateCoordinates = (coordinates: number[]): WorkspacePoint => {
          for (let i = 0; i < distalBones.length; i++) distalBones[i]!.quaternion.copy(writeCrabHingePose(frames[i]!.bindRotation, frames[i]!, coordinates[i]!, twists[i]!));
          leg.coxaGroup.updateWorldMatrix(true, true);
          const point = worldPosition(leg.footTipGroup); return [point.x, point.y, point.z];
        };
        const dls = generateDlsWorkspaceCandidates(
          seedCandidates, lower, upper, [target.x, target.y, target.z], evaluateCoordinates, 96,
        );
        const result = classifyJointLimitedWorkspaceTarget({
          target: [target.x, target.y, target.z], lower, upper, leverArms,
          coordinateSpeedBounds: [1, 1, 1, 1], certificationBoundsVerified: false,
          omittedMotionBound: 0, tolerance: 0.015, maxBoxes: 256,
          seedCoordinates: [...seedCandidates, ...dls.candidates],
          evaluate: evaluateCoordinates,
        });
        expect(result.scope).toBe('distal-active-chain-at-fixed-proximal-pose');
        expect(result.status).toBe('sample-feasible');
        expect(result.bestSampleResidual).toBeLessThanOrEqual(0.015);
        expect(Number.isFinite(result.bestSampleResidual)).toBe(true);
        reports.push({ pose: pose.name, status: result.status, residual: Number(result.bestSampleResidual.toFixed(6)), evaluations: result.forwardEvaluations, boxes: result.boxesVisited, dlsResidual: Number(dls.bestResidual.toFixed(6)), dlsEvaluations: dls.evaluations, dlsAcceptedSteps: dls.acceptedSteps });
        distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
      }
    } finally {
      leg.coxaGroup.quaternion.copy(originalCoxa); leg.basiischiumBone.quaternion.copy(originalCb);
      distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
      leg.coxaGroup.updateWorldMatrix(true, true);
    }
    expect(reports).toHaveLength(proximalSamples.length);
    process.stdout.write('[CRAB_PROXIMAL_POSE_WORKSPACE_SCREEN] ' + JSON.stringify(reports) + '\n');
  });


  it('screens DLS target generalisation across all production legs and orthogonal offsets', () => {
    const { solver, skeleton, legs } = makeProductionRig();
    expect(legs).toHaveLength(8);
    const worldPosition = (bone: THREE.Bone) => {
      bone.updateWorldMatrix(true, true);
      return bone.getWorldPosition(new THREE.Vector3());
    };
    const offsets = [
      new THREE.Vector3(0.025, 0, 0),
      new THREE.Vector3(0, 0.025, 0),
      new THREE.Vector3(0, 0, -0.025),
    ];
    const reports: Array<{
      leg: string;
      offset: string;
      initialResidual: number;
      bestResidual: number;
      evaluations: number;
      acceptedSteps: number;
      classifierStatus: string;
      classifierResidual: number;
    }> = [];

    for (const leg of legs) {
      const chain = solver.chains.find((candidate) => candidate.name === leg.chainName)!;
      expect(chain).toBeDefined();
      expect(chain.chain).toHaveLength(5);
      const distalBones = chain.chain.slice(1).map((index) => skeleton.bones[index]!);
      const originalDistal = distalBones.map((bone) => bone.quaternion.clone());
      const frames: CrabHingeCoordinateFrame[] = [];
      const lower: number[] = [], upper: number[] = [], leverArms: number[] = [];
      const seed: number[] = [], twists: number[] = [];
      for (let index = 1; index < chain.chain.length; index++) {
        const constraint = chain.constraints[index];
        if (!constraint?._limits) throw new Error(chain.name + ' coordinate ' + index + ' lacks hinge limits');
        const boneIndex = chain.chain[index]!;
        const frame: CrabHingeCoordinateFrame = {
          boneDirection: constraint._boneDir.clone(),
          swingFront: constraint._swingFront.clone(),
          swingRight: constraint._swingRight.clone(),
          swingUp: constraint._swingUp.clone(),
          bindRotation: solver._bindQuats[boneIndex]!.clone(),
          inverseBindRotation: solver._invBindQuats[boneIndex]!.clone(),
        };
        const [lo, hi] = intervalFor(constraint._limits);
        const bone = skeleton.bones[boneIndex]!;
        frames.push(frame);
        lower.push(lo);
        upper.push(hi);
        seed.push(readCrabHingeCoordinate(bone.quaternion, frame, (lo + hi) * 0.5));
        twists.push(readCrabHingeTwistCoordinate(bone.quaternion, frame, 0));
        leverArms.push(worldPosition(leg.footTipGroup).distanceTo(worldPosition(bone)));
      }

      const evaluateCoordinates = (coordinates: number[]): WorkspacePoint => {
        for (let i = 0; i < distalBones.length; i++) {
          distalBones[i]!.quaternion.copy(writeCrabHingePose(
            frames[i]!.bindRotation, frames[i]!, coordinates[i]!, twists[i]!,
          ));
        }
        leg.coxaGroup.updateWorldMatrix(true, true);
        const point = worldPosition(leg.footTipGroup);
        return [point.x, point.y, point.z];
      };

      const baselineTip = worldPosition(leg.footTipGroup);
      try {
        for (const offset of offsets) {
          const targetVector = baselineTip.clone().add(offset);
          const target: WorkspacePoint = [targetVector.x, targetVector.y, targetVector.z];
          const initialPoint = evaluateCoordinates(seed);
          const initialResidual = Math.hypot(
            initialPoint[0] - target[0], initialPoint[1] - target[1], initialPoint[2] - target[2],
          );
          const dls = generateDlsWorkspaceCandidates(
            [seed], lower, upper, target, evaluateCoordinates, 96,
          );
          const classifier = classifyJointLimitedWorkspaceTarget({
            target, lower, upper, leverArms,
            coordinateSpeedBounds: [1, 1, 1, 1],
            certificationBoundsVerified: false,
            omittedMotionBound: 0,
            tolerance: 0.015,
            maxBoxes: 64,
            seedCoordinates: [seed, ...dls.candidates],
            evaluate: evaluateCoordinates,
          });
          expect(dls.bestResidual).toBeLessThanOrEqual(initialResidual + 1e-9);
          expect(Number.isFinite(dls.bestResidual)).toBe(true);
          expect(dls.evaluations).toBeLessThanOrEqual(96);
          reports.push({
            leg: leg.chainName,
            offset: offset.toArray().map((value) => Number(value.toFixed(3))).join(','),
            initialResidual: Number(initialResidual.toFixed(6)),
            bestResidual: Number(dls.bestResidual.toFixed(6)),
            evaluations: dls.evaluations,
            acceptedSteps: dls.acceptedSteps,
            classifierStatus: classifier.status,
            classifierResidual: Number(classifier.bestSampleResidual.toFixed(6)),
          });
        }
      } finally {
        distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
        leg.coxaGroup.updateWorldMatrix(true, true);
      }
    }

    expect(reports).toHaveLength(legs.length * offsets.length);
    process.stdout.write('[CRAB_DLS_LEG_TARGET_GENERALISATION] ' + JSON.stringify(reports) + '\\n');
  });


  it('generalises DLS workspace refinement across target directions at the production bind pose', () => {
    const { solver, skeleton, legs } = makeProductionRig();
    const leg = legs.find((candidate) => candidate.coxaGroup.name.includes('.leg.-1.1.'))!;
    const chain = solver.chains.find((candidate) => candidate.name === leg.chainName)!;
    expect(chain.chain).toHaveLength(5);
    const distalBones = chain.chain.slice(1).map((index) => skeleton.bones[index]!);
    const originalDistal = distalBones.map((bone) => bone.quaternion.clone());
    const worldPosition = (bone: THREE.Bone) => {
      bone.updateWorldMatrix(true, true);
      return bone.getWorldPosition(new THREE.Vector3());
    };
    const baselineTip = worldPosition(leg.footTipGroup);
    const frames: CrabHingeCoordinateFrame[] = [];
    const lower: number[] = [], upper: number[] = [], leverArms: number[] = [], seed: number[] = [], twists: number[] = [];
    for (let index = 1; index < chain.chain.length; index++) {
      const constraint = chain.constraints[index];
      if (!constraint?._limits) throw new Error(chain.name + ' coordinate ' + index + ' lacks hinge limits');
      const boneIndex = chain.chain[index]!;
      const frame: CrabHingeCoordinateFrame = {
        boneDirection: constraint._boneDir.clone(),
        swingFront: constraint._swingFront.clone(),
        swingRight: constraint._swingRight.clone(),
        swingUp: constraint._swingUp.clone(),
        bindRotation: solver._bindQuats[boneIndex]!.clone(),
        inverseBindRotation: solver._invBindQuats[boneIndex]!.clone(),
      };
      const [lo, hi] = intervalFor(constraint._limits);
      const bone = skeleton.bones[boneIndex]!;
      frames.push(frame); lower.push(lo); upper.push(hi);
      seed.push(readCrabHingeCoordinate(bone.quaternion, frame, (lo + hi) * 0.5));
      twists.push(readCrabHingeTwistCoordinate(bone.quaternion, frame, 0));
      leverArms.push(worldPosition(leg.footTipGroup).distanceTo(worldPosition(bone)));
    }
    const seeds: number[][] = [seed.slice()];
    const keys = new Set<string>([seed.map((value) => value.toFixed(6)).join(',')]);
    const addSeed = (offsets: number[]) => {
      const candidate = seed.map((value, index) =>
        THREE.MathUtils.clamp(value + offsets[index]!, lower[index]!, upper[index]!));
      const key = candidate.map((value) => value.toFixed(6)).join(',');
      if (!keys.has(key)) { keys.add(key); seeds.push(candidate); }
    };
    for (let axis = 0; axis < seed.length; axis++) {
      for (const sign of [-1, 1]) {
        const offsets = new Array<number>(seed.length).fill(0);
        offsets[axis] = sign * 0.08;
        addSeed(offsets);
      }
    }
    for (let first = 0; first < seed.length; first++) {
      for (let second = first + 1; second < seed.length; second++) {
        for (const firstSign of [-1, 1]) for (const secondSign of [-1, 1]) {
          const offsets = new Array<number>(seed.length).fill(0);
          offsets[first] = firstSign * 0.08;
          offsets[second] = secondSign * 0.08;
          addSeed(offsets);
        }
      }
    }
    const evaluateCoordinates = (coordinates: number[]): WorkspacePoint => {
      for (let index = 0; index < distalBones.length; index++) {
        distalBones[index]!.quaternion.copy(
          writeCrabHingePose(frames[index]!.bindRotation, frames[index]!, coordinates[index]!, twists[index]!),
        );
      }
      leg.coxaGroup.updateWorldMatrix(true, true);
      const point = worldPosition(leg.footTipGroup);
      return [point.x, point.y, point.z];
    };
    const offsets = [
      { name: '+X', delta: [0.012, 0, 0] },
      { name: '-X', delta: [-0.012, 0, 0] },
      { name: '+Y', delta: [0, 0.012, 0] },
      { name: '-Y', delta: [0, -0.012, 0] },
      { name: '+Z', delta: [0, 0, 0.012] },
      { name: '-Z', delta: [0, 0, -0.012] },
    ];
    const reports: Array<{ target: string; status: string; residual: number; dlsResidual: number; dlsEvaluations: number; acceptedSteps: number }> = [];
    try {
      for (const sample of offsets) {
        const target: WorkspacePoint = [
          baselineTip.x + sample.delta[0]!,
          baselineTip.y + sample.delta[1]!,
          baselineTip.z + sample.delta[2]!,
        ];
        const dls = generateDlsWorkspaceCandidates(seeds, lower, upper, target, evaluateCoordinates, 96);
        const result = classifyJointLimitedWorkspaceTarget({
          target, lower, upper, leverArms,
          coordinateSpeedBounds: [1, 1, 1, 1],
          certificationBoundsVerified: false,
          omittedMotionBound: 0,
          tolerance: 0.015,
          maxBoxes: 256,
          seedCoordinates: [...seeds, ...dls.candidates],
          evaluate: evaluateCoordinates,
        });
        expect(result.scope).toBe('distal-active-chain-at-fixed-proximal-pose');
        expect(result.status).toBe('sample-feasible');
        expect(result.bestSampleResidual).toBeLessThanOrEqual(0.015);
        reports.push({
          target: sample.name,
          status: result.status,
          residual: Number(result.bestSampleResidual.toFixed(6)),
          dlsResidual: Number(dls.bestResidual.toFixed(6)),
          dlsEvaluations: dls.evaluations,
          acceptedSteps: dls.acceptedSteps,
        });
        distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
      }
    } finally {
      distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
      leg.coxaGroup.updateWorldMatrix(true, true);
    }
    expect(reports).toHaveLength(offsets.length);
    process.stdout.write('[CRAB_DLS_TARGET_DIRECTION_GENERALISATION] ' + JSON.stringify(reports) + '\\n');
  });

  it('tracks a continuous target path with warm-started DLS under the temporal joint-step cap', () => {
    const { solver, skeleton, legs } = makeProductionRig();
    expect(legs).toHaveLength(8);
    const deltaTime = 1 / 60;
    const frameCap = Math.min(0.30, 18 * deltaTime);
    const pathOffsets = [
      [0.018, -0.004, 0],
      [0.018, -0.0024, 0],
      [0.018, -0.0008, 0],
      [0.018, 0.0008, 0],
      [0.018, 0.0024, 0],
      [0.018, 0.004, 0],
    ] as const;
    const reports: Array<{
      leg: string;
      sample: number;
      warmResidual: number;
      coldResidual: number;
      warmEvaluations: number;
      coldEvaluations: number;
      maxJointAngularStep: number;
      acceptedSteps: number;
    }> = [];
    const worldPosition = (bone: THREE.Bone) => {
      bone.updateWorldMatrix(true, true);
      return bone.getWorldPosition(new THREE.Vector3());
    };

    for (const leg of legs) {
      const chain = solver.chains.find((candidate) => candidate.name === leg.chainName)!;
      expect(chain.chain).toHaveLength(5);
      const distalBones = chain.chain.slice(1).map((index) => skeleton.bones[index]!);
      const originalDistal = distalBones.map((bone) => bone.quaternion.clone());
      const frames: CrabHingeCoordinateFrame[] = [];
      const lower: number[] = [], upper: number[] = [], seed: number[] = [], twists: number[] = [];
      for (let index = 1; index < chain.chain.length; index++) {
        const constraint = chain.constraints[index];
        if (!constraint?._limits) throw new Error(chain.name + ' coordinate ' + index + ' lacks hinge limits');
        const boneIndex = chain.chain[index]!;
        const frame: CrabHingeCoordinateFrame = {
          boneDirection: constraint._boneDir.clone(),
          swingFront: constraint._swingFront.clone(),
          swingRight: constraint._swingRight.clone(),
          swingUp: constraint._swingUp.clone(),
          bindRotation: solver._bindQuats[boneIndex]!.clone(),
          inverseBindRotation: solver._invBindQuats[boneIndex]!.clone(),
        };
        const [lo, hi] = intervalFor(constraint._limits);
        const bone = skeleton.bones[boneIndex]!;
        frames.push(frame);
        lower.push(lo);
        upper.push(hi);
        seed.push(readCrabHingeCoordinate(bone.quaternion, frame, (lo + hi) * 0.5));
        twists.push(readCrabHingeTwistCoordinate(bone.quaternion, frame, 0));
      }
      const evaluateCoordinates = (coordinates: number[]): WorkspacePoint => {
        for (let index = 0; index < distalBones.length; index++) {
          distalBones[index]!.quaternion.copy(writeCrabHingePose(
            frames[index]!.bindRotation, frames[index]!, coordinates[index]!, twists[index]!,
          ));
        }
        leg.coxaGroup.updateWorldMatrix(true, true);
        const point = worldPosition(leg.footTipGroup);
        return [point.x, point.y, point.z];
      };
      const baseline = worldPosition(leg.footTipGroup);
      let warmCoordinates = seed.slice();
      try {
        for (let sample = 0; sample < pathOffsets.length; sample++) {
          const offset = pathOffsets[sample]!;
          const target: WorkspacePoint = [
            baseline.x + offset[0],
            baseline.y + offset[1],
            baseline.z + offset[2],
          ];
          const cold = generateDlsWorkspaceCandidates([seed], lower, upper, target, evaluateCoordinates, 48, 5e-4);
          const warm = generateDlsWorkspaceCandidates([warmCoordinates], lower, upper, target, evaluateCoordinates, 48, 5e-4);
          expect(warm.bestResidual).toBeLessThanOrEqual(0.015);
          expect(cold.bestResidual).toBeLessThanOrEqual(0.015);
          expect(warm.evaluations).toBeLessThanOrEqual(48);
          expect(cold.evaluations).toBeLessThanOrEqual(48);
          warm.bestCoordinates.forEach((coordinate, index) => {
            expect(coordinate).toBeGreaterThanOrEqual(lower[index]! - 1e-8);
            expect(coordinate).toBeLessThanOrEqual(upper[index]! + 1e-8);
          });
          const maxJointAngularStep = Math.max(...warm.bestCoordinates.map((coordinate, index) =>
            writeCrabHingePose(
              frames[index]!.bindRotation, frames[index]!, coordinate, twists[index]!,
            ).angleTo(writeCrabHingePose(
              frames[index]!.bindRotation, frames[index]!, warmCoordinates[index]!, twists[index]!,
            )),
          ));
          expect(maxJointAngularStep).toBeLessThan(frameCap + 1e-5);
          reports.push({
            leg: leg.chainName,
            sample,
            warmResidual: Number(warm.bestResidual.toFixed(6)),
            coldResidual: Number(cold.bestResidual.toFixed(6)),
            warmEvaluations: warm.evaluations,
            coldEvaluations: cold.evaluations,
            maxJointAngularStep: Number(maxJointAngularStep.toFixed(6)),
            acceptedSteps: warm.acceptedSteps,
          });
          warmCoordinates = warm.bestCoordinates.slice();
        }
      } finally {
        distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
        leg.coxaGroup.updateWorldMatrix(true, true);
      }
    }
    expect(reports).toHaveLength(legs.length * pathOffsets.length);
    const warmWins = reports.filter((report) => report.warmResidual + 1e-9 < report.coldResidual).length;
    const coldWins = reports.filter((report) => report.coldResidual + 1e-9 < report.warmResidual).length;
    const warmResidualTotal = reports.reduce((sum, report) => sum + report.warmResidual, 0);
    const coldResidualTotal = reports.reduce((sum, report) => sum + report.coldResidual, 0);
    const warmEvaluationTotal = reports.reduce((sum, report) => sum + report.warmEvaluations, 0);
    const coldEvaluationTotal = reports.reduce((sum, report) => sum + report.coldEvaluations, 0);
    expect(warmWins).toBeGreaterThan(coldWins);
    expect(warmResidualTotal).toBeLessThan(coldResidualTotal);
    expect(warmEvaluationTotal).toBeLessThan(coldEvaluationTotal);

    process.stdout.write('[CRAB_DLS_WARM_START_TRAJECTORY] ' + JSON.stringify({
      deltaTime, frameCap, reports,
    }) + '\\n');
  });


  it('tracks a curved direction-changing target path with bounded warm-start DLS', () => {
    const { solver, skeleton, legs } = makeProductionRig();
    expect(legs).toHaveLength(8);
    const deltaTime = 1 / 60;
    const frameCap = Math.min(0.30, 18 * deltaTime);
    // A modest three-dimensional arc with changing direction and a return
    // segment. This probes continuation beyond the prior one-axis sweep.
    const pathOffsets = [
      [0.016, -0.004, -0.002],
      [0.018, -0.003,  0.001],
      [0.020, -0.001,  0.003],
      [0.019,  0.001,  0.002],
      [0.017,  0.003, -0.001],
      [0.015,  0.004, -0.003],
      [0.016,  0.001, -0.002],
      [0.018, -0.002,  0.000],
    ] as const;
    const reports: Array<{
      leg: string; sample: number; warmResidual: number; coldResidual: number;
      warmEvaluations: number; coldEvaluations: number; maxJointAngularStep: number;
    }> = [];
    const worldPosition = (bone: THREE.Bone) => {
      bone.updateWorldMatrix(true, true);
      return bone.getWorldPosition(new THREE.Vector3());
    };

    for (const leg of legs) {
      const chain = solver.chains.find((candidate) => candidate.name === leg.chainName)!;
      expect(chain.chain).toHaveLength(5);
      const distalBones = chain.chain.slice(1).map((index) => skeleton.bones[index]!);
      const originalDistal = distalBones.map((bone) => bone.quaternion.clone());
      const frames: CrabHingeCoordinateFrame[] = [];
      const lower: number[] = [], upper: number[] = [], seed: number[] = [], twists: number[] = [];
      for (let index = 1; index < chain.chain.length; index++) {
        const constraint = chain.constraints[index];
        if (!constraint?._limits) throw new Error(chain.name + ' coordinate ' + index + ' lacks hinge limits');
        const boneIndex = chain.chain[index]!;
        const frame: CrabHingeCoordinateFrame = {
          boneDirection: constraint._boneDir.clone(), swingFront: constraint._swingFront.clone(),
          swingRight: constraint._swingRight.clone(), swingUp: constraint._swingUp.clone(),
          bindRotation: solver._bindQuats[boneIndex]!.clone(),
          inverseBindRotation: solver._invBindQuats[boneIndex]!.clone(),
        };
        const [lo, hi] = intervalFor(constraint._limits);
        const bone = skeleton.bones[boneIndex]!;
        frames.push(frame); lower.push(lo); upper.push(hi);
        seed.push(readCrabHingeCoordinate(bone.quaternion, frame, (lo + hi) * 0.5));
        twists.push(readCrabHingeTwistCoordinate(bone.quaternion, frame, 0));
      }
      const evaluateCoordinates = (coordinates: number[]): WorkspacePoint => {
        for (let index = 0; index < distalBones.length; index++) {
          distalBones[index]!.quaternion.copy(writeCrabHingePose(
            frames[index]!.bindRotation, frames[index]!, coordinates[index]!, twists[index]!,
          ));
        }
        leg.coxaGroup.updateWorldMatrix(true, true);
        const point = worldPosition(leg.footTipGroup);
        return [point.x, point.y, point.z];
      };
      const baseline = worldPosition(leg.footTipGroup);
      let warmCoordinates = seed.slice();
      try {
        for (let sample = 0; sample < pathOffsets.length; sample++) {
          const offset = pathOffsets[sample]!;
          const target: WorkspacePoint = [
            baseline.x + offset[0], baseline.y + offset[1], baseline.z + offset[2],
          ];
          const cold = generateDlsWorkspaceCandidates([seed], lower, upper, target, evaluateCoordinates, 48, 5e-4);
          const warm = generateDlsWorkspaceCandidates([warmCoordinates], lower, upper, target, evaluateCoordinates, 48, 5e-4);
          expect(warm.bestResidual).toBeLessThanOrEqual(0.015);
          expect(cold.bestResidual).toBeLessThanOrEqual(0.015);
          expect(warm.evaluations).toBeLessThanOrEqual(48);
          expect(cold.evaluations).toBeLessThanOrEqual(48);
          warm.bestCoordinates.forEach((coordinate, index) => {
            expect(coordinate).toBeGreaterThanOrEqual(lower[index]! - 1e-8);
            expect(coordinate).toBeLessThanOrEqual(upper[index]! + 1e-8);
          });
          const maxJointAngularStep = Math.max(...warm.bestCoordinates.map((coordinate, index) =>
            writeCrabHingePose(frames[index]!.bindRotation, frames[index]!, coordinate, twists[index]!)
              .angleTo(writeCrabHingePose(
                frames[index]!.bindRotation, frames[index]!, warmCoordinates[index]!, twists[index]!,
              )),
          ));
          expect(maxJointAngularStep).toBeLessThan(frameCap + 1e-5);
          reports.push({
            leg: leg.chainName, sample,
            warmResidual: Number(warm.bestResidual.toFixed(6)),
            coldResidual: Number(cold.bestResidual.toFixed(6)),
            warmEvaluations: warm.evaluations, coldEvaluations: cold.evaluations,
            maxJointAngularStep: Number(maxJointAngularStep.toFixed(6)),
          });
          warmCoordinates = warm.bestCoordinates.slice();
        }
      } finally {
        distalBones.forEach((bone, index) => bone.quaternion.copy(originalDistal[index]!));
        leg.coxaGroup.updateWorldMatrix(true, true);
      }
    }
    expect(reports).toHaveLength(legs.length * pathOffsets.length);
    process.stdout.write('[CRAB_DLS_CURVED_WARM_START_TRAJECTORY] ' + JSON.stringify({
      deltaTime, frameCap, reports,
    }) + '\\n');
  });

});
