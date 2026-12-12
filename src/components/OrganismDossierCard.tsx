/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Camera,
  Compass,
  Crosshair,
  Eye,
  FastForward,
  Fish,
  Layers,
  Leaf,
  Route,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { InspectedOrganism } from '../types';
import { AquariumSceneManager } from '../rendering/aquariumScene';
import { AquariumOntology } from '../ontology';
import {
  DEFAULT_SAMPLE_INTERVAL_SECONDS,
  DEFAULT_TRAJECTORY_CAPACITY,
  TrajectorySample,
} from '../inspection/TrajectoryInspector';

interface OrganismDossierCardProps {
  organism: InspectedOrganism | null;
  onClose: () => void;
  isTrackingCamera: boolean;
  onToggleTrackingCamera: () => void;
  sceneManager: AquariumSceneManager | null;
  onHighlightPair?: (idA: string, idB: string) => void;
}

export const OrganismDossierCard: React.FC<OrganismDossierCardProps> = ({
  organism,
  onClose,
  isTrackingCamera,
  onToggleTrackingCamera,
  sceneManager,
  onHighlightPair,
}) => {
  const [trailVisible, setTrailVisible] = useState<boolean>(
    () => sceneManager?.showTrajectoryTrail ?? true
  );
  const [perceptionLinksVisible, setPerceptionLinksVisible] = useState<boolean>(
    () => sceneManager?.showPerceptionLinks ?? true
  );
  const [sampleInterval, setSampleInterval] = useState<number>(
    () =>
      sceneManager?.trajectoryInspector?.getSampleIntervalSeconds() ??
      DEFAULT_SAMPLE_INTERVAL_SECONDS
  );
  const [bufferCapacity, setBufferCapacity] = useState<number>(
    () =>
      sceneManager?.trajectoryInspector?.getCapacity() ??
      DEFAULT_TRAJECTORY_CAPACITY
  );
  const [, setLocalActionTick] = useState<number>(0);
  const [isFirstPersonCamera, setIsFirstPersonCamera] = useState<boolean>(
    () => sceneManager?.isFirstPersonCamera ?? false
  );

  useEffect(() => {
    if (!sceneManager) return;
    setTrailVisible(sceneManager.showTrajectoryTrail);
    setPerceptionLinksVisible(sceneManager.showPerceptionLinks);
    setSampleInterval(sceneManager.trajectoryInspector.getSampleIntervalSeconds());
    setBufferCapacity(sceneManager.trajectoryInspector.getCapacity());
    setIsFirstPersonCamera(sceneManager.isFirstPersonCamera);
  }, [sceneManager, organism?.id]);

  if (!organism) return null;

  const telemetry = organism.telemetry;
  const trajectorySamples: TrajectorySample[] =
    sceneManager?.trajectoryInspector?.getSamples(organism.id) ?? [];
  const perceptionGraph = sceneManager?.getTrackedPerceptionGraph?.(organism.id) ?? null;

  const handleToggleFirstPersonCamera = () => {
    if (!sceneManager) return;
    const enabled = sceneManager.setFirstPersonCamera(!sceneManager.isFirstPersonCamera);
    setIsFirstPersonCamera(enabled);
  };

  const handleRecenterFirstPersonCamera = () => {
    sceneManager?.recenterFirstPersonCamera();
  };

  const handleToggleTrail = () => {
    if (!sceneManager) return;
    const next = sceneManager.setShowTrajectoryTrail(!trailVisible);
    setTrailVisible(next);
  };

  const handleTogglePerceptionLinks = () => {
    if (!sceneManager) return;
    const next = sceneManager.setShowPerceptionLinks(!perceptionLinksVisible);
    setPerceptionLinksVisible(next);
  };

  const handleChangeInterval = (nextInterval: number) => {
    if (!sceneManager) return;
    const applied = sceneManager.setTrajectorySampleInterval(nextInterval);
    setSampleInterval(applied);
    setLocalActionTick((t) => t + 1);
  };

  const handleChangeCapacity = (nextCap: number) => {
    if (!sceneManager) return;
    const applied = sceneManager.setTrajectoryCapacity(nextCap);
    setBufferCapacity(applied);
    sceneManager.inspectOrganismById(organism.id);
    setLocalActionTick((t) => t + 1);
  };

  const handleClearTrail = () => {
    if (!sceneManager) return;
    sceneManager.clearTrajectoryHistory(organism.id);
    sceneManager.inspectOrganismById(organism.id);
    setLocalActionTick((t) => t + 1);
  };

  const handleFeedNearby = () => {
    if (!sceneManager) return;
    if (
      organism.type === 'boid' ||
      organism.type === 'anemone' ||
      organism.type === 'coral' ||
      (organism.type === 'order' &&
        (organism.category.includes('Sepiida') ||
          organism.category.includes('Syngnathiformes') ||
          organism.category.includes('Salpida')))
    ) {
      sceneManager.boidSim.addFood(organism.x, organism.y + 0.8, organism.z);
    } else {
      sceneManager.microFaunaSim.dropSubstrateWafer(organism.x, organism.z);
    }
  };

  const handleStartle = () => {
    if (!sceneManager) return;
    sceneManager.stirWaterAtScreen(window.innerWidth / 2, window.innerHeight / 2);
  };

  return (
    <div
      role="region"
      aria-label="Inspected Organism Dossier"
      className="absolute bottom-24 left-4 z-20 w-80 sm:w-96 max-h-[78vh] overflow-y-auto bg-slate-900/95 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-slate-200 pointer-events-auto transition-all animate-in fade-in slide-in-from-bottom-3 duration-200"
    >
      {/* Header bar */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-inner"
            style={{
              backgroundColor: organism.colorHex ? `${organism.colorHex}22` : '#38bdf822',
              borderColor: organism.colorHex ? `${organism.colorHex}66` : '#38bdf866',
              borderWidth: 1,
            }}
          >
            {organism.type === 'boid' ? (
              <Fish className="w-4 h-4 text-cyan-400" />
            ) : organism.type === 'anemone' ? (
              <Sparkles className="w-4 h-4 text-rose-400" />
            ) : organism.type === 'coral' ? (
              <Layers className="w-4 h-4 text-amber-400" />
            ) : organism.type === 'seaweed' ? (
              <Leaf className="w-4 h-4 text-emerald-400" />
            ) : organism.type === 'order' ? (
              <Compass className="w-4 h-4 text-violet-400" />
            ) : (
              <span className="text-base leading-none">🦀</span>
            )}
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-sm font-semibold text-white tracking-wide font-['Space_Grotesk']">
                {organism.name}
              </h3>
              <span
                className="text-[9px] uppercase font-mono px-1.5 py-0.2 rounded border"
                style={{
                  color: organism.colorHex || '#38bdf8',
                  borderColor: `${organism.colorHex || '#38bdf8'}40`,
                  backgroundColor: `${organism.colorHex || '#38bdf8'}15`,
                }}
              >
                {organism.category}
              </span>
            </div>
            <p className="text-[11px] italic text-slate-400 font-serif">
              {organism.scientificName}
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          title="Close Dossier (Esc)"
          className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/80 transition-all cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {organism.description && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-300 bg-slate-950/50 border border-slate-800/70 rounded-xl px-2.5 py-2">
          {organism.description}
        </p>
      )}

      {/* Canonical Domain Ontology Lineage & Ecological Guild */}
      {(() => {
        const candidateKeys = [
          organism.ontologyTaxonId,
          organism.scientificName,
          organism.coralMorphology?.growthForm,
          organism.seaweedBiology?.growthForm,
          organism.anemonePhenotype?.morphology,
          organism.name,
          organism.category,
        ];
        const lineage = candidateKeys
          .map((key) => (key ? AquariumOntology.getLineageSummary(key) : undefined))
          .find((entry): entry is NonNullable<typeof entry> => Boolean(entry));
        if (!lineage) return null;
        const cladeParts = [
          lineage.kingdom?.commonName,
          lineage.phylum?.scientificName,
          lineage.taxonomicClass?.scientificName,
          lineage.order?.scientificName,
        ].filter(Boolean);
        const outgoing = AquariumOntology.getOutgoingRelations(lineage.node.id).filter(
          (r) => r.type !== 'inhabits-biome'
        );
        const incoming = AquariumOntology.getIncomingRelations(lineage.node.id).filter(
          (r) => r.type !== 'inhabits-biome'
        );
        return (
          <div className="mt-2.5 px-2.5 py-2 rounded-xl bg-slate-950/50 border border-slate-800/70 text-[11px] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Taxonomic Lineage</span>
              <span className="font-mono text-teal-300 truncate">
                {AquariumOntology.getTrophicGuildLabel(lineage.node.trophicGuild)}
              </span>
            </div>
            {cladeParts.length > 0 && (
              <div className="text-slate-200 font-mono text-[10px] leading-snug">
                {cladeParts.join(' · ')}
              </div>
            )}
            {(outgoing.length > 0 || incoming.length > 0) && (
              <div className="pt-1 border-t border-slate-800/70 text-[10px] text-slate-400 space-y-0.5">
                {outgoing.slice(0, 2).map((rel, idx) => {
                  const target = AquariumOntology.getNode(rel.targetId);
                  return (
                    <div key={`out-${idx}`} className="truncate">
                      <span>{AquariumOntology.getRelationLabel(rel.type)}: </span>
                      <span className="text-slate-200">{target?.commonName ?? rel.targetId}</span>
                    </div>
                  );
                })}
                {incoming.slice(0, 1).map((rel, idx) => {
                  const source = AquariumOntology.getNode(rel.sourceId);
                  return (
                    <div key={`in-${idx}`} className="truncate">
                      <span className="text-slate-200">{source?.commonName ?? rel.sourceId}</span>
                      <span> · {AquariumOntology.getRelationLabel(rel.type)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Real-time telemetry metrics */}
      <div className="grid grid-cols-2 gap-2 my-3 text-xs font-mono">
        <div className="bg-slate-950/60 p-2 rounded-xl border border-slate-800 flex flex-col gap-0.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Compass className="w-3 h-3 text-cyan-400" />
            <span>Position 3D</span>
          </div>
          <span className="text-slate-200">
            {organism.x.toFixed(1)}, {organism.y.toFixed(1)}, {organism.z.toFixed(1)}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2 rounded-xl border border-slate-800 flex flex-col gap-0.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <FastForward className="w-3 h-3 text-emerald-400" />
            <span>Kinetic Velocity</span>
          </div>
          <span className="text-slate-200">{organism.speed.toFixed(2)} u/s</span>
        </div>

        {organism.w !== undefined && (
          <div className="bg-slate-950/60 p-2 rounded-xl border border-slate-800 flex flex-col gap-0.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>4D Time Phase</span>
            </div>
            <span className="text-amber-300">&tau; = {organism.w.toFixed(1)}</span>
          </div>
        )}

        <div className="bg-slate-950/60 p-2 rounded-xl border border-slate-800 flex flex-col gap-0.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Activity className="w-3 h-3 text-purple-400" />
            <span>Behavior State</span>
          </div>
          <span className="text-purple-300 truncate" title={organism.state}>
            {organism.state}
          </span>
        </div>
      </div>

      {/* 4D Slice Visibility & Proximity vs Visual Overlap Diagnosis (M2.1) */}
      {organism.type === 'boid' && sceneManager && (() => {
        const neighbors = sceneManager.boidSim.diagnoseOrganism(organism.id).slice(0, 3);
        const alphaVal = organism.temporalAlpha ?? 1.0;
        const deltaWVal = organism.sliceDeltaW ?? 0.0;
        const bandVal = organism.projectionBand ?? 'primary';
        const bandLabel = bandVal.replace(/_/g, ' ');
        return (
          <div className="mb-3 bg-slate-950/65 p-2.5 rounded-xl border border-slate-800/90 text-[10px] font-mono space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-slate-400">
              <span className="uppercase tracking-wider text-slate-300 font-semibold">
                4D Slice &amp; Proximity Check
              </span>
              <span className="text-cyan-300 tabular-nums">
                &alpha;={alphaVal.toFixed(2)} · |&Delta;w|={deltaWVal.toFixed(1)}w
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400 border-b border-slate-800/80 pb-1">
              <span>Projection Band:</span>
              <span className="text-slate-200 capitalize">{bandLabel}</span>
            </div>
            {neighbors.length === 0 ? (
              <p className="text-slate-400 leading-snug">
                No other boids within 6.5m 3D spatial neighborhood.
              </p>
            ) : (
              <div className="space-y-1">
                {neighbors.map((diag) => {
                  const statusColor =
                    diag.kind === 'visual_overlap_non_interacting'
                      ? 'text-amber-300 border-amber-800/70 bg-amber-950/35'
                      : diag.kind === 'separated_but_interacting'
                      ? 'text-purple-300 border-purple-800/70 bg-purple-950/35'
                      : diag.kind === 'interacting_4d'
                      ? 'text-emerald-300 border-emerald-800/70 bg-emerald-950/35'
                      : 'text-slate-300 border-slate-800 bg-slate-900/60';
                  const statusLabel =
                    diag.kind === 'visual_overlap_non_interacting'
                      ? 'Visual Overlap · No 4D'
                      : diag.kind === 'separated_but_interacting'
                      ? 'Faded/Seam · 4D Active'
                      : diag.kind === 'interacting_4d'
                      ? '4D Coupled'
                      : 'Outside R';
                  return (
                    <button
                      key={diag.idB}
                      type="button"
                      onClick={() => onHighlightPair?.(organism.id, diag.idB)}
                      title="Highlight this organism pair in the 3D viewport"
                      className={`w-full text-left p-1.5 rounded border transition-colors hover:border-cyan-500/60 cursor-pointer ${statusColor}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold truncate">{diag.nameB}</span>
                        <span className="shrink-0">{statusLabel}</span>
                      </div>
                      <div className="text-[9px] text-slate-300 tabular-nums mt-0.5">
                        d3={diag.spatialDistance3D.toFixed(2)}m · &Delta;w={diag.toroidalDeltaW.toFixed(1)}w · d4={diag.distance4D.toFixed(2)}m (R={diag.interactionRadius.toFixed(1)})
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Vitality / Energy bar (explicitly tags Observed vs Derived Synthetic Fallback) */}
      <div className="mb-3 bg-slate-950/40 p-2 rounded-xl border border-slate-800/80">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
          <div className="flex items-center gap-1.5">
            <span>Vital Satiation</span>
            {telemetry && (
              <span
                className={`px-1 py-0.2 rounded text-[8px] uppercase border ${
                  telemetry.observed.energy.value !== null
                    ? 'text-emerald-300 border-emerald-800/80 bg-emerald-950/40'
                    : 'text-amber-300 border-amber-800/80 bg-amber-950/40'
                }`}
                title={
                  telemetry.observed.energy.value !== null
                    ? `Observed from ${telemetry.observed.energy.source}`
                    : 'No cognitive agent linked: synthetic swim-phase proxy (Derived)'
                }
              >
                {telemetry.observed.energy.value !== null ? 'OBS' : 'DER Proxy'}
              </span>
            )}
          </div>
          <span className="text-emerald-400 font-bold tabular-nums">{organism.energy}%</span>
        </div>
        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
            style={{ width: `${organism.energy}%` }}
          />
        </div>
      </div>

      {/* Authoritative State & Bounded Trajectory Inspector (Sprint M2.2) */}
      {telemetry && (
        <div
          aria-label="Trajectory and Authoritative State Inspector"
          className="mb-3 bg-slate-950/70 p-2.5 rounded-xl border border-slate-800/90 text-[10px] font-mono space-y-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
            <div className="flex items-center gap-1.5 text-slate-200 font-semibold uppercase tracking-wider">
              <Route className="w-3 h-3 text-cyan-400" />
              <span>State &amp; Trajectory</span>
            </div>
            <span className="text-slate-400 tabular-nums">
              t={telemetry.observed.simulationTime.toFixed(1)}s
            </span>
          </div>

          {/* Observed State */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[9px] uppercase tracking-wider text-emerald-300 font-semibold">
                Observed (Authoritative)
              </span>
              <span className="text-[9px] text-slate-400">
                {telemetry.observed.ecologicalAgentId
                  ? `Agent: ${telemetry.observed.ecologicalAgentId}`
                  : telemetry.observed.entityKind === 'microfauna'
                  ? 'MicroFauna Sim'
                  : 'Kinematic Boid'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-slate-300 tabular-nums">
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Coords (x,y,z,w)</span>
                <span className="text-slate-100">
                  {telemetry.observed.position.x.toFixed(2)}, {telemetry.observed.position.y.toFixed(2)},{' '}
                  {telemetry.observed.position.z.toFixed(2)},{' '}
                  {telemetry.observed.position.w !== null
                    ? telemetry.observed.position.w.toFixed(1)
                    : 'N/A'}
                </span>
              </div>
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Velocity (vx,vy,vz,vw)</span>
                <span className="text-slate-100">
                  {telemetry.observed.velocity.vx.toFixed(2)}, {telemetry.observed.velocity.vy.toFixed(2)},{' '}
                  {telemetry.observed.velocity.vz.toFixed(2)},{' '}
                  {telemetry.observed.velocity.vw !== null
                    ? telemetry.observed.velocity.vw.toFixed(2)
                    : 'N/A'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-slate-300 tabular-nums">
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Behaviour Mode</span>
                <span className="text-purple-300 truncate block" title={telemetry.observed.behaviour.reason ?? undefined}>
                  {telemetry.observed.behaviour.mode ?? 'N/A (kinematic)'}
                </span>
              </div>
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Metabolic / Health</span>
                <span className="text-emerald-300">
                  {telemetry.observed.energy.value !== null
                    ? `${telemetry.observed.energy.value.toFixed(1)}%${
                        telemetry.observed.energy.health !== null
                          ? ` / H:${telemetry.observed.energy.health.toFixed(0)}%`
                          : ''
                      }`
                    : 'N/A (unbridged)'}
                </span>
              </div>
            </div>

            {/* Perception Radii */}
            <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80 flex items-center justify-between gap-2 tabular-nums">
              <span className="text-[9px] text-slate-400">Perception Radii (OBS)</span>
              <span className="text-sky-300 text-right">
                {telemetry.observed.perception.visualRadius !== null
                  ? `Vis ${telemetry.observed.perception.visualRadius.toFixed(1)}m · Aud ${
                      telemetry.observed.perception.auditoryRadius?.toFixed(1) ?? 'N/A'
                    }m`
                  : telemetry.observed.perception.flockingNeighborRadius !== null
                  ? `Flock ${telemetry.observed.perception.flockingNeighborRadius.toFixed(1)}m · Food ${
                      telemetry.observed.perception.foodSenseRadius?.toFixed(1) ?? 'N/A'
                    }m`
                  : 'N/A'}
              </span>
            </div>

            {/* Drives where available */}
            <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
              <div className="flex items-center justify-between text-[9px] text-slate-400 mb-0.5">
                <span>Internal Drives (OBS)</span>
                <span className="text-slate-500">
                  {telemetry.observed.drivesSource === 'ecological_agent'
                    ? 'Cognitive Agent'
                    : telemetry.observed.drivesSource === 'boid_bridged_partial'
                    ? 'Bridged Subset'
                    : 'Unavailable'}
                </span>
              </div>
              {telemetry.observed.drives ? (
                <div className="grid grid-cols-3 gap-x-2 gap-y-0.5 text-[9px] tabular-nums">
                  <span>Hng {(telemetry.observed.drives.hunger * 100).toFixed(0)}%</span>
                  <span>Fer {(telemetry.observed.drives.fear * 100).toFixed(0)}%</span>
                  <span>Cur {(telemetry.observed.drives.curiosity * 100).toFixed(0)}%</span>
                  <span>Soc {(telemetry.observed.drives.socialisation * 100).toFixed(0)}%</span>
                  <span>Exp {(telemetry.observed.drives.exploration * 100).toFixed(0)}%</span>
                  <span>Rst {(telemetry.observed.drives.rest * 100).toFixed(0)}%</span>
                </div>
              ) : (
                <span className="text-[9px] text-slate-500">
                  No drive buffer attached to this organism class.
                </span>
              )}
            </div>
          </div>

          {/* Derived Values */}
          <div className="space-y-1 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between">
              <span className="text-[9px] uppercase tracking-wider text-cyan-300 font-semibold">
                Derived (Computed)
              </span>
              <span className="text-[9px] text-slate-400 tabular-nums">
                |v|={telemetry.derived.speed3D.toFixed(2)} u/s
                {telemetry.derived.velocityNorm4D !== null
                  ? ` · |v4|=${telemetry.derived.velocityNorm4D.toFixed(2)}`
                  : ''}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-slate-300 tabular-nums">
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Unit Heading</span>
                <span className="text-cyan-200">
                  ({telemetry.derived.heading.hx.toFixed(2)}, {telemetry.derived.heading.hy.toFixed(2)},{' '}
                  {telemetry.derived.heading.hz.toFixed(2)})
                </span>
              </div>
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80">
                <span className="text-[9px] text-slate-400 block">Azimuth / Pitch</span>
                <span className="text-cyan-200">
                  {telemetry.derived.heading.azimuthDeg.toFixed(0)}&deg; /{' '}
                  {telemetry.derived.heading.pitchDeg.toFixed(0)}&deg;
                </span>
              </div>
            </div>

            {telemetry.derived.effectiveVisualRadius !== null && (
              <div className="bg-slate-900/70 px-1.5 py-1 rounded border border-slate-800/80 flex items-center justify-between tabular-nums">
                <span className="text-[9px] text-slate-400">Turbidity-Adj Visual / w-Cut</span>
                <span className="text-teal-300">
                  {telemetry.derived.effectiveVisualRadius.toFixed(2)}m ·{' '}
                  {telemetry.derived.effectiveWeightedWCutoff?.toFixed(1) ?? 'N/A'}w
                </span>
              </div>
            )}

            {/* Bounded Trajectory Metrics & Controls */}
            <div className="bg-slate-900/70 px-1.5 py-1.5 rounded border border-slate-800/80 space-y-1.5">
              <div className="flex items-center justify-between text-[9px] tabular-nums">
                <span className="text-slate-400">
                  Buffer {telemetry.derived.trajectory.sampleCount}/{telemetry.derived.trajectory.capacity} (
                  {telemetry.derived.trajectory.durationSimSeconds.toFixed(1)}s)
                </span>
                <span className="text-amber-300">
                  Path {telemetry.derived.trajectory.pathLength3D.toFixed(1)}m · Net{' '}
                  {telemetry.derived.trajectory.netDisplacement3D.toFixed(1)}m
                </span>
              </div>

              {trajectorySamples.length >= 2 && (
                <div className="w-full h-8 bg-slate-950/90 rounded border border-slate-800/70 px-1 py-0.5">
                  <svg
                    viewBox="0 0 180 24"
                    className="w-full h-full overflow-visible"
                    aria-label="Sampled speed history sparkline"
                  >
                    {(() => {
                      const maxSpd = Math.max(
                        1.0,
                        ...trajectorySamples.map((s) => s.speed)
                      );
                      const pts = trajectorySamples
                        .map((s, idx) => {
                          const px =
                            (idx / Math.max(1, trajectorySamples.length - 1)) * 180;
                          const py = 22 - Math.min(1, s.speed / maxSpd) * 20;
                          return `${px.toFixed(1)},${py.toFixed(1)}`;
                        })
                        .join(' ');
                      return (
                        <polyline
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="1.5"
                          points={pts}
                        />
                      );
                    })()}
                  </svg>
                </div>
              )}

              <div className="flex items-center justify-between gap-1 text-[9px]">
                <button
                  type="button"
                  onClick={handleToggleTrail}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                    trailVisible
                      ? 'bg-cyan-950/70 text-cyan-300 border-cyan-700'
                      : 'bg-slate-950 text-slate-400 border-slate-800'
                  }`}
                >
                  3D Trail: {trailVisible ? 'ON' : 'OFF'}
                </button>
                <div className="flex items-center gap-1">
                  <select
                    aria-label="Trajectory sample interval"
                    value={sampleInterval}
                    onChange={(e) => handleChangeInterval(Number(e.target.value))}
                    className="bg-slate-950 text-slate-200 border border-slate-700 rounded px-1 py-0.5 text-[9px]"
                  >
                    <option value={0.1}>0.10s</option>
                    <option value={0.25}>0.25s</option>
                    <option value={0.5}>0.50s</option>
                    <option value={1}>1.00s</option>
                  </select>
                  <select
                    aria-label="Trajectory ring buffer capacity"
                    value={bufferCapacity}
                    onChange={(e) => handleChangeCapacity(Number(e.target.value))}
                    className="bg-slate-950 text-slate-200 border border-slate-700 rounded px-1 py-0.5 text-[9px]"
                  >
                    <option value={60}>60 pts</option>
                    <option value={120}>120 pts</option>
                    <option value={240}>240 pts</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleClearTrail}
                    title="Clear buffered trajectory samples"
                    className="p-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Local Perception Links & Decision Gates (Sprint M2.3) */}
      {perceptionGraph && (
        <div
          aria-label="Local Perception Links and Gates"
          className="mb-3 bg-slate-950/70 p-2.5 rounded-xl border border-slate-800/90 text-[10px] font-mono space-y-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
            <span className="uppercase tracking-wider font-semibold text-slate-200">
              Perception Links &amp; Gates
            </span>
            <button
              type="button"
              onClick={handleTogglePerceptionLinks}
              className={`px-1.5 py-0.5 rounded border text-[9px] cursor-pointer transition-colors ${
                perceptionLinksVisible
                  ? 'bg-teal-950/70 text-teal-300 border-teal-700'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              3D Links: {perceptionLinksVisible ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between text-[9px] tabular-nums text-slate-400">
            <span className="text-cyan-300">
              Perceived{' '}
              {perceptionGraph.summaryCounts.perceivedAgents +
                perceptionGraph.summaryCounts.perceivedResources}
            </span>
            <span className="text-amber-300">
              Blocked{' '}
              {perceptionGraph.summaryCounts.blockedAgents +
                perceptionGraph.summaryCounts.blockedResources}
            </span>
            <span className="text-indigo-300">
              Ontology {perceptionGraph.summaryCounts.ontologyRelations}
            </span>
          </div>

          {perceptionGraph.perceptionLinks.length > 0 ? (
            <div className="space-y-1">
              {perceptionGraph.perceptionLinks.slice(0, 4).map((link) => (
                <div
                  key={link.targetId}
                  className="p-1.5 rounded bg-slate-900/75 border border-slate-800/90 tabular-nums"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-200 truncate">
                      {link.targetLabel} ({link.speciesOrType})
                    </span>
                    <span
                      className={
                        link.perceivable
                          ? 'text-cyan-300 shrink-0'
                          : link.channel === 'blocked_w'
                          ? 'text-purple-300 shrink-0'
                          : 'text-amber-300 shrink-0'
                      }
                    >
                      {link.channel.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-400 mt-0.5">
                    d3={link.distance3D.toFixed(2)}m
                    {link.toroidalDeltaW !== null
                      ? ` · Δw=${link.toroidalDeltaW.toFixed(1)}w`
                      : ''}
                    {link.perceivable
                      ? ` · sal=${link.salience.toFixed(2)}`
                      : ` · visMax=${link.effectiveVisualRadius.toFixed(1)}m`}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[9px] text-slate-400">
              No local peer agents or resources present.
            </div>
          )}
        </div>
      )}

      {/* Acoustic & Lateral Line Senses */}
      {organism.perceivedAcousticDb !== undefined && (
        <div className="mb-3 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/90 text-xs font-mono">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
            <div className="flex items-center gap-1.5">
              <Volume2 className="w-3 h-3 text-cyan-400" />
              <span>Acoustic Reception</span>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                organism.isAcousticallyStartled
                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                  : 'bg-slate-800 text-cyan-300'
              }`}
            >
              {organism.perceivedAcousticDb} dB
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <Waves className="w-3 h-3 text-teal-400 shrink-0" />
            <span className="truncate" title={organism.acousticSensorySummary}>
              {organism.acousticSensorySummary || 'Laminar acoustic equilibrium'}
            </span>
          </div>
        </div>
      )}

      {/* Morphological Signature & Posture Dynamics (Task 005 + Option 3) */}
      {organism.morphology && (
        <div className="mb-3 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/90 text-xs font-mono">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3 h-3 text-teal-400" />
              <span>Evo-Devo Morphology & Gait</span>
            </div>
            <span className="text-[9px] text-teal-300 font-semibold">
              Aspect {organism.morphology.aspect}x
            </span>
          </div>
          {organism.morphology.bauplan && (
            <div className="mb-1.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-800 flex flex-col gap-0.5 text-[10px]">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Bauplan:</span>
                <span className="text-cyan-300 font-semibold">{organism.morphology.bauplan}</span>
              </div>
              {organism.morphology.gait && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Locomotion:</span>
                  <span className="text-emerald-300">{organism.morphology.gait}</span>
                </div>
              )}
              {organism.morphology.eidonomyPattern && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Eidonomy:</span>
                  <span className="text-purple-300">{organism.morphology.eidonomyPattern}</span>
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-300 mb-1.5">
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Depth / Taper:</span>
              <span className="text-slate-200">{organism.morphology.bodyDepth}x / {organism.morphology.taper}</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Asymmetry:</span>
              <span className={organism.morphology.asymmetryBias >= 0 ? 'text-sky-300' : 'text-purple-300'}>
                {organism.morphology.asymmetryBias >= 0 ? `+${organism.morphology.asymmetryBias}` : organism.morphology.asymmetryBias}
              </span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Flex / Tension:</span>
              <span className="text-teal-300">{organism.morphology.flexibility}x / {(organism.morphology.propulsionTension * 100).toFixed(0)}%</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Strouhal / Cd:</span>
              <span className="text-amber-300">
                {organism.morphology.strouhalNumber !== undefined
                  ? `${organism.morphology.strouhalNumber.toFixed(2)} / ${organism.morphology.dragCoefficient?.toFixed(2) ?? '0.22'}`
                  : `${(organism.morphology.compression * 100).toFixed(0)}%`}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Chromatophore Tone:</span>
            <span className="text-sky-300 font-semibold truncate max-w-[165px]" title={organism.morphology.chromatophoreState}>
              {organism.morphology.chromatophoreState || (organism.morphology.curvature > 0.05
                ? `Bend Right ${(organism.morphology.curvature * 100).toFixed(0)}%`
                : organism.morphology.curvature < -0.05
                ? `Bend Left ${(Math.abs(organism.morphology.curvature) * 100).toFixed(0)}%`
                : 'Homeostatic Equilibrium')}
            </span>
          </div>
          {organism.morphology.ecoPlasticity !== undefined && (
            <div className="flex items-center justify-between text-[10px] text-slate-400 mt-0.5">
              <span>Spine / Eco-Plasticity:</span>
              <span className="text-amber-300 font-semibold">
                {organism.morphology.curvature > 0.05
                  ? `R ${(organism.morphology.curvature * 100).toFixed(0)}%`
                  : organism.morphology.curvature < -0.05
                  ? `L ${(Math.abs(organism.morphology.curvature) * 100).toFixed(0)}%`
                  : '0%'} · {(organism.morphology.ecoPlasticity * 100).toFixed(0)}% Abyssal
              </span>
            </div>
          )}
        </div>
      )}

      {/* Multi-Phenotype Sea Anemone Details */}
      {organism.anemonePhenotype && (
        <div className="mb-3 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/90 text-xs font-mono">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-rose-400" />
              <span>Anemone Phenotype</span>
            </div>
            <div className="flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.anemonePhenotype.baseColorHex }}
                title={`Pedal Base ${organism.anemonePhenotype.baseColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.anemonePhenotype.discColorHex }}
                title={`Oral Disc ${organism.anemonePhenotype.discColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.anemonePhenotype.tipColorHex }}
                title={`Tentacle Tips ${organism.anemonePhenotype.tipColorHex}`}
              />
            </div>
          </div>

          <div className="mb-1.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-800 flex flex-col gap-0.5 text-[10px]">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Morphology:</span>
              <span className="text-rose-300 font-semibold text-right truncate">
                {organism.anemonePhenotype.morphologyLabel}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Pattern Morph:</span>
              <span className="text-purple-300 capitalize">
                {organism.anemonePhenotype.patternMode.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Substrate Anchor:</span>
              <span className="text-teal-300 capitalize">
                {organism.anemonePhenotype.substrate.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-300">
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Tentacles:</span>
              <span className="text-slate-200">{organism.anemonePhenotype.tentacleCount}</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Bloom Open:</span>
              <span className="text-emerald-300">{organism.anemonePhenotype.expansionPct}%</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">Biolum / Irid:</span>
              <span className="text-cyan-300">
                {Math.round(organism.anemonePhenotype.bioluminescence * 100)}% /{' '}
                {Math.round(organism.anemonePhenotype.iridescence * 100)}%
              </span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex justify-between">
              <span className="text-slate-500">
                {organism.anemonePhenotype.spiralTurns > 0
                  ? 'Spiral Turns:'
                  : organism.anemonePhenotype.bulbStrength > 0
                  ? 'Vesicle Bulb:'
                  : 'Retraction:'}
              </span>
              <span className="text-amber-300">
                {organism.anemonePhenotype.spiralTurns > 0
                  ? `${organism.anemonePhenotype.spiralTurns.toFixed(1)}x`
                  : organism.anemonePhenotype.bulbStrength > 0
                  ? `${organism.anemonePhenotype.bulbStrength.toFixed(1)}x`
                  : `${organism.anemonePhenotype.retractionPct}%`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Morphology Reef Coral Details */}
      {organism.coralMorphology && (
        <div className="mb-3 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/90 text-xs font-mono">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3 h-3 text-amber-400" />
              <span>Coral Colony Morphology</span>
            </div>
            <div className="flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.coralMorphology.skeletonColorHex }}
                title={`Calcareous Base ${organism.coralMorphology.skeletonColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.coralMorphology.coralliteColorHex }}
                title={`Corallites ${organism.coralMorphology.coralliteColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.coralMorphology.polypTipColorHex }}
                title={`Polyp Tips ${organism.coralMorphology.polypTipColorHex}`}
              />
            </div>
          </div>

          <div className="mb-1.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-800 flex flex-col gap-0.5 text-[10px]">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Growth Form:</span>
              <span className="text-amber-300 font-semibold capitalize">
                {organism.coralMorphology.growthForm.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Structure:</span>
              <span className="text-purple-300 text-right truncate">
                {organism.coralMorphology.morphologyLabel}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Substrate Anchor:</span>
              <span className="text-teal-300 capitalize">
                {organism.coralMorphology.substrate.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] text-slate-300">
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Polyp Ext.</span>
              <span className="text-emerald-300">{organism.coralMorphology.polypExtensionPct}%</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Fluorescence</span>
              <span className="text-cyan-300">{Math.round(organism.coralMorphology.fluorescence * 100)}%</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Calcification</span>
              <span className="text-amber-300">{Math.round(organism.coralMorphology.calcification * 100)}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Morphology Seaweed & Macroalgae Details */}
      {organism.seaweedBiology && (
        <div className="mb-3 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/90 text-xs font-mono">
          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Leaf className="w-3 h-3 text-emerald-400" />
              <span>Seaweed &amp; Macroalgae</span>
            </div>
            <div className="flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.seaweedBiology.baseColorHex }}
                title={`Holdfast Base ${organism.seaweedBiology.baseColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.seaweedBiology.bladeColorHex }}
                title={`Blade Pigment ${organism.seaweedBiology.bladeColorHex}`}
              />
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: organism.seaweedBiology.tipColorHex }}
                title={`Frond Tips ${organism.seaweedBiology.tipColorHex}`}
              />
            </div>
          </div>

          <div className="mb-1.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-800 flex flex-col gap-0.5 text-[10px]">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Growth Form:</span>
              <span className="text-emerald-300 font-semibold capitalize">
                {organism.seaweedBiology.growthForm.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Structure:</span>
              <span className="text-teal-300 text-right truncate">
                {organism.seaweedBiology.morphologyLabel}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">Substrate Anchor:</span>
              <span className="text-cyan-300 capitalize">
                {organism.seaweedBiology.substrate.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] text-slate-300">
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Fronds</span>
              <span className="text-slate-200">{organism.seaweedBiology.bladeCount} blades</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Canopy</span>
              <span className="text-emerald-300">{organism.seaweedBiology.canopyHeightM.toFixed(2)} m</span>
            </div>
            <div className="bg-slate-900/80 p-1.5 rounded border border-slate-800 flex flex-col">
              <span className="text-slate-500 text-[9px]">Bladders</span>
              <span className="text-amber-300">
                {organism.seaweedBiology.buoyancyBladders ? 'Gas Floats' : `${organism.seaweedBiology.chlorophyllPct}% Chl`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Interactive controls */}
      <div className="flex items-center gap-1.5 pt-1 flex-wrap">
        {organism.type === 'boid' && (
          <button
            onClick={handleToggleFirstPersonCamera}
            className={`flex-1 min-w-[104px] flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
              isFirstPersonCamera
                ? 'bg-violet-950 text-violet-300 border-violet-600 shadow-[0_0_12px_rgba(139,92,246,0.25)]'
                : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200 hover:bg-slate-800'
            }`}
            title={isFirstPersonCamera ? 'Exit organism first-person view' : 'Enter first-person view from this fish'}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{isFirstPersonCamera ? 'Immersed' : 'First Person'}</span>
          </button>
        )}
        {isFirstPersonCamera && (
          <button
            onClick={handleRecenterFirstPersonCamera}
            className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium bg-slate-800/80 text-slate-300 border border-slate-700 hover:bg-slate-700 transition-all cursor-pointer"
            title="Return gaze to the fish's forward direction"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Recenter</span>
          </button>
        )}
        <button
          onClick={() => {
            if (isFirstPersonCamera) {
              sceneManager?.setFirstPersonCamera(false);
              setIsFirstPersonCamera(false);
            }
            onToggleTrackingCamera();
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
            isTrackingCamera
              ? 'bg-cyan-950 text-cyan-300 border-cyan-600 shadow-[0_0_12px_rgba(6,182,212,0.3)]'
              : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200 hover:bg-slate-800'
          }`}
          title={isTrackingCamera ? 'Disable follow-camera' : 'Lock camera to follow this organism'}
        >
          <Video className="w-3.5 h-3.5" />
          <span>{isTrackingCamera ? 'Following' : 'Follow Cam'}</span>
        </button>

        <button
          onClick={handleFeedNearby}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium bg-amber-950/70 hover:bg-amber-900/90 text-amber-300 border border-amber-700/60 shadow-sm transition-all cursor-pointer"
          title="Drop nutrition pellet near this creature"
        >
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          <span>Target Feed</span>
        </button>

        <button
          onClick={handleStartle}
          className="flex items-center justify-center p-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
          title="Tap glass to elicit startle reflex"
        >
          <Eye className="w-3.5 h-3.5 text-cyan-400" />
        </button>
      </div>
    </div>
  );
};
