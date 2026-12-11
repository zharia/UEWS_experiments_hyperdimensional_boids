/**
 * Ecosystem Inspector & Telemetry HUD.
 *
 * Provides real-time visibility into the underlying multi-scalar artificial ecology:
 *  - Ecological Phase & State Transitions
 *  - Multi-scalar Simulation Clock Controls
 *  - Populations, Demographics & Habitat Niche Allocations
 *  - Authoritative Causal Ecological Event Ledger with historical trace
 *  - Active Episodic Antics & Manifested Antic Scenes
 *  - Deep Agent Inspector (Drives, Episodic Memory, Social Relationships, Selected Behaviour, Lifecycle)
 *  - Environmental Field Summary (Nutrients, Temperature, Oxygen, Illumination)
 *  - Versioned World State Persistence (v0.2 Save/Load/Reset with idle-time simulation)
 */

import React, { useMemo, useState } from 'react';
import {
  X,
  Play,
  Pause,
  FastForward,
  Save,
  RotateCcw,
  Upload,
  Brain,
  Layers,
  Sparkles,
  Compass,
  Heart,
  Eye,
  Shield,
  Zap,
  Activity,
  ChevronRight,
  Database,
  Users,
  ScrollText,
  GitBranch,
  MapPin,
  Radio,
  Volume2,
  Waves,
} from 'lucide-react';
import { EcologySimulation } from '../simulation/EcologySimulation';
import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { EcologicalPhaseType } from '../phases/phase/EcologicalPhase';
import { generateMorphologicalSignature } from '../morphology/MorphologicalSignature';
import { SPECIES_CONFIGS } from '../simulation/species';
import {
  AquariumOntology,
  OntologyNode,
  auditOntologyRelations,
  getRelationAuditEntry,
  type CausalCouplingStatus,
} from '../ontology';
import { BIOME_DEFINITIONS, BiomeId } from '../biome/BiomeField4D';
import { TrajectoryInspector } from '../inspection/TrajectoryInspector';
import {
  buildAgentInteractionGraph,
  buildLedgerEpisodeExplanation,
} from '../inspection/InteractionGraph';
import { InteractionGraphPanel } from './InteractionGraphPanel';
import { AquariumSceneManager } from '../rendering/aquariumScene';
import {
  buildFieldDiagnosticsReport,
  buildPopulationDiagnostics,
  DiagnosticFieldChannelId,
  evaluateFieldColorRGBA,
  sampleNormalizedFieldSlice,
} from '../inspection/PopulationFieldDiagnostics';
import { FieldOverlayConfig } from '../rendering/fieldDiagnosticOverlay';

interface EcosystemInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  ecologySim: EcologySimulation;
  sceneManager?: AquariumSceneManager | null;
}

