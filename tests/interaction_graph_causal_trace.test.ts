import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { Vector3D } from '../src/space/physical/Vector3D';
import { AquariumOntology } from '../src/ontology';
import {
  buildAgentInteractionGraph,
  buildLedgerEpisodeExplanation,
  evaluateAgentDecisionGates,
  evaluatePerceptionGates,
  evaluateReproductiveGates,
} from '../src/inspection/InteractionGraph';
import { InteractionGraphPanel } from '../src/components/InteractionGraphPanel';

describe('Sprint M2.3: Interaction graph, causal gates & ledger explanation', () => {
  it('evaluates actual PerceptionSystem gates accurately without inventing causes', () => {
    const observer = new EcologicalAgent(
      'obs_1',
      'titan_discus',
      new Vector3D(0, 0, 0),
      98.0,
      new Vector3D(1, 0, 0)
    );

    const aheadVisible = new EcologicalAgent(
      'peer_vision',
      'titan_discus',
      new Vector3D(5.0, 0, 0),
      98.0
    );
    const visEval = evaluatePerceptionGates(observer, {
      targetId: aheadVisible.id,
      targetKind: 'agent',
      targetLabel: aheadVisible.id,
      speciesOrType: aheadVisible.species,
      targetPos: aheadVisible.position,
      targetLatent: aheadVisible.latentState,
      turbidity: 0,
    });
    expect(visEval.perceivable).toBe(true);
    expect(visEval.channel).toBe('vision');
    expect(visEval.gates.every((g) => g.passed)).toBe(true);

    // Directly behind observer, but inside auditoryRadius (3.5m) -> lateral line bypass passes
    const behindLateral = new EcologicalAgent(
      'peer_lateral',
      'titan_discus',
      new Vector3D(-2.5, 0, 0),
      98.0
    );
    const latEval = evaluatePerceptionGates(observer, {
      targetId: behindLateral.id,
      targetKind: 'agent',
      targetLabel: behindLateral.id,
      speciesOrType: behindLateral.species,
      targetPos: behindLateral.position,
      targetLatent: behindLateral.latentState,
      turbidity: 0,
    });
    expect(latEval.perceivable).toBe(true);
    expect(latEval.channel).toBe('lateral_line');

    // Directly behind observer, outside auditoryRadius (3.5m) but inside visualRadius (6.5m) -> blocked by FOV
    const behindFov = new EcologicalAgent(
      'peer_fov_blocked',
      'titan_discus',
      new Vector3D(-5.0, 0, 0),
      98.0
    );
    const fovEval = evaluatePerceptionGates(observer, {
      targetId: behindFov.id,
      targetKind: 'agent',
      targetLabel: behindFov.id,
      speciesOrType: behindFov.species,
      targetPos: behindFov.position,
      targetLatent: behindFov.latentState,
      turbidity: 0,
    });
    expect(fovEval.perceivable).toBe(false);
    expect(fovEval.channel).toBe('blocked_fov');
    expect(fovEval.gates.find((g) => g.gate === 'fov_or_lateral_line')?.passed).toBe(false);

    // Toroidal wrap-around w: 98 -> 4 is deltaW=6 (passes), 98 -> 22 is deltaW=24, weighted=19.2 > 14 (blocked)
    const wrappedPass = new EcologicalAgent('peer_w_ok', 'titan_discus', new Vector3D(4.0, 0, 0), 4.0);
    const wOkEval = evaluatePerceptionGates(observer, {
      targetId: wrappedPass.id,
      targetKind: 'agent',
      targetLabel: wrappedPass.id,
      speciesOrType: wrappedPass.species,
      targetPos: wrappedPass.position,
      targetLatent: wrappedPass.latentState,
    });
    expect(wOkEval.perceivable).toBe(true);
    expect(wOkEval.toroidalDeltaW).toBeCloseTo(6.0, 5);

    const wrappedBlocked = new EcologicalAgent('peer_w_far', 'titan_discus', new Vector3D(4.0, 0, 0), 22.0);
    const wBlockEval = evaluatePerceptionGates(observer, {
      targetId: wrappedBlocked.id,
      targetKind: 'agent',
      targetLabel: wrappedBlocked.id,
      speciesOrType: wrappedBlocked.species,
      targetPos: wrappedBlocked.position,
      targetLatent: wrappedBlocked.latentState,
    });
    expect(wBlockEval.perceivable).toBe(false);
    expect(wBlockEval.channel).toBe('blocked_w');
    expect(wBlockEval.gates.find((g) => g.gate === 'temporal_w_cutoff')?.passed).toBe(false);

    // Turbidity halves visual radius at turbidityThreshold (0.4 -> effectiveVisualRadius = 3.25m)
    const turbidBlocked = evaluatePerceptionGates(observer, {
      targetId: aheadVisible.id,
      targetKind: 'agent',
      targetLabel: aheadVisible.id,
      speciesOrType: aheadVisible.species,
      targetPos: aheadVisible.position,
      targetLatent: aheadVisible.latentState,
      turbidity: 0.4,
    });
    expect(turbidBlocked.effectiveVisualRadius).toBeCloseTo(3.25, 5);
    expect(turbidBlocked.perceivable).toBe(false);
    expect(turbidBlocked.channel).toBe('blocked_range');
  });

  it('traces one complete feeding interaction from perception -> decision -> state change -> event ledger', () => {
    const sim = new EcologySimulation(4242);
    // Keep simulation focused on a single deterministic agent and food pellet
    const forager = new EcologicalAgent(
      'trace_forager_1',
      'titan_discus',
      new Vector3D(0, 0, 0),
      50.0,
      new Vector3D(0.6, 0, 0)
    );
    forager.energy = 42.0;
    forager.drives.set('hunger', 0.88);
    forager.drives.set('fear', 0.0);
    sim.agents = [forager];
    sim.resources.resources = [];

    // Drop food at (2.4, 0, 0): visible (<= 6.5m visualRadius) and ahead, but outside < 1.4m reach
    sim.dropFood(2.4, 0, 0, 1.0);
    const pellet = sim.resources.resources[0];

    let feedingEvent = undefined;
    for (let step = 0; step < 240; step++) {
      sim.update(0.05);
      feedingEvent = sim.eventLedger
        .getEventsInvolvingAgent(forager.id, 10)
        .find((e) => e.eventType === 'FEEDING');
      if (feedingEvent) break;
    }

    expect(feedingEvent).toBeDefined();
    expect(feedingEvent!.participants).toContain(forager.id);
    expect(feedingEvent!.cause?.rule).toBe('BehaviourSystem:feed & ResourceProximity<1.4m');
    expect(feedingEvent!.causalTrace).toBeDefined();

    const trace = feedingEvent!.causalTrace!;
    expect(trace.perception?.channel).toBeDefined();
    expect(trace.perception?.summary).toContain(pellet.id);
    expect(trace.decision?.behaviour).toBe('feed');
    expect(trace.decision?.score).toBeGreaterThan(0.35);
    expect(trace.stateChange?.energyAfter).toBeGreaterThan(trace.stateChange?.energyBefore ?? 100);
    expect(trace.stateChange?.hungerAfter).toBeLessThan(trace.stateChange?.hungerBefore ?? 0);
    expect(trace.stateChange?.resourceDelta).toBeLessThan(0);
    expect(trace.environment).toBeDefined();
    expect(trace.gates.find((g) => g.gate === 'hunger_motivation')?.passed).toBe(true);
    expect(trace.gates.find((g) => g.gate === 'consumption_reach')?.passed).toBe(true);
    expect(trace.gates.find((g) => g.gate === 'diet_preference')?.passed).toBe(true);

    // Connect ledger event back to involved organism, habitat/environment, and 5-stage pipeline
    const episode = buildLedgerEpisodeExplanation(feedingEvent!, sim);
    expect(episode.involvedAgents[0]?.agentId).toBe(forager.id);
    expect(episode.involvedAgents[0]?.status).toBe('alive');
    expect(episode.environmentSnapshot.source).toBe('recorded_at_event');
    expect(episode.stages).toHaveLength(5);
    expect(episode.stages.every((s) => s.available)).toBe(true);
  });

  it('explains cooldown, hysteresis, and reproductive gates and separates runtime links from declared ontology', () => {
    const sim = new EcologySimulation(777);
    const focal = sim.agents.find((a) => a.species === 'titan_discus')!;
    focal.startleCooldown = 1.25;
    focal.energy = 30.0;
    focal.health = 55.0;

    // Trigger a perception + decision step
    sim.update(0.12);

    const decisionGates = evaluateAgentDecisionGates(focal, sim.clock.simulationTime);
    const startleGate = decisionGates.find((g) => g.gate === 'acoustic_startle_cooldown');
    expect(startleGate?.passed).toBe(false);
    expect(startleGate?.observed).toContain('active');

    const reproGates = evaluateReproductiveGates(focal, sim.clock.simulationTime);
    expect(focal.canReproduce(sim.clock.simulationTime)).toBe(false);
    expect(reproGates.find((g) => g.gate === 'repro_energy')?.passed).toBe(false);
    expect(reproGates.find((g) => g.gate === 'repro_health')?.passed).toBe(false);

    // Build full graph and confirm runtime edges vs declared ontology edges are explicitly separated
    const graph = buildAgentInteractionGraph(
      focal,
      sim.agents,
      sim.resources.resources,
      AquariumOntology,
      sim.clock.simulationTime
    );
    expect(graph.focalAgentId).toBe(focal.id);
    const runtimeEdges = graph.edges.filter((e) => e.provenance === 'runtime_observed');
    const ontologyEdges = graph.edges.filter((e) => e.provenance === 'ontology_declared');
    expect(runtimeEdges.length).toBeGreaterThan(0);
    expect(ontologyEdges.length).toBeGreaterThan(0);

    // An event without causalTrace must explicitly mark uncaptured stages unavailable rather than fabricating data
    const legacyEvent = sim.eventLedger.recordEvent({
      eventType: 'ENVIRONMENTAL_SHIFT',
      timestamp: sim.clock.simulationTime,
      phase: sim.phaseEngine.currentPhase,
      description: 'Legacy event without structured causalTrace',
    });
    const legacyEpisode = buildLedgerEpisodeExplanation(legacyEvent, sim);
    expect(legacyEpisode.stages.find((s) => s.stage === 'perception')?.available).toBe(false);
    expect(legacyEpisode.stages.find((s) => s.stage === 'gates')?.available).toBe(false);
    expect(legacyEpisode.environmentSnapshot.source).toBe('sampled_current_at_location');
  });

  it('keeps interaction graph inspection read-only (bit-identical simulation state)', () => {
    const simA = new EcologySimulation(2026);
    const simB = new EcologySimulation(2026);

    for (let i = 0; i < 40; i++) {
      simA.update(0.05);
      simB.update(0.05);

      const focalA = simA.agents[0];
      const graph = buildAgentInteractionGraph(
        focalA,
        simA.agents,
        simA.resources.resources,
        AquariumOntology,
        simA.clock.simulationTime
      );
      expect(graph.nodes.length).toBeGreaterThan(0);
      const recent = simA.eventLedger.getAllEvents();
      if (recent.length > 0) {
        buildLedgerEpisodeExplanation(recent[recent.length - 1], simA);
      }
    }

    expect(simA.clock.simulationTime).toBe(simB.clock.simulationTime);
    expect(simA.agents.length).toBe(simB.agents.length);
    for (let i = 0; i < simA.agents.length; i++) {
      expect(simA.agents[i].position.x).toBe(simB.agents[i].position.x);
      expect(simA.agents[i].position.y).toBe(simB.agents[i].position.y);
      expect(simA.agents[i].position.z).toBe(simB.agents[i].position.z);
      expect(simA.agents[i].energy).toBe(simB.agents[i].energy);
      expect(simA.agents[i].drives.get('hunger')).toBe(simB.agents[i].drives.get('hunger'));
    }
  });

  it('renders InteractionGraphPanel cleanly via SSR and respects UI command boundaries', () => {
    const sim = new EcologySimulation(909);
    for (let i = 0; i < 15; i++) {
      sim.update(0.05);
    }
    const focal = sim.agents[0];
    const graph = buildAgentInteractionGraph(
      focal,
      sim.agents,
      sim.resources.resources,
      AquariumOntology,
      sim.clock.simulationTime
    );

    const html = renderToStaticMarkup(
      React.createElement(InteractionGraphPanel, {
        graph,
        decisionTrace: focal.behaviour.lastDecisionTrace,
      })
    );
    expect(html).toContain('Local Perception Graph');
    expect(html).toContain(focal.id);
    expect(html).toContain('Implemented Condition Gates');

    const root = process.cwd();
    const modalSrc = fs.readFileSync(path.join(root, 'src/components/EcosystemInspectorModal.tsx'), 'utf8');
    const dossierSrc = fs.readFileSync(path.join(root, 'src/components/OrganismDossierCard.tsx'), 'utf8');
    expect(modalSrc).toContain('Episode Causal Trace');
    expect(modalSrc).toContain('InteractionGraphPanel');
    expect(dossierSrc).toContain('setShowPerceptionLinks');
    expect(dossierSrc).not.toMatch(/sceneManager\.ecologySim\./);
  });
});
