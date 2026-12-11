/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import type { EcologicalResource } from '../ecology/resources/ResourceSystem';
import type { HabitatManager } from '../ecology/habitats/HabitatManager';
import type { ISpatialFieldProvider } from '../space/fields/EnvironmentalField';
import type { AquariumOntologyService } from '../ontology/AquariumOntology';
import type { CausalGateCheck, EcologicalEvent } from '../history/EcologicalEventLedger';
import type { EcologySimulation } from '../simulation/EcologySimulation';
import type { Vector3D } from '../space/physical/Vector3D';
import type { LatentState } from '../space/hyperdimensional/LatentState';
import {
  CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF,
  CANONICAL_W_PERIOD,
  toroidalDistanceW,
} from '../space/Metric4D';

export type PerceptionGateChannel =
  | 'vision'
  | 'lateral_line'
  | 'blocked_range'
  | 'blocked_w'
  | 'blocked_fov';

export interface PerceptionLinkEvaluation {
  targetId: string;
  targetKind: 'agent' | 'resource';
  targetLabel: string;
  speciesOrType: string;
  targetPosition: { x: number; y: number; z: number; w: number | null };
  perceivable: boolean;
  channel: PerceptionGateChannel;
  distance3D: number;
  effectiveVisualRadius: number;
  auditoryRadius: number;
  toroidalDeltaW: number | null;
  weightedDeltaW: number | null;
  weightedWCutoff: number;
  fovDot: number | null;
  minFovDot: number;
  fovDeg: number;
  bearingDeg: number | null;
  salience: number;
  gates: CausalGateCheck[];
  blockingReason: string | null;
}

export interface InteractionGraphNode {
  id: string;
  kind: 'focal_agent' | 'agent' | 'resource' | 'ontology_taxon';
  label: string;
  sublabel: string;
  x: number;
  y: number;
  z: number;
  w?: number;
  status?: string;
  provenance: 'runtime_observed' | 'ontology_declared';
}

export interface InteractionGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  category: 'perception' | 'behaviour_target' | 'social' | 'ontology';
  perceivable: boolean;
  channelOrType: string;
  label: string;
  distance3D?: number;
  deltaW?: number | null;
  salience?: number;
  provenance: 'runtime_observed' | 'ontology_declared';
  gates: CausalGateCheck[];
  blockingReason: string | null;
}

export interface AgentInteractionGraphSnapshot {
  focalAgentId: string;
  focalSpecies: string;
  simTime: number;
  turbidityEvaluated: number;
  nodes: InteractionGraphNode[];
  edges: InteractionGraphEdge[];
  perceptionLinks: PerceptionLinkEvaluation[];
  decisionGates: CausalGateCheck[];
  reproductionGates: CausalGateCheck[];
  summaryCounts: {
    perceivedAgents: number;
    blockedAgents: number;
    perceivedResources: number;
    blockedResources: number;
    ontologyRelations: number;
    activeAnticId?: string;
  };
}

export interface LedgerEpisodeContext {
  event: EcologicalEvent;
  causalChain: EcologicalEvent[];
  involvedAgents: Array<{
    agentId: string;
    status: 'alive' | 'dead' | 'missing_removed';
    species?: string;
    lifecycle?: string;
    energy?: number;
    health?: number;
    behaviour?: string;
    habitatId?: string;
  }>;
  environmentSnapshot: {
    source: 'recorded_at_event' | 'sampled_current_at_location';
    habitatId?: string;
    habitatName?: string;
    nutrients: number;
    oxygen: number;
    temperature: number;
    illumination: number;
    turbidity: number;
  };
  stages: Array<{
    stage: 'perception' | 'gates' | 'decision' | 'state_change' | 'event_record';
    title: string;
    available: boolean;
    summary: string;
  }>;
}

/**
 * Evaluates every real sensory gate inside PerceptionSystem.canPerceive for a single target
 * without mutating any simulation state.
 */
