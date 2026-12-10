import { describe, it, expect, beforeEach } from 'vitest';
import {
  generateMorphologicalSignature,
  computeMorphologicalHydrodynamics,
  hashBoidId,
  MorphologicalSignature,
} from '../src/morphology/MorphologicalSignature';
import {
  PostureManager,
  PostureState,
  PostureInputs,
} from '../src/morphology/PostureState';
import {
  MorphologicalGrammar,
  Vertex3D,
} from '../src/morphology/MorphologicalGrammar';
import { BoidMorphologyManager } from '../src/morphology/BoidMorphologyManager';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { Boid4D } from '../src/types';
import {
  createHighResolutionHermitShellGeometry,
  createSpiralSnailShellGeometry,
  createOrganicSnailFootGeometry,
  createHighDetailCrabCarapaceGeometry,
  createHighDetailClawGeometries,
} from '../src/rendering/proceduralMorphology';
import { SPECIES_CONFIGS } from '../src/simulation/species';
import { createFishShaderMaterial } from '../src/rendering/fishShaders';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import * as THREE from 'three';

describe('Task 005 — Morphological Expression & Individual Boid Identity', () => {
  describe('1. Morphological Identity Association & Stability', () => {
    it('generates a stable, reproducible morphological signature for the same boid ID and seed', () => {
      const sig1 = generateMorphologicalSignature('boid_42', 1, 5005);
      const sig2 = generateMorphologicalSignature('boid_42', 1, 5005);

      expect(sig1).toEqual(sig2);
      expect(sig1.id).toBe('boid_42');
      expect(sig1.aspect).toBeGreaterThan(0.7);
      expect(sig1.aspect).toBeLessThan(1.5);
    });

    it('retains individual signature across multiple queries in BoidMorphologyManager', () => {
      const manager = new BoidMorphologyManager(100, 7777);
      const sigA = manager.getSignature('macro_agent_1', 0);
      const sigB = manager.getSignature('macro_agent_1', 0);

      expect(sigA).toBe(sigB); // Strict object reference identity
      expect(sigA.id).toBe('macro_agent_1');
    });

    it('binds morphology to organism ID rather than array position', () => {
      const manager = new BoidMorphologyManager(100, 5005);
      const boidA: Boid4D = {
        id: 'boid_alpha',
        x: 0, y: 0, z: 0, w: 50,
        vx: 1, vy: 0, vz: 0, vw: 0,
        speed: 1, scale: 1, speciesIndex: 1,
        regime: 'meso_schooling', swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.5, mass: 1
      };
      const boidB: Boid4D = {
        id: 'boid_beta',
        x: 1, y: 0, z: 0, w: 50,
        vx: 1, vy: 0, vz: 0, vw: 0,
        speed: 1, scale: 1, speciesIndex: 2,
        regime: 'meso_schooling', swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.5, mass: 1
      };

      // Frame 1: boidA at index 0, boidB at index 1
      manager.update([boidA, boidB], 0.016);
      const sigA1 = manager.getSignature('boid_alpha');
      const sigB1 = manager.getSignature('boid_beta');

      // Frame 2: swapped array order (e.g. after filtering / reordering)
      manager.update([boidB, boidA], 0.016);
      const sigA2 = manager.getSignature('boid_alpha');
      const sigB2 = manager.getSignature('boid_beta');

      expect(sigA1).toBe(sigA2);
      expect(sigB1).toBe(sigB2);
      expect(sigA1.id).toBe('boid_alpha');
      expect(sigB1.id).toBe('boid_beta');
    });
  });

  describe('2. Determinism and Boundedness', () => {
    it('enforces strict mathematical bounds across all morphological dimensions', () => {
      for (let i = 0; i < 50; i++) {
        const sig = generateMorphologicalSignature(i, i % 6, 12345);

        // Aspect [0.75, 1.45]
        expect(sig.aspect).toBeGreaterThanOrEqual(0.75);
        expect(sig.aspect).toBeLessThanOrEqual(1.45);

        // Body Depth [0.65, 1.40]
        expect(sig.bodyDepth).toBeGreaterThanOrEqual(0.65);
        expect(sig.bodyDepth).toBeLessThanOrEqual(1.40);

        // Taper [0.65, 1.35]
        expect(sig.taper).toBeGreaterThanOrEqual(0.65);
        expect(sig.taper).toBeLessThanOrEqual(1.35);

        // Flexibility [0.60, 1.60]
        expect(sig.flexibility).toBeGreaterThanOrEqual(0.60);
        expect(sig.flexibility).toBeLessThanOrEqual(1.60);

        // Controlled Asymmetry [-0.15, +0.15]
        expect(sig.asymmetryBias).toBeGreaterThanOrEqual(-0.15);
        expect(sig.asymmetryBias).toBeLessThanOrEqual(0.15);
      }
    });

    it('demonstrates biological parameter correlation rather than independent noise', () => {
      // High aspect (elongated) organisms should correlate with higher flexibility
      const population = Array.from({ length: 60 }, (_, i) =>
        generateMorphologicalSignature(`agent_${i}`, 0, 9999)
      );

      const elongated = population.filter((s) => s.aspect > 1.15);
      const compact = population.filter((s) => s.aspect < 0.95);

      const avgElongatedFlex =
        elongated.reduce((acc, s) => acc + s.flexibility, 0) / elongated.length;
      const avgCompactFlex =
        compact.reduce((acc, s) => acc + s.flexibility, 0) / compact.length;

      expect(avgElongatedFlex).toBeGreaterThan(avgCompactFlex);
    });
  });

  describe('3. Posture Layer Separation & Temporal Continuity (Hysteresis)', () => {
    let signature: MorphologicalSignature;

    beforeEach(() => {
      signature = generateMorphologicalSignature(1, 0, 4321);
    });

    it('creates a distinct default posture separated from morphological signature', () => {
      const posture = PostureManager.createDefaultPosture(signature);

      expect(posture.compression).toBe(0.0);
      expect(posture.twist).toBe(0.0);
      expect(posture.propulsionTension).toBe(0.0);
      // Neutral posture is anatomically straight; individual curvature bias
      // is reserved for active turning rather than embedded in the rest pose.
      expect(posture.curvature).toBe(0.0);
      // Neutral wave phase is deterministic and starts without a stroke.
      const posture2 = PostureManager.createDefaultPosture(signature);
      expect(posture.wavePhase).toBe(0.0);
      expect(posture.wavePhase).toBe(posture2.wavePhase);
    });

    it('prevents instantaneous frame snapping using multi-scalar temporal hysteresis', () => {
      const posture = PostureManager.createDefaultPosture(signature);
      const inputs: PostureInputs = {
        speed: 3.5,
        maxSpeed: 4.5,
        accelerationMagnitude: 2.5,
        turnCurvature: 1.0, // Hard right turn requested
        verticalPitch: 0.2,
      };

      const target = PostureManager.computeTargetPosture(inputs, signature);
      expect(target.curvature).toBeGreaterThan(0.4);

      // Advance by small timestep dt = 0.016s
      const initialCurvature = posture.curvature;
      PostureManager.updatePostureHysteresis(posture, target, 0.016, signature, 3.5);

      // Posture should move smoothly towards target without instant jump
      expect(posture.curvature).toBeGreaterThan(initialCurvature);
      expect(posture.curvature).toBeLessThan(target.curvature);

      // Multiple frames converge smoothly towards target
      for (let f = 0; f < 30; f++) {
        PostureManager.updatePostureHysteresis(posture, target, 0.016, signature, 3.5);
      }
      expect(posture.curvature).toBeCloseTo(target.curvature, 1);
    });
  });

  describe('4. Locomotion & Behaviour Coupling', () => {
    let signature: MorphologicalSignature;

    beforeEach(() => {
      signature = generateMorphologicalSignature(1, 0, 4321);
    });

    it('responds to acceleration with axial spring compression and propulsion tension', () => {
      const cruiseInputs: PostureInputs = {
        speed: 2.0,
        maxSpeed: 4.0,
        accelerationMagnitude: 0.1,
        turnCurvature: 0.0,
        verticalPitch: 0.0,
        isBursting: false,
      };

      const burstInputs: PostureInputs = {
        speed: 4.2,
        maxSpeed: 4.0,
        accelerationMagnitude: 3.5,
        turnCurvature: 0.0,
        verticalPitch: 0.0,
        isBursting: true,
      };

      const cruiseTarget = PostureManager.computeTargetPosture(cruiseInputs, signature);
      const burstTarget = PostureManager.computeTargetPosture(burstInputs, signature);

      expect(burstTarget.propulsionTension).toBeGreaterThan(cruiseTarget.propulsionTension);
      expect(burstTarget.compression).toBeGreaterThan(cruiseTarget.compression);
    });

    it('responds to turning curvature with body bending and banking roll', () => {
      const leftTurnInputs: PostureInputs = {
        speed: 2.5,
        maxSpeed: 4.0,
        accelerationMagnitude: 0.5,
        turnCurvature: -1.2, // Left turn
        verticalPitch: 0.0,
      };

      const rightTurnInputs: PostureInputs = {
        speed: 2.5,
        maxSpeed: 4.0,
        accelerationMagnitude: 0.5,
        turnCurvature: 1.2, // Right turn
        verticalPitch: 0.0,
      };

      const leftTarget = PostureManager.computeTargetPosture(leftTurnInputs, signature);
      const rightTarget = PostureManager.computeTargetPosture(rightTurnInputs, signature);

      expect(leftTarget.curvature).toBeLessThan(0);
      expect(rightTarget.curvature).toBeGreaterThan(0);
      expect(leftTarget.bankAngle).toBeGreaterThan(0); // Banking roll opposite
      expect(rightTarget.bankAngle).toBeLessThan(0);
    });
  });

  describe('5. Procedural Morphological Grammar Evaluation', () => {
    it('evaluates local vertex deformation consistently and stably without singularities', () => {
      const signature = generateMorphologicalSignature(10, 0, 8888);
      const posture = PostureManager.createDefaultPosture(signature);

      const testVertices: Vertex3D[] = [
        { x: -0.7, y: 0.05, z: 0.0 }, // Posterior
        { x: 0.0, y: 0.15, z: 0.05 }, // Center mass
        { x: 0.7, y: 0.04, z: 0.0 },  // Anterior
      ];

      testVertices.forEach((v) => {
        const deformed = MorphologicalGrammar.evaluateVertex(v, signature, posture);

        expect(Number.isFinite(deformed.x)).toBe(true);
        expect(Number.isFinite(deformed.y)).toBe(true);
        expect(Number.isFinite(deformed.z)).toBe(true);
        expect(Math.abs(deformed.x)).toBeLessThan(2.5);
        expect(Math.abs(deformed.y)).toBeLessThan(1.5);
        expect(Math.abs(deformed.z)).toBeLessThan(1.5);
      });
    });

    it('generates valid GLSL grammar function containing all morphological primitives', () => {
      const glsl = MorphologicalGrammar.getGLSLGrammarFunction();

      expect(glsl).toContain('vec3 applyMorphologicalGrammar');
      expect(glsl).toContain('morph.x'); // Aspect
      expect(glsl).toContain('morph.y'); // Body depth
      expect(glsl).toContain('morph.z'); // Taper
      expect(glsl).toContain('sig.w');   // Asymmetry bias
      expect(glsl).toContain('post.x');  // Curvature
      expect(glsl).toContain('post.y');  // Compression
    });
  });

  describe('6. Population Morphological Diversity', () => {
    it('produces significant diversity in aspect, body depth, and asymmetry across 50 boids', () => {
      const manager = new BoidMorphologyManager(50, 4242);
      const aspects: number[] = [];
      const depths: number[] = [];
      const asymmetries: number[] = [];

      for (let i = 0; i < 50; i++) {
        const sig = manager.getSignature(i, i % 6);
        aspects.push(sig.aspect);
        depths.push(sig.bodyDepth);
        asymmetries.push(sig.asymmetryBias);
      }

      const minAspect = Math.min(...aspects);
      const maxAspect = Math.max(...aspects);
      const minDepth = Math.min(...depths);
      const maxDepth = Math.max(...depths);

      // Verify meaningful variance
      expect(maxAspect - minAspect).toBeGreaterThan(0.35);
      expect(maxDepth - minDepth).toBeGreaterThan(0.35);

      // Verify both left-biased and right-biased asymmetries exist
      const leftBiased = asymmetries.filter((a) => a < -0.02);
      const rightBiased = asymmetries.filter((a) => a > 0.02);
      expect(leftBiased.length).toBeGreaterThan(5);
      expect(rightBiased.length).toBeGreaterThan(5);
    });

    it('updates population instanced buffer attributes efficiently', () => {
      const manager = new BoidMorphologyManager(20, 1111);
      const mockBoids: Boid4D[] = Array.from({ length: 20 }, (_, i) => ({
        id: `mock_${i}`,
        x: i * 0.5,
        y: 0,
        z: 0,
        w: 50,
        vx: 1.5,
        vy: 0.1,
        vz: 0.2,
        vw: 0,
        speed: 1.52,
        scale: 1.0,
        speciesIndex: i % 4,
        regime: 'meso_schooling' as const,
        mass: 1.0,
        isBursting: i % 5 === 0,
        swimPhase: 0,
        temporalAlpha: 1.0,
        bioluminescence: 0.5,
      }));

      manager.update(mockBoids, 0.016, { x: 0.2, y: 0.0, z: -0.1 });

      // Instanced buffer arrays populated
      expect(manager.attrMorphology[0]).toBeGreaterThan(0.7); // Boid 0 aspect
      expect(manager.attrPosture[3]).toBeGreaterThan(0.02); // Smoothed propulsion tension responds without snapping to target
      expect(manager.attrWavePhase[0]).toBeDefined();

      const telem = manager.getBoidTelemetry(0);
      expect(telem).not.toBeNull();
      expect(telem?.signature.id).toBe('mock_0');
    });

    it('modulates posture tension and compression based on linked ecological behaviourType', () => {
      const manager = new BoidMorphologyManager(20, 2222);
      const boidRest: Boid4D = {
        id: 'boid_rest',
        x: 0, y: 0, z: 0, w: 50,
        vx: 1.0, vy: 0, vz: 0, vw: 0,
        speed: 1.0, scale: 1.0, speciesIndex: 0,
        regime: 'macro_pelagic', swimPhase: 0, temporalAlpha: 1.0, bioluminescence: 0.5, mass: 1,
        behaviourType: 'rest',
        isBursting: false,
      };
      const boidFlee: Boid4D = {
        id: 'boid_flee',
        x: 1, y: 0, z: 0, w: 50,
        vx: 1.0, vy: 0, vz: 0, vw: 0,
        speed: 1.0, scale: 1.0, speciesIndex: 0,
        regime: 'macro_pelagic', swimPhase: 0, temporalAlpha: 1.0, bioluminescence: 0.5, mass: 1,
        behaviourType: 'flee',
        isBursting: true,
      };

      // Run multiple iterations so hysteresis converges toward target posture
      for (let step = 0; step < 20; step++) {
        manager.update([boidRest, boidFlee], 0.016);
      }

      const telemRest = manager.getBoidTelemetry('boid_rest');
      const telemFlee = manager.getBoidTelemetry('boid_flee');

      expect(telemFlee!.posture.propulsionTension).toBeGreaterThan(telemRest!.posture.propulsionTension);
      expect(telemRest!.posture.compression).toBeLessThan(telemFlee!.posture.compression);
    });
  });

  describe('5. Gastropod Snail Shell Geometry & Completeness', () => {
    it('creates complete 3D spiral shell geometry with outward-facing normals (no backface culling half-shell cut)', () => {
      for (const isNerite of [true, false]) {
        const geo = createSpiralSnailShellGeometry(isNerite);
        expect(geo.attributes.position.count).toBeGreaterThan(500);
        expect(geo.index!.count).toBeGreaterThan(1500);

        // Verify bounding box sits above foot (no negative Y burial)
        geo.computeBoundingBox();
        const bbox = geo.boundingBox!;
        expect(bbox.min.y).toBeGreaterThanOrEqual(0.05);
        expect(bbox.max.y).toBeGreaterThan(bbox.min.y);

        // Verify horizontal centering
        const centerX = (bbox.min.x + bbox.max.x) * 0.5;
        expect(Math.abs(centerX)).toBeLessThan(0.05);

        // Verify all vertex normals are valid, finite, and non-zero
        const norm = geo.attributes.normal;
        for (let i = 0; i < norm.count; i++) {
          const nx = norm.getX(i);
          const ny = norm.getY(i);
          const nz = norm.getZ(i);
          expect(Number.isFinite(nx)).toBe(true);
          expect(Number.isFinite(ny)).toBe(true);
          expect(Number.isFinite(nz)).toBe(true);
          const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
          expect(len).toBeCloseTo(1.0, 2);
        }

        // Verify shell triangle winding points normals outward away from spiral tube centerline
        const sPos = geo.attributes.position;
        const radSegs = 24;
        const stride = radSegs + 1;
        let outwardSum = 0;
        let sampleCount = 0;
        for (let it = 12; it <= 64; it += 10) {
          const ringCenter = new THREE.Vector3();
          for (let ir = 0; ir < radSegs; ir++) {
            ringCenter.add(new THREE.Vector3().fromBufferAttribute(sPos, it * stride + ir));
          }
          ringCenter.divideScalar(radSegs);
          for (let ir = 0; ir < radSegs; ir++) {
            const p = new THREE.Vector3().fromBufferAttribute(sPos, it * stride + ir);
            const n = new THREE.Vector3().fromBufferAttribute(norm, it * stride + ir);
            outwardSum += n.dot(p.sub(ringCenter).normalize());
            sampleCount++;
          }
        }
        expect(outwardSum / sampleCount).toBeGreaterThan(0.9);
      }
    });

    it('snail foot sole rests on substrate at y >= 0 with outward dorsal and downward ventral normals', () => {
      const foot = createOrganicSnailFootGeometry();
      foot.computeBoundingBox();
      const bbox = foot.boundingBox!;
      expect(bbox.min.y).toBeGreaterThanOrEqual(0.0);
      expect(bbox.max.y).toBeGreaterThan(0.15);
      expect(bbox.max.z).toBeGreaterThanOrEqual(0.45);
      expect(bbox.min.z).toBeLessThanOrEqual(-0.4);

      const pos = foot.getAttribute('position');
      const norm = foot.getAttribute('normal');
      let topSum = 0;
      let topCount = 0;
      let soleSum = 0;
      let soleCount = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.1) {
          topSum += norm.getY(i);
          topCount++;
        } else if (pos.getY(i) < 0.01) {
          soleSum += norm.getY(i);
          soleCount++;
        }
      }
      expect(topCount).toBeGreaterThan(50);
      expect(topSum / topCount).toBeGreaterThan(0.6);
      expect(soleCount).toBeGreaterThan(50);
      expect(soleSum / soleCount).toBeLessThan(-0.7);

      // Verify lateral seam (ir = 0 and ir = 24) is watertight with identical positions & colors
      const col = foot.getAttribute('color');
      const stride = 25;
      for (let iz = 0; iz <= 32; iz++) {
        const i0 = iz * stride;
        const iEnd = i0 + 24;
        expect(pos.getX(i0)).toBeCloseTo(pos.getX(iEnd), 5);
        expect(pos.getY(i0)).toBeCloseTo(pos.getY(iEnd), 5);
        expect(pos.getZ(i0)).toBeCloseTo(pos.getZ(iEnd), 5);
        expect(col.getX(i0)).toBeCloseTo(col.getX(iEnd), 5);
      }
    });

    it('renders visible snail head, snout, eye, and foot meshes with flush glass and sand alignment', () => {
      const boidSim = new BoidSimulation4D(42);
      const floraStub = { width: 512, height: 256, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
      const sim = new MicroFaunaSimulation(boidSim, floraStub);
      sim.setPopulationCounts({ crabs: 0, snails: 2, shrimp: 0, medusae: 0 });

      const sandSnail = sim.entities.find((e) => e.attachedSurface === 'sand')!;
      const glassSnail = sim.entities.find((e) => e.attachedSurface === 'front_glass')!;
      expect(sandSnail).toBeDefined();
      expect(glassSnail).toBeDefined();

      // Advance simulation so glass and sand headings converge cleanly
      glassSnail.targetX = glassSnail.x + 2.0;
      glassSnail.targetY = glassSnail.y + 1.0;
      sandSnail.targetX = sandSnail.x + 1.5;
      sandSnail.targetZ = sandSnail.z + 2.0;
      for (let i = 0; i < 60; i++) {
        sim.update(1 / 60, 0.25);
      }

      // Check YXZ glass Euler keeps sole (-Y) pressed to +Z glass and head (+Z) aligned with (vx, vy)
      const glassEuler = new THREE.Euler(glassSnail.pitch, glassSnail.rotationY, glassSnail.roll, 'YXZ');
      const glassSole = new THREE.Vector3(0, -1, 0).applyEuler(glassEuler);
      const glassHeadDir = new THREE.Vector3(0, 0, 1).applyEuler(glassEuler);
      expect(glassSole.z).toBeGreaterThan(0.99);
      const vLenGlass = Math.hypot(glassSnail.vx, glassSnail.vy) || 1;
      expect(glassHeadDir.x * (glassSnail.vx / vLenGlass) + glassHeadDir.y * (glassSnail.vy / vLenGlass)).toBeGreaterThan(0.95);

      // Check sand snail head (+Z) aligns with horizontal velocity (vx, vz)
      const sandEuler = new THREE.Euler(sandSnail.pitch, sandSnail.rotationY, sandSnail.roll, 'YXZ');
      const sandHeadDir = new THREE.Vector3(0, 0, 1).applyEuler(sandEuler);
      const vLenSand = Math.hypot(sandSnail.vx, sandSnail.vz) || 1;
      expect(sandHeadDir.x * (sandSnail.vx / vLenSand) + sandHeadDir.z * (sandSnail.vz / vLenSand)).toBeGreaterThan(0.9);

      const scene = new THREE.Scene();
      const renderer = new MicroFaunaRenderer(scene, sim);
      renderer.update(1 / 60);

      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          group: THREE.Group;
          foot?: THREE.Mesh;
          snailHead?: THREE.Group;
          shell?: THREE.Mesh;
          leftTentacle?: THREE.Mesh;
          rightTentacle?: THREE.Mesh;
        }>;
      }).nodes;
      for (const s of [sandSnail, glassSnail]) {
        const node = nodes.get(s.id)!;
        expect(node.foot).toBeInstanceOf(THREE.Mesh);
        expect(node.shell).toBeInstanceOf(THREE.Mesh);
        const footMat = node.foot!.material as THREE.MeshStandardMaterial;
        expect(footMat.side).toBe(THREE.DoubleSide);
        expect(footMat.transparent).toBe(false);
        expect(footMat.depthWrite).toBe(true);
        expect(node.foot!.geometry.getAttribute('color')).toBeDefined();

        expect(node.snailHead).toBeInstanceOf(THREE.Group);
        expect(node.snailHead!.children.length).toBeGreaterThanOrEqual(6);
        for (const child of node.snailHead!.children) {
          if (child instanceof THREE.Mesh) {
            const cMat = child.material as THREE.MeshStandardMaterial;
            expect(cMat.transparent).toBe(false);
            if (cMat.vertexColors) {
              expect(child.geometry.getAttribute('color')).toBeDefined();
            }
          }
        }

        // Verify cephalic tentacles sweep symmetrically outward (-Y for -X left, +Y for +X right)
        expect(node.leftTentacle!.rotation.y).toBeLessThan(-0.2);
        expect(node.rightTentacle!.rotation.y).toBeGreaterThan(0.2);

        // Verify authentic gastropod proportions: foot + head emerge clearly ahead & tail behind the shell
        node.group.updateMatrixWorld(true);
        const footBox = new THREE.Box3().setFromBufferAttribute(
          node.foot!.geometry.getAttribute('position') as THREE.BufferAttribute
        );
        const shellGeoBox = new THREE.Box3().setFromBufferAttribute(
          node.shell!.geometry.getAttribute('position') as THREE.BufferAttribute
        );
        const shellMinY = shellGeoBox.min.y * node.shell!.scale.y + node.shell!.position.y;
        const shellMaxY = shellGeoBox.max.y * node.shell!.scale.y + node.shell!.position.y;
        const shellMinZ = shellGeoBox.min.z * node.shell!.scale.z + node.shell!.position.z;
        const shellMaxZ = shellGeoBox.max.z * node.shell!.scale.z + node.shell!.position.z;
        expect(shellMinY).toBeGreaterThanOrEqual(0.03);
        expect(shellMaxY).toBeGreaterThan(footBox.max.y + 0.15);
        expect(footBox.min.z).toBeLessThan(shellMinZ - 0.04);
        expect(footBox.max.z).toBeGreaterThan(shellMaxZ + 0.12);
        expect(node.snailHead!.position.z).toBeGreaterThan(shellMaxZ + 0.02);
      }

      expect(glassSnail.z).toBeGreaterThanOrEqual(6.05);

      renderer.destroy();
    });

    it('exposes top-side snail bodies across default foreground sand and side-glass snails', () => {
      const boidSim = new BoidSimulation4D(42);
      const floraStub = { width: 512, height: 256, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
      const sim = new MicroFaunaSimulation(boidSim, floraStub);
      const snails = sim.entities.filter((e) => e.category === 'snail');
      expect(snails.length).toBeGreaterThanOrEqual(4);

      const leftGlass = snails.find((e) => e.attachedSurface === 'left_glass')!;
      expect(leftGlass).toBeDefined();
      leftGlass.targetY = leftGlass.y + 1.2;
      leftGlass.targetZ = leftGlass.z - 1.5;

      for (let i = 0; i < 60; i++) {
        sim.update(1 / 60, 0.25);
      }

      const lgEuler = new THREE.Euler(leftGlass.pitch, leftGlass.rotationY, leftGlass.roll, 'YXZ');
      const lgSole = new THREE.Vector3(0, -1, 0).applyEuler(lgEuler);
      const lgTop = new THREE.Vector3(0, 1, 0).applyEuler(lgEuler);
      expect(lgSole.x).toBeLessThan(-0.99);
      expect(lgTop.x).toBeGreaterThan(0.99);

      const frontCamPos = new THREE.Vector3(0, 1.8, 26.5);
      let dorsalVisibleCount = 0;
      for (const s of snails) {
        const eul = new THREE.Euler(s.pitch, s.rotationY, s.roll, 'YXZ');
        const topDir = new THREE.Vector3(0, 1, 0).applyEuler(eul);
        const camDir = frontCamPos.clone().sub(new THREE.Vector3(s.x, s.y, s.z)).normalize();
        if (topDir.dot(camDir) > 0.25) dorsalVisibleCount++;
      }
      expect(dorsalVisibleCount).toBeGreaterThanOrEqual(3);
    });

    it('crab carapace geometry has outward-facing dorsal and ventral normals', () => {
      const carapace = createHighDetailCrabCarapaceGeometry();
      const pos = carapace.getAttribute('position');
      const norm = carapace.getAttribute('normal');

      let topNormYSum = 0;
      let topCount = 0;
      let botNormYSum = 0;
      let botCount = 0;

      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.08) {
          topNormYSum += norm.getY(i);
          topCount++;
        } else if (pos.getY(i) < -0.02) {
          botNormYSum += norm.getY(i);
          botCount++;
        }
      }

      // Dorsal apex normals must point upward (+Y)
      expect(topCount).toBeGreaterThan(500);
      expect(topNormYSum / topCount).toBeGreaterThan(0.7);

      // Ventral underbelly normals must point downward (-Y)
      expect(botCount).toBeGreaterThan(500);
      expect(botNormYSum / botCount).toBeLessThan(-0.7);
    });

    it('crab claw propodus and dactylus have outward-facing surface normals', () => {
      const { propodus, dactylus } = createHighDetailClawGeometries();

      for (const geo of [propodus, dactylus]) {
        const p = geo.getAttribute('position');
        const n = geo.getAttribute('normal');
        let outwardDotSum = 0;
        for (let i = 0; i < p.count; i++) {
          const px = p.getX(i);
          const py = p.getY(i);
          const nx = n.getX(i);
          const ny = n.getY(i);
          const rad = Math.hypot(px, py);
          if (rad > 0.001) {
            outwardDotSum += (px * nx + py * ny) / rad;
          }
        }
        const avgDot = outwardDotSum / p.count;
        expect(avgDot).toBeGreaterThan(0.5);
      }
    });

    it('builds a grounded conical marine hermit shell with finite outward normals and vertex colors', () => {
      const hermitShell = createHighResolutionHermitShellGeometry();
      const pos = hermitShell.getAttribute('position');
      const norm = hermitShell.getAttribute('normal');
      const col = hermitShell.getAttribute('color');

      expect(col).toBeDefined();
      expect(col.count).toBe(pos.count);

      for (let i = 0; i < norm.count; i++) {
        const nx = norm.getX(i);
        const ny = norm.getY(i);
        const nz = norm.getZ(i);
        expect(Number.isFinite(nx)).toBe(true);
        expect(Number.isFinite(ny)).toBe(true);
        expect(Number.isFinite(nz)).toBe(true);
        expect(Math.hypot(nx, ny, nz)).toBeGreaterThan(0.95);
      }

      const radialSegments = 26;
      const steps = 108;
      const stride = radialSegments + 1;
      let dotSum = 0;
      let count = 0;
      for (let i = 1; i <= steps; i++) {
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (let j = 0; j < radialSegments; j++) {
          const idx = i * stride + j;
          cx += pos.getX(idx);
          cy += pos.getY(idx);
          cz += pos.getZ(idx);
        }
        cx /= radialSegments;
        cy /= radialSegments;
        cz /= radialSegments;
        for (let j = 0; j < radialSegments; j++) {
          const idx = i * stride + j;
          const vx = pos.getX(idx) - cx;
          const vy = pos.getY(idx) - cy;
          const vz = pos.getZ(idx) - cz;
          const len = Math.hypot(vx, vy, vz);
          if (len > 1e-5) {
            dotSum += (vx * norm.getX(idx) + vy * norm.getY(idx) + vz * norm.getZ(idx)) / len;
            count++;
          }
        }
      }
      expect(dotSum / count).toBeGreaterThan(0.9);

      hermitShell.computeBoundingBox();
      const box = hermitShell.boundingBox!;
      expect(box.min.y).toBeGreaterThanOrEqual(0.0);
      expect(box.min.y).toBeLessThanOrEqual(0.05);
      expect(box.max.z - box.min.z).toBeGreaterThan(0.5);
    });

    it('seats hermit crab conical shell snugly around the cephalic shield without floating', () => {
      const boidSim = new BoidSimulation4D(42);
      const floraStub = { width: 512, height: 256, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
      const sim = new MicroFaunaSimulation(boidSim, floraStub);
      sim.setPopulationCounts({ crabs: 4, snails: 0, shrimp: 0, medusae: 0 });

      const scene = new THREE.Scene();
      const renderer = new MicroFaunaRenderer(scene, sim);

      const hermit = sim.entities.find((e) => e.species === 'hermit_crab')!;
      hermit.x = 0;
      hermit.y = 0;
      hermit.z = 0;
      hermit.rotationY = 0;
      hermit.pitch = 0;
      hermit.roll = 0;
      hermit.state = 'foraging';
      renderer.update(1 / 60);

      const nodes = (renderer as unknown as {
        nodes: Map<
          string,
          {
            group: THREE.Group;
            shell?: THREE.Mesh;
            hermitShell?: THREE.Mesh;
            leftClaw?: THREE.Group;
            rightClaw?: THREE.Group;
          }
        >;
      }).nodes;
      const node = nodes.get(hermit.id)!;
      node.group.position.set(0, 0, 0);
      node.group.rotation.set(0, 0, 0);
      node.group.scale.set(1, 1, 1);
      node.group.updateMatrixWorld(true);

      const shellBox = new THREE.Box3().setFromObject(node.hermitShell!);
      const carapaceBox = new THREE.Box3().setFromObject(node.shell!);
      const leftClawBox = new THREE.Box3().setFromObject(node.leftClaw!);
      const rightClawBox = new THREE.Box3().setFromObject(node.rightClaw!);

      // Shell belly sits low alongside carapace with zero vertical air gap underneath
      expect(shellBox.min.y).toBeLessThanOrEqual(carapaceBox.min.y + 0.04);
      expect(shellBox.min.y).toBeLessThan(carapaceBox.max.y * 0.4);
      // Conical spire trails cleanly behind the carapace while mouth overlaps anterior shield
      expect(shellBox.min.z).toBeLessThan(carapaceBox.min.z - 0.25);
      expect(shellBox.max.z).toBeGreaterThan(carapaceBox.min.z + 0.15);
      // Asymmetric crusher right claw extends further and stands clear of deep floor clipping
      expect(rightClawBox.max.z).toBeGreaterThan(leftClawBox.max.z);
      expect(rightClawBox.min.y).toBeGreaterThan(-0.04);

      renderer.destroy();
    });
  });

  describe('7. Option 3 Evo-Devo Bauplans, Lighthill Gaits & Hydrodynamic Coupling', () => {
    it('differentiates species bauplans, Gielis cross-sections, and locomotion regimes across all 6 species', () => {
      const sigs = [0, 1, 2, 3, 4, 5].map((sp) =>
        generateMorphologicalSignature(`sp_${sp}`, sp, 5005)
      );

      // Celestial Ray (1) has Mobuliform wing flare & regime 1
      expect(sigs[1].locomotionRegime).toBe(1);
      expect(sigs[1].lateralWingFlare).toBeGreaterThan(1.3);
      expect(sigs[1].bauplanName).toContain('Mobuliform');

      // Azure Discus (4) has compressed disc bodyDepth & Amiiform regime 3
      expect(sigs[4].locomotionRegime).toBe(3);
      expect(sigs[4].dorsalVentralKeel).toBeGreaterThan(0.7);
      expect(sigs[4].bodyDepth).toBeGreaterThan(sigs[2].bodyDepth);

      // Neon Tetra (2) has high aspect fusiform bauplan
      expect(sigs[2].aspect).toBeGreaterThan(sigs[4].aspect);
      expect(sigs[2].iridescenceBase).toBeGreaterThan(0.8);

      // Bioluminescent Tang (5) has high photophore density & nocturnal bars
      expect(sigs[5].photophoreBase).toBeGreaterThan(0.8);
      expect(sigs[5].eidonomyPattern).toBe(3);
    });

    it('evaluates Gielis + Lighthill EBT deformations stably across all 4 locomotion regimes without NaNs', () => {
      const glsl = MorphologicalGrammar.getGLSLGrammarFunction();
      expect(glsl).toContain('vec3 applyMorphologicalGrammarEx');
      expect(glsl).toContain('bauplan.x');
      expect(glsl).toContain('gielis.y');

      const sampleVerts: Vertex3D[] = [
        { x: -0.78, y: 0.02, z: 0.0 },
        { x: 0.0, y: 0.22, z: 0.0 },
        { x: 0.0, y: 0.0, z: 0.22 },
        { x: 0.78, y: 0.03, z: 0.01 },
      ];

      for (let sp = 0; sp < 6; sp++) {
        const sig = generateMorphologicalSignature(`regime_${sp}`, sp, 7070);
        const posture = PostureManager.createDefaultPosture(sig);
        posture.propulsionTension = 0.85;
        posture.ecoPlasticity = 0.9;
        posture.wavePhase = 1.25;

        for (const v of sampleVerts) {
          const out = MorphologicalGrammar.evaluateVertex(v, sig, posture);
          expect(Number.isFinite(out.x)).toBe(true);
          expect(Number.isFinite(out.y)).toBe(true);
          expect(Number.isFinite(out.z)).toBe(true);
          expect(Math.abs(out.x)).toBeLessThan(3.0);
          expect(Math.abs(out.y)).toBeLessThan(2.0);
          expect(Math.abs(out.z)).toBeLessThan(2.0);
        }
      }
    });

    it('couples Strouhal kinematics, chromatophore flush, and biome eco-plasticity via BoidMorphologyManager', () => {
      const manager = new BoidMorphologyManager(10, 5005);
      const boidFear: Boid4D = {
        id: 'boid_fear',
        x: 0, y: 0, z: 0, w: 75,
        vx: 3.5, vy: 0.2, vz: 0.4, vw: 0,
        speed: 3.53, scale: 1.0, speciesIndex: 5,
        regime: 'meso_schooling', swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.6, mass: 1,
        behaviourType: 'flee',
        fearDrive: 0.9,
        isBursting: true,
      };
      const boidCalm: Boid4D = {
        id: 'boid_calm',
        x: 2, y: 0, z: 0, w: 25,
        vx: 0.8, vy: 0, vz: 0, vw: 0,
        speed: 0.8, scale: 1.0, speciesIndex: 1,
        regime: 'macro_pelagic', swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.3, mass: 12,
        behaviourType: 'rest',
        fearDrive: 0.05,
        isBursting: false,
      };

      for (let step = 0; step < 30; step++) {
        manager.update([boidFear, boidCalm], 0.05, { x: 0.1, y: 0, z: 0 }, 0.85);
      }

      const fearTelem = manager.getBoidTelemetry('boid_fear')!;
      const calmTelem = manager.getBoidTelemetry('boid_calm')!;

      expect(fearTelem.strouhalNumber).toBeGreaterThan(calmTelem.strouhalNumber);
      expect(fearTelem.posture.chromatophoreFlush).toBeGreaterThan(0.5);
      expect(calmTelem.posture.chromatophoreFlush).toBeLessThan(0.0);
      expect(fearTelem.ecoPlasticity).toBeGreaterThan(0.4);
      expect(fearTelem.chromatophoreState).toContain('Flash');
      expect(manager.attrBauplan[0]).toBeDefined();
      expect(manager.attrGielis[0]).toBeGreaterThan(0);
      expect(manager.attrEidonomy[0]).toBeGreaterThanOrEqual(0);
    });

    it('propagates bounded hydrodynamic coefficients into BoidSimulation4D integration', () => {
      const raySig = generateMorphologicalSignature('ray_1', 1, 5005);
      const tetraSig = generateMorphologicalSignature('tetra_1', 2, 5005);

      const rayHydro = computeMorphologicalHydrodynamics(raySig);
      const tetraHydro = computeMorphologicalHydrodynamics(tetraSig);

      expect(rayHydro.glideEfficiency).toBeGreaterThan(tetraHydro.glideEfficiency);
      expect(tetraHydro.turnAuthority).toBeGreaterThan(rayHydro.turnAuthority);
      expect(rayHydro.dragCoefficient).toBeGreaterThanOrEqual(0.12);
      expect(rayHydro.dragCoefficient).toBeLessThanOrEqual(0.42);

      const sim = new BoidSimulation4D(42);
      for (let i = 0; i < 15; i++) {
        sim.update(0.033);
      }
      for (const b of sim.boids) {
        expect(b.hydroDragCoeff).toBeGreaterThanOrEqual(0.12);
        expect(b.hydroDragCoeff).toBeLessThanOrEqual(0.42);
        expect(b.turnAuthority).toBeGreaterThanOrEqual(0.68);
        expect(b.glideEfficiency).toBeGreaterThanOrEqual(0.65);
        expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)).toBe(true);
      }
    });

    it('provides distinct species-authentic palettes, deterministic individual colorVariant, and per-species shader branches', () => {
      // Every species pair must remain well-separated in RGB body+stripe+fin palette space
      expect(SPECIES_CONFIGS.length).toBe(6);
      for (let i = 0; i < SPECIES_CONFIGS.length; i++) {
        for (let j = i + 1; j < SPECIES_CONFIGS.length; j++) {
          const a = SPECIES_CONFIGS[i];
          const b = SPECIES_CONFIGS[j];
          const dist = Math.hypot(
            a.bodyColor[0] - b.bodyColor[0],
            a.bodyColor[1] - b.bodyColor[1],
            a.bodyColor[2] - b.bodyColor[2],
            a.finColor[0] - b.finColor[0],
            a.finColor[1] - b.finColor[1],
            a.finColor[2] - b.finColor[2]
          );
          expect(dist).toBeGreaterThan(0.35);
        }
      }

      // Deterministic individual colorVariant packs cleanly without overflowing fractional iridescence
      const manager = new BoidMorphologyManager(6, 5005);
      const boids: Boid4D[] = [0, 1, 2, 3, 4, 5].map((sp) => ({
        id: `color_sp_${sp}`,
        x: 0, y: 0, z: 0, w: 0,
        vx: 1, vy: 0, vz: 0, vw: 0,
        speed: 1, scale: 1, speciesIndex: sp,
        regime: sp < 2 ? 'macro_pelagic' : 'meso_schooling',
        swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.4, mass: 1,
      }));
      manager.update(boids, 0.016);

      const variants = boids.map((b) => manager.getSignature(b.id!, b.speciesIndex).colorVariant);
      const expressedManager = new BoidMorphologyManager(6, 5005);
      expressedManager.update(boids, 0.016);
      expect(Array.from(manager.attrEidonomy)).toEqual(Array.from(expressedManager.attrEidonomy));
      for (let i = 0; i < variants.length; i++) {
        expect(variants[i]).toBeGreaterThanOrEqual(0);
        expect(variants[i]).toBeLessThan(1);
        const packed = manager.attrEidonomy[i * 4 + 1];
        expect(Number.isFinite(packed)).toBe(true);
        const expressedVariant = Math.floor(packed + 0.0005) / 100;
        const unpackedIrid = (packed - Math.floor(packed)) / 0.98;
        expect(expressedVariant).toBeGreaterThanOrEqual(0);
        expect(expressedVariant).toBeLessThanOrEqual(1);
        expect(unpackedIrid).toBeGreaterThanOrEqual(0.19);
        expect(unpackedIrid).toBeLessThanOrEqual(1.01);
      }

      // Verify fish shader uploads uSpeciesFinColors and implements species-authentic branches
      const mat = createFishShaderMaterial();
      expect(mat.uniforms.uSpeciesFinColors).toBeDefined();
      expect((mat.uniforms.uSpeciesFinColors.value as THREE.Vector3[]).length).toBe(6);
      expect(mat.fragmentShader).toContain('shiftMorphHue');
      expect(mat.fragmentShader).toContain('spIdx == 2');
      expect(mat.fragmentShader).toContain('spIdx == 3');
      expect(mat.fragmentShader).toContain('spIdx == 4');
      expect(mat.fragmentShader).toContain('clamp(vTemporalAlpha, 0.0, 1.0)');
      expect(mat.fragmentShader).not.toContain('finAlphaMod');
      expect(mat.transparent).toBe(true);
      expect(mat.depthWrite).toBe(true);
      expect(mat.side).toBe(THREE.FrontSide);
      mat.dispose();
    });
  });
});
