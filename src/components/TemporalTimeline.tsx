/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, FastForward, Ghost, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { BoidSimulation4D } from '../simulation/boids4D';
import { aquariumAudio } from '../audio/aquariumAudio';
import { BIOME_DEFINITIONS, sampleBiomeAt } from '../biome/BiomeField4D';
import { SliceProjectionMode, SliceSelectionRule } from '../space/Projection4D';

interface TemporalTimelineProps {
  boidSim: BoidSimulation4D;
  currentTimeW: number;
  timeDirection: number;
  timeSpeed: number;
  showEchoes: boolean;
  onScrubTime: (val: number) => void;
  onTogglePlay: (dir: number) => void;
  onSetSpeed: (speed: number) => void;
  onToggleEchoes: () => void;
  projectionMode?: SliceProjectionMode;
  sliceRule?: SliceSelectionRule;
  sliceThicknessW?: number;
  adjacentStepW?: number;
  comparisonOffsetW?: number;
  lambdaW?: number;
  onSetProjectionMode?: (mode: SliceProjectionMode) => void;
  onSetSliceRule?: (rule: SliceSelectionRule) => void;
  onSetSliceThicknessW?: (w: number) => void;
  onSetAdjacentStepW?: (stepW: number) => void;
  onSetComparisonOffsetW?: (offsetW: number) => void;
  onSetLambdaW?: (lambdaW: number) => void;
  onInspectMismatchPair?: (idA: string, idB: string) => void;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded?: boolean) => void;
}

