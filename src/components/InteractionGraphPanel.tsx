/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import type { DecisionTraceSnapshot } from '../agents/behaviour/BehaviourSystem';
import type { CausalGateCheck } from '../history/EcologicalEventLedger';
import type {
  AgentInteractionGraphSnapshot,
  PerceptionLinkEvaluation,
} from '../inspection/InteractionGraph';

interface InteractionGraphPanelProps {
  graph: AgentInteractionGraphSnapshot;
  decisionTrace?: DecisionTraceSnapshot;
  onSelectAgent?: (agentId: string) => void;
}

interface PositionedNode {
  id: string;
  x: number;
  y: number;
  kind: 'focal_agent' | 'agent' | 'resource' | 'ontology_taxon';
  label: string;
  sublabel: string;
  perceivable?: boolean;
  channel?: string;
}

const CHANNEL_COLOR: Record<string, string> = {
  vision: '#38bdf8',
  lateral_line: '#2dd4bf',
  blocked_w: '#c084fc',
  blocked_fov: '#f59e0b',
  blocked_range: '#64748b',
  ontology: '#818cf8',
  behaviour_target: '#34d399',
};

function GateStatusBadge({ passed }: { passed: boolean }) {
  return (
    <span
      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${
        passed
          ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/80'
          : 'bg-rose-950/60 text-rose-300 border-rose-800/80'
      }`}
    >
      {passed ? 'PASS' : 'BLOCK'}
    </span>
  );
}

export const InteractionGraphPanel: React.FC<InteractionGraphPanelProps> = ({
  graph,
  decisionTrace,
  onSelectAgent,
}) => {
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(
    graph.perceptionLinks[0]?.targetId ?? null
  );
  const [gateFilter, setGateFilter] = useState<'decision' | 'reproduction'>('decision');

  const positionedNodes = useMemo<PositionedNode[]>(() => {
    const cx = 280;
    const cy = 140;
    const result: PositionedNode[] = [
      {
        id: graph.focalAgentId,
        x: cx,
        y: cy,
        kind: 'focal_agent',
        label: graph.focalAgentId,
        sublabel: graph.focalSpecies,
      },
    ];

    const runtimeTargets = graph.perceptionLinks;
    const countRuntime = runtimeTargets.length;
    runtimeTargets.forEach((link, idx) => {
      const angle = (idx / Math.max(1, countRuntime)) * Math.PI * 2 - Math.PI / 2;
      const maxShownDist = Math.max(8, link.effectiveVisualRadius * 1.4);
      const normDist = Math.min(1.0, Math.max(0.22, link.distance3D / maxShownDist));
      const r = 42 + normDist * 66;
      result.push({
        id: link.targetId,
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
        kind: link.targetKind === 'resource' ? 'resource' : 'agent',
        label: link.targetLabel,
        sublabel: `${link.speciesOrType} · ${link.distance3D.toFixed(1)}m`,
        perceivable: link.perceivable,
        channel: link.channel,
      });
    });

    const ontologyNodes = graph.nodes.filter((n) => n.kind === 'ontology_taxon');
    ontologyNodes.forEach((node, idx) => {
      const angle =
        (idx / Math.max(1, ontologyNodes.length)) * Math.PI * 2 - Math.PI / 4;
      result.push({
        id: node.id,
        x: cx + Math.cos(angle) * 124,
        y: cy + Math.sin(angle) * 124,
        kind: 'ontology_taxon',
        label: node.label,
        sublabel: node.sublabel,
      });
    });

    return result;
  }, [graph]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const n of positionedNodes) {
      map.set(n.id, n);
    }
    return map;
  }, [positionedNodes]);

  const selectedPerception: PerceptionLinkEvaluation | undefined =
    graph.perceptionLinks.find((l) => l.targetId === selectedTargetId) ??
    graph.perceptionLinks[0];

  const selectedSocialEdge = selectedPerception
    ? graph.edges.find(
        (e) => e.category === 'social' && e.targetId === selectedPerception.targetId
      )
    : undefined;

  const activeGates: CausalGateCheck[] =
    gateFilter === 'reproduction' ? graph.reproductionGates : graph.decisionGates;

  return (
    <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Local Perception Graph, Decision &amp; Ecological Relations
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Evaluates real sensory gates (3D reach, 4D Δw cutoff, vision FOV, lateral line), active behavioural target, and AquariumOntology trophic relations.
          </p>
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-400">
          <span className="text-cyan-300">
            Perceived {graph.summaryCounts.perceivedAgents + graph.summaryCounts.perceivedResources}
          </span>
          <span className="mx-1.5 text-slate-600">·</span>
          <span className="text-amber-300">
            Blocked {graph.summaryCounts.blockedAgents + graph.summaryCounts.blockedResources}
          </span>
          <span className="mx-1.5 text-slate-600">·</span>
          <span className="text-indigo-300">
            Ontology {graph.summaryCounts.ontologyRelations}
          </span>
        </div>
      </div>

      {/* Graph SVG + Selected Edge Gate Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-lg bg-slate-900 border border-slate-800 p-2">
          <svg
            viewBox="0 0 560 280"
            className="w-full h-64 select-none"
            role="img"
            aria-label={`Perception and ecological relation graph for ${graph.focalAgentId}`}
          >
            {/* Reference rings */}
            <circle
              cx={280}
              cy={140}
              r={58}
              fill="none"
              stroke="#1e293b"
              strokeDasharray="3 3"
            />
            <circle
              cx={280}
              cy={140}
              r={108}
              fill="none"
              stroke="#1e293b"
              strokeDasharray="3 3"
            />

            {/* Ontology declared edges */}
            {graph.edges
              .filter((e) => e.category === 'ontology')
              .map((edge) => {
                const a = nodeMap.get(edge.sourceId);
                const b = nodeMap.get(edge.targetId);
                if (!a || !b) return null;
                return (
                  <line
                    key={edge.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={CHANNEL_COLOR.ontology}
                    strokeWidth={1}
                    strokeDasharray="2 4"
                    opacity={0.55}
                  />
                );
              })}

            {/* Runtime perception edges */}
            {graph.perceptionLinks.map((link) => {
              const b = nodeMap.get(link.targetId);
              if (!b) return null;
              const isSelected = selectedPerception?.targetId === link.targetId;
              const stroke = CHANNEL_COLOR[link.channel] ?? '#64748b';
              return (
                <line
                  key={`svg-edge-${link.targetId}`}
                  x1={280}
                  y1={140}
                  x2={b.x}
                  y2={b.y}
                  stroke={stroke}
                  strokeWidth={isSelected ? 2.6 : link.perceivable ? 1.8 : 1.2}
                  strokeDasharray={link.perceivable ? undefined : '4 3'}
                  opacity={isSelected ? 1.0 : link.perceivable ? 0.85 : 0.6}
                  className="cursor-pointer"
                  onClick={() => setSelectedTargetId(link.targetId)}
                />
              );
            })}

            {/* Active behaviour target highlight */}
            {graph.edges
              .filter((e) => e.category === 'behaviour_target')
              .map((edge) => {
                const b = nodeMap.get(edge.targetId);
                if (!b) return null;
                return (
                  <line
                    key={edge.id}
                    x1={280}
                    y1={140}
                    x2={b.x}
                    y2={b.y}
                    stroke={CHANNEL_COLOR.behaviour_target}
                    strokeWidth={3}
                    opacity={0.45}
                  />
                );
              })}

            {/* Nodes */}
            {positionedNodes.map((node) => {
              const isFocal = node.kind === 'focal_agent';
              const isOntology = node.kind === 'ontology_taxon';
              const isSelected = selectedPerception?.targetId === node.id;
              const fill = isFocal
                ? '#0f766e'
                : isOntology
                ? '#312e81'
                : node.kind === 'resource'
                ? '#78350f'
                : node.perceivable
                ? '#0c4a6e'
                : '#1e293b';
              const stroke = isFocal
                ? '#2dd4bf'
                : isSelected
                ? '#f8fafc'
                : isOntology
                ? '#818cf8'
                : node.channel
                ? CHANNEL_COLOR[node.channel]
                : '#475569';

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x.toFixed(1)}, ${node.y.toFixed(1)})`}
                  className={isFocal ? '' : 'cursor-pointer'}
                  onClick={() => {
                    if (!isFocal && !isOntology) {
                      setSelectedTargetId(node.id);
                    }
                  }}
                >
                  <circle
                    r={isFocal ? 18 : isOntology ? 9 : 12}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected || isFocal ? 2.2 : 1.4}
                  />
                  <text
                    y={isFocal ? 30 : 21}
                    textAnchor="middle"
                    fill={isOntology ? '#a5b4fc' : '#cbd5e1'}
                    fontSize={isFocal ? 10 : 9}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {node.label.length > 16 ? `${node.label.slice(0, 15)}…` : node.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Compact Legend */}
          <div className="flex flex-wrap items-center gap-3 px-2 pt-1.5 border-t border-slate-800 text-[10px] font-mono text-slate-400">
            <span className="text-sky-300">Vision</span>
            <span className="text-teal-300">Lateral Line</span>
            <span className="text-amber-300">Blocked (FOV/Range)</span>
            <span className="text-purple-300">Blocked (Δw)</span>
            <span className="text-indigo-300">Ontology Declared (dotted)</span>
          </div>
        </div>

        {/* Selected Link Gate Evaluation */}
        <div className="lg:col-span-5 rounded-lg bg-slate-900 border border-slate-800 p-3 flex flex-col justify-between gap-2 text-xs font-mono">
          {selectedPerception ? (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
                <div>
                  <div className="text-slate-100 font-semibold">
                    {selectedPerception.targetLabel}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {selectedPerception.targetKind} · {selectedPerception.speciesOrType}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <GateStatusBadge passed={selectedPerception.perceivable} />
                  {selectedPerception.targetKind === 'agent' && onSelectAgent && (
                    <button
                      type="button"
                      onClick={() => onSelectAgent(selectedPerception.targetId)}
                      className="px-2 py-0.5 rounded text-[10px] bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 cursor-pointer"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-slate-300">
                Channel:{' '}
                <span className="text-cyan-300 font-semibold">
                  {selectedPerception.channel.replace(/_/g, ' ')}
                </span>
                {selectedPerception.perceivable && (
                  <span className="text-slate-400 ml-2 tabular-nums">
                    salience {selectedPerception.salience.toFixed(2)}
                  </span>
                )}
              </div>

              {selectedPerception.blockingReason && (
                <div className="p-2 rounded bg-amber-950/40 border border-amber-800/60 text-[11px] text-amber-200">
                  {selectedPerception.blockingReason}
                </div>
              )}

              <div className="space-y-1.5">
                {selectedPerception.gates.map((g) => (
                  <div
                    key={g.gate}
                    className="p-2 rounded bg-slate-950/70 border border-slate-800/90 text-[11px] tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">{g.label}</span>
                      <GateStatusBadge passed={g.passed} />
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Observed {g.observed} · Threshold {g.threshold}
                    </div>
                  </div>
                ))}
              </div>

              {selectedSocialEdge && (
                <div className="p-2 rounded bg-slate-950/70 border border-slate-800 text-[10px] text-slate-300 tabular-nums">
                  Social State: {selectedSocialEdge.label}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-8 text-center">
              No local peers or resources available to evaluate.
            </div>
          )}
        </div>
      </div>

      {/* Decision Candidates & Agent Gate Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs font-mono">
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Behaviour Candidates (BehaviourSystem)
            </span>
            {decisionTrace?.hysteresisHeld && (
              <span className="text-[10px] text-amber-300 tabular-nums">
                Hysteresis held ({decisionTrace.hysteresisWindowRemaining.toFixed(1)}s left)
              </span>
            )}
          </div>
          {decisionTrace && decisionTrace.candidates.length > 0 ? (
            <div className="space-y-1.5">
              {decisionTrace.candidates.map((cand, i) => {
                const isWinner = cand.type === decisionTrace.selectedBehaviour && i === 0;
                return (
                  <div
                    key={`${cand.type}-${i}`}
                    className={`p-2 rounded border text-[11px] ${
                      cand.type === decisionTrace.selectedBehaviour
                        ? 'bg-teal-950/40 border-teal-700/70 text-teal-100'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-semibold uppercase">
                        {cand.type}
                        {isWinner ? ' (Selected)' : ''}
                      </span>
                      <span className="text-cyan-300">
                        score {cand.score.toFixed(2)} · urg {cand.urgency.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{cand.reason}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400 py-3">
              Advance simulation past a 10Hz perception tick to capture scored decision candidates.
            </div>
          )}
        </div>

        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Implemented Condition Gates
            </span>
            <div className="flex items-center gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => setGateFilter('decision')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  gateFilter === 'decision'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                Drives &amp; Cooldowns
              </button>
              <button
                type="button"
                onClick={() => setGateFilter('reproduction')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  gateFilter === 'reproduction'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                Reproduction
              </button>
            </div>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {activeGates.map((g) => (
              <div
                key={g.gate}
                className="p-2 rounded bg-slate-950/60 border border-slate-800 text-[11px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-200">{g.label}</span>
                  <GateStatusBadge passed={g.passed} />
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Observed {g.observed} · Threshold {g.threshold}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Declared AquariumOntology Relations */}
      {graph.edges.some((e) => e.category === 'ontology') && (
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
            Declared AquariumOntology Ecological Relations (Taxonomy Graph)
          </div>
          <div className="flex flex-wrap gap-2">
            {graph.edges
              .filter((e) => e.category === 'ontology')
              .map((edge) => (
                <span
                  key={edge.id}
                  className="px-2 py-1 rounded bg-indigo-950/40 border border-indigo-800/70 text-[10px] text-indigo-200"
                >
                  {edge.label}
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