export function evaluatePerceptionGates(
  observer: EcologicalAgent,
  params: {
    targetId: string;
    targetKind: 'agent' | 'resource';
    targetLabel: string;
    speciesOrType: string;
    targetPos: Vector3D;
    targetLatent?: LatentState;
    turbidity?: number;
  }
): PerceptionLinkEvaluation {
  const turbidity = params.turbidity ?? 0;
  const cfg = observer.perception.config;
  const check = observer.perception.canPerceive(
    observer.position,
    observer.velocity,
    observer.latentState,
    params.targetPos,
    params.targetLatent,
    turbidity
  );

  const dist3D = check.distance;
  const effectiveVisualRadius =
    cfg.visualRadius / (1.0 + Math.max(0, turbidity / cfg.turbidityThreshold));
  const maxReach = Math.max(effectiveVisualRadius, cfg.auditoryRadius);
  const rangePassed = dist3D <= maxReach;

  const deltaW = params.targetLatent
    ? toroidalDistanceW(observer.latentState.temporalW, params.targetLatent.temporalW, CANONICAL_W_PERIOD)
    : null;
  const weightedDeltaW =
    deltaW !== null ? deltaW * Math.max(0, cfg.latentSensitivity) : null;
  const wPassed =
    weightedDeltaW === null || weightedDeltaW <= CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF;

  const toTarget = params.targetPos.clone().sub(observer.position).normalize();
  const forward = observer.velocity.clone().normalize();
  const fovDot = forward.lengthSq() > 0 ? forward.dot(toTarget) : 0;
  const halfFovRad = cfg.fieldOfViewRad * 0.5;
  const minFovDot = Math.cos(halfFovRad);
  const fovDeg = (cfg.fieldOfViewRad * 180) / Math.PI;
  const bearingDeg =
    forward.lengthSq() > 0 && toTarget.lengthSq() > 0
      ? (Math.acos(Math.max(-1, Math.min(1, fovDot))) * 180) / Math.PI
      : null;

  const lateralLinePassed = dist3D <= cfg.auditoryRadius;
  const fovPassed = fovDot >= minFovDot;

  let channel: PerceptionGateChannel = 'vision';
  let blockingReason: string | null = null;
  if (!rangePassed) {
    channel = 'blocked_range';
    blockingReason = `Distance ${dist3D.toFixed(2)}m exceeds visual (${effectiveVisualRadius.toFixed(2)}m) and lateral-line (${cfg.auditoryRadius.toFixed(2)}m) radii`;
  } else if (!wPassed) {
    channel = 'blocked_w';
    blockingReason = `Weighted Δw (${weightedDeltaW!.toFixed(2)}) exceeds canonical cutoff (${CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF.toFixed(1)})`;
  } else if (lateralLinePassed) {
    channel = 'lateral_line';
  } else if (!fovPassed) {
    channel = 'blocked_fov';
    blockingReason = `Bearing ${bearingDeg !== null ? bearingDeg.toFixed(0) : '?'}° outside ${fovDeg.toFixed(0)}° FOV cone (dot ${fovDot.toFixed(2)} < ${minFovDot.toFixed(2)})`;
  } else {
    channel = 'vision';
  }

  const gates: CausalGateCheck[] = [
    {
      gate: 'sensory_range',
      label: '3D sensory reach',
      passed: rangePassed,
      observed: `${dist3D.toFixed(2)}m`,
      threshold: `<= ${maxReach.toFixed(2)}m (vis ${effectiveVisualRadius.toFixed(2)}m, aud ${cfg.auditoryRadius.toFixed(2)}m)`,
    },
  ];

  if (deltaW !== null && weightedDeltaW !== null) {
    gates.push({
      gate: 'temporal_w_cutoff',
      label: '4D toroidal Δw sensitivity',
      passed: wPassed,
      observed: `${deltaW.toFixed(1)}w (weighted ${weightedDeltaW.toFixed(2)})`,
      threshold: `<= ${CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF.toFixed(1)} weighted`,
    });
  }

  gates.push({
    gate: 'fov_or_lateral_line',
    label: lateralLinePassed ? 'Omnidirectional lateral-line bypass' : 'Vision FOV bearing cone',
    passed: lateralLinePassed || fovPassed,
    observed: lateralLinePassed
      ? `${dist3D.toFixed(2)}m <= aud ${cfg.auditoryRadius.toFixed(2)}m`
      : `dot ${fovDot.toFixed(2)}${bearingDeg !== null ? ` (${bearingDeg.toFixed(0)}°)` : ''}`,
    threshold: lateralLinePassed
      ? `<= ${cfg.auditoryRadius.toFixed(2)}m`
      : `dot >= ${minFovDot.toFixed(2)} (${fovDeg.toFixed(0)}° FOV)`,
  });

  return {
    targetId: params.targetId,
    targetKind: params.targetKind,
    targetLabel: params.targetLabel,
    speciesOrType: params.speciesOrType,
    targetPosition: {
      x: params.targetPos.x,
      y: params.targetPos.y,
      z: params.targetPos.z,
      w: params.targetLatent ? params.targetLatent.temporalW : null,
    },
    perceivable: check.perceivable,
    channel,
    distance3D: dist3D,
    effectiveVisualRadius,
    auditoryRadius: cfg.auditoryRadius,
    toroidalDeltaW: deltaW,
    weightedDeltaW,
    weightedWCutoff: CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF,
    fovDot,
    minFovDot,
    fovDeg,
    bearingDeg,
    salience: check.salience,
    gates,
    blockingReason,
  };
}