export const TemporalTimeline: React.FC<TemporalTimelineProps> = ({
  boidSim,
  currentTimeW,
  timeDirection,
  timeSpeed,
  showEchoes,
  onScrubTime,
  onTogglePlay,
  onSetSpeed,
  onToggleEchoes,
  projectionMode: propMode,
  sliceRule: propRule,
  sliceThicknessW: propThickness,
  adjacentStepW: propAdjStep,
  comparisonOffsetW: propCompOffset,
  lambdaW: propLambdaW,
  onSetProjectionMode,
  onSetSliceRule,
  onSetSliceThicknessW,
  onSetAdjacentStepW,
  onSetComparisonOffsetW,
  onSetLambdaW,
  onInspectMismatchPair,
  isExpanded: controlledExpanded,
  onToggleExpanded,
}) => {
  const [internalExpanded, setInternalExpanded] = useState<boolean>(false);
  const [showProjectionInspector, setShowProjectionInspector] = useState<boolean>(false);
  const [, setLocalTick] = useState<number>(0);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

  const setExpanded = (next: boolean) => {
    if (onToggleExpanded) {
      onToggleExpanded(next);
    }
    setInternalExpanded(next);
  };

  const activeMode = propMode ?? boidSim.projectionConfig.mode;
  const activeRule = propRule ?? boidSim.projectionConfig.selectionRule;
  const activeThickness = propThickness ?? boidSim.temporalWindow;
  const activeAdjStep = propAdjStep ?? boidSim.projectionConfig.adjacentStepW;
  const activeCompOffset = propCompOffset ?? boidSim.projectionConfig.comparisonOffsetW;
  const activeLambdaW = propLambdaW ?? boidSim.temporalWeight;

  const bumpLocal = () => setLocalTick((n) => n + 1);
  const handleModeSelect = (m: SliceProjectionMode) => {
    if (onSetProjectionMode) onSetProjectionMode(m);
    else boidSim.setProjectionMode(m);
    bumpLocal();
  };
  const handleRuleSelect = (r: SliceSelectionRule) => {
    if (onSetSliceRule) onSetSliceRule(r);
    else boidSim.setSliceSelectionRule(r);
    bumpLocal();
  };
  const handleThicknessChange = (w: number) => {
    if (onSetSliceThicknessW) onSetSliceThicknessW(w);
    else boidSim.setTemporalWindow(w);
    bumpLocal();
  };
  const handleAdjStepChange = (step: number) => {
    if (onSetAdjacentStepW) onSetAdjacentStepW(step);
    else boidSim.setAdjacentStepW(step);
    bumpLocal();
  };
  const handleCompOffsetChange = (offset: number) => {
    if (onSetComparisonOffsetW) onSetComparisonOffsetW(offset);
    else boidSim.setComparisonOffsetW(offset);
    bumpLocal();
  };
  const handleLambdaChange = (val: number) => {
    if (onSetLambdaW) onSetLambdaW(val);
    else boidSim.setTemporalWeight(val);
    bumpLocal();
  };

  const speeds = [0.2, 0.45, 0.9, 1.8];
  const lastChimeRef = useRef<number>(0);

  const handleScrub = (val: number) => {
    onScrubTime(val);
    const now = performance.now();
    if (now - lastChimeRef.current > 160) {
      lastChimeRef.current = now;
      aquariumAudio.playTemporalChime();
    }
  };

  const handlePlayClick = (dir: number) => {
    onTogglePlay(dir);
    if (dir !== 0) {
      aquariumAudio.playTemporalChime(dir > 0 ? 1.0 : 0.8);
    }
  };

  const biome = sampleBiomeAt(currentTimeW);
  const biomeLabel = biome.secondary
    ? `${biome.primary.shortName} → ${biome.secondary.shortName}`
    : biome.primary.shortName;

  // Collapsed compact capsule view
  if (!isExpanded) {
    return (
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 group bg-slate-900/95 rounded-full px-3.5 py-1.5 border border-slate-700/70 shadow-xl flex items-center gap-3 hover:border-cyan-500/50 hover:bg-slate-900 transition-all select-none">
        {/* Clickable pill trigger */}
        <button
          onClick={() => setExpanded(true)}
          title="Expand 4D Time Toolbar (T)"
          className="flex items-center gap-2 cursor-pointer text-left focus:outline-none"
        >
          <div className="w-5 h-5 rounded-full bg-cyan-950/80 border border-cyan-800/80 flex items-center justify-center text-cyan-400 group-hover:scale-105 transition-transform">
            <Clock className="w-3 h-3 text-cyan-400" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono font-medium text-slate-300 group-hover:text-white transition-colors">
              4D Time:
            </span>
            <span className="text-[12px] font-mono font-semibold text-cyan-300">
              {currentTimeW.toFixed(1)}&tau;
            </span>
          </div>
          {/* Biome indicator */}
          <div
            title={biome.primary.subtitle}
            className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-800/80 border border-slate-700/70"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: biome.primary.accentHex,
                boxShadow: `0 0 6px ${biome.primary.accentHex}`,
              }}
            />
            <span className="text-[10px] font-mono text-slate-200 whitespace-nowrap">
              {biomeLabel}
            </span>
          </div>
          {/* Mini status indicator */}
          <span
            className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full uppercase tracking-wider font-semibold border ${
              timeDirection === 0
                ? 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                : timeDirection < 0
                ? 'bg-purple-950/60 text-purple-300 border-purple-800/60'
                : 'bg-cyan-950/60 text-cyan-300 border-cyan-800/60'
            }`}
          >
            {timeDirection === 0 ? 'Paused' : timeDirection < 0 ? 'Reverse' : 'Forward'}
          </span>
        </button>

        {/* Quick Play/Pause & Expand triggers */}
        <div className="flex items-center gap-1.5 border-l border-slate-700/60 pl-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePlayClick(timeDirection === 0 ? 1 : 0);
            }}
            title={timeDirection === 0 ? 'Resume 4D Time Flow' : 'Pause 4D Time Flow'}
            className="p-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
          >
            {timeDirection === 0 ? (
              <Play className="w-3 h-3 fill-current" />
            ) : (
              <Pause className="w-3 h-3" />
            )}
          </button>

          <button
            onClick={() => setExpanded(true)}
            title="Expand 4D Time Toolbar (T)"
            className="p-1 rounded-full bg-slate-800/80 hover:bg-cyan-950 text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer flex items-center gap-1 pl-1.5 pr-2"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="text-[10px] font-mono font-medium">Controls</span>
          </button>
        </div>
      </div>
    );
  }

  // Expanded full toolbar view
  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-2xl bg-slate-900/95 rounded-2xl p-3 border border-slate-700/70 shadow-2xl flex flex-col gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
      {/* Top row: Label, Time scrub slider, Value, Collapse button */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-[11px] font-mono text-cyan-400 font-semibold tracking-wider uppercase whitespace-nowrap">
            4D Time Slice
          </span>
        </div>

        {/* Temporal Scrubber */}
        <div className="relative flex-1 flex items-center">
          <input
            type="range"
            min={boidSim.bounds.minW}
            max={boidSim.bounds.maxW}
            step={0.1}
            value={currentTimeW}
            onChange={(e) => handleScrub(parseFloat(e.target.value))}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-none"
          />
          {/* Subtle indicator ticks */}
          <div
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-cyan-400 rounded-full shadow-[0_0_8px_#22d3ee] pointer-events-none"
            style={{
              left: `${((currentTimeW - boidSim.bounds.minW) / (boidSim.bounds.maxW - boidSim.bounds.minW)) * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          />
        </div>

        <span className="text-xs font-mono text-cyan-300 w-12 text-right font-medium">
          {currentTimeW.toFixed(1)}&tau;
        </span>

        {/* Collapse button */}
        <button
          onClick={() => setExpanded(false)}
          title="Collapse 4D Time Toolbar (T)"
          className="p-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-all cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Biome Zone Bar along W */}
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: biome.primary.accentHex,
              boxShadow: `0 0 8px ${biome.primary.accentHex}`,
            }}
          />
          <span className="text-slate-200 font-semibold truncate">
            {biome.primary.name}
          </span>
          {biome.secondary && (
            <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
              &rarr; {biome.secondary.shortName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {BIOME_DEFINITIONS.map((b) => {
            const isActive = biome.primary.id === b.id;
            return (
              <button
                key={b.id}
                onClick={() => handleScrub(b.wCenter)}
                title={`${b.name} (w=${b.wCenter}) — ${b.subtitle}`}
                className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer flex items-center gap-1 ${
                  isActive
                    ? 'bg-slate-800 text-white border-slate-600'
                    : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: b.accentHex }}
                />
                <span>{b.shortName}</span>
                <span className="text-slate-500">{b.wCenter}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom row: Playback transport & temporal modes */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
        {/* Playback Controls */}
        <div className="flex items-center gap-1">
          {/* Reverse */}
          <button
            onClick={() => handlePlayClick(-1)}
            title="Reverse 4D Temporal Flow"
            className={`p-1.5 rounded-lg border transition-all ${
              timeDirection === -1
                ? 'bg-cyan-950 text-cyan-300 border-cyan-700 shadow-sm'
                : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Pause */}
          <button
            onClick={() => handlePlayClick(0)}
            title="Freeze 4D Time"
            className={`p-1.5 rounded-lg border transition-all ${
              timeDirection === 0
                ? 'bg-amber-950 text-amber-300 border-amber-700 shadow-sm'
                : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            <Pause className="w-3.5 h-3.5" />
          </button>

          {/* Forward */}
          <button
            onClick={() => handlePlayClick(1)}
            title="Forward 4D Temporal Flow"
            className={`p-1.5 rounded-lg border transition-all ${
              timeDirection === 1
                ? 'bg-cyan-950 text-cyan-300 border-cyan-700 shadow-sm'
                : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
          </button>
        </div>

        {/* Speed presets */}
        <div className="flex items-center gap-1">
          <FastForward className="w-3 h-3 text-slate-500 mr-0.5" />
          {speeds.map((s, idx) => {
            const labels = ['0.5x', '1x', '2x', '4x'];
            const active = Math.abs(timeSpeed - s) < 0.01;
            return (
              <button
                key={s}
                onClick={() => onSetSpeed(s)}
                className={`px-2 py-0.5 text-[10px] font-mono rounded transition-colors ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-600/60 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 bg-slate-800/40'
                }`}
              >
                {labels[idx]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Slice & Projection Inspector Toggle (M2.1) */}
          <button
            type="button"
            onClick={() => setShowProjectionInspector((v) => !v)}
            title="Inspect 4D slice projection modes, selection rules, and overlap vs interaction diagnostics"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
              showProjectionInspector || activeMode !== 'current_slice'
                ? 'bg-cyan-950/85 text-cyan-300 border-cyan-700'
                : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Projection</span>
          </button>

          {/* 4D Echoes / Hyperplane toggle */}
          <button
            type="button"
            onClick={onToggleEchoes}
            title="Toggle 4D Past/Future Echoes (faint ghost trails of boids in other time slices)"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
              showEchoes
                ? 'bg-indigo-950/80 text-indigo-300 border-indigo-700 shadow-[0_0_10px_rgba(99,102,241,0.2)]'
                : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            <Ghost className="w-3.5 h-3.5" />
            <span>4D Echoes</span>
          </button>
        </div>
      </div>

      {/* Expandable 4D Projection & Slice Inspection Drawer (M2.1) */}
      {showProjectionInspector && (() => {
        const summary = boidSim.getProjectionSummary();
        const mismatches = boidSim.scanProjectionMismatches(3);
        const modeButtons: { id: SliceProjectionMode; label: string; hint: string }[] = [
          { id: 'current_slice', label: 'Current 3D', hint: 'Single slice centered at current w' },
          { id: 'adjacent_slices', label: 'Adjacent ±w', hint: 'Primary slice flanked by past (-Δw) and future (+Δw)' },
          { id: 'multi_slice_comparison', label: 'Multi-Slice', hint: 'Overlay primary slice with offset comparison slice' },
          { id: 'diagnostic_w', label: 'Diagnostic w', hint: 'Diverging past/zero/future colormap across entire S¹' },
        ];
        const ruleButtons: { id: SliceSelectionRule; label: string }[] = [
          { id: 'quadratic', label: 'Quadratic' },
          { id: 'gaussian', label: 'Gaussian' },
          { id: 'hard_band', label: 'Hard Band' },
        ];
        return (
          <div className="mt-1 pt-2.5 border-t border-slate-700/70 space-y-2.5 text-[10px] font-mono">
            {/* Projection Mode Switcher */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-slate-400">
                <span className="uppercase tracking-wider font-semibold text-slate-300">
                  4D Projection Mode
                </span>
                <span className="tabular-nums text-cyan-300">
                  Pri {summary.primaryCount} · Sec {summary.secondaryCount} · Echo {summary.echoCount}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {modeButtons.map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => handleModeSelect(btn.id)}
                    title={btn.hint}
                    className={`py-1 px-1.5 rounded border text-center transition-colors cursor-pointer ${
                      activeMode === btn.id
                        ? 'bg-cyan-950/90 text-cyan-200 border-cyan-500 font-semibold'
                        : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Slice Rule + Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Slice Thickness (W)</span>
                  <span className="text-cyan-300 tabular-nums">{activeThickness.toFixed(1)}w</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={50}
                  step={0.5}
                  value={activeThickness}
                  onChange={(e) => handleThicknessChange(parseFloat(e.target.value))}
                  className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
                />
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  {ruleButtons.map((rb) => (
                    <button
                      key={rb.id}
                      type="button"
                      onClick={() => handleRuleSelect(rb.id)}
                      className={`py-0.5 rounded border text-[9px] transition-colors cursor-pointer ${
                        activeRule === rb.id
                          ? 'bg-slate-800 text-cyan-300 border-cyan-600/80'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {rb.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Metric w-Scale (&lambda;w)</span>
                  <span className="text-amber-300 tabular-nums">{activeLambdaW.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={activeLambdaW}
                  onChange={(e) => handleLambdaChange(parseFloat(e.target.value))}
                  className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-amber-400"
                />
                <div className="text-[9px] text-slate-300 tabular-nums flex items-center justify-between">
                  <span>Flock |&Delta;w|_max:</span>
                  <span>
                    Meso {summary.maxFlockDeltaWMeso.toFixed(1)}w · Macro {summary.maxFlockDeltaWMacro.toFixed(1)}w
                  </span>
                </div>
              </div>
            </div>

            {/* Secondary Slice Offset Control for Adjacent / Multi-Slice Modes */}
            {(activeMode === 'adjacent_slices' || activeMode === 'multi_slice_comparison') && (
              <div className="bg-slate-950/60 p-2 rounded-lg border border-slate-800 space-y-1">
                {activeMode === 'adjacent_slices' ? (
                  <>
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Adjacent Band Offset (&plusmn;&Delta;w)</span>
                      <span className="text-slate-200 tabular-nums">
                        {summary.adjacentPastW.toFixed(1)}w &larr; {summary.primaryW.toFixed(1)}w &rarr; {summary.adjacentFutureW.toFixed(1)}w
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={45}
                      step={1}
                      value={activeAdjStep}
                      onChange={(e) => handleAdjStepChange(parseFloat(e.target.value))}
                      className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-purple-400"
                    />
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Comparison Slice Offset (&Delta;w)</span>
                      <span className="text-emerald-300 tabular-nums">
                        {activeCompOffset >= 0 ? '+' : ''}
                        {activeCompOffset.toFixed(1)}w &rarr; {summary.comparisonW.toFixed(1)}w
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      step={1}
                      value={activeCompOffset}
                      onChange={(e) => handleCompOffsetChange(parseFloat(e.target.value))}
                      className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-emerald-400"
                    />
                  </>
                )}
              </div>
            )}

            {/* Diverging Diagnostic-W Legend */}
            {activeMode === 'diagnostic_w' && (
              <div className="bg-slate-950/60 px-2 py-1.5 rounded-lg border border-slate-800 flex items-center justify-between text-[9px]">
                <span className="text-rose-400">Past (&minus;50w)</span>
                <span className="text-cyan-300">Current Slice (0w)</span>
                <span className="text-amber-300">Future (+50w)</span>
              </div>
            )}

            {/* Visual Overlap vs True 4D Proximity Mismatch Inspector */}
            <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-slate-300">
                <span className="uppercase tracking-wider font-semibold">
                  Projection vs. 4D Proximity
                </span>
                <span className="tabular-nums text-[9px] text-slate-400">
                  Overlap/No-4D: <strong className="text-amber-300">{mismatches.visualOverlapNonInteracting.length}</strong> · Faded/Seam-4D: <strong className="text-purple-300">{mismatches.separatedButInteracting.length}</strong> · 4D Coupled: <strong className="text-emerald-300">{mismatches.interacting4DCount}</strong>
                </span>
              </div>

              {mismatches.visualOverlapNonInteracting.length === 0 && mismatches.separatedButInteracting.length === 0 ? (
                <p className="text-[9px] text-slate-400">
                  No active visual-vs-4D mismatches in current slice. Widen W, switch to Multi-Slice / Diagnostic w, or scrub near 0/100w seam to inspect boundary pairs.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {mismatches.visualOverlapNonInteracting.slice(0, 2).map((p) => (
                    <button
                      key={`vo-${p.idA}-${p.idB}`}
                      type="button"
                      onClick={() => onInspectMismatchPair?.(p.idA, p.idB)}
                      className="text-left p-1.5 rounded border border-amber-800/60 bg-amber-950/30 hover:border-amber-500 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-amber-300 font-semibold">
                        <span className="truncate">{p.nameA} × {p.nameB}</span>
                        <span>No 4D</span>
                      </div>
                      <div className="text-[9px] text-slate-300 tabular-nums">
                        d3={p.spatialDistance3D.toFixed(2)}m &le; R, Δw={p.toroidalDeltaW.toFixed(1)}w &rarr; d4={p.distance4D.toFixed(2)}m
                      </div>
                    </button>
                  ))}
                  {mismatches.separatedButInteracting.slice(0, 2).map((p) => (
                    <button
                      key={`si-${p.idA}-${p.idB}`}
                      type="button"
                      onClick={() => onInspectMismatchPair?.(p.idA, p.idB)}
                      className="text-left p-1.5 rounded border border-purple-800/60 bg-purple-950/30 hover:border-purple-500 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-purple-300 font-semibold">
                        <span className="truncate">{p.nameA} × {p.nameB}</span>
                        <span>4D Active</span>
                      </div>
                      <div className="text-[9px] text-slate-300 tabular-nums">
                        &alpha;=({p.alphaA.toFixed(2)},{p.alphaB.toFixed(2)}) · Δw={p.toroidalDeltaW.toFixed(1)}w · d4={p.distance4D.toFixed(2)}m
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
