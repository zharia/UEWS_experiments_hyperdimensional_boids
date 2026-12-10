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

  describe('Neutral Rest Anatomy', () => {
    it('keeps the longitudinal centreline straight at rest for every species and wave phase', () => {
      for (let sp = 0; sp < 6; sp++) {
        const sig = generateMorphologicalSignature(`neutral_${sp}`, sp, 5005);
        const posture = PostureManager.createDefaultPosture(sig);
        expect(posture.curvature).toBe(0);
        expect(posture.propulsionTension).toBe(0);
        for (const phase of [0, 0.7, 1.9, 3.8, 5.4]) {
          posture.wavePhase = phase;
          for (const x of [-0.76, -0.52, -0.24, 0, 0.24, 0.52, 0.76]) {
            const centre = MorphologicalGrammar.evaluateVertex({ x, y: 0, z: 0 }, sig, posture);
            expect(centre.z).toBeCloseTo(0, 6);
          }
        }
      }
    });

    it('does not reintroduce genetic resting curvature through the posture controller', () => {
      for (let sp = 0; sp < 6; sp++) {
        const sig = generateMorphologicalSignature(`neutral_target_${sp}`, sp, 5005);
        const target = PostureManager.computeTargetPosture({
          speed: 0.2, maxSpeed: 4.5, accelerationMagnitude: 0,
          turnCurvature: 0, verticalPitch: 0, behaviourType: 'rest',
        }, sig);
        expect(target.curvature).toBe(0);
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

    it('drives expressive full-spine S-wave undulation, cranial yaw recoil, pectoral sculling, and burst-vs-coast contrast', () => {
      const glsl = MorphologicalGrammar.getGLSLGrammarFunction();
      expect(glsl).toContain('headRecoil');
      expect(glsl).toContain('pecRow');
      expect(glsl).toContain('dorsalMask * sin(wavePhase');

      const sig = generateMorphologicalSignature('tetra_fluid_wave', 2, 5005);
      const cruisePosture = PostureManager.createDefaultPosture(sig);
      cruisePosture.curvature = 0;
      cruisePosture.twist = 0;
      cruisePosture.propulsionTension = 0.2;

      const burstPosture = PostureManager.createDefaultPosture(sig);
      burstPosture.curvature = 0;
      burstPosture.twist = 0;
      burstPosture.propulsionTension = 0.92;

      let cruiseTailPeak = 0;
      let burstTailPeak = 0;
      let burstMidPeak = 0;
      let burstHeadPeak = 0;
      let pecMinX = Infinity;
      let pecMaxX = -Infinity;

      for (let k = 0; k < 24; k++) {
        const phase = (k / 24) * Math.PI * 2;
        cruisePosture.wavePhase = phase;
        burstPosture.wavePhase = phase;

        cruiseTailPeak = Math.max(
          cruiseTailPeak,
          Math.abs(MorphologicalGrammar.evaluateVertex({ x: -0.78, y: 0, z: 0 }, sig, cruisePosture).z)
        );
        burstTailPeak = Math.max(
          burstTailPeak,
          Math.abs(MorphologicalGrammar.evaluateVertex({ x: -0.78, y: 0, z: 0 }, sig, burstPosture).z)
        );
        burstMidPeak = Math.max(
          burstMidPeak,
          Math.abs(MorphologicalGrammar.evaluateVertex({ x: 0.0, y: 0, z: 0 }, sig, burstPosture).z)
        );
        burstHeadPeak = Math.max(
          burstHeadPeak,
          Math.abs(MorphologicalGrammar.evaluateVertex({ x: 0.72, y: 0, z: 0 }, sig, burstPosture).z)
        );

        const pecVert = MorphologicalGrammar.evaluateVertex({ x: 0.12, y: -0.02, z: 0.20 }, sig, cruisePosture);
        pecMinX = Math.min(pecMinX, pecVert.x);
        pecMaxX = Math.max(pecMaxX, pecVert.x);
      }

      // Dynamic S-wave spans head recoil -> mid-trunk -> trailing caudal tail
      expect(burstHeadPeak).toBeGreaterThan(0.06);
      expect(burstMidPeak).toBeGreaterThan(0.16);
      expect(burstTailPeak).toBeGreaterThan(0.38);
      expect(burstTailPeak).toBeGreaterThan(cruiseTailPeak * 1.75);
      // Pectoral fins row fore-and-aft during cruise
      expect(pecMaxX - pecMinX).toBeGreaterThan(0.03);
    });

    it('produces concave turn C-bends and aligned spinal torsion twist during turns', () => {
      const sig = generateMorphologicalSignature('turn_bend_test', 2, 5005);
      const target = PostureManager.computeTargetPosture(
        {
          speed: 3.0,
          maxSpeed: 4.8,
          accelerationMagnitude: 2.2,
          turnCurvature: 1.0,
          verticalPitch: 0.0,
          burstIntensity: 0.5,
        },
        sig
      );

      // Right turn (+turnCurvature) banks right (-bankAngle convention negated in renderer -> +roll around +X)
      // Twist must share the +sign of the physical roll rather than fighting it
      expect(target.curvature).toBeGreaterThan(0.5);
      expect(target.bankAngle).toBeLessThan(0);
      expect(target.twist).toBeGreaterThan(0);

      const bendPosture = PostureManager.createDefaultPosture(sig);
      bendPosture.curvature = 0.8;
      bendPosture.twist = 0;
      bendPosture.wavePhase = 0;
      bendPosture.propulsionTension = 0;

      const neutralPosture = { ...bendPosture, curvature: 0 };
      const tailBendZ =
        MorphologicalGrammar.evaluateVertex({ x: -0.78, y: 0, z: 0 }, sig, bendPosture).z -
        MorphologicalGrammar.evaluateVertex({ x: -0.78, y: 0, z: 0 }, sig, neutralPosture).z;
      const headBendZ =
        MorphologicalGrammar.evaluateVertex({ x: 0.78, y: 0, z: 0 }, sig, bendPosture).z -
        MorphologicalGrammar.evaluateVertex({ x: 0.78, y: 0, z: 0 }, sig, neutralPosture).z;

      // Both tail and snout curve toward +Z into the right turn forming an organic C-arc
      expect(tailBendZ).toBeGreaterThan(0.35);
      expect(headBendZ).toBeGreaterThan(0.08);
    });
  });

  describe('4. Bergmann & Iollo (2010) Fish-Like Swimming Mechanics', () => {
    it('differentiates Thunniform (F1) vs Subcarangiform (F3) BCF envelopes along the spine (Slide 27)', () => {
      const thunnSig = generateMorphologicalSignature('bcf_f1_titan', 0, 5005); // F1: c1=0.10, c2=0.90, lambda=1.25
      const subSig = generateMorphologicalSignature('bcf_f3_tetra', 2, 5005);   // F3: c1=0.70, c2=0.30, lambda=0.75

      expect(thunnSig.bcfC1).toBeCloseTo(0.10, 2);
      expect(thunnSig.bcfC2).toBeCloseTo(0.90, 2);
      expect(thunnSig.bcfWavelength).toBeCloseTo(1.25, 2);
      expect(subSig.bcfC1).toBeCloseTo(0.70, 2);
      expect(subSig.bcfC2).toBeCloseTo(0.30, 2);
      expect(subSig.bcfWavelength).toBeCloseTo(0.75, 2);

      // Compare mid-body vs tail oscillation ratio across one full wave cycle
      const sampleRatio = (sig: ReturnType<typeof generateMorphologicalSignature>) => {
        const p = PostureManager.createDefaultPosture(sig);
        p.curvature = 0;
        p.twist = 0;
        p.propulsionTension = 0.9;
        let midPeak = 0;
        let tailPeak = 0;
        for (let k = 0; k < 24; k++) {
          p.wavePhase = (k / 24) * Math.PI * 2;
          midPeak = Math.max(midPeak, Math.abs(MorphologicalGrammar.evaluateVertex({ x: 0.0, y: 0, z: 0 }, sig, p).z));
          tailPeak = Math.max(tailPeak, Math.abs(MorphologicalGrammar.evaluateVertex({ x: -0.78, y: 0, z: 0 }, sig, p).z));
        }
        return midPeak / Math.max(1e-4, tailPeak);
      };

      // Subcarangiform involves significantly more mid-trunk wave energy than stiff-anterior Thunniform
      expect(sampleRatio(subSig)).toBeGreaterThan(sampleRatio(thunnSig) * 1.15);
    });

    it('rotates cross-sections orthogonally to bent spine and conserves arc-length (Slides 25 & 54)', () => {
      const glsl = MorphologicalGrammar.getGLSLGrammarFunction();
      expect(glsl).toContain('bergmannRawWave');
      expect(glsl).toContain('yawRecoilSlope');
      expect(glsl).toContain('spineAngle');

      const sig = generateMorphologicalSignature('ortho_arc_test', 2, 5005);
      const flat = PostureManager.createDefaultPosture(sig);
      flat.curvature = 0;
      flat.twist = 0;
      flat.propulsionTension = 0;
      flat.wavePhase = 0;

      const bent = { ...flat, curvature: 0.85 };

      // Tail spine point moves forward (+x) due to arc-length foreshortening when bent
      const tailFlat = MorphologicalGrammar.evaluateVertex({ x: -0.75, y: 0, z: 0 }, sig, flat);
      const tailBent = MorphologicalGrammar.evaluateVertex({ x: -0.75, y: 0, z: 0 }, sig, bent);
      expect(tailBent.x).toBeGreaterThan(tailFlat.x);

      // Lateral flank vertex on right side (+z) shifts in x when rotated orthogonal to positive spine slope
      const rightFlank = MorphologicalGrammar.evaluateVertex({ x: -0.35, y: 0, z: 0.14 }, sig, bent);
      const centerFlank = MorphologicalGrammar.evaluateVertex({ x: -0.35, y: 0, z: 0.0 }, sig, bent);
      expect(rightFlank.x).not.toBeCloseTo(centerFlank.x, 3);
    });

    it('applies Eq. 24 vision-angle turning curvature and cycles burst-and-coast phases (Slides 40 & 42)', () => {
      const sim = new BoidSimulation4D(0, 1, 0, 2026);
      const boid = sim.boids[0];
      boid.x = 0; boid.y = 0; boid.z = 0; boid.w = 50;
      boid.vx = 1.6; boid.vy = 0; boid.vz = 0;
      boid.speed = 1.6;
      boid.isBursting = false;
      boid.burstIntensity = 0.1;

      // Drop food off-axis at 45 degrees so Eq. 24 produces smooth decisive right-turn curvature
      sim.addFood(4.0, 0.0, 4.0);
      let peakTurnCurv = 0;
      for (let step = 0; step < 30; step++) {
        sim.update(0.016);
        peakTurnCurv = Math.max(peakTurnCurv, Math.abs(boid.turnCurvature ?? 0));
      }

      expect(peakTurnCurv).toBeGreaterThan(0.15);
      expect(boid.vz).toBeGreaterThan(0.2);

      // Clear food and allow calm cruise oscillation to demonstrate smooth burst-and-coast transitions
      sim.foodPellets = [];
      let sawBurst = false;
      let sawCoast = false;
      for (let step = 0; step < 180; step++) {
        sim.update(0.02);
        if (boid.isBursting) sawBurst = true;
        else sawCoast = true;
      }
      expect(sawBurst).toBe(true);
      expect(sawCoast).toBe(true);
    });

    it('detects upstream leader wake cones, couples phase, and relieves follower effort (Slides 45-49)', () => {
      const sim = new BoidSimulation4D(0, 2, 0, 3030);
      const leader = sim.boids[0];
      const follower = sim.boids[1];
      const isolated = { ...follower, id: 'isolated_ref', x: 8.0, z: -4.0, wakeDraftFactor: 0 };

      // Place follower 1.8 units directly behind leader heading +X
      leader.x = 2.0; leader.y = 0; leader.z = 0; leader.w = 50;
      leader.vx = 2.4; leader.vy = 0; leader.vz = 0; leader.speed = 2.4;
      leader.speciesIndex = 2; leader.swimPhase = 1.2;

      follower.x = 0.2; follower.y = 0; follower.z = 0; follower.w = 50;
      follower.vx = 2.4; follower.vy = 0; follower.vz = 0; follower.speed = 2.4;
      follower.speciesIndex = 2; follower.swimPhase = 0.2;
      follower.wakeDraftFactor = 0;

      for (let s = 0; s < 12; s++) {
        sim.update(0.016);
      }

      expect(follower.wakeDraftFactor ?? 0).toBeGreaterThan(0.35);

      const manager = new BoidMorphologyManager(10, 5005);
      for (let s = 0; s < 25; s++) {
        manager.update([follower, isolated], 0.016);
      }

      const draftingTelem = manager.getBoidTelemetry(follower.id!)!;
      const isoTelem = manager.getBoidTelemetry('isolated_ref')!;
      // Follower drafting in inverted von Karman wake expends measurably lower propulsion tension
      expect(draftingTelem.posture.propulsionTension).toBeLessThan(isoTelem.posture.propulsionTension);
    });
  });
});

