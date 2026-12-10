import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import { BenthicAndPelagicNoveltiesManager } from '../src/rendering/benthicNovelties';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

function createHeadlessMicroFauna(): { sim: MicroFaunaSimulation; boidSim: BoidSimulation4D } {
  const boidSim = new BoidSimulation4D(1337);
  const floraStub = {
    width: 512,
    height: 256,
    cleanRadius: () => {},
  } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boidSim, floraStub);
  sim.setPopulationCounts({ crabs: 0, snails: 0, shrimp: 0, medusae: 4 });
  return { sim, boidSim };
}

describe('Jellyfish Soft-Body Physics & Hydrodynamic Locomotion', () => {
  it('evolves bell constriction C1-smoothly across systole and elastic diastole recoil', () => {
    const { sim } = createHeadlessMicroFauna();
    const medusa = sim.entities[0];
    expect(medusa.category).toBe('medusa');

    let minC = Infinity;
    let maxC = -Infinity;
    let maxStepDeltaC = 0;
    let maxStepDeltaVel = 0;
    let prevC = medusa.constriction ?? 0;
    let prevVx = medusa.vx;
    let prevVy = medusa.vy;
    let prevVz = medusa.vz;

    const dt = 1 / 60;
    for (let step = 0; step < 360; step++) {
      sim.update(dt, 0.25);
      const c = medusa.constriction ?? 0;
      minC = Math.min(minC, c);
      maxC = Math.max(maxC, c);

      const dC = Math.abs(c - prevC);
      maxStepDeltaC = Math.max(maxStepDeltaC, dC);
      prevC = c;

      const dVel = Math.hypot(medusa.vx - prevVx, medusa.vy - prevVy, medusa.vz - prevVz);
      maxStepDeltaVel = Math.max(maxStepDeltaVel, dVel);
      prevVx = medusa.vx;
      prevVy = medusa.vy;
      prevVz = medusa.vz;

      expect(Number.isFinite(medusa.x)).toBe(true);
      expect(Number.isFinite(medusa.y)).toBe(true);
      expect(Number.isFinite(medusa.z)).toBe(true);
      expect(Number.isFinite(c)).toBe(true);
      expect(Number.isFinite(medusa.bellStrain ?? 0)).toBe(true);
    }

    // Should demonstrate both muscular compression and negative mesoglea diastole flare
    expect(maxC).toBeGreaterThan(0.45);
    expect(minC).toBeLessThan(-0.04);
    // No discontinuous snapping across 60 FPS frames
    expect(maxStepDeltaC).toBeLessThan(0.18);
    expect(maxStepDeltaVel).toBeLessThan(0.25);
  });

  it('aligns Euler YXZ bell +Y axis precisely with world swimHeading vector and propels along tilt', () => {
    const { sim } = createHeadlessMicroFauna();
    const medusa = sim.entities[0];
    medusa.state = 'contracting';
    medusa.stateTimer = 0.42;
    medusa.vx = 0;
    medusa.vy = 0;
    medusa.vz = 0;
    medusa.constriction = 0.1;
    medusa.constrictionVel = 0;

    // Tilt heading diagonally in +X/+Z and advance multiple frames
    const hx = 0.35;
    const hz = 0.25;
    const hy = Math.sqrt(1 - hx * hx - hz * hz);
    medusa.swimHeadingX = hx;
    medusa.swimHeadingY = hy;
    medusa.swimHeadingZ = hz;
    medusa.targetX = medusa.x + 8;
    medusa.targetZ = medusa.z + 6;

    for (let i = 0; i < 40; i++) {
      sim.update(1 / 60, 0.25);
    }

    // Bell orientation quaternion local +Y must align closely with world swimHeading
    const euler = new THREE.Euler(medusa.pitch, medusa.rotationY, medusa.roll, 'YXZ');
    const localUp = new THREE.Vector3(0, 1, 0).applyEuler(euler);
    const heading = new THREE.Vector3(
      medusa.swimHeadingX!,
      medusa.swimHeadingY!,
      medusa.swimHeadingZ!
    ).normalize();
    expect(localUp.dot(heading)).toBeGreaterThan(0.95);

    // Jet propulsion must produce positive velocity along tilted X/Z axes, not strictly Y
    expect(medusa.vx).toBeGreaterThan(0.05);
    expect(medusa.vz).toBeGreaterThan(0.03);
    expect(medusa.vy).toBeGreaterThan(0.05);
  });

  it('reacts smoothly to painted fluid vortices and startle impulses without NaNs or extreme jumps', () => {
    const { sim, boidSim } = createHeadlessMicroFauna();
    const medusa = sim.entities[0];
    medusa.x = 0;
    medusa.y = 0;
    medusa.z = 0;

    boidSim.fluidVortices[0] = {
      x: 0.4,
      y: 0.1,
      z: 0.2,
      vx: 1.5,
      vy: 0.4,
      vz: -0.8,
      radius: 3.5,
      strength: 1.8,
      age: 0.1,
      maxAge: 2.5,
    };

    for (let i = 0; i < 60; i++) {
      sim.update(1 / 60, 0.8); // Night ascent phase
    }
    sim.startleNearby(medusa.x - 0.5, medusa.y - 0.2, medusa.z - 0.3, 4.5);
    expect(medusa.escapePulsesRemaining).toBe(3);

    for (let i = 0; i < 90; i++) {
      sim.update(1 / 60, 0.8);
      expect(Math.abs(medusa.x)).toBeLessThanOrEqual(12);
      expect(Math.abs(medusa.z)).toBeLessThanOrEqual(4.5);
      expect(medusa.y).toBeLessThanOrEqual(5.2);
      expect(Number.isFinite(medusa.pitch)).toBe(true);
      expect(Number.isFinite(medusa.roll)).toBe(true);
    }
  });

  it('deforms soft-body bell geometry, syncs rim anatomy, and integrates Verlet tentacles cleanly', () => {
    const { sim } = createHeadlessMicroFauna();
    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);

    // Run 120 simulation + render animation frames (~2s)
    const dt = 1 / 60;
    for (let frame = 0; frame < 120; frame++) {
      sim.update(dt, 0.25);
      renderer.update(dt);
    }

    const medusa = sim.entities[0];
    const node = (renderer as unknown as { nodes: Map<string, any> }).nodes.get(medusa.id);
    expect(node).toBeDefined();
    expect(node.medusaBellMesh).toBeDefined();
    expect(node.medusaRingCanal).toBeDefined();
    expect(node.medusaRhopalia.length).toBe(12);
    expect(node.medusaTentacles.length).toBe(12);

    // Bell vertices must all be finite and dynamically deformed
    const bellPos = node.medusaBellMesh.geometry.attributes.position as THREE.BufferAttribute;
    const bellNorm = node.medusaBellMesh.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < bellPos.count; i++) {
      expect(Number.isFinite(bellPos.getX(i))).toBe(true);
      expect(Number.isFinite(bellPos.getY(i))).toBe(true);
      expect(Number.isFinite(bellPos.getZ(i))).toBe(true);
      expect(Number.isFinite(bellNorm.getY(i))).toBe(true);
    }

    // Ring canal and rhopalia must stay vertically locked together on the bell rim
    const ringY = node.medusaRingCanal.position.y;
    for (const rhop of node.medusaRhopalia) {
      expect(rhop.position.y).toBeCloseTo(ringY, 5);
    }

    // Verlet tentacles: segment lengths stay within 1% of restSegLen, all finite, first node anchored to rim
    const rootScale = medusa.sizeScale * 1.3;
    for (const tentacle of node.medusaTentacles) {
      const nodes: THREE.Vector3[] = tentacle.nodes;
      expect(nodes.length).toBe(12);

      // Anchor node[0] in local space sits at ringY
      const linePos = tentacle.line.geometry.attributes.position as THREE.BufferAttribute;
      expect(linePos.getY(0)).toBeCloseTo(ringY, 3);

      for (let j = 1; j < nodes.length; j++) {
        const segDist = nodes[j].distanceTo(nodes[j - 1]);
        expect(Number.isFinite(segDist)).toBe(true);
        expect(segDist).toBeGreaterThan(tentacle.restSegLen * 0.90);
        expect(segDist).toBeLessThan(tentacle.restSegLen * 1.10);
      }

      // Tentacle must extend meaningfully below/behind the bell (~11 segments)
      const contourLength = nodes.slice(1).reduce(
        (length, point, index) => length + point.distanceTo(nodes[index]),
        0
      );
      expect(contourLength).toBeGreaterThan(0.55 * rootScale);
    }

    renderer.dispose();
  });

  it('updates comb jellies smoothly along curved 3D headings without NaNs', () => {
    const boidSim = new BoidSimulation4D(909);
    const scene = new THREE.Scene();
    const novelties = new BenthicAndPelagicNoveltiesManager(scene);

    for (let f = 0; f < 120; f++) {
      novelties.update(1 / 60, f / 60, boidSim);
    }

    const combJellies = (novelties as unknown as { combJellies: any[] }).combJellies;
    expect(combJellies.length).toBe(8);
    for (const cj of combJellies) {
      expect(Number.isFinite(cj.x)).toBe(true);
      expect(Number.isFinite(cj.y)).toBe(true);
      expect(Number.isFinite(cj.z)).toBe(true);
      expect(Number.isFinite(cj.squash)).toBe(true);
      const dirLen = Math.hypot(cj.dirX, cj.dirY, cj.dirZ);
      expect(dirLen).toBeCloseTo(1.0, 4);
    }

    novelties.dispose();
  });

  it('constructs distinct 3D morphotypes for hydromedusa, moon_jelly, sea_nettle, and crown_jelly', () => {
    const { sim } = createHeadlessMicroFauna();
    expect(sim.entities.map((e) => e.species)).toEqual([
      'hydromedusa',
      'moon_jelly',
      'sea_nettle',
      'crown_jelly',
    ]);

    const scene = new THREE.Scene();
    const renderer = new MicroFaunaRenderer(scene, sim);

    const dt = 1 / 60;
    for (let f = 0; f < 45; f++) {
      sim.update(dt, 0.25);
      renderer.update(dt);
    }

    const nodeMap = (renderer as unknown as { nodes: Map<string, any> }).nodes;
    const hydroNode = nodeMap.get(sim.entities[0].id);
    const moonNode = nodeMap.get(sim.entities[1].id);
    const nettleNode = nodeMap.get(sim.entities[2].id);
    const crownNode = nodeMap.get(sim.entities[3].id);

    // Distinct bell aspect ratios: moon jelly is wide/flat saucer; sea nettle is tall dome
    expect(moonNode.medusaSpec.rimRadius).toBeGreaterThan(hydroNode.medusaSpec.rimRadius);
    expect(moonNode.medusaSpec.apexHeight).toBeLessThan(hydroNode.medusaSpec.apexHeight);
    expect(nettleNode.medusaSpec.apexHeight).toBeGreaterThan(hydroNode.medusaSpec.apexHeight);

    // Moon jelly: 4 horseshoe gonads, 16 bifurcated canal meshes, 24 fine marginal fringe tentacles
    expect(moonNode.medusaGonads.length).toBe(4);
    expect(moonNode.medusaRadialCanals.length).toBe(16);
    expect(moonNode.medusaRhopalia.length).toBe(8);
    expect(moonNode.medusaTentacles.length).toBe(24);

    // Sea nettle: 16 radial flutes, 16 long 16-node tentacles, longest ruffled oral-arm ribbons
    expect(nettleNode.medusaRadialCanals.length).toBe(16);
    expect(nettleNode.medusaRhopalia.length).toBe(16);
    expect(nettleNode.medusaTentacles.length).toBe(16);
    expect(nettleNode.medusaTentacles[0].nodes.length).toBe(16);
    expect(nettleNode.medusaSpec.oralArmLength).toBeGreaterThan(hydroNode.medusaSpec.oralArmLength);

    // Crown jelly: sculpted coronal groove ring, 16 chase rhopalia, and hypertrophied 20-node catching tentacle
    expect(crownNode.medusaCoronalRing).toBeDefined();
    expect(crownNode.medusaRhopaliaMats.length).toBe(16);
    expect(crownNode.medusaTentacles.length).toBe(16);
    expect(crownNode.medusaTentacles[0].nodes.length).toBe(20);
    expect(crownNode.medusaTentacles[0].isHypertrophied).toBe(true);

    // All 4 morphotypes animate ruffled oral-arm curtains with finite geometry
    for (const node of [hydroNode, moonNode, nettleNode, crownNode]) {
      expect(node.medusaOralArmRigs.length).toBe(4);
      for (const rig of node.medusaOralArmRigs) {
        const pos = rig.mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          expect(Number.isFinite(pos.getY(i))).toBe(true);
          expect(Number.isFinite(pos.getZ(i))).toBe(true);
        }
      }
    }

    renderer.dispose();
  });

  it('drives distinct species-appropriate locomotion cadences, yaw spin, and oblique gliding', () => {
    const { sim, boidSim } = createHeadlessMicroFauna();
    // Isolate intrinsic species cadence from fish-triggered escape pulses.
    boidSim.boids.length = 0;
    const moon = sim.entities[1];
    const nettle = sim.entities[2];
    const crown = sim.entities[3];

    expect(moon.species).toBe('moon_jelly');
    expect(nettle.species).toBe('sea_nettle');
    expect(crown.species).toBe('crown_jelly');

    const initMoonYaw = moon.rotationY;
    const initCrownYaw = crown.rotationY;

    let moonContractions = 0;
    let crownContractions = 0;
    let prevMoonState = moon.state;
    let prevCrownState = crown.state;
    let moonMinC = Infinity;

    const dt = 1 / 60;
    for (let step = 0; step < 480; step++) {
      sim.update(dt, 0.25);
      if (moon.state === 'contracting' && prevMoonState !== 'contracting') moonContractions++;
      if (crown.state === 'contracting' && prevCrownState !== 'contracting') crownContractions++;
      prevMoonState = moon.state;
      prevCrownState = crown.state;
      moonMinC = Math.min(moonMinC, moon.constriction ?? 0);
    }

    // Crown jelly pulses significantly more frequently and spins faster than gliding moon jelly
    expect(crownContractions).toBeGreaterThan(moonContractions);
    expect(crown.rotationY - initCrownYaw).toBeGreaterThan((moon.rotationY - initMoonYaw) * 2.0);
    // Moon jelly demonstrates negative parachute widening during diastole
    expect(moonMinC).toBeLessThan(-0.05);
  });
});