/**
 * Evaluates actual implemented reproductive gating conditions from EcologicalAgent.canReproduce
 * and AnticCandidateGenerator COURT_SHIP/SPAWNING rules.
 */
export function evaluateReproductiveGates(
  agent: EcologicalAgent,
  simTime: number
): CausalGateCheck[] {
  const rep = agent.speciesTraits.traits.reproduction;
  const requiredEnergy = Math.max(rep.minEnergyToReproduce, rep.energyCost + 10.0);
  const elapsedRecovery = simTime - agent.lastReproductionTime;
  const stageOk = agent.lifecycle === 'mature' || agent.lifecycle === 'adult';
  const energyOk = agent.energy >= requiredEnergy;
  const recoveryOk = elapsedRecovery >= rep.recoveryInterval;
  const healthOk = agent.health >= 65.0;

  return [
    {
      gate: 'repro_lifecycle',
      label: 'Lifecycle maturity',
      passed: stageOk,
      observed: agent.lifecycle,
      threshold: 'mature | adult',
    },
    {
      gate: 'repro_energy',
      label: 'Metabolic energy reserve',
      passed: energyOk,
      observed: `${agent.energy.toFixed(1)}%`,
      threshold: `>= ${requiredEnergy.toFixed(1)}%`,
    },
    {
      gate: 'repro_cooldown',
      label: 'Recovery interval cooldown',
      passed: recoveryOk,
      observed: `${elapsedRecovery.toFixed(1)}s`,
      threshold: `>= ${rep.recoveryInterval.toFixed(1)}s`,
    },
    {
      gate: 'repro_health',
      label: 'Minimum health threshold',
      passed: healthOk,
      observed: `${agent.health.toFixed(1)}%`,
      threshold: '>= 65.0%',
    },
  ];
}

/**
 * Evaluates actual BehaviourSystem & acoustic cooldown gates for the focal agent.
 */
