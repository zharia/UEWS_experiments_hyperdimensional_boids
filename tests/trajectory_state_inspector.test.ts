import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAMPLE_INTERVAL_SECONDS,
  DEFAULT_TRAJECTORY_CAPACITY,
  MAX_SAMPLE_INTERVAL_SECONDS,
  MAX_TRAJECTORY_CAPACITY,
  MIN_SAMPLE_INTERVAL_SECONDS,
  MIN_TRAJECTORY_CAPACITY,
  TrajectoryInspector,
  TrajectoryRingBuffer,
  clampSampleIntervalSeconds,
  clampTrajectoryCapacity,
} from '../src/inspection/TrajectoryInspector';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { Boid4D, InspectedOrganism, MicroFaunaEntity } from '../src/types';
import { OrganismDossierCard } from '../src/components/OrganismDossierCard';
import { EcosystemInspectorModal } from '../src/components/EcosystemInspectorModal';
import { CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF } from '../src/space/Metric4D';

describe('Sprint M2.2: Trajectory & Authoritative State Inspector', () => {
  it('enforces bounded ring buffer capacity, clamp rules, wrap-around ordering, and zero-NaN invariants', () => {
    expect(clampTrajectoryCapacity(4)).toBe(MIN_TRAJECTORY_CAPACITY);
    expect(clampTrajectoryCapacity(9999)).toBe(MAX_TRAJECTORY_CAPACITY);
    expect(clampTrajectoryCapacity(Number.NaN)).toBe(DEFAULT_TRAJECTORY_CAPACITY);

    expect(clampSampleIntervalSeconds(0.001)).toBe(MIN_SAMPLE_INTERVAL_SECONDS);
    expect(clampSampleIntervalSeconds(50.0)).toBe(MAX_SAMPLE_INTERVAL_SECONDS);
    expect(clampSampleIntervalSeconds(Number.NaN)).toBe(DEFAULT_SAMPLE_INTERVAL_SECONDS);

    const ring = new TrajectoryRingBuffer(32);
    expect(ring.capacity).toBe(32);
    expect(ring.length).toBe(0);

    // Push 1000 sequential points -> must remain bounded to capacity=32 with newest entries intact
    for (let i = 0; i < 1000; i++) {
      const ok = ring.push(
        i * 0.25,
        i * 0.5,
        -1.0,
        2.0,
        (i * 1.5) % 100,
        2.0,
        0.0,
        0.0,
        6.0,
        80 - (i % 10)
      );
      expect(ok).toBe(true);
    }
    expect(ring.length).toBe(32);

    const samples = ring.getOrderedSamples();
    expect(samples).toHaveLength(32);
    expect(samples[0].simTime).toBeCloseTo(968 * 0.25, 6);
    expect(samples[31].simTime).toBeCloseTo(999 * 0.25, 6);
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i].simTime).toBeGreaterThan(samples[i - 1].simTime);
      expect(Number.isFinite(samples[i].x)).toBe(true);
      expect(Number.isFinite(samples[i].speed)).toBe(true);
    }

    // Rejects NaN sample inputs safely without corrupting count
    expect(ring.push(300, Number.NaN, 0, 0, 10, 1, 0, 0, 0, 50)).toBe(false);
    expect(ring.length).toBe(32);

    // Downsizing capacity keeps most recent K points in exact chronological order
    ring.setCapacity(16);
    expect(ring.capacity).toBe(16);
    expect(ring.length).toBe(16);
    const trimmed = ring.getOrderedSamples();
    expect(trimmed[0].simTime).toBeCloseTo(984 * 0.25, 6);
    expect(trimmed[15].simTime).toBeCloseTo(999 * 0.25, 6);

    // Zero-allocation Float32Array vertex copy
    const out = new Float32Array(MAX_TRAJECTORY_CAPACITY * 3);
    const written = ring.copyPositions3D(out);
    expect(written).toBe(16);
    expect(out[0]).toBeCloseTo(984 * 0.5, 4);
    expect(out[(15 * 3) + 0]).toBeCloseTo(999 * 0.5, 4);
  });

  it('gates sampling by configurable interval, caps tracked entity count, and computes toroidal w path metrics', () => {
    const inspector = new TrajectoryInspector({
      capacity: 64,
      sampleIntervalSeconds: 0.5,
      maxTrackedEntities: 4,
    });

    // Enforce maxTrackedEntities cap (no unbounded growth across inspected IDs)
    for (let i = 0; i < 12; i++) {
      inspector.sampleIfDue(`org_${i}`, i * 1.0, i, 0, 0, 10, 1, 0, 0, 0, 75);
    }
    expect(inspector.getTrackedEntityIds().length).toBe(4);
    expect(inspector.getTrackedEntityIds()).toEqual(['org_8', 'org_9', 'org_10', 'org_11']);

    // Interval gating & toroidal w wrap across [0, 100)
    const id = 'wrap_probe';
    expect(inspector.sampleIfDue(id, 1.0, 0, 0, 0, 99.5, 2, 0, 0, 2.0, 90)).toBe(true);
    // Too early (dt = 0.2 < 0.5) -> skipped
    expect(inspector.sampleIfDue(id, 1.2, 0.4, 0, 0, 99.9, 2, 0, 0, 2.0, 90)).toBe(false);
    // Due at t = 1.5 -> crosses w = 100 boundary to 0.5 (toroidal deltaW = 1.0)
    expect(inspector.sampleIfDue(id, 1.5, 3.0, 4.0, 0, 0.5, 2, 0, 0, 2.0, 89)).toBe(true);
    // Due at t = 2.0 -> returns slightly back to (3.0, 0.0, 0) (path adds 4.0, net is hypot(3,0,0)=3)
    expect(inspector.sampleIfDue(id, 2.0, 3.0, 0.0, 0, 1.0, 0, 0, 0, 1.0, 88)).toBe(true);

    const metrics = inspector.getMetrics(id, 100.0);
    expect(metrics.sampleCount).toBe(3);
    expect(metrics.durationSimSeconds).toBeCloseTo(1.0, 6);
    expect(metrics.pathLength3D).toBeCloseTo(5.0 + 4.0, 4);
    expect(metrics.netDisplacement3D).toBeCloseTo(3.0, 4);
    expect(metrics.toroidalSpanW).toBeCloseTo(1.0 + 0.5, 4); // wrapped across 99.5 -> 0.5 properly!
    expect(metrics.tortuosityIndex).toBeCloseTo(9.0 / 3.0, 4);
    expect(metrics.meanSpeed).toBeCloseTo((2.0 + 2.0 + 0.0) / 3.0, 4);
  });

  it('distinguishes observed vs derived telemetry for bridged boids, unbridged boids, agents, and microfauna', () => {
    const eco = new EcologySimulation(42);
    const linkedAgent = eco.agents.find((a) => a.id === 'macro_agent_1')!;
    expect(linkedAgent).toBeDefined();
    linkedAgent.drives.set('hunger', 0.62);
    linkedAgent.drives.set('fear', 0.14);
    linkedAgent.drives.set('curiosity', 0.48);

    const inspector = new TrajectoryInspector({ capacity: 60, sampleIntervalSeconds: 0.25 });

    // 1. Bridged Boid + Cognitive EcologicalAgent
    const bridgedBoid: Boid4D = {
      id: 'macro_agent_1',
      x: 2.5,
      y: -1.0,
      z: 1.5,
      w: 52.0,
      vx: 3.0,
      vy: 0.0,
      vz: 4.0,
      vw: 12.0,
      headingX: 0.6,
      headingY: 0.0,
      headingZ: 0.8,
      speciesIndex: 0,
      regime: 'macro_pelagic',
      scale: 1.2,
      swimPhase: 0.4,
      speed: 5.0,
      temporalAlpha: 0.88,
      bioluminescence: 0.2,
      mass: 2.0,
      ecologicalAgentId: linkedAgent.id,
      behaviourType: linkedAgent.behaviour.currentBehaviour.type,
      energyLevel: linkedAgent.energy,
      hungerDrive: 0.62,
      fearDrive: 0.14,
    };

    const bridgedSnap = inspector.inspectBoidState('macro_agent_1', bridgedBoid, {
      simulationTime: 10.5,
      currentTimeW: 50.0,
      wPeriod: 100.0,
      neighborRadius: 4.2,
      separationRadius: 1.6,
      foodSenseRadius: 12.0,
      waterTurbidity: 0.4, // matches default turbidityThreshold=0.4 -> 50% visual attenuation!
      linkedAgent,
    });

    // Observed invariants
    expect(bridgedSnap.observed.position).toEqual({ x: 2.5, y: -1.0, z: 1.5, w: 52.0 });
    expect(bridgedSnap.observed.velocity).toEqual({ vx: 3.0, vy: 0.0, vz: 4.0, vw: 12.0 });
    expect(bridgedSnap.observed.energy.value).toBeCloseTo(linkedAgent.energy, 6);
    expect(bridgedSnap.observed.energy.source).toBe('ecological_agent');
    expect(bridgedSnap.observed.drives?.hunger).toBeCloseTo(0.62, 6);
    expect(bridgedSnap.observed.drives?.curiosity).toBeCloseTo(0.48, 6);
    expect(bridgedSnap.observed.perception.visualRadius).toBeCloseTo(
      linkedAgent.perception.config.visualRadius,
      6
    );
    expect(bridgedSnap.observed.perception.flockingNeighborRadius).toBeCloseTo(4.2, 6);
    expect(bridgedSnap.observed.behaviour.mode).toBe(linkedAgent.behaviour.currentBehaviour.type);

    // Derived analytical formulas
    expect(bridgedSnap.derived.speed3D).toBeCloseTo(5.0, 6);
    expect(bridgedSnap.derived.velocityNorm4D).toBeCloseTo(13.0, 6); // 3-4-5-12 -> hypot(5,12) = 13!
    expect(bridgedSnap.derived.heading.hx).toBeCloseTo(0.6, 6);
    expect(bridgedSnap.derived.heading.hz).toBeCloseTo(0.8, 6);
    expect(bridgedSnap.derived.heading.azimuthDeg).toBeCloseTo((Math.atan2(0.8, 0.6) * 180) / Math.PI, 4);
    expect(bridgedSnap.derived.effectiveVisualRadius).toBeCloseTo(
      linkedAgent.perception.config.visualRadius / (1 + 0.4 / linkedAgent.perception.config.turbidityThreshold),
      6
    );
    expect(bridgedSnap.derived.effectiveWeightedWCutoff).toBeCloseTo(
      CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF / linkedAgent.perception.config.latentSensitivity,
      6
    );
    expect(bridgedSnap.derived.sliceDeltaW).toBeCloseTo(2.0, 6);
    expect(bridgedSnap.derived.syntheticEnergyFallback).toBeNull();

    // 2. Unbridged Meso Boid must mark energy & cognitive drives as unavailable (synthetic proxy stays in derived)
    const unbridgedBoid: Boid4D = {
      ...bridgedBoid,
      id: 'meso_agent_188',
      regime: 'meso_schooling',
      ecologicalAgentId: undefined,
      behaviourType: undefined,
      energyLevel: undefined,
      hungerDrive: undefined,
      fearDrive: undefined,
    };
    const unbridgedSnap = inspector.inspectBoidState('meso_agent_188', unbridgedBoid, {
      simulationTime: 10.5,
      currentTimeW: 50.0,
      linkedAgent: null,
    });
    expect(unbridgedSnap.observed.energy.value).toBeNull();
    expect(unbridgedSnap.observed.energy.source).toBe('unbridged_none');
    expect(unbridgedSnap.observed.drives).toBeNull();
    expect(unbridgedSnap.observed.behaviour.mode).toBeNull();
    expect(unbridgedSnap.derived.syntheticEnergyFallback).not.toBeNull();

    // 3. 3D-only MicroFauna Entity (w & vw must be null, heading falls back to rotationY when stationary)
    const stationaryCrab: MicroFaunaEntity = {
      id: 'crab_0',
      category: 'crab',
      species: 'shore_crab',
      name: 'Shore Crab',
      x: -2.0,
      y: -6.4,
      z: 1.0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotationY: Math.PI / 2,
      pitch: 0,
      roll: 0,
      targetX: 0,
      targetY: -6.4,
      targetZ: 0,
      state: 'foraging',
      stateTimer: 1.0,
      energy: 74,
      sizeScale: 1.0,
      attachedSurface: 'sand',
      animCycle: 0,
      secondaryCycle: 0,
      alertness: 0.15,
    };
    const crabSnap = inspector.inspectMicroFaunaState(stationaryCrab, { simulationTime: 10.5 });
    expect(crabSnap.observed.position.w).toBeNull();
    expect(crabSnap.observed.velocity.vw).toBeNull();
    expect(crabSnap.observed.energy.value).toBe(74);
    expect(crabSnap.observed.behaviour.mode).toBe('foraging');
    expect(crabSnap.derived.heading.source).toBe('entity_orientation');
    expect(crabSnap.derived.heading.hz).toBeCloseTo(-1.0, 5);

    // 4. Direct EcologicalAgent inspection (used in EcosystemInspectorModal Agents tab)
    linkedAgent.velocity.set(0, 3.0, 4.0);
    const agentSnap = inspector.inspectAgentState(linkedAgent, {
      simulationTime: 10.5,
      waterTurbidity: 0.4,
    });
    expect(agentSnap.observed.entityKind).toBe('agent');
    expect(agentSnap.observed.energy.basalMetabolicRate).toBe(
      linkedAgent.speciesTraits.traits.resourceRequirements.metabolicRate
    );
    expect(agentSnap.observed.drives?.hunger).toBeCloseTo(0.62, 6);
    expect(agentSnap.derived.speed3D).toBeCloseTo(5.0, 6);
    expect(agentSnap.derived.heading.hy).toBeCloseTo(0.6, 6);
    expect(agentSnap.derived.heading.hz).toBeCloseTo(0.8, 6);
    expect(agentSnap.derived.effectiveVisualRadius).toBeCloseTo(
      linkedAgent.perception.config.visualRadius / (1 + 0.4 / linkedAgent.perception.config.turbidityThreshold),
      6
    );
  });

  it('preserves bit-identical simulation physics and ecological state when trajectory sampling runs', () => {
    const boidsControl = new BoidSimulation4D(2, 24, 20, 777);
    const boidsInspected = new BoidSimulation4D(2, 24, 20, 777);
    const ecoControl = new EcologySimulation(777);
    const ecoInspected = new EcologySimulation(777);

    const inspector = new TrajectoryInspector({ capacity: 120, sampleIntervalSeconds: 0.1 });
    const trailOut = new Float32Array(MAX_TRAJECTORY_CAPACITY * 3);

    for (let step = 0; step < 50; step++) {
      boidsControl.update(0.05);
      ecoControl.update(0.05, 0.2, 0.0);

      boidsInspected.update(0.05);
      ecoInspected.update(0.05, 0.2, 0.0);

      // Run trajectory sampling & telemetry extraction ONLY on the inspected pair
      const targetBoid = boidsInspected.boids[0];
      const targetId = targetBoid.id ?? 'boid_0';
      const linked = ecoInspected.agents.find((a) => a.id === targetId) ?? null;
      inspector.sampleBoidIfDue(targetId, targetBoid, boidsInspected.simulationTime, linked);
      inspector.inspectBoidState(targetId, targetBoid, {
        simulationTime: boidsInspected.simulationTime,
        currentTimeW: boidsInspected.currentTimeW,
        linkedAgent: linked,
      });
      inspector.copyTrailPositions3D(targetId, trailOut);
    }

    expect(inspector.getMetrics(boidsInspected.boids[0].id ?? 'boid_0').sampleCount).toBeGreaterThan(10);
    expect(boidsInspected.currentTimeW).toBe(boidsControl.currentTimeW);
    expect(boidsInspected.simulationTime).toBe(boidsControl.simulationTime);

    for (let i = 0; i < boidsControl.boids.length; i++) {
      expect(boidsInspected.boids[i].x).toBe(boidsControl.boids[i].x);
      expect(boidsInspected.boids[i].y).toBe(boidsControl.boids[i].y);
      expect(boidsInspected.boids[i].z).toBe(boidsControl.boids[i].z);
      expect(boidsInspected.boids[i].w).toBe(boidsControl.boids[i].w);
      expect(boidsInspected.boids[i].vx).toBe(boidsControl.boids[i].vx);
      expect(boidsInspected.boids[i].vy).toBe(boidsControl.boids[i].vy);
      expect(boidsInspected.boids[i].vz).toBe(boidsControl.boids[i].vz);
      expect(boidsInspected.boids[i].vw).toBe(boidsControl.boids[i].vw);
    }

    for (let i = 0; i < ecoControl.agents.length; i++) {
      expect(ecoInspected.agents[i].energy).toBe(ecoControl.agents[i].energy);
      expect(ecoInspected.agents[i].health).toBe(ecoControl.agents[i].health);
      expect(ecoInspected.agents[i].drives.get('hunger')).toBe(
        ecoControl.agents[i].drives.get('hunger')
      );
      expect(ecoInspected.agents[i].behaviour.currentBehaviour.type).toBe(
        ecoControl.agents[i].behaviour.currentBehaviour.type
      );
    }
  });

  it('renders M2.2 Observed vs Derived telemetry in OrganismDossierCard & EcosystemInspectorModal without mutating state', () => {
    const sim = new BoidSimulation4D(2, 16, 10, 42);
    const eco = new EcologySimulation(42);
    const agent = eco.agents[0];
    const boid = sim.boids[0];
    const inspector = new TrajectoryInspector();
    inspector.sampleBoidIfDue(agent.id, boid, 1.0, agent);
    inspector.sampleBoidIfDue(agent.id, { ...boid, x: boid.x + 1.5 }, 1.5, agent);

    const telemetry = inspector.inspectBoidState(agent.id, boid, {
      simulationTime: 1.5,
      currentTimeW: sim.currentTimeW,
      neighborRadius: sim.neighborRadius,
      foodSenseRadius: sim.foodSenseRadius,
      waterTurbidity: eco.environment.water.turbidity,
      linkedAgent: agent,
    });

    const org: InspectedOrganism = {
      id: agent.id,
      type: 'boid',
      name: 'Titan Discus',
      scientificName: 'Symphysodon aequifasciatus',
      category: 'Macro Pelagic Leviathan',
      x: boid.x,
      y: boid.y,
      z: boid.z,
      vx: boid.vx,
      vy: boid.vy,
      vz: boid.vz,
      speed: 2.4,
      w: boid.w,
      temporalAlpha: 1.0,
      projectionBand: 'primary',
      sliceDeltaW: 0.5,
      scale: 1.4,
      state: 'Cruising',
      energy: Math.round(agent.energy),
      telemetry,
    };

    const dossierHtml = renderToStaticMarkup(
      React.createElement(OrganismDossierCard, {
        organism: org,
        onClose: () => {},
        isTrackingCamera: false,
        onToggleTrackingCamera: () => {},
        sceneManager: null,
      })
    );
    expect(dossierHtml).toContain('Observed (Authoritative)');
    expect(dossierHtml).toContain('Derived (Computed)');
    expect(dossierHtml).toContain('Unit Heading');
    expect(dossierHtml).toContain('Perception Radii (OBS)');
    expect(dossierHtml).toContain('Internal Drives (OBS)');
    expect(dossierHtml).toContain('3D Trail:');

    const modalHtml = renderToStaticMarkup(
      React.createElement(EcosystemInspectorModal, {
        isOpen: true,
        onClose: () => {},
        ecologySim: eco,
      })
    );
    expect(modalHtml).toContain('Ecosystem');

    // Enforce AST command boundary in modified UI files
    const root = process.cwd();
    const dossierSrc = fs.readFileSync(path.join(root, 'src/components/OrganismDossierCard.tsx'), 'utf8');
    const ecoModalSrc = fs.readFileSync(path.join(root, 'src/components/EcosystemInspectorModal.tsx'), 'utf8');
    expect(dossierSrc).not.toMatch(/boidSim\.\w+\s*=[^=]/);
    expect(ecoModalSrc).not.toMatch(/ecologySim\.(clock|agents|environment|phaseEngine)\.\w+\s*=[^=]/);
  });
});
