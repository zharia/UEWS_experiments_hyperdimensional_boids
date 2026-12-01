import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createFishGeometry, createFishShaderMaterial } from '../src/rendering/fishShaders';
import { MorphologicalGrammar } from '../src/morphology/MorphologicalGrammar';
import { generateMorphologicalSignature } from '../src/morphology/MorphologicalSignature';
import { PostureManager } from '../src/morphology/PostureState';
import { BoidMorphologyManager } from '../src/morphology/BoidMorphologyManager';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { Boid4D } from '../src/types';

describe('Upgraded Boid Morphology & Locomotion', () => {
  describe('1. Closed Fusiform Base Manifold Geometry', () => {
    it('creates a closed, smoothly tapered manifold with valid outward normals and finite bounds', () => {
      const geo = createFishGeometry();
      const pos = geo.getAttribute('position');
      const norm = geo.getAttribute('normal');
      const uv = geo.getAttribute('uv');

      expect(pos).toBeDefined();
      expect(norm).toBeDefined();
      expect(uv).toBeDefined();
      expect(geo.index).not.toBeNull();
      // Keep base geometry to 3 attributes (position, normal, uv) so total WebGL attributes <= 15
      expect(Object.keys(geo.attributes).length).toBe(3);

      // Verify clean closure at posterior (-0.8) and anterior (+0.8) poles
      geo.computeBoundingBox();
      const bbox = geo.boundingBox!;
      expect(bbox.min.x).toBeCloseTo(-0.8, 3);
      expect(bbox.max.x).toBeCloseTo(0.8, 3);

      let outwardDotSum = 0;
      let radialSamples = 0;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const nx = norm.getX(i);
        const ny = norm.getY(i);
        const nz = norm.getZ(i);

        expect(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)).toBe(true);
        expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);
        const nLen = Math.hypot(nx, ny, nz);
        expect(nLen).toBeCloseTo(1.0, 2);

        const rad = Math.hypot(py, pz);
        if (rad > 0.02) {
          outwardDotSum += (py * ny + pz * nz) / rad;
          radialSamples++;
        }
      }

      expect(radialSamples).toBeGreaterThan(800);
      expect(outwardDotSum / radialSamples).toBeGreaterThan(0.85);
      expect(geo.boundingSphere).not.toBeNull();
      expect(Number.isFinite(geo.boundingSphere!.radius)).toBe(true);
    });

    it('includes pole-safe normal guards and subsurface fin membrane shading in fishShaderMaterial', () => {
      const mat = createFishShaderMaterial();
      expect(mat.vertexShader).toContain('crossLen > 1e-5');
      expect(mat.fragmentShader).toContain('finMembrane');
      expect(mat.fragmentShader).toContain('finSSS');
      expect(mat.fragmentShader).toContain('wetSpecular');
      expect(mat.fragmentShader).toContain('operculumShadow');
      mat.dispose();
    });
  });

  describe('2. Anatomical Sculpting & 1:1 Grammar Stability', () => {
    it('sculpts narrow caudal peduncle, flared tail lobes, and dorsal crest on fusiform teleosts', () => {
      const sig = generateMorphologicalSignature('tetra_morph_test', 2, 5005);
      const posture = PostureManager.createDefaultPosture(sig);
      posture.curvature = 0;
      posture.twist = 0;
      posture.wavePhase = 0;
      posture.propulsionTension = 0.0;

      // Peduncle waist around x = -0.45 (t ~ 0.22) vs midbody x = 0.05 (t ~ 0.53)
      const peduncleTop = MorphologicalGrammar.evaluateVertex({ x: -0.45, y: 0.16, z: 0.0 }, sig, posture);
      const midbodyTop = MorphologicalGrammar.evaluateVertex({ x: 0.05, y: 0.21, z: 0.0 }, sig, posture);
      expect(Math.abs(midbodyTop.y)).toBeGreaterThan(Math.abs(peduncleTop.y));

      // Forked caudal lobe tips (y=±0.10 at x=-0.72) sweep further back than midline notch (y=0)
      const tailLobe = MorphologicalGrammar.evaluateVertex({ x: -0.72, y: 0.10, z: 0.0 }, sig, posture);
      const tailMid = MorphologicalGrammar.evaluateVertex({ x: -0.72, y: 0.0, z: 0.10 }, sig, posture);
      expect(tailLobe.x).toBeLessThan(tailMid.x);
      // Tail membrane compresses laterally along z
      expect(Math.abs(tailMid.z)).toBeLessThan(0.08);
    });

    it('keeps CPU and GLSL morphological grammar free of NaNs across extreme postures and all 6 species', () => {
      const glsl = MorphologicalGrammar.getGLSLGrammarFunction();
      expect(glsl).toContain('finTailMask');
      expect(glsl).toContain('peduncleFactor');
      expect(glsl).toContain('dorsalMask');
      expect(glsl).toContain('pecMask');

      const testRing = [
        { x: -0.8, y: 0.0, z: 0.0 },
        { x: -0.72, y: 0.08, z: 0.02 },
        { x: -0.45, y: 0.0, z: 0.12 },
        { x: 0.0, y: 0.22, z: 0.0 },
        { x: 0.12, y: -0.04, z: 0.20 },
        { x: 0.8, y: 0.0, z: 0.0 },
      ];

      for (let sp = 0; sp < 6; sp++) {
        const sig = generateMorphologicalSignature(`all_${sp}`, sp, 9001);
        const posture = PostureManager.createDefaultPosture(sig);
        posture.curvature = sp % 2 === 0 ? 0.75 : -0.75;
        posture.compression = 0.35;
        posture.twist = 0.4;
        posture.propulsionTension = 1.0;
        posture.wavePhase = 2.4;

        for (const v of testRing) {
          const out = MorphologicalGrammar.evaluateVertex(v, sig, posture);
          expect(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)).toBe(true);
        }
      }
    });
  });

  describe('3. Smooth Burst-and-Coast Locomotion, Banking & Tank Boundary Sliding', () => {
    it('initializes boids deterministically with smooth burstIntensity and unit heading vectors', () => {
      const simA = new BoidSimulation4D(2, 30, 20, 1234);
      const simB = new BoidSimulation4D(2, 30, 20, 1234);

      expect(simA.boids.length).toBe(simB.boids.length);
      for (let i = 0; i < simA.boids.length; i++) {
        const a = simA.boids[i];
        const b = simB.boids[i];
        expect(a.burstPhase).toBe(b.burstPhase);
        expect(a.burstIntensity).toBe(b.burstIntensity);
        expect(a.headingX).toBeCloseTo(b.headingX!, 6);
        expect(a.headingY).toBeCloseTo(b.headingY!, 6);
        expect(a.headingZ).toBeCloseTo(b.headingZ!, 6);
        const hLen = Math.hypot(a.headingX!, a.headingY!, a.headingZ!);
        expect(hLen).toBeCloseTo(1.0, 4);
      }
    });

    it('maintains smooth continuous burstIntensity transitions and bounded speeds over time', () => {
      const sim = new BoidSimulation4D(3, 60, 10, 5005);
      const tracked = sim.boids[5];
      let prevBurst = tracked.burstIntensity ?? 0;
      let maxStepDelta = 0;

      for (let step = 0; step < 120; step++) {
        sim.update(0.016);
        const curBurst = tracked.burstIntensity ?? 0;
        expect(curBurst).toBeGreaterThanOrEqual(0);
        expect(curBurst).toBeLessThanOrEqual(1);
        maxStepDelta = Math.max(maxStepDelta, Math.abs(curBurst - prevBurst));
        prevBurst = curBurst;

        expect(Number.isFinite(tracked.x) && Number.isFinite(tracked.y) && Number.isFinite(tracked.z)).toBe(true);
        expect(Number.isFinite(tracked.swimPhase)).toBe(true);
      }

      // Smooth exponential & raised-cosine envelope prevents discontinuous 0->1 snaps
      expect(maxStepDelta).toBeLessThan(0.18);
    });

    it('glides tangentially along tank glass without hard 180-deg normal bounce snaps', () => {
      const sim = new BoidSimulation4D(0, 2, 0, 777);
      const boid = sim.boids[0];
      boid.x = sim.bounds.minX + 0.01;
      boid.y = 0;
      boid.z = 0;
      boid.vx = -1.8;
      boid.vy = 0;
      boid.vz = 1.6;
      boid.curiosityTimer = 0;

      sim.update(0.033);

      // Clamped inside wall, inward vx deflected gently rather than snapping full -vx -> +1.8
      expect(boid.x).toBeGreaterThanOrEqual(sim.bounds.minX);
      expect(boid.vx).toBeGreaterThanOrEqual(0);
      expect(boid.vx).toBeLessThan(1.0);
      // Tangential Z motion remains smoothly forward
      expect(boid.vz).toBeGreaterThan(0.8);
    });

    it('prevents low-speed curvature spikes and syncs smoothBank onto boids in BoidMorphologyManager', () => {
      const manager = new BoidMorphologyManager(10, 5005);
      const hoveringBoid: Boid4D = {
        id: 'hover_fish',
        x: 0, y: 0, z: 0, w: 50,
        vx: 0.12, vy: 0.0, vz: 0.08, vw: 0,
        speed: 0.144, scale: 1.0, speciesIndex: 2,
        regime: 'meso_schooling', swimPhase: 0, temporalAlpha: 1, bioluminescence: 0.5, mass: 1,
        burstIntensity: 0.2,
      };

      // Frame 1
      manager.update([hoveringBoid], 0.016);
      // Sudden mild sideways tweak at very low speed
      hoveringBoid.vx = 0.08;
      hoveringBoid.vz = 0.14;
      manager.update([hoveringBoid], 0.016);

      const telem = manager.getBoidTelemetry('hover_fish')!;
      expect(Number.isFinite(telem.posture.curvature)).toBe(true);
      expect(Math.abs(telem.posture.bankAngle)).toBeLessThan(0.2);
      expect(hoveringBoid.smoothBank).toBe(telem.posture.bankAngle);
    });
  });
});