export function evaluateAgentDecisionGates(
  agent: EcologicalAgent,
  simTime: number
): CausalGateCheck[] {
  const trace = agent.behaviour.lastDecisionTrace;
  const hunger = agent.drives.get('hunger');
  const fear = agent.drives.get('fear');
  const curiosity = agent.drives.get('curiosity');
  const social = agent.drives.get('socialisation');
  const rest = agent.drives.get('rest');
  const territorial = agent.drives.get('territoriality');

  const gates: CausalGateCheck[] = [];

  if (trace) {
    const elapsedInCurrent = Math.max(0, simTime - agent.behaviour.currentBehaviour.startTime);
    gates.push({
      gate: 'behaviour_hysteresis',
      label: 'Behaviour switch hysteresis lock',
      passed: !trace.hysteresisHeld,
      observed: trace.hysteresisHeld
        ? `held ${trace.selectedBehaviour} (${elapsedInCurrent.toFixed(2)}s / 2.50s)`
        : `unlocked (${trace.selectedBehaviour} score ${trace.selectedScore.toFixed(2)})`,
      threshold: `Δscore >= +${trace.hysteresisThreshold.toFixed(2)} or elapsed >= 2.50s (bypassed by flee)`,
    });
  }

  gates.push(
    {
      gate: 'acoustic_startle_cooldown',
      label: 'Acoustic startle refractory cooldown',
      passed: agent.startleCooldown <= 0,
      observed: agent.startleCooldown > 0 ? `${agent.startleCooldown.toFixed(2)}s active` : 'ready (0.00s)',
      threshold: '<= 0.00s (1.80s after startle)',
    },
    {
      gate: 'feed_hunger_gate',
      label: 'Foraging hunger threshold',
      passed: hunger > 0.25,
      observed: hunger.toFixed(2),
      threshold: '> 0.25 (visual) / > 0.40 (memory)',
    },
    {
      gate: 'flee_fear_gate',
      label: 'Fear threat drive threshold',
      passed: fear > 0.45,
      observed: fear.toFixed(2),
      threshold: '> 0.45 (or hazard/startle event)',
    },
    {
      gate: 'investigate_curiosity_gate',
      label: 'Curiosity investigation threshold',
      passed: curiosity > 0.35,
      observed: curiosity.toFixed(2),
      threshold: '> 0.35',
    },
    {
      gate: 'social_school_gate',
      label: 'Socialisation drive threshold',
      passed: social > 0.3,
      observed: social.toFixed(2),
      threshold: '> 0.30 (school >= 2) / > 0.40 (socialise 1)',
    },
    {
      gate: 'rest_fatigue_gate',
      label: 'Rest fatigue threshold',
      passed: rest > 0.5,
      observed: rest.toFixed(2),
      threshold: '> 0.50 (benthic antic > 0.65)',
    },
    {
      gate: 'territorial_defend_gate',
      label: 'Territorial defense threshold',
      passed: territorial > 0.5,
      observed: territorial.toFixed(2),
      threshold: '> 0.50 (intruder < 3.0m, fam < 0.4)',
    }
  );

  return gates;
}

/**
 * Builds the read-only local perception, social, behavioural, and ontology interaction graph
 * centered on a focal EcologicalAgent.
 */