export const EcosystemInspectorModal: React.FC<EcosystemInspectorModalProps> = ({
  isOpen,
  onClose,
  ecologySim,
  sceneManager = null,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'populations' | 'ontology' | 'history' | 'antics' | 'agents' | 'fields' | 'persistence' | 'acoustic'>('overview');
  const [selectedAgentId, setSelectedAgentId] = useState<string>(ecologySim.agents[0]?.id || '');
  const [selectedTaxonId, setSelectedTaxonId] = useState<string>('species:titan_discus');
  const [ontologyKingdomFilter, setOntologyKingdomFilter] = useState<string>('all');
  const [ontologyBiomeFilter, setOntologyBiomeFilter] = useState<'all' | BiomeId>('all');
  const [ontologyQuery, setOntologyQuery] = useState<string>('');
  const [persistenceFeedback, setPersistenceFeedback] = useState<string>('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [, setUiTick] = useState<number>(0);
  const agentTrajectoryInspector = useMemo(
    () => new TrajectoryInspector({ capacity: 120, sampleIntervalSeconds: 0.25 }),
    []
  );
  const [agentSampleInterval, setAgentSampleInterval] = useState<number>(0.25);
  const [agentTrajectoryCapacity, setAgentTrajectoryCapacity] = useState<number>(120);
  const [selectedFieldChannel, setSelectedFieldChannel] =
    useState<DiagnosticFieldChannelId>('nutrients');
  const [fieldSliceZ, setFieldSliceZ] = useState<number>(0.5);
  const [fieldScaleMode, setFieldScaleMode] = useState<'domain' | 'relative'>('domain');
  const [overlayConfig, setOverlayConfig] = useState<FieldOverlayConfig>(
    () =>
      sceneManager?.getFieldOverlayConfig() ?? {
        enabled: false,
        channel: 'nutrients',
        sliceZNorm: 0.5,
        opacity: 0.52,
        scaleMode: 'domain',
      }
  );

  if (!isOpen) return null;

  const telemetry = ecologySim.getTelemetry();
  const popDiagnostics =
    activeTab === 'populations' || activeTab === 'overview'
      ? buildPopulationDiagnostics(ecologySim, {
          boidSim: sceneManager?.boidSim ?? null,
          microFaunaSim: sceneManager?.microFaunaSim ?? null,
          algaeCoverage: sceneManager?.floraSim?.coverage ?? 20.0,
        })
      : null;
  const fieldDiagnostics =
    activeTab === 'fields'
      ? buildFieldDiagnosticsReport(
          ecologySim.fields,
          sceneManager?.volumetricField ?? null
        )
      : null;
  const activeFieldSlice =
    activeTab === 'fields'
      ? sampleNormalizedFieldSlice(
          selectedFieldChannel,
          ecologySim.fields,
          sceneManager?.volumetricField ?? null,
          {
            zNorm: fieldSliceZ,
            scaleMode: fieldScaleMode,
          }
        )
      : null;
  const selectedAgent = ecologySim.agents.find((a) => a.id === selectedAgentId) || ecologySim.agents[0];
  if (activeTab === 'agents' && selectedAgent) {
    agentTrajectoryInspector.sampleAgentIfDue(selectedAgent, telemetry.simulationTime);
  }
  const selectedAgentInspection =
    activeTab === 'agents' && selectedAgent
      ? agentTrajectoryInspector.inspectAgentState(selectedAgent, {
          simulationTime: telemetry.simulationTime,
          waterTurbidity: ecologySim.environment.water.turbidity,
        })
      : null;
  const selectedAgentGraph =
    activeTab === 'agents' && selectedAgent
      ? buildAgentInteractionGraph(
          selectedAgent,
          ecologySim.agents,
          ecologySim.resources.resources,
          AquariumOntology,
          telemetry.simulationTime
        )
      : null;
  const allEvents = ecologySim.eventLedger.getAllEvents().slice(-50).reverse();
  const selectedEvent = selectedEventId
    ? ecologySim.eventLedger.getEventById(selectedEventId)
    : undefined;
  const selectedEpisodeContext = selectedEvent
    ? buildLedgerEpisodeExplanation(selectedEvent, ecologySim)
    : null;
  const causalChain = selectedEpisodeContext ? selectedEpisodeContext.causalChain : [];

  const handleSave = async () => {
    const success = await ecologySim.save();
    setPersistenceFeedback(success ? 'World state saved successfully (v0.2 with Populations, Habitats, & Ledger)!' : 'Failed to save world state.');
    setTimeout(() => setPersistenceFeedback(''), 3500);
  };

  const handleLoad = async () => {
    const success = await ecologySim.load();
    setPersistenceFeedback(success ? 'World state restored successfully (v0.2)!' : 'No saved world found.');
    setTimeout(() => setPersistenceFeedback(''), 3500);
  };

  const handleReset = () => {
    ecologySim.reset();
    setUiTick((n) => n + 1);
    setPersistenceFeedback('Ecosystem re-seeded to initial colonisation state.');
    setTimeout(() => setPersistenceFeedback(''), 3500);
  };

  const getPhaseColor = (phase: string) => {
    switch (phase) {
      case 'GENESIS': return 'bg-slate-800 text-slate-300 border-slate-700';
      case 'COLONISATION': return 'bg-sky-950 text-sky-300 border-sky-800';
      case 'ESTABLISHMENT': return 'bg-emerald-950 text-emerald-300 border-emerald-800';
      case 'DIVERSIFICATION': return 'bg-teal-950 text-teal-300 border-teal-800';
      case 'EQUILIBRIUM': return 'bg-indigo-950 text-indigo-300 border-indigo-800';
      case 'PERTURBATION': return 'bg-amber-950 text-amber-300 border-amber-800';
      case 'COLLAPSE': return 'bg-rose-950 text-rose-300 border-rose-800';
      case 'REGENERATION': return 'bg-lime-950 text-lime-300 border-lime-800';
      default: return 'bg-cyan-950 text-cyan-300 border-cyan-800';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <div className="flex flex-col w-full max-w-5xl h-[88vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-teal-900/50 border border-teal-700/50 text-teal-300">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold tracking-wide text-white">Ecosystem Dynamics & Causal Ledger</h2>
                <span className={`px-2.5 py-0.5 text-xs font-mono font-medium rounded-full border ${getPhaseColor(telemetry.currentPhase)}`}>
                  {telemetry.currentPhase}
                </span>
                <span className="px-2 py-0.5 text-xs font-mono rounded bg-slate-800 text-slate-400">
                  Observer: {telemetry.observerState}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Sim Time: {telemetry.simulationTime.toFixed(1)}s (Epoch duration: {telemetry.phaseDurationSeconds.toFixed(1)}s) | {telemetry.agentCount} Organisms
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Simulation Clock Quick Controls */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-800/80 rounded-lg border border-slate-700/60">
              <button
                onClick={() => {
                  ecologySim.togglePaused();
                  setUiTick((n) => n + 1);
                }}
                className="p-1.5 rounded hover:bg-slate-700 text-slate-300 transition-colors"
                title={ecologySim.clock.isPaused ? "Resume Clock" : "Pause Clock"}
              >
                {ecologySim.clock.isPaused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4 text-amber-400" />}
              </button>
              {[1.0, 2.0, 5.0].map((scale) => (
                <button
                  key={scale}
                  onClick={() => {
                    ecologySim.setTimeScale(scale);
                    setUiTick((n) => n + 1);
                  }}
                  className={`px-2 py-1 text-xs font-mono rounded transition-colors ${
                    ecologySim.clock.timeScale === scale
                      ? 'bg-teal-700 text-white font-semibold'
                      : 'hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {scale}x
                </button>
              ))}
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex px-6 border-b border-slate-800 bg-slate-900/50 overflow-x-auto">
          {[
            { id: 'overview', label: 'Ecology Overview', icon: Layers },
            { id: 'populations', label: `Populations & Habitats`, icon: Users },
            { id: 'ontology', label: `Domain Ontology (${AquariumOntology.getAllNodes().length})`, icon: GitBranch },
            { id: 'history', label: `Causal Ledger (${allEvents.length})`, icon: ScrollText },
            { id: 'antics', label: `Antics & Scenes (${telemetry.activeAntics.length})`, icon: Sparkles },
            { id: 'agents', label: `Agent Cognition (${ecologySim.agents.length})`, icon: Brain },
            { id: 'fields', label: 'Environmental Fields', icon: Compass },
            { id: 'acoustic', label: 'Acoustic Soundscape', icon: Volume2 },
            { id: 'persistence', label: 'World Persistence', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                  active
                    ? 'border-teal-400 text-teal-300 bg-teal-950/20'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 p-6 overflow-y-auto">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Macro Indicators */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60">
                  <div className="text-xs text-slate-400 font-medium">Biodiversity Index</div>
                  <div className="text-2xl font-mono font-bold text-teal-300 mt-1">
                    {telemetry.biodiversityIndex.toFixed(2)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1 font-mono">Shannon entropy</div>
                </div>

                <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60">
                  <div className="text-xs text-slate-400 font-medium">Total Biomass</div>
                  <div className="text-2xl font-mono font-bold text-emerald-300 mt-1">
                    {telemetry.totalBiomass.toFixed(1)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1 font-mono">{telemetry.agentCount} autonomous agents</div>
                </div>

                <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60">
                  <div className="text-xs text-slate-400 font-medium">Average Energy</div>
                  <div className="text-2xl font-mono font-bold text-amber-300 mt-1">
                    {telemetry.averageEnergy.toFixed(1)}%
                  </div>
                  <div className="text-xs text-slate-400 mt-1 font-mono">Metabolic capacity</div>
                </div>

                <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/60">
                  <div className="text-xs text-slate-400 font-medium">Demographics</div>
                  <div className="text-sm font-mono font-semibold text-sky-300 mt-2">
                    J: {telemetry.demographics?.juvenileCount || 0} | M: {telemetry.demographics?.matureCount || 0} | S: {telemetry.demographics?.senescentCount || 0}
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    Births: {telemetry.demographics?.birthCount || 0}
                  </div>
                </div>
              </div>

              {/* Ecological Phase Epoch Details */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Ecological Epoch & Succession Transitions
                  </h3>
                  <span className={`px-2 py-0.5 text-xs font-mono rounded ${getPhaseColor(telemetry.currentPhase)}`}>
                    Active: {telemetry.currentPhase}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  The artificial ecology progresses through state-driven non-linear epochs: Genesis, Colonisation, Establishment, Diversification, Perturbation, Succession, Equilibrium, Collapse, and Regeneration. Transitions depend on multi-scalar world state indicators rather than scripted clocks.
                </p>

                {/* Transition History */}
                <div className="mt-4 pt-4 border-t border-slate-800/80">
                  <div className="text-xs font-mono text-slate-400 mb-2">Recent Epoch Transitions:</div>
                  {ecologySim.phaseEngine.transitionHistory.length === 0 ? (
                    <div className="text-xs text-slate-400 italic">No transitions yet. Current epoch entered at T=0.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {ecologySim.phaseEngine.transitionHistory.map((rec, i) => (
                        <div key={i} className="flex items-center justify-between text-xs font-mono p-2 rounded bg-slate-900 border border-slate-800">
                          <span className="text-teal-400">T+{rec.timestamp.toFixed(1)}s: {rec.fromPhase} → {rec.toPhase}</span>
                          <span className="text-slate-400">{rec.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Habitats Summary */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Spatial Habitat Occupancy & Partitioning
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {ecologySim.habitats.getAllHabitats().map((h) => (
                    <div key={h.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-teal-300">{h.name}</span>
                        <span className="text-xs font-mono text-slate-400">{h.occupantCount}/{h.capacity}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">Zone: {h.type}</div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                        <div
                          className="bg-emerald-500 h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, (h.occupantCount / Math.max(1, h.capacity)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'populations' && popDiagnostics && (
            <div className="space-y-6">
              {/* Demographics Overview */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Ecology Demographics &amp; Cohort Lifecycles
                  </h3>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/70 text-amber-300">
                      Low Energy (&lt;30%): {popDiagnostics.lowEnergyCount}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/70 text-emerald-300">
                      Repro-Ready: {popDiagnostics.reproductiveReadyCount}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-2">
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-xs text-slate-400">Births / Neonates</div>
                    <div className="text-xl font-mono text-pink-400 font-bold">{telemetry.demographics?.birthCount || 0}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-xs text-slate-400">Juveniles</div>
                    <div className="text-xl font-mono text-amber-400 font-bold">{telemetry.demographics?.juvenileCount || 0}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-xs text-slate-400">Mature Adults</div>
                    <div className="text-xl font-mono text-emerald-400 font-bold">{telemetry.demographics?.matureCount || 0}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-xs text-slate-400">Senescent Elders</div>
                    <div className="text-xl font-mono text-purple-400 font-bold">{telemetry.demographics?.senescentCount || 0}</div>
                  </div>
                </div>
              </div>

              {/* Energy & Resource Accounting (Normalized EU & RU) */}
              {(() => {
                const acct = telemetry.energyResourceAccounting;
                const traits = telemetry.traitSummary;
                return (
                  <>
                    <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                          Energy &amp; Resource Accounting
                        </h3>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Units: {acct.energyUnit} · {acct.resourceUnit}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs font-mono tabular-nums">
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Vital &amp; Trophic</div>
                          <div className="text-sm font-bold text-slate-100 mt-0.5">
                            B:{acct.birthsTotal} · D:{acct.deathsTotal} · F:{acct.feedingEventsTotal}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Starve {acct.starvationDeathsTotal} / Age {acct.senescenceDeathsTotal}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Energy Inflow (EU)</div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">
                            +{acct.totalEnergyInflowEU.toFixed(1)} EU
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Stored {acct.energyBreakdown.foragingStoredEU.toFixed(1)} · Cap {acct.energyBreakdown.foragingOverflowEU.toFixed(1)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Energy Outflow (EU)</div>
                          <div className="text-sm font-bold text-amber-300 mt-0.5">
                            -{acct.totalEnergyOutflowEU.toFixed(1)} EU
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Basal {acct.energyBreakdown.basalMetabolismEU.toFixed(1)} · Loco {acct.energyBreakdown.locomotionMetabolismEU.toFixed(1)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Resource Stock (RU)</div>
                          <div className="text-sm font-bold text-cyan-300 mt-0.5">
                            {acct.currentResourceStockRU.toFixed(2)} RU
                          </div>
                          <div className="text-[10px] text-slate-400">
                            In +{acct.totalResourceInflowRU.toFixed(2)} · Regen +{acct.resourceBreakdown.primaryProductionRU.toFixed(2)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Resource Depletion</div>
                          <div className="text-sm font-bold text-rose-300 mt-0.5">
                            -{acct.totalResourceDepletedRU.toFixed(2)} RU
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Consumed {acct.totalResourceConsumedRU.toFixed(2)} · Decay {acct.resourceBreakdown.decayedExpiredRU.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                          Lineage &amp; Heritable Traits
                        </h3>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Gen 0:{traits.founderCount} · Desc:{traits.descendantCount} · Max Gen:{traits.maxGeneration} · Lineages:{traits.distinctLineageRoots}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs font-mono tabular-nums">
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Perception Range Scale</div>
                          <div className="text-sm font-bold text-cyan-300 mt-0.5">
                            {traits.traits.perceptionRangeScale.mean.toFixed(3)}x ± {traits.traits.perceptionRangeScale.stdDev.toFixed(3)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Range [{traits.traits.perceptionRangeScale.min.toFixed(2)}, {traits.traits.perceptionRangeScale.max.toFixed(2)}]
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Locomotion Efficiency</div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">
                            {traits.traits.locomotionEfficiency.mean.toFixed(3)}x ± {traits.traits.locomotionEfficiency.stdDev.toFixed(3)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Range [{traits.traits.locomotionEfficiency.min.toFixed(2)}, {traits.traits.locomotionEfficiency.max.toFixed(2)}]
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Metabolic Demand Scale</div>
                          <div className="text-sm font-bold text-amber-300 mt-0.5">
                            {traits.traits.metabolicDemandScale.mean.toFixed(3)}x ± {traits.traits.metabolicDemandScale.stdDev.toFixed(3)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Range [{traits.traits.metabolicDemandScale.min.toFixed(2)}, {traits.traits.metabolicDemandScale.max.toFixed(2)}]
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* Community Diversity & Succession State */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Community Diversity Indices
                    </h3>
                    <span className="text-xs font-mono text-teal-300">
                      Live Agents: {popDiagnostics.liveAgentCount}
                      {popDiagnostics.deadAgentCount > 0 ? ` (${popDiagnostics.deadAgentCount} dead)` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-xs font-mono tabular-nums">
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Species Richness S</div>
                      <div className="text-lg font-bold text-white">{popDiagnostics.diversity.speciesRichness}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Trophic Guilds G</div>
                      <div className="text-lg font-bold text-cyan-300">{popDiagnostics.diversity.guildRichness}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Hill N1 (exp H)</div>
                      <div className="text-lg font-bold text-teal-300">{popDiagnostics.diversity.effectiveSpeciesHillN1.toFixed(2)}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Shannon H</div>
                      <div className="text-base font-bold text-emerald-300">{popDiagnostics.diversity.shannonEntropyH.toFixed(3)}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Pielou Evenness J</div>
                      <div className="text-base font-bold text-sky-300">{popDiagnostics.diversity.pielouEvennessJ.toFixed(3)}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Simpson (1 - D)</div>
                      <div className="text-base font-bold text-indigo-300">{popDiagnostics.diversity.simpsonDiversityD.toFixed(3)}</div>
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Succession Epoch &amp; Biomass
                    </h3>
                    <span className={`px-2 py-0.5 text-xs font-mono rounded border ${getPhaseColor(popDiagnostics.succession.currentPhase)}`}>
                      {popDiagnostics.succession.currentPhase}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums">
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Phase Dwell / Hysteresis</div>
                      <div className="text-sm font-bold text-slate-100">
                        {popDiagnostics.succession.phaseDurationSeconds.toFixed(1)}s / {popDiagnostics.succession.minPhaseDurationSeconds.toFixed(0)}s
                        <span className={`ml-1.5 text-[10px] ${popDiagnostics.succession.hysteresisSatisfied ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {popDiagnostics.succession.hysteresisSatisfied ? 'READY' : 'LOCKED'}
                        </span>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Epoch Transitions</div>
                      <div className="text-sm font-bold text-slate-100">
                        {popDiagnostics.succession.transitionCount} recorded
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Cohort Biomass (Species-Weighted)</div>
                      <div className="text-sm font-bold text-emerald-300">
                        {popDiagnostics.cohortBiomassTotal.toFixed(2)} units
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-[11px] text-slate-400">Phase Heuristic (+Algae)</div>
                      <div className="text-sm font-bold text-teal-300">
                        {popDiagnostics.phaseEngineHeuristicBiomass.toFixed(2)} units
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Biomass & Energy Distributions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  {
                    title: 'Energy Distribution (%)',
                    dist: popDiagnostics.energyDistribution,
                    barClass: 'bg-amber-500',
                    unit: '%',
                  },
                  {
                    title: 'Individual Biomass Distribution',
                    dist: popDiagnostics.biomassDistribution,
                    barClass: 'bg-emerald-500',
                    unit: 'u',
                  },
                ].map(({ title, dist, barClass, unit }) => (
                  <div key={title} className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                        {title}
                      </h3>
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        mean {dist.mean.toFixed(2)}{unit} ± {dist.stdDev.toFixed(2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 text-[11px] font-mono tabular-nums text-center">
                      {[
                        { k: 'Min', v: dist.min },
                        { k: 'P10', v: dist.p10 },
                        { k: 'Med', v: dist.median },
                        { k: 'P90', v: dist.p90 },
                        { k: 'Max', v: dist.max },
                      ].map((q) => (
                        <div key={q.k} className="p-1.5 rounded bg-slate-900 border border-slate-800">
                          <div className="text-[10px] text-slate-400">{q.k}</div>
                          <div className="text-slate-100 font-semibold">{q.v.toFixed(1)}</div>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5 pt-1">
                      {dist.bins.map((bin, idx) => (
                        <div key={`${bin.label}-${idx}`} className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                          <span className="w-24 text-slate-400 shrink-0">{bin.label}</span>
                          <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barClass}`}
                              style={{ width: `${Math.round(bin.share * 100)}%` }}
                            />
                          </div>
                          <span className="w-16 text-right text-slate-300">
                            {bin.count} ({Math.round(bin.share * 100)}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Trophic Guild Breakdown */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Trophic Guild Abundance &amp; Biomass Share
                </h3>
                {popDiagnostics.byGuild.length === 0 ? (
                  <div className="text-xs text-slate-400 italic">No living ecological agents recorded.</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {popDiagnostics.byGuild.map((g) => (
                      <div key={g.guild} className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-cyan-300 truncate">{g.label}</span>
                          <span className="text-slate-200 tabular-nums shrink-0">
                            {g.liveCount} ({(g.liveShare * 100).toFixed(0)}%) · {g.totalBiomass.toFixed(1)} bio
                          </span>
                        </div>
                        <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-cyan-500"
                            style={{ width: `${Math.min(100, Math.round(g.biomassShare * 100))}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1.5 truncate">
                          Taxa: {g.speciesList.join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Species Carrying Capacities & Rates */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Taxon Populations, Carrying Capacity, &amp; Biomass
                </h3>
                <div className="space-y-3">
                  {popDiagnostics.byTaxon.map((pop) => (
                    <div key={pop.species} className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-teal-300">{pop.commonName}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {pop.trophicGuildLabel}
                          </span>
                        </div>
                        <span className="text-slate-300 tabular-nums">
                          Live: {pop.liveCount}/{pop.carryingCapacity} ({(pop.liveShare * 100).toFixed(0)}%) | Bio: {pop.totalBiomass.toFixed(1)} | Mean E: {pop.meanEnergy.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full mt-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${pop.occupancyRatio > 0.8 ? 'bg-amber-500' : 'bg-teal-500'}`}
                          style={{ width: `${Math.min(100, pop.occupancyRatio * 100)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                        <span>Births: {pop.birthsTotal} | Deaths: {pop.deathsTotal}</span>
                        <span>
                          J:{pop.lifecycleBreakdown.juvenile} M:{pop.lifecycleBreakdown.mature} S:{pop.lifecycleBreakdown.senescent}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Optional Coupled Tank Particle & Micro-Fauna Cohorts */}
              {(popDiagnostics.boidCohort || popDiagnostics.microFaunaCohort) && (
                <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      4D Pelagic Boids &amp; Benthic Micro-Fauna Cohorts
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      Separate from cognitive EcologicalAgents
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                    {popDiagnostics.boidCohort && (
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5 tabular-nums">
                        <div className="text-cyan-300 font-semibold">
                          Boids4D: {popDiagnostics.boidCohort.totalBoids} active ({popDiagnostics.boidCohort.coupledAgentCount} agent-bridged)
                        </div>
                        <div className="text-slate-400">
                          Macro: {popDiagnostics.boidCohort.macroPelagicCount} | Meso: {popDiagnostics.boidCohort.mesoSchoolingCount} | Fireflies: {popDiagnostics.boidCohort.fireflyCount}
                        </div>
                      </div>
                    )}
                    {popDiagnostics.microFaunaCohort && (
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5 tabular-nums">
                        <div className="text-emerald-300 font-semibold">
                          Benthic Micro-Fauna: {popDiagnostics.microFaunaCohort.totalEntities} entities
                        </div>
                        <div className="text-slate-400 truncate">
                          {Object.entries(popDiagnostics.microFaunaCohort.byCategory)
                            .map(([cat, count]) => `${cat}: ${count}`)
                            .join(' · ')}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Habitats Detail */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Habitat Niches, Cover Succession &amp; Environmental Profiles
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {popDiagnostics.succession.habitats.map((h) => (
                    <div key={h.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-emerald-400" />
                          {h.name}
                        </h4>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 tabular-nums">
                          {h.occupantCount}/{h.capacity} residents
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>Zone: {h.type}</span>
                        <span className="text-teal-300">Cover Density: {(h.coverDensity * 100).toFixed(1)}%</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${Math.min(100, h.coverDensity * 100)}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs font-mono mt-3 p-2 bg-slate-950 rounded border border-slate-800/60 tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-400">Nutrients</div>
                          <div className="text-emerald-400 font-bold">{h.nutrients.toFixed(2)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Oxygen</div>
                          <div className="text-sky-400 font-bold">{h.dissolvedOxygen.toFixed(2)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Light</div>
                          <div className="text-amber-400 font-bold">{h.lightLevel.toFixed(2)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-950/70 border border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Authoritative Ecological Event Ledger
                  </h3>
                  <p className="text-xs text-slate-400">
                    Causally coupled event ledger recording vital demographic, trophic, and behavioral milestones. Click any event to trace its causal origin chain.
                  </p>
                </div>
                {selectedEventId && (
                  <button
                    onClick={() => setSelectedEventId(null)}
                    className="px-3 py-1.5 text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors"
                  >
                    Clear Causal Trace
                  </button>
                )}
              </div>

              {/* Causal Episode Inspector & Chain Trace Panel */}
              {selectedEpisodeContext && (
                <div className="p-4 rounded-xl bg-slate-950/85 border border-teal-800/60 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                    <div className="flex items-center gap-2 text-xs font-mono font-semibold text-teal-300">
                      <GitBranch className="w-4 h-4" />
                      <span>
                        Episode Causal Trace · [{selectedEpisodeContext.event.eventType}] at T+
                        {selectedEpisodeContext.event.timestamp.toFixed(1)}s
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      Phase: {selectedEpisodeContext.event.phase} · Coord (
                      {selectedEpisodeContext.event.location.x.toFixed(1)},{' '}
                      {selectedEpisodeContext.event.location.y.toFixed(1)},{' '}
                      {selectedEpisodeContext.event.location.z.toFixed(1)})
                    </span>
                  </div>

                  {/* 5-Stage Trace Pipeline */}
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs font-mono">
                    {selectedEpisodeContext.stages.map((st) => (
                      <div
                        key={st.stage}
                        className={`p-2.5 rounded-lg border ${
                          st.available
                            ? 'bg-slate-900 border-slate-700 text-slate-200'
                            : 'bg-slate-900/40 border-slate-800/70 text-slate-500'
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-300 mb-1">
                          {st.title}
                        </div>
                        <div className="text-[11px] leading-snug">{st.summary}</div>
                      </div>
                    ))}
                  </div>

                  {/* Involved Organisms + Environmental Context */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                        Involved Organisms ({selectedEpisodeContext.involvedAgents.length})
                      </div>
                      {selectedEpisodeContext.involvedAgents.length === 0 ? (
                        <div className="text-[11px] text-slate-400">
                          System / abiotic event (no individual agent participant).
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {selectedEpisodeContext.involvedAgents.slice(0, 12).map((p) => (
                            <button
                              key={p.agentId}
                              type="button"
                              disabled={p.status === 'missing_removed'}
                              onClick={() => {
                                setSelectedAgentId(p.agentId);
                                setActiveTab('agents');
                              }}
                              className={`px-2.5 py-1.5 rounded border text-left text-[11px] transition-colors ${
                                p.status === 'missing_removed'
                                  ? 'bg-slate-950 border-slate-800 text-slate-500 cursor-not-allowed'
                                  : 'bg-slate-950 hover:border-teal-500 border-slate-700 text-slate-200 cursor-pointer'
                              }`}
                            >
                              <div className="font-semibold text-teal-300">{p.agentId}</div>
                              <div className="text-[10px] text-slate-400 tabular-nums">
                                {p.status === 'missing_removed'
                                  ? 'removed / archived'
                                  : `${p.species} · ${p.lifecycle} · E ${p.energy?.toFixed(0)}% · ${p.behaviour}`}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                          Environmental Conditions
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {selectedEpisodeContext.environmentSnapshot.source === 'recorded_at_event'
                            ? 'Recorded at event tick'
                            : 'Sampled current at coords'}
                        </span>
                      </div>
                      <div className="text-[11px] text-teal-300">
                        Habitat:{' '}
                        {selectedEpisodeContext.environmentSnapshot.habitatName ??
                          selectedEpisodeContext.environmentSnapshot.habitatId ??
                          'Open Water Column'}
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-[10px]">
                        <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                          <span className="text-slate-400 block">Nutrients</span>
                          <span className="text-emerald-300 font-semibold">
                            {selectedEpisodeContext.environmentSnapshot.nutrients.toFixed(2)}
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                          <span className="text-slate-400 block">Oxygen</span>
                          <span className="text-sky-300 font-semibold">
                            {selectedEpisodeContext.environmentSnapshot.oxygen.toFixed(2)}
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                          <span className="text-slate-400 block">Temp</span>
                          <span className="text-amber-300 font-semibold">
                            {selectedEpisodeContext.environmentSnapshot.temperature.toFixed(1)}°C
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                          <span className="text-slate-400 block">Light</span>
                          <span className="text-slate-200 font-semibold">
                            {selectedEpisodeContext.environmentSnapshot.illumination.toFixed(2)}
                          </span>
                        </div>
                        <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                          <span className="text-slate-400 block">Turbidity</span>
                          <span className="text-slate-200 font-semibold">
                            {selectedEpisodeContext.environmentSnapshot.turbidity.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Gate Checks Recorded for Episode */}
                  {selectedEpisodeContext.event.causalTrace?.gates &&
                    selectedEpisodeContext.event.causalTrace.gates.length > 0 && (
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2 text-xs font-mono tabular-nums">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                          Evaluated Gate Conditions at Episode Trigger
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {selectedEpisodeContext.event.causalTrace.gates.map((g) => (
                            <div
                              key={g.gate}
                              className="p-2 rounded bg-slate-950 border border-slate-800 text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-200">{g.label}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                    g.passed
                                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                                      : 'bg-rose-950/60 text-rose-300 border-rose-800'
                                  }`}
                                >
                                  {g.passed ? 'PASS' : 'BLOCK'}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                Observed {g.observed} · Threshold {g.threshold}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Upstream Causal Chain Steps */}
                  {causalChain.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono font-semibold text-teal-300">
                        Causal Lineage Chain ({causalChain.length} linked events):
                      </div>
                      {causalChain.map((evt, idx) => (
                        <button
                          key={evt.id}
                          type="button"
                          onClick={() => setSelectedEventId(evt.id)}
                          className="w-full text-left flex items-start gap-3 p-2.5 rounded bg-slate-900/90 hover:bg-slate-900 border border-teal-800/40 text-xs font-mono cursor-pointer"
                        >
                          <span className="px-2 py-0.5 rounded bg-teal-900/60 text-teal-300 font-bold shrink-0">
                            Step {idx + 1}
                          </span>
                          <div className="flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">
                                [{evt.eventType}] {evt.description}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                T+{evt.timestamp.toFixed(1)}s
                              </span>
                            </div>
                            {evt.cause && (
                              <div className="text-[11px] text-amber-300/90 mt-1">
                                Cause: {evt.cause.description}
                                {evt.cause.rule ? ` (${evt.cause.rule})` : ''}
                              </div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Event Ledger Stream */}
              <div className="space-y-2 max-h-[500px] overflow-y-auto">
                {allEvents.length === 0 ? (
                  <div className="text-xs text-slate-400 italic py-6 text-center">No events recorded in ledger yet.</div>
                ) : (
                  allEvents.map((evt) => (
                    <div
                      key={evt.id}
                      onClick={() => setSelectedEventId(evt.id)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        selectedEventId === evt.id
                          ? 'bg-teal-950/50 border-teal-500'
                          : 'bg-slate-900 hover:bg-slate-850 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            evt.eventType === 'REPRODUCTION' || evt.eventType === 'BIRTH' ? 'bg-pink-950 text-pink-300 border border-pink-800' :
                            evt.eventType === 'DEATH' ? 'bg-rose-950 text-rose-300 border border-rose-800' :
                            evt.eventType === 'FEEDING' ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' :
                            evt.eventType === 'ANTIC_MANIFESTED' ? 'bg-purple-950 text-purple-300 border border-purple-800' :
                            'bg-slate-800 text-slate-300'
                          }`}>
                            {evt.eventType}
                          </span>
                          <span className="text-slate-300 font-medium">{evt.description}</span>
                        </div>
                        <div className="flex items-center gap-3 text-slate-400">
                          <span>Sig: {(evt.significance * 100).toFixed(0)}%</span>
                          <span>T+{evt.timestamp.toFixed(1)}s</span>
                        </div>
                      </div>
                      {evt.cause && (
                        <div className="text-[11px] font-mono text-slate-400 mt-1 pl-2 border-l border-slate-700">
                          Reason: {evt.cause.description}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'antics' && (
            <div className="space-y-6">
              {/* Manifest Scenes representation */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Manifested Antic Scenes ({ecologySim.anticScheduler.activeScenes.length})
                </h3>
                {ecologySim.anticScheduler.activeScenes.length === 0 ? (
                  <div className="text-xs text-slate-400 italic py-3 text-center">
                    No scenes actively manifested for observation.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {ecologySim.anticScheduler.activeScenes.map((scene) => (
                      <div key={scene.id} className="p-4 rounded-xl bg-slate-900 border border-teal-800/60">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono font-bold text-teal-300">{scene.type}</span>
                          <span className="text-xs font-mono text-emerald-400">Sig: {(scene.significance * 100).toFixed(0)}%</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-2">{scene.eventContext}</p>
                        <div className="text-[11px] font-mono text-slate-400 mt-2">
                          Focus: ({scene.spatialFocus.x.toFixed(1)}, {scene.spatialFocus.y.toFixed(1)}, {scene.spatialFocus.z.toFixed(1)}) | Radius: {scene.spatialRadius.toFixed(1)}m
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-1">
                          Participants: {scene.participants.map((p) => `${p.agentId} (${p.role})`).join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Antics Details */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Active Antics & Execution States
                </h3>
                {telemetry.activeAntics.length === 0 ? (
                  <div className="text-xs text-slate-400 italic py-3 text-center">
                    No multi-agent antics currently scheduled.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {ecologySim.anticScheduler.activeAntics.map((antic) => (
                      <div key={antic.id} className="p-4 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-teal-300">{antic.type}</span>
                            <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-slate-800 text-slate-300">
                              Phase: {antic.currentPhase}
                            </span>
                            {antic.isManifest && (
                              <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                                Manifest
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono text-slate-400">
                            Progress: {(antic.progress * 100).toFixed(0)}%
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-2">{antic.trigger}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent History */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Recent Antics History (Repetition Suppression Filter)
                </h3>
                <div className="space-y-2">
                  {ecologySim.anticHistory.getRecentAntics(6).map((rec, i) => (
                    <div key={i} className="flex items-center justify-between text-xs font-mono p-2.5 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-300 font-semibold">{rec.type}</span>
                      <span className="text-slate-400">{rec.outcome}</span>
                      <span className="text-teal-400">T+{rec.startTime.toFixed(1)}s</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'agents' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Agent List */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 max-h-[600px] overflow-y-auto">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                  Select Autonomous Agent
                </div>
                {ecologySim.agents.map((ag) => (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-lg text-left transition-colors font-mono text-xs ${
                      selectedAgent?.id === ag.id
                        ? 'bg-teal-900/40 border border-teal-500 text-teal-200'
                        : 'bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{ag.id}</div>
                      <div className="text-[11px] text-slate-400">{ag.species} ({ag.lifecycle})</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  </button>
                ))}
              </div>

              {/* Agent Details */}
              {selectedAgent && (
                <div className="md:col-span-2 space-y-4">
                  {/* Status header */}
                  <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-base font-bold text-white font-mono">{selectedAgent.id}</h3>
                        <p className="text-xs text-slate-400 font-mono">
                          Species: {selectedAgent.species} | Lifecycle: {selectedAgent.lifecycle} | Gen: {selectedAgent.generation} | Habitat: {selectedAgent.currentHabitatId || 'Open Column'}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono text-emerald-400 font-bold">{selectedAgent.energy.toFixed(1)}% Energy</div>
                        <div className="text-xs font-mono text-sky-400">Health: {selectedAgent.health.toFixed(1)}%</div>
                      </div>
                    </div>

                    {/* Current Behavior */}
                    <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="text-xs font-mono text-slate-400">Active Behavioural Mode (Observed):</div>
                      <div className="text-sm font-mono font-semibold text-teal-300 mt-1">
                        [{selectedAgent.behaviour.currentBehaviour.type.toUpperCase()}] {selectedAgent.behaviour.currentBehaviour.reason}
                      </div>
                    </div>

                    {/* Observed vs Derived Kinematics, Perception & Bounded Trajectory */}
                    {selectedAgentInspection && (
                      <div className="mt-4 p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-3 text-xs font-mono">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                          <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-200">
                            Authoritative State &amp; Trajectory (Observed vs Derived)
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <select
                              aria-label="Agent trajectory sample interval"
                              value={agentSampleInterval}
                              onChange={(e) => {
                                const applied = agentTrajectoryInspector.setSampleIntervalSeconds(Number(e.target.value));
                                setAgentSampleInterval(applied);
                              }}
                              className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200"
                            >
                              <option value={0.1}>dt 0.10s</option>
                              <option value={0.25}>dt 0.25s</option>
                              <option value={0.5}>dt 0.50s</option>
                              <option value={1}>dt 1.00s</option>
                            </select>
                            <select
                              aria-label="Agent trajectory buffer capacity"
                              value={agentTrajectoryCapacity}
                              onChange={(e) => {
                                const applied = agentTrajectoryInspector.setCapacity(Number(e.target.value));
                                setAgentTrajectoryCapacity(applied);
                              }}
                              className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200"
                            >
                              <option value={60}>60 pts</option>
                              <option value={120}>120 pts</option>
                              <option value={240}>240 pts</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                agentTrajectoryInspector.clear(selectedAgent.id);
                                setUiTick((n) => n + 1);
                              }}
                              className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300 hover:text-rose-300 cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                          <div className="p-2.5 rounded bg-slate-950/70 border border-slate-800 space-y-1">
                            <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                              Observed State (Stored)
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Pos (x,y,z,w): ({selectedAgentInspection.observed.position.x.toFixed(2)},{' '}
                              {selectedAgentInspection.observed.position.y.toFixed(2)},{' '}
                              {selectedAgentInspection.observed.position.z.toFixed(2)},{' '}
                              {selectedAgentInspection.observed.position.w?.toFixed(1) ?? 'N/A'})
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Vel (vx,vy,vz): ({selectedAgentInspection.observed.velocity.vx.toFixed(2)},{' '}
                              {selectedAgentInspection.observed.velocity.vy.toFixed(2)},{' '}
                              {selectedAgentInspection.observed.velocity.vz.toFixed(2)}) u/s
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Perception: Vis {selectedAgentInspection.observed.perception.visualRadius?.toFixed(1)}m · Aud{' '}
                              {selectedAgentInspection.observed.perception.auditoryRadius?.toFixed(1)}m · FOV{' '}
                              {selectedAgentInspection.observed.perception.fieldOfViewDeg?.toFixed(0)}&deg;
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Basal Metabolism: {selectedAgentInspection.observed.energy.basalMetabolicRate?.toFixed(3)} /s
                            </div>
                          </div>

                          <div className="p-2.5 rounded bg-slate-950/70 border border-slate-800 space-y-1">
                            <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-semibold">
                              Derived Metrics (Computed)
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Speed |v|: {selectedAgentInspection.derived.speed3D.toFixed(2)} u/s · Mean{' '}
                              {selectedAgentInspection.derived.trajectory.meanSpeed.toFixed(2)} u/s
                            </div>
                            <div className="text-[11px] text-slate-300">
                              Heading: ({selectedAgentInspection.derived.heading.hx.toFixed(2)},{' '}
                              {selectedAgentInspection.derived.heading.hy.toFixed(2)},{' '}
                              {selectedAgentInspection.derived.heading.hz.toFixed(2)}) ·{' '}
                              {selectedAgentInspection.derived.heading.azimuthDeg.toFixed(0)}&deg; /{' '}
                              {selectedAgentInspection.derived.heading.pitchDeg.toFixed(0)}&deg;
                            </div>
                            <div className="text-[11px] text-teal-300">
                              Eff. Visual Radius (turb={ecologySim.environment.water.turbidity.toFixed(2)}):{' '}
                              {selectedAgentInspection.derived.effectiveVisualRadius?.toFixed(2)}m · w-Cut{' '}
                              {selectedAgentInspection.derived.effectiveWeightedWCutoff?.toFixed(1)}w
                            </div>
                            <div className="text-[11px] text-amber-300">
                              Trajectory ({selectedAgentInspection.derived.trajectory.sampleCount}/
                              {selectedAgentInspection.derived.trajectory.capacity}): Path{' '}
                              {selectedAgentInspection.derived.trajectory.pathLength3D.toFixed(2)}m · Net{' '}
                              {selectedAgentInspection.derived.trajectory.netDisplacement3D.toFixed(2)}m
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Drives & Motivations */}
                  <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                      Internal Drive Motivations
                    </h4>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { label: 'Hunger', val: selectedAgent.drives.get('hunger'), color: 'bg-amber-500' },
                        { label: 'Fear', val: selectedAgent.drives.get('fear'), color: 'bg-rose-500' },
                        { label: 'Curiosity', val: selectedAgent.drives.get('curiosity'), color: 'bg-teal-500' },
                        { label: 'Socialisation', val: selectedAgent.drives.get('socialisation'), color: 'bg-sky-500' },
                        { label: 'Territoriality', val: selectedAgent.drives.get('territoriality'), color: 'bg-purple-500' },
                        { label: 'Rest', val: selectedAgent.drives.get('rest'), color: 'bg-indigo-500' },
                      ].map((d) => (
                        <div key={d.label} className="p-2.5 rounded bg-slate-900 border border-slate-800">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-slate-400">{d.label}</span>
                            <span className="font-semibold text-white">{(d.val * 100).toFixed(0)}%</span>
                          </div>
                          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div className={`h-full rounded-full ${d.color}`} style={{ width: `${Math.min(100, d.val * 100)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Episodic Memories */}
                  <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                      Episodic Memory Buffer ({selectedAgent.memory.count} entries)
                    </h4>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {selectedAgent.memory.getAllMemories().slice(-6).map((m) => (
                        <div key={m.id} className="flex items-center justify-between text-xs font-mono p-2 rounded bg-slate-900 border border-slate-800">
                          <span className="text-slate-300">{m.eventType}</span>
                          <span className="text-slate-400">Valence: {m.valence.toFixed(2)} | Str: {m.strength.toFixed(2)}</span>
                          <span className="text-teal-400">T+{m.timestamp.toFixed(1)}s</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Acoustic Perception & Lateral Line Telemetry */}
                  <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-cyan-400" />
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Acoustic & Lateral-Line Perception
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-800 text-cyan-300">
                        {selectedAgent.lastAcousticSensoryState?.ambientSoundPressureDb.toFixed(1) ?? '-36.0'} dB
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-xs font-mono">
                      <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Hearing Acuity</span>
                        <span className="font-semibold text-white">
                          {(selectedAgent.speciesTraits.traits.acousticSensory?.hearingAcuity ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Lateral-Line Sens.</span>
                        <span className="font-semibold text-teal-300">
                          {(selectedAgent.speciesTraits.traits.acousticSensory?.lateralLineSensitivity ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Startle Threshold</span>
                        <span className="font-semibold text-rose-300">
                          {((selectedAgent.speciesTraits.traits.acousticSensory?.startleThreshold ?? 0.5) * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Foraging Attraction</span>
                        <span className="font-semibold text-amber-300">
                          {((selectedAgent.speciesTraits.traits.acousticSensory?.foragingAcousticAttraction ?? 0.5) * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>

                    {/* Lateral Line Flow Vibration */}
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 mb-3 text-xs font-mono">
                      <div className="flex justify-between text-slate-400 mb-1">
                        <span className="flex items-center gap-1.5">
                          <Waves className="w-3.5 h-3.5 text-teal-400" />
                          Neuromast Flow Vibration:
                        </span>
                        <span className="text-teal-300 font-semibold">
                          {((selectedAgent.lastAcousticSensoryState?.flowVibrationLevel ?? 0) * 100).toFixed(0)}% ({selectedAgent.lastAcousticSensoryState?.dominantCondition ?? 'calm'})
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-500 rounded-full transition-all"
                          style={{ width: `${Math.min(100, (selectedAgent.lastAcousticSensoryState?.flowVibrationLevel ?? 0) * 100)}%` }}
                        />
                      </div>
                    </div>

                    {/* Recently Heard Discrete Sounds */}
                    <div>
                      <span className="text-[11px] font-mono text-slate-400 block mb-1.5">
                        Heard Discrete Sound Events ({selectedAgent.lastPerceivedAcousticEvents.length} in range):
                      </span>
                      {selectedAgent.lastPerceivedAcousticEvents.length === 0 ? (
                        <div className="text-[11px] font-mono text-slate-500 italic p-2 rounded bg-slate-900 border border-slate-800 text-center">
                          No discrete shockwaves or feeding clicks detected in immediate auditory range.
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto font-mono text-xs">
                          {selectedAgent.lastPerceivedAcousticEvents.map((ev) => (
                            <div
                              key={ev.id}
                              className={`flex items-center justify-between p-2 rounded border ${
                                ev.isStartling
                                  ? 'bg-rose-950/40 border-rose-800/80 text-rose-200'
                                  : ev.isAttractive
                                  ? 'bg-amber-950/40 border-amber-800/80 text-amber-200'
                                  : 'bg-slate-900 border-slate-800 text-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold uppercase text-[10px]">
                                  {ev.sourceType.replace(/_/g, ' ')}
                                </span>
                                {ev.isStartling && (
                                  <span className="text-[9px] px-1 py-0.2 rounded bg-rose-900 text-rose-200 uppercase font-bold">
                                    Startle Reflex
                                  </span>
                                )}
                                {ev.isAttractive && (
                                  <span className="text-[9px] px-1 py-0.2 rounded bg-amber-900 text-amber-200 uppercase font-bold">
                                    Foraging Cue
                                  </span>
                                )}
                              </div>
                              <span className="text-slate-400 text-[11px]">
                                {ev.distance.toFixed(1)}m | {(ev.perceivedIntensity * 100).toFixed(0)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Morphological Signature & Posture Expression (Task 005 + Option 3) */}
                  {(() => {
                    const resolvedSpeciesIdx = Math.max(
                      0,
                      SPECIES_CONFIGS.findIndex((s) => s.name === selectedAgent.species)
                    );
                    const morphSig = generateMorphologicalSignature(selectedAgent.id, resolvedSpeciesIdx);
                    return (
                      <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <Layers className="w-4 h-4 text-teal-400" />
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                              Evo-Devo Morphological Identity & Bauplan
                            </h4>
                          </div>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-950/80 border border-teal-800 text-teal-300">
                            {morphSig.bauplanName}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-xs font-mono">
                          <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Aspect / Depth</span>
                            <span className="font-semibold text-white">{morphSig.aspect}x / {morphSig.bodyDepth}x</span>
                          </div>
                          <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Anterior Taper</span>
                            <span className="font-semibold text-white">{morphSig.taper}</span>
                          </div>
                          <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Compliance / Flex</span>
                            <span className="font-semibold text-teal-300">{morphSig.flexibility}x</span>
                          </div>
                          <div className="p-2.5 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Hydro Drag Cd</span>
                            <span className="font-semibold text-amber-300">{morphSig.dragCoefficient} (Glide {morphSig.glideEfficiency}x)</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
                          <div className="p-2 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Lighthill Gait</span>
                            <span className="text-emerald-300">{morphSig.gaitName}</span>
                          </div>
                          <div className="p-2 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Turing Eidonomy</span>
                            <span className="text-purple-300">{morphSig.eidonomyName}</span>
                          </div>
                          <div className="p-2 rounded bg-slate-900 border border-slate-800">
                            <span className="text-[10px] text-slate-400 block">Mass / Asymmetry</span>
                            <span className="text-slate-300">
                              {morphSig.massDistribution > 0 ? `+${morphSig.massDistribution}` : morphSig.massDistribution} / {morphSig.asymmetryBias >= 0 ? `+${morphSig.asymmetryBias}` : morphSig.asymmetryBias}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Local Perception Graph, Gates & Ontology Relations (Sprint M2.3) */}
                  {selectedAgentGraph && (
                    <InteractionGraphPanel
                      graph={selectedAgentGraph}
                      decisionTrace={selectedAgent.behaviour.lastDecisionTrace}
                      onSelectAgent={(id) => setSelectedAgentId(id)}
                    />
                  )}

                  {/* Linked Event Ledger Episodes for Selected Agent */}
                  {(() => {
                    const agentEvents = ecologySim.eventLedger.getEventsInvolvingAgent(
                      selectedAgent.id,
                      5
                    );
                    return (
                      <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs font-mono">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                            Recorded Ledger Episodes ({agentEvents.length})
                          </h4>
                          <span className="text-[10px] text-slate-400">
                            Click to inspect causal pipeline in Ledger
                          </span>
                        </div>
                        {agentEvents.length === 0 ? (
                          <div className="text-[11px] text-slate-400">
                            No ledger events recorded for {selectedAgent.id} yet.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {agentEvents.map((evt) => (
                              <button
                                key={evt.id}
                                type="button"
                                onClick={() => {
                                  setSelectedEventId(evt.id);
                                  setActiveTab('history');
                                }}
                                className="w-full text-left p-2 rounded bg-slate-900 hover:border-teal-500 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="truncate text-slate-200">
                                  [{evt.eventType}] {evt.description}
                                </span>
                                <span className="text-[11px] text-teal-400 shrink-0">
                                  T+{evt.timestamp.toFixed(1)}s
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {activeTab === 'fields' && fieldDiagnostics && (
            <div className="space-y-6">
              {/* Interactive Channel Visualization & Toggleable 3D Tank Overlay */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Spatial Field Slice &amp; Toggleable 3D Overlay
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Inspect nutrient, oxygen, silt, temperature, bloom, and bed-shear gradients without mutating simulation state.
                    </p>
                  </div>
                  {sceneManager && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = sceneManager.setFieldOverlayConfig({
                          enabled: !overlayConfig.enabled,
                          channel: selectedFieldChannel,
                          sliceZNorm: fieldSliceZ,
                          scaleMode: fieldScaleMode,
                        });
                        setOverlayConfig(next);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                        overlayConfig.enabled
                          ? 'bg-cyan-950 text-cyan-200 border-cyan-500'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      3D Tank Overlay: {overlayConfig.enabled ? 'ON' : 'OFF (Zero Cost)'}
                    </button>
                  )}
                </div>

                {/* Channel Buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {fieldDiagnostics.channels.map((ch) => {
                    const active = ch.id === selectedFieldChannel;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setSelectedFieldChannel(ch.id);
                          if (sceneManager && overlayConfig.enabled) {
                            setOverlayConfig(
                              sceneManager.setFieldOverlayConfig({ channel: ch.id })
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors cursor-pointer ${
                          active
                            ? 'bg-teal-900/60 border-teal-400 text-teal-200 font-semibold'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>

                {/* Controls Bar: Z-slice, Scale Mode, Overlay Opacity */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <label className="flex flex-col gap-1 text-slate-300">
                    <span>
                      Cross-Section Z ({activeFieldSlice ? `${activeFieldSlice.zWorld.toFixed(1)}m` : `${Math.round(fieldSliceZ * 100)}%`})
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={fieldSliceZ}
                      disabled={activeFieldSlice?.plane === 'xz'}
                      onChange={(e) => {
                        const z = Number(e.target.value);
                        setFieldSliceZ(z);
                        if (sceneManager && overlayConfig.enabled) {
                          setOverlayConfig(
                            sceneManager.setFieldOverlayConfig({ sliceZNorm: z })
                          );
                        }
                      }}
                      className="accent-teal-400"
                    />
                  </label>

                  <div className="flex flex-col gap-1 text-slate-300">
                    <span>Normalization Scale</span>
                    <div className="flex gap-1.5">
                      {(['domain', 'relative'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setFieldScaleMode(mode);
                            if (sceneManager && overlayConfig.enabled) {
                              setOverlayConfig(
                                sceneManager.setFieldOverlayConfig({ scaleMode: mode })
                              );
                            }
                          }}
                          className={`flex-1 py-1 rounded border cursor-pointer capitalize ${
                            fieldScaleMode === mode
                              ? 'bg-teal-950 border-teal-500 text-teal-200'
                              : 'bg-slate-950 border-slate-700 text-slate-400'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  {sceneManager ? (
                    <label className="flex flex-col gap-1 text-slate-300">
                      <span>3D Overlay Opacity ({Math.round(overlayConfig.opacity * 100)}%)</span>
                      <input
                        type="range"
                        min={0.15}
                        max={0.9}
                        step={0.05}
                        value={overlayConfig.opacity}
                        disabled={!overlayConfig.enabled}
                        onChange={(e) => {
                          const op = Number(e.target.value);
                          setOverlayConfig(
                            sceneManager.setFieldOverlayConfig({ opacity: op })
                          );
                        }}
                        className="accent-cyan-400"
                      />
                    </label>
                  ) : (
                    <div className="flex items-center text-slate-400">
                      Headless inspector view (no WebGL viewport attached).
                    </div>
                  )}
                </div>

                {/* 2D False-Color Spatial Slice Heatmap */}
                {activeFieldSlice && (
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="text-teal-300 font-semibold">
                        {activeFieldSlice.label} ({activeFieldSlice.plane.toUpperCase()} {activeFieldSlice.width}×{activeFieldSlice.height}, {activeFieldSlice.unit})
                      </span>
                      <span className="text-slate-300">
                        Slice Min: {activeFieldSlice.observedMin.toFixed(3)} · Max: {activeFieldSlice.observedMax.toFixed(3)} · Scale [{activeFieldSlice.domainMin.toFixed(2)}, {activeFieldSlice.domainMax.toFixed(2)}]
                      </span>
                    </div>

                    {(() => {
                      const scratchRgba = new Uint8Array(4);
                      return (
                        <div
                          className="w-full h-44 rounded border border-slate-800 overflow-hidden grid"
                          style={{
                            gridTemplateColumns: `repeat(${activeFieldSlice.width}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${activeFieldSlice.height}, minmax(0, 1fr))`,
                          }}
                          aria-label={`${activeFieldSlice.label} 2D field heatmap`}
                        >
                          {Array.from({ length: activeFieldSlice.height }, (_, rowIdx) => {
                            const iy = activeFieldSlice.height - 1 - rowIdx;
                            return Array.from({ length: activeFieldSlice.width }, (__, ix) => {
                              const cellIdx = iy * activeFieldSlice.width + ix;
                              const norm = activeFieldSlice.normalizedValues[cellIdx];
                              const raw = activeFieldSlice.rawValues[cellIdx];
                              evaluateFieldColorRGBA(activeFieldSlice.channel, norm, scratchRgba, 0, 255);
                              return (
                                <div
                                  key={cellIdx}
                                  title={`(${ix}, ${iy}): ${raw.toFixed(3)} ${activeFieldSlice.unit}`}
                                  style={{
                                    backgroundColor: `rgb(${scratchRgba[0]}, ${scratchRgba[1]}, ${scratchRgba[2]})`,
                                  }}
                                />
                              );
                            });
                          })}
                        </div>
                      );
                    })()}
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>{activeFieldSlice.plane === 'xz' ? 'Left (-14m X) / Bottom (-6m Z)' : 'Left (-14m X) / Bottom (Benthic Floor)'}</span>
                      <span>{activeFieldSlice.plane === 'xz' ? 'Right (+14m X) / Top (+6m Z)' : 'Right (+14m X) / Top (Water Surface)'}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Complete Spatial Channel Summaries */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Discrete &amp; Volumetric Spatial Field Summaries ({fieldDiagnostics.channels.length} Channels)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {fieldDiagnostics.channels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedFieldChannel(ch.id)}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        ch.id === selectedFieldChannel
                          ? 'bg-slate-900 border-teal-500'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100">{ch.label}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {ch.resolution.join('×')} · {ch.unit}
                        </span>
                      </div>
                      <div className="text-lg font-mono font-bold text-teal-300 mt-1 tabular-nums">
                        {ch.mean.toFixed(3)} <span className="text-xs font-normal text-slate-400">± {ch.stdDev.toFixed(3)}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                        Range [{ch.min.toFixed(3)}, {ch.max.toFixed(3)}]
                      </div>
                      {ch.plane === 'xy' && (
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Surf {ch.surfaceMean.toFixed(2)} · Bed {ch.benthicMean.toFixed(2)} (Δ {ch.verticalDelta >= 0 ? '+' : ''}{ch.verticalDelta.toFixed(2)})
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Authoritative Environmental World Model (Task 003) */}
              {ecologySim.environment && (
                <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Authoritative Environmental Dynamics (Task 003)
                    </h3>
                    <span className="text-xs font-mono text-teal-400">
                      Substrate: {ecologySim.environment.substrate.composition.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono mb-4">
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Water Flow Velocity</span>
                      <span className="text-teal-300 font-bold">
                        ({ecologySim.environment.water.flow.x.toFixed(2)}, {ecologySim.environment.water.flow.y.toFixed(2)}, {ecologySim.environment.water.flow.z.toFixed(2)})
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Turbulence & Stirring</span>
                      <span className="text-sky-300 font-bold">
                        {(ecologySim.environment.water.turbulence * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Water Turbidity</span>
                      <span className="text-amber-300 font-bold">
                        {(ecologySim.environment.water.turbidity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Optical Clarity</span>
                      <span className="text-emerald-300 font-bold">
                        {(ecologySim.environment.water.clarity * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Benthic Sediment Puff</span>
                      <span className="text-amber-200 font-bold">
                        {(ecologySim.environment.substrate.sediment * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Substrate Stability</span>
                      <span className="text-emerald-300 font-bold">
                        {(ecologySim.environment.substrate.stability * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Vegetation Canopy</span>
                      <span className="text-teal-300 font-bold">
                        {(ecologySim.environment.vegetation.density * 100).toFixed(1)}% (Health: {(ecologySim.environment.vegetation.health * 100).toFixed(0)}%)
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[11px]">Suspended Particulates</span>
                      <span className="text-sky-300 font-bold">
                        {ecologySim.environment.particles.density} particles
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Resources Status */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Ecological Resources & Detritus Bio-cycling
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {ecologySim.resources.resources.slice(0, 9).map((res) => (
                    <div key={res.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-teal-300">{res.type}</span>
                        <span className="text-slate-400">Qty: {res.quantity.toFixed(2)}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Pos: ({res.position.x.toFixed(1)}, {res.position.y.toFixed(1)}, {res.position.z.toFixed(1)})
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'acoustic' && (
            <div className="space-y-6">
              {/* Telemetry & Signature Overview */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                      Authoritative Acoustic Ecology Field
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Atmosphere, not a soundtrack. Soundscape derived dynamically from physics, populations, and historical event causality.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-cyan-950/80 border border-cyan-800 text-cyan-300">
                      Estimated: {telemetry.acousticTelemetry?.signature.estimated_loudness_db.toFixed(1)} dB
                    </span>
                  </div>
                </div>

                {/* 6-Layer Architecture Gauges */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Layer 0: Ambient Bed</span>
                      <span className="font-mono text-cyan-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.ambient_level ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.ambient_level ?? 0) * 100}%` }} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Layer 1: Water Dynamics</span>
                      <span className="font-mono text-teal-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.water_activity ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-teal-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.water_activity ?? 0) * 100}%` }} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Layer 2: Biological Texture</span>
                      <span className="font-mono text-emerald-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.biological_activity ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.biological_activity ?? 0) * 100}%` }} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Substrate Activity</span>
                      <span className="font-mono text-amber-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.substrate_activity ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.substrate_activity ?? 0) * 100}%` }} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Turbulence & Eddies</span>
                      <span className="font-mono text-sky-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.turbulence ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-sky-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.turbulence ?? 0) * 100}%` }} />
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Disturbance Level</span>
                      <span className="font-mono text-rose-300 font-semibold">
                        {((telemetry.acousticTelemetry?.state.disturbance ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-rose-500 rounded-full" style={{ width: `${(telemetry.acousticTelemetry?.state.disturbance ?? 0) * 100}%` }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 37: "Why am I hearing this?" Causal Chain Inspection */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2 mb-3">
                  <ScrollText className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Causal Acoustic Traces ("Why am I hearing this?")
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mb-4">
                  Every discrete acoustic event retains an authoritative reference to its simulated ecological cause.
                </p>

                {telemetry.acousticTelemetry?.recentCausalTraces && telemetry.acousticTelemetry.recentCausalTraces.length > 0 ? (
                  <div className="space-y-2.5">
                    {telemetry.acousticTelemetry.recentCausalTraces.map((trace, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <span className="text-cyan-300 font-semibold uppercase tracking-wider">
                            {trace.source.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            t = {trace.timestamp.toFixed(1)}s | at {trace.location}
                          </span>
                        </div>
                        <div className="text-slate-300 text-[11px] pl-3 border-l-2 border-cyan-700/60 mt-0.5">
                          <span className="text-slate-400">Cause: </span>
                          <span>{trace.cause}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center text-slate-500 font-mono text-xs bg-slate-900/50 rounded-xl border border-slate-800/80">
                    No discrete event sounds active. Continuous baseline ambient bed and laminar water flow murmuring gently.
                  </div>
                )}
              </div>

              {/* Closed-Loop Bi-directional Sensory Feedback */}
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2 mb-3">
                  <Radio className="w-4 h-4 text-teal-400" />
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Closed-Loop Acoustic Ecology (Bi-directional Sensory Coupling)
                  </h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mb-3">
                  Sound is not merely an output projection. Organisms actively sense acoustic pressure waves and fluid vibrations via lateral lines and inner ear otoliths. Sudden shockwaves provoke startle/flee responses, while surface food-drop impacts attract foraging cohorts.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Active Acoustic Listeners</span>
                    <span className="text-base text-cyan-300 font-bold mt-1 block">
                      {ecologySim.agents.filter((a) => a.lifecycle !== 'dead').length} organisms
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Sampling at 10Hz</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Startle State Active</span>
                    <span className="text-base text-rose-400 font-bold mt-1 block">
                      {ecologySim.agents.filter((a) => a.startleCooldown > 0).length} organisms
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">C-start evasive reflexes</span>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Acoustically Attracted</span>
                    <span className="text-base text-amber-300 font-bold mt-1 block">
                      {ecologySim.agents.filter((a) => a.behaviour.currentBehaviour.reason.includes('Acoustic') || a.behaviour.currentBehaviour.reason.includes('acoustic')).length} organisms
                    </span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Orienting to feeding sounds</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'persistence' && (
            <div className="space-y-6">
              <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  World State Persistence (Schema v0.2)
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  Saves and restores the entire multi-scalar artificial ecology into persistent browser storage, including multi-scalar clock, ecological succession phases, population demographics, spatial habitats, authoritative causal event ledger, agent cognition, and environmental bio-cycling. Includes automatic idle-time catch-up simulation.
                </p>

                {persistenceFeedback && (
                  <div className="p-3 rounded-lg bg-teal-950 border border-teal-700 text-teal-300 text-xs font-mono mb-4">
                    {persistenceFeedback}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleSave}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-medium text-xs transition-colors shadow-lg shadow-teal-900/30"
                  >
                    <Save className="w-4 h-4" />
                    Save World Snapshot (v0.2)
                  </button>
                  <button
                    onClick={handleLoad}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs border border-slate-700 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    Load Stored State
                  </button>
                  <button
                    onClick={handleReset}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 text-rose-300 font-medium text-xs border border-rose-800 transition-colors ml-auto"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reset Simulation
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ontology' && (() => {
            const allNodes = AquariumOntology.getAllNodes();
            const allRelations = AquariumOntology.getAllRelations();
            const couplingAudit = auditOntologyRelations(AquariumOntology);
            const q = ontologyQuery.trim().toLowerCase();

            const statusBadgeMeta: Record<
              CausalCouplingStatus,
              { label: string; className: string }
            > = {
              behaviourally_active: {
                label: 'Active',
                className: 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70',
              },
              partial: {
                label: 'Partial',
                className: 'bg-amber-950/70 text-amber-300 border-amber-700/70',
              },
              metadata_only: {
                label: 'Metadata-only',
                className: 'bg-slate-800/80 text-slate-400 border-slate-700',
              },
            };

            const filteredNodes = allNodes.filter((node) => {
              if (node.rank === 'root') return false;
              if (ontologyBiomeFilter !== 'all' && !node.nativeBiomes.includes(ontologyBiomeFilter)) {
                return false;
              }
              if (ontologyKingdomFilter !== 'all') {
                const lineage = AquariumOntology.getLineageSummary(node.id);
                const kingdomId = lineage?.kingdom?.id ?? node.id;
                if (ontologyKingdomFilter === 'flora') {
                  if (kingdomId !== 'kingdom:plantae' && kingdomId !== 'kingdom:chromista') return false;
                } else if (ontologyKingdomFilter === 'biome') {
                  if (node.rank !== 'biome' && node.rank !== 'abiotic_domain') return false;
                } else if (kingdomId !== ontologyKingdomFilter) {
                  return false;
                }
              }
              if (q) {
                const hay = `${node.commonName} ${node.scientificName} ${node.rank} ${node.trophicGuild}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });

            const activeNode: OntologyNode =
              AquariumOntology.getNode(selectedTaxonId) ?? filteredNodes[0] ?? allNodes[0];
            const lineage = AquariumOntology.getLineageSummary(activeNode.id);
            const children = AquariumOntology.getChildren(activeNode.id);
            const outgoing = AquariumOntology.getOutgoingRelations(activeNode.id);
            const incoming = AquariumOntology.getIncomingRelations(activeNode.id);

            return (
              <div className="space-y-5">
                {/* Summary Header & Filter Controls */}
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-200">
                        Chronos Biosphere Domain Ontology
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Unified classification across fauna, benthic orders, corals, macroalgae, 4D plant genomes, biofilms, and bathymetric biomes.
                      </p>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400 text-right space-y-1">
                      <div>
                        <span>{allNodes.length} Taxa</span>
                        <span className="mx-2 text-slate-600">·</span>
                        <span>{allRelations.length} Declared Links</span>
                        <span className="mx-2 text-slate-600">·</span>
                        <span>{filteredNodes.length} Shown</span>
                      </div>
                      <div className="text-[11px] flex flex-wrap justify-end gap-2">
                        <span className="text-emerald-300">
                          {couplingAudit.summary.behaviourallyActive} Active
                        </span>
                        <span className="text-amber-300">
                          {couplingAudit.summary.partial} Partial
                        </span>
                        <span className="text-slate-400">
                          {couplingAudit.summary.metadataOnly} Metadata-only
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Segmented Filters & Search */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
                      {[
                        { id: 'all', label: 'All Taxa' },
                        { id: 'kingdom:animalia', label: 'Animalia' },
                        { id: 'flora', label: 'Flora & Algae' },
                        { id: 'kingdom:xenobiota', label: 'Xenobiota' },
                        { id: 'kingdom:cyanobacteria', label: 'Biofilms' },
                        { id: 'biome', label: '4D Biomes' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => setOntologyKingdomFilter(opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            ontologyKingdomFilter === opt.id
                              ? 'bg-teal-700 text-white'
                              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="Filter by 4D Biome"
                      value={ontologyBiomeFilter}
                      onChange={(e) => setOntologyBiomeFilter(e.target.value as 'all' | BiomeId)}
                      className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-teal-500"
                    >
                      <option value="all">All 4D Biomes</option>
                      {BIOME_DEFINITIONS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} (w={b.wCenter})
                        </option>
                      ))}
                    </select>

                    <input
                      type="search"
                      value={ontologyQuery}
                      onChange={(e) => setOntologyQuery(e.target.value)}
                      placeholder="Filter common or scientific name..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                {/* Split Browser: Taxon Index + Selected Lineage & Ecological Relations */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Left: Taxon Index */}
                  <div className="lg:col-span-5 rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden flex flex-col max-h-[54vh]">
                    <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-medium text-slate-400 flex justify-between">
                      <span>Taxonomic Nodes</span>
                      <span className="font-mono tabular-nums">{filteredNodes.length}</span>
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
                      {filteredNodes.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No taxonomic nodes match the active filter.
                        </div>
                      ) : (
                        filteredNodes.map((node) => {
                          const isSelected = node.id === activeNode.id;
                          return (
                            <button
                              key={node.id}
                              onClick={() => setSelectedTaxonId(node.id)}
                              className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-teal-950/40 text-white'
                                  : 'hover:bg-slate-900/70 text-slate-300'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-xs font-medium text-slate-100 truncate">
                                  {node.commonName}
                                </span>
                                <span className="text-[11px] font-mono text-slate-400 capitalize shrink-0">
                                  {node.rank.replace('_', ' ')}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                <span className="italic font-serif">{node.scientificName}</span>
                                <span className="mx-1.5 text-slate-600">·</span>
                                <span>{AquariumOntology.getTrophicGuildLabel(node.trophicGuild)}</span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right: Selected Node Lineage, Niche Traits & Trophic Web */}
                  <div className="lg:col-span-7 p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                    <div className="pb-3 border-b border-slate-800">
                      <div className="flex items-baseline justify-between gap-3">
                        <h4 className="text-base font-semibold text-white">
                          {activeNode.commonName}
                        </h4>
                        <span className="text-xs font-mono text-teal-300 capitalize shrink-0">
                          {activeNode.rank.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs italic font-serif text-slate-400 mt-0.5">
                        {activeNode.scientificName}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mt-2">
                        {activeNode.description}
                      </p>
                    </div>

                    {/* Ancestor Breadcrumb Chain */}
                    {lineage && (
                      <div>
                        <div className="text-xs font-medium text-slate-400 mb-1.5">
                          Phylogenetic &amp; Domain Hierarchy
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-xs">
                          {[...lineage.ancestors, activeNode].map((anc, idx) => (
                            <React.Fragment key={anc.id}>
                              {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />}
                              <button
                                onClick={() => setSelectedTaxonId(anc.id)}
                                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                                  anc.id === activeNode.id
                                    ? 'bg-slate-800 text-teal-300 font-medium'
                                    : 'text-slate-300 hover:text-white hover:bg-slate-900'
                                }`}
                              >
                                {anc.commonName}
                              </button>
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Niche Attributes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Trophic Guild</div>
                        <div className="text-slate-100 font-medium mt-0.5">
                          {AquariumOntology.getTrophicGuildLabel(activeNode.trophicGuild)}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Locomotion &amp; Attachment</div>
                        <div className="text-slate-100 font-mono capitalize mt-0.5">
                          {activeNode.locomotion.replace(/_/g, ' ')}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Native 4D Biomes</div>
                        <div className="text-slate-200 mt-0.5">
                          {activeNode.nativeBiomes
                            .map((bId) => BIOME_DEFINITIONS.find((b) => b.id === bId)?.shortName ?? bId)
                            .join(' · ')}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="text-[11px] text-slate-400">Landscape Domains</div>
                        <div className="text-slate-200 font-mono capitalize mt-0.5">
                          {activeNode.landscapeDomains.join(' · ')}
                        </div>
                      </div>
                    </div>

                    {/* Direct Descendant Taxa */}
                    {children.length > 0 && (
                      <div className="pt-1">
                        <div className="text-xs font-medium text-slate-400 mb-1.5">
                          Descendant Taxa ({children.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {children.map((child) => (
                            <button
                              key={child.id}
                              onClick={() => setSelectedTaxonId(child.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {child.commonName}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Directed Ecological Relations */}
                    {(outgoing.length > 0 || incoming.length > 0) && (
                      <div className="pt-2 border-t border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                          <span>Ecological &amp; Symbiotic Network</span>
                          <span className="text-[11px] font-mono text-slate-500">
                            Runtime coupling verified per link
                          </span>
                        </div>
                        <div className="divide-y divide-slate-800/70 rounded-lg bg-slate-900 border border-slate-800">
                          {outgoing.map((rel, idx) => {
                            const target = AquariumOntology.getNode(rel.targetId);
                            const audit = getRelationAuditEntry(rel, AquariumOntology);
                            const badge = statusBadgeMeta[audit.status];
                            return (
                              <button
                                key={`rel-out-${idx}`}
                                onClick={() => setSelectedTaxonId(rel.targetId)}
                                title={`${audit.runtimeEvidence} Gap: ${audit.authoritativeGap}`}
                                className="w-full text-left px-3 py-2 flex flex-col gap-1 text-xs hover:bg-slate-800/60 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 w-full">
                                  <span className="truncate">
                                    <span className="text-teal-300 font-medium">
                                      {AquariumOntology.getRelationLabel(rel.type)}
                                    </span>
                                    <span className="mx-1.5 text-slate-500">→</span>
                                    <span className="text-slate-100">
                                      {target?.commonName ?? rel.targetId}
                                    </span>
                                  </span>
                                  <span className={`px-1.5 py-0.5 text-[10px] font-mono rounded border shrink-0 ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 line-clamp-2">
                                  {audit.runtimeEvidence}
                                </div>
                              </button>
                            );
                          })}
                          {incoming.map((rel, idx) => {
                            const source = AquariumOntology.getNode(rel.sourceId);
                            const audit = getRelationAuditEntry(rel, AquariumOntology);
                            const badge = statusBadgeMeta[audit.status];
                            return (
                              <button
                                key={`rel-in-${idx}`}
                                onClick={() => setSelectedTaxonId(rel.sourceId)}
                                title={`${audit.runtimeEvidence} Gap: ${audit.authoritativeGap}`}
                                className="w-full text-left px-3 py-2 flex flex-col gap-1 text-xs hover:bg-slate-800/60 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 w-full">
                                  <span className="truncate">
                                    <span className="text-slate-100">
                                      {source?.commonName ?? rel.sourceId}
                                    </span>
                                    <span className="mx-1.5 text-slate-500">·</span>
                                    <span className="text-amber-300 font-medium">
                                      {AquariumOntology.getRelationLabel(rel.type)} this taxon
                                    </span>
                                  </span>
                                  <span className={`px-1.5 py-0.5 text-[10px] font-mono rounded border shrink-0 ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 line-clamp-2">
                                  {audit.runtimeEvidence}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