export function buildAgentInteractionGraph(
  focalAgent: EcologicalAgent,
  allAgents: readonly EcologicalAgent[],
  resources: readonly EcologicalResource[],
  ontology: AquariumOntologyService,
  simTime: number,
  options?: {
    maxPeerNodes?: number;
    maxResourceNodes?: number;
    turbidity?: number;
  }
): AgentInteractionGraphSnapshot {
  const maxPeerNodes = options?.maxPeerNodes ?? 8;
  const maxResourceNodes = options?.maxResourceNodes ?? 6;
  // Note: EcologySimulation currently passes default turbidity = 0 into canPerceive.
  const turbidity = options?.turbidity ?? 0;

  const nodes: InteractionGraphNode[] = [
    {
      id: focalAgent.id,
      kind: 'focal_agent',
      label: focalAgent.id,
      sublabel: `${focalAgent.species} · ${focalAgent.behaviour.currentBehaviour.type}`,
      x: focalAgent.position.x,
      y: focalAgent.position.y,
      z: focalAgent.position.z,
      w: focalAgent.latentState.temporalW,
      status: focalAgent.lifecycle,
      provenance: 'runtime_observed',
    },
  ];

  const edges: InteractionGraphEdge[] = [];
  const perceptionLinks: PerceptionLinkEvaluation[] = [];

  const peerCandidates = allAgents
    .filter((other) => other.id !== focalAgent.id && other.lifecycle !== 'dead')
    .map((other) => ({
      agent: other,
      dist: focalAgent.position.distanceTo(other.position),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, maxPeerNodes);

  let perceivedAgents = 0;
  let blockedAgents = 0;
  for (const { agent: other } of peerCandidates) {
    const evalRes = evaluatePerceptionGates(focalAgent, {
      targetId: other.id,
      targetKind: 'agent',
      targetLabel: other.id,
      speciesOrType: other.species,
      targetPos: other.position,
      targetLatent: other.latentState,
      turbidity,
    });
    perceptionLinks.push(evalRes);
    if (evalRes.perceivable) perceivedAgents++;
    else blockedAgents++;

    nodes.push({
      id: other.id,
      kind: 'agent',
      label: other.id,
      sublabel: `${other.species} · ${evalRes.distance3D.toFixed(1)}m`,
      x: other.position.x,
      y: other.position.y,
      z: other.position.z,
      w: other.latentState.temporalW,
      status: other.lifecycle,
      provenance: 'runtime_observed',
    });

    edges.push({
      id: `perc-${focalAgent.id}-${other.id}`,
      sourceId: focalAgent.id,
      targetId: other.id,
      category: 'perception',
      perceivable: evalRes.perceivable,
      channelOrType: evalRes.channel,
      label: evalRes.perceivable
        ? `${evalRes.channel === 'lateral_line' ? 'Lateral Line' : 'Vision'} (${evalRes.distance3D.toFixed(1)}m)`
        : evalRes.channel === 'blocked_w'
        ? `Blocked Δw (${evalRes.toroidalDeltaW?.toFixed(1)}w)`
        : evalRes.channel === 'blocked_fov'
        ? `Blocked FOV (${evalRes.bearingDeg?.toFixed(0)}°)`
        : `Out of Range (${evalRes.distance3D.toFixed(1)}m)`,
      distance3D: evalRes.distance3D,
      deltaW: evalRes.toroidalDeltaW,
      salience: evalRes.salience,
      provenance: 'runtime_observed',
      gates: evalRes.gates,
      blockingReason: evalRes.blockingReason,
    });

    const rel = focalAgent.relationships.getRelationship(other.id);
    if (
      rel.familiarity > 0.01 ||
      Math.abs(rel.affinity) > 0.01 ||
      rel.fear > 0.01 ||
      Math.abs(rel.dominance) > 0.01
    ) {
      edges.push({
        id: `rel-${focalAgent.id}-${other.id}`,
        sourceId: focalAgent.id,
        targetId: other.id,
        category: 'social',
        perceivable: evalRes.perceivable,
        channelOrType: 'relationship',
        label: `Aff ${rel.affinity.toFixed(2)} · Fam ${rel.familiarity.toFixed(2)} · Fear ${rel.fear.toFixed(2)}`,
        distance3D: evalRes.distance3D,
        deltaW: evalRes.toroidalDeltaW,
        provenance: 'runtime_observed',
        gates: [],
        blockingReason: null,
      });
    }
  }

  const activeResources = resources
    .filter((r) => r.quantity > 0.01)
    .map((res) => ({
      res,
      dist: focalAgent.position.distanceTo(res.position),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, maxResourceNodes);

  let perceivedResources = 0;
  let blockedResources = 0;
  for (const { res } of activeResources) {
    const evalRes = evaluatePerceptionGates(focalAgent, {
      targetId: res.id,
      targetKind: 'resource',
      targetLabel: res.id,
      speciesOrType: res.type,
      targetPos: res.position,
      turbidity,
    });
    perceptionLinks.push(evalRes);
    if (evalRes.perceivable) perceivedResources++;
    else blockedResources++;

    nodes.push({
      id: res.id,
      kind: 'resource',
      label: res.type.replace(/_/g, ' '),
      sublabel: `${res.quantity.toFixed(2)}u · ${evalRes.distance3D.toFixed(1)}m`,
      x: res.position.x,
      y: res.position.y,
      z: res.position.z,
      provenance: 'runtime_observed',
    });

    edges.push({
      id: `perc-${focalAgent.id}-${res.id}`,
      sourceId: focalAgent.id,
      targetId: res.id,
      category: 'perception',
      perceivable: evalRes.perceivable,
      channelOrType: evalRes.channel,
      label: evalRes.perceivable
        ? `${evalRes.channel === 'lateral_line' ? 'Lateral Line' : 'Vision'} (${evalRes.distance3D.toFixed(1)}m)`
        : evalRes.channel === 'blocked_fov'
        ? `Blocked FOV (${evalRes.bearingDeg?.toFixed(0)}°)`
        : `Out of Range (${evalRes.distance3D.toFixed(1)}m)`,
      distance3D: evalRes.distance3D,
      deltaW: null,
      salience: evalRes.salience,
      provenance: 'runtime_observed',
      gates: evalRes.gates,
      blockingReason: evalRes.blockingReason,
    });
  }

  const targetEntityId = focalAgent.behaviour.currentBehaviour.targetEntityId;
  if (targetEntityId && nodes.some((n) => n.id === targetEntityId)) {
    edges.push({
      id: `beh-${focalAgent.id}-${targetEntityId}`,
      sourceId: focalAgent.id,
      targetId: targetEntityId,
      category: 'behaviour_target',
      perceivable: true,
      channelOrType: focalAgent.behaviour.currentBehaviour.type,
      label: `Active target: ${focalAgent.behaviour.currentBehaviour.type}`,
      provenance: 'runtime_observed',
      gates: [],
      blockingReason: null,
    });
  }

  // Declared ecological relations from AquariumOntology (clearly labeled ontology_declared)
  let ontologyRelations = 0;
  const focalTaxon = ontology.resolveNode(focalAgent.species);
  if (focalTaxon) {
    const outgoing = ontology
      .getOutgoingRelations(focalTaxon.id)
      .filter((r) => r.type !== 'inhabits-biome');
    const incoming = ontology
      .getIncomingRelations(focalTaxon.id)
      .filter((r) => r.type !== 'inhabits-biome');

    for (const rel of outgoing) {
      const targetNode = ontology.getNode(rel.targetId);
      if (!targetNode) continue;
      ontologyRelations++;
      const ontNodeId = `ont:${targetNode.id}`;
      if (!nodes.some((n) => n.id === ontNodeId)) {
        nodes.push({
          id: ontNodeId,
          kind: 'ontology_taxon',
          label: targetNode.commonName,
          sublabel: `${targetNode.scientificName} (Declared)`,
          x: focalAgent.position.x,
          y: focalAgent.position.y,
          z: focalAgent.position.z,
          provenance: 'ontology_declared',
        });
      }
      edges.push({
        id: `ont-out-${focalTaxon.id}-${rel.type}-${targetNode.id}`,
        sourceId: focalAgent.id,
        targetId: ontNodeId,
        category: 'ontology',
        perceivable: true,
        channelOrType: rel.type,
        label: `${ontology.getRelationLabel(rel.type)} (${targetNode.commonName})`,
        provenance: 'ontology_declared',
        gates: [],
        blockingReason: null,
      });
    }

    for (const rel of incoming) {
      const sourceNode = ontology.getNode(rel.sourceId);
      if (!sourceNode) continue;
      ontologyRelations++;
      const ontNodeId = `ont:${sourceNode.id}`;
      if (!nodes.some((n) => n.id === ontNodeId)) {
        nodes.push({
          id: ontNodeId,
          kind: 'ontology_taxon',
          label: sourceNode.commonName,
          sublabel: `${sourceNode.scientificName} (Declared)`,
          x: focalAgent.position.x,
          y: focalAgent.position.y,
          z: focalAgent.position.z,
          provenance: 'ontology_declared',
        });
      }
      edges.push({
        id: `ont-in-${sourceNode.id}-${rel.type}-${focalTaxon.id}`,
        sourceId: ontNodeId,
        targetId: focalAgent.id,
        category: 'ontology',
        perceivable: true,
        channelOrType: rel.type,
        label: `${sourceNode.commonName} ${ontology.getRelationLabel(rel.type)}`,
        provenance: 'ontology_declared',
        gates: [],
        blockingReason: null,
      });
    }
  }

  return {
    focalAgentId: focalAgent.id,
    focalSpecies: focalAgent.species,
    simTime,
    turbidityEvaluated: turbidity,
    nodes,
    edges,
    perceptionLinks,
    decisionGates: evaluateAgentDecisionGates(focalAgent, simTime),
    reproductionGates: evaluateReproductiveGates(focalAgent, simTime),
    summaryCounts: {
      perceivedAgents,
      blockedAgents,
      perceivedResources,
      blockedResources,
      ontologyRelations,
      activeAnticId: focalAgent.currentAnticId,
    },
  };
}

/**
 * Connects an EcologicalEventLedger entry directly to live/historical participant organisms,
 * sampled environmental conditions at the event location, and step-by-step causal stages
 * strictly grounded in recorded telemetry (never inventing absent stages).
 */
export function buildLedgerEpisodeExplanation(
  event: EcologicalEvent,
  ecologySim: Pick<EcologySimulation, 'agents' | 'fields' | 'habitats' | 'environment' | 'eventLedger'>
): LedgerEpisodeContext {
  const causalChain = ecologySim.eventLedger.traceCausalChain(event.id);
  const involvedAgents = event.participants.map((id) => {
    const live = ecologySim.agents.find((a) => a.id === id);
    if (!live) {
      return { agentId: id, status: 'missing_removed' as const };
    }
    return {
      agentId: live.id,
      status: live.lifecycle === 'dead' ? ('dead' as const) : ('alive' as const),
      species: live.species,
      lifecycle: live.lifecycle,
      energy: live.energy,
      health: live.health,
      behaviour: live.behaviour.currentBehaviour.type,
      habitatId: live.currentHabitatId,
    };
  });

  const recordedEnv = event.causalTrace?.environment;
  const loc = event.location ?? { x: 0, y: 0, z: 0 };
  const resolvedHabitatId =
    recordedEnv?.habitatId ??
    event.habitatId ??
    ecologySim.habitats.getHabitatAt(loc as Vector3D)?.id;
  const habitatObj = resolvedHabitatId
    ? ecologySim.habitats.getAllHabitats().find((h) => h.id === resolvedHabitatId)
    : undefined;

  const environmentSnapshot = recordedEnv
    ? {
        source: 'recorded_at_event' as const,
        habitatId: resolvedHabitatId,
        habitatName: habitatObj?.name,
        nutrients: recordedEnv.nutrients ?? ecologySim.fields.sample(loc.x, loc.y, loc.z, 'nutrients'),
        oxygen: recordedEnv.oxygen ?? ecologySim.fields.sample(loc.x, loc.y, loc.z, 'oxygen'),
        temperature: recordedEnv.temperature ?? ecologySim.fields.sample(loc.x, loc.y, loc.z, 'temperature'),
        illumination: recordedEnv.illumination ?? ecologySim.fields.sample(loc.x, loc.y, loc.z, 'illumination'),
        turbidity: recordedEnv.turbidity ?? ecologySim.environment.water.turbidity,
      }
    : {
        source: 'sampled_current_at_location' as const,
        habitatId: resolvedHabitatId,
        habitatName: habitatObj?.name,
        nutrients: ecologySim.fields.sample(loc.x, loc.y, loc.z, 'nutrients'),
        oxygen: ecologySim.fields.sample(loc.x, loc.y, loc.z, 'oxygen'),
        temperature: ecologySim.fields.sample(loc.x, loc.y, loc.z, 'temperature'),
        illumination: ecologySim.fields.sample(loc.x, loc.y, loc.z, 'illumination'),
        turbidity: ecologySim.environment.water.turbidity,
      };

  const trace = event.causalTrace;
  const stages: LedgerEpisodeContext['stages'] = [
    {
      stage: 'perception',
      title: '1. Perception & Sensory Trigger',
      available: Boolean(trace?.perception),
      summary: trace?.perception?.summary ?? 'No sensory perception snapshot recorded for this event.',
    },
    {
      stage: 'gates',
      title: '2. Gate & Threshold Checks',
      available: Boolean(trace?.gates && trace.gates.length > 0),
      summary:
        trace?.gates && trace.gates.length > 0
          ? `${trace.gates.filter((g) => g.passed).length}/${trace.gates.length} gates passed`
          : 'No explicit gate vector captured for this event type.',
    },
    {
      stage: 'decision',
      title: '3. Behavioural / Scheduler Decision',
      available: Boolean(trace?.decision || event.cause?.description),
      summary: trace?.decision
        ? `${trace.decision.behaviour}${trace.decision.score !== undefined ? ` (score ${trace.decision.score.toFixed(2)})` : ''} — ${trace.decision.reason}`
        : event.cause?.description ?? 'Direct trigger event (no competing decision candidate).',
    },
    {
      stage: 'state_change',
      title: '4. Authoritative State Change',
      available: Boolean(trace?.stateChange || Object.keys(event.effects).length > 0),
      summary:
        trace?.stateChange?.summary ??
        (Object.keys(event.effects).length > 0
          ? Object.entries(event.effects)
              .map(([k, v]) => `${k}: ${typeof v === 'number' ? v.toFixed(2) : String(v)}`)
              .join(' · ')
          : 'No numerical state delta recorded.'),
    },
    {
      stage: 'event_record',
      title: '5. Event Ledger Record',
      available: true,
      summary: `[${event.eventType}] at T+${event.timestamp.toFixed(1)}s (${event.phase}) · ${event.description}`,
    },
  ];

  return {
    event,
    causalChain,
    involvedAgents,
    environmentSnapshot,
    stages,
  };
}
