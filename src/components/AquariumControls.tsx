/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Cookie,
  Eraser,
  Lamp,
  Moon,
  MousePointer,
  Sparkles,
  Sun,
  Sunset,
  Waves,
  ChevronRight,
  ChevronLeft,
  Zap,
  Layers,
  Flame,
  Fish,
  Play,
  Pause,
  Clock,
  RotateCcw,
  CircleDot,
  Camera,
  Eye,
  Compass,
  CloudRain,
  Snowflake,
  Wind,
} from 'lucide-react';
import { InteractionTool, LightingPreset, ProcessRegimePreset, UnderwaterWeatherType } from '../types';
import { ProceduralFloraSimulation } from '../simulation/flora';
import { AquariumSceneManager, CameraPreset, CAMERA_PRESETS } from '../rendering/aquariumScene';
import { BoidSimulation4D } from '../simulation/boids4D';
import { SPECIES_CONFIGS } from '../simulation/species';
import { sampleBiomeAt } from '../biome/BiomeField4D';
import { wrapW } from '../space/Metric4D';
import {
  UNDERWATER_WEATHER_ORDER,
  UNDERWATER_WEATHER_PROFILES,
} from '../ecology/environment/UnderwaterWeatherSystem';

interface AquariumControlsProps {
  currentTool: InteractionTool;
  onSelectTool: (tool: InteractionTool) => void;
  lightingPreset: LightingPreset;
  onSelectLighting: (preset: LightingPreset) => void;
  deskLampOn: boolean;
  onToggleDeskLamp: () => void;
  boidSim: BoidSimulation4D;
  floraSim: ProceduralFloraSimulation;
  sceneManager: AquariumSceneManager | null;
  onStateChanged?: () => void;
  isOpen?: boolean;
  onToggleOpen?: (open: boolean) => void;
}

export const AquariumControls: React.FC<AquariumControlsProps> = ({
  currentTool,
  onSelectTool,
  lightingPreset,
  onSelectLighting,
  deskLampOn,
  onToggleDeskLamp,
  boidSim,
  floraSim,
  sceneManager,
  onStateChanged,
  isOpen: controlledOpen,
  onToggleOpen,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setIsOpen = (next: boolean) => {
    onToggleOpen?.(next);
    setInternalOpen(next);
  };
  const [, setRerenderTrigger] = useState(0);

  const forceUpdate = () => {
    setRerenderTrigger((n) => n + 1);
    onStateChanged?.();
  };

  const handleApplyPreset = (preset: ProcessRegimePreset) => {
    boidSim.applyRegimePreset(preset);
    forceUpdate();
  };

  const handleMacroChange = (val: number) => {
    boidSim.setMacroCount(val);
    forceUpdate();
  };

  const handleMesoChange = (val: number) => {
    boidSim.setMesoCount(val);
    forceUpdate();
  };

  const handleFireflyChange = (val: number) => {
    boidSim.setFireflyCount(val);
    forceUpdate();
  };

  const handleToggleKuramoto = () => {
    boidSim.setKuramotoEnabled(!boidSim.kuramotoEnabled);
    forceUpdate();
  };

  const handleCouplingChange = (val: number) => {
    boidSim.setKuramotoCoupling(val);
    forceUpdate();
  };

  // Day-Night Circadian Cycle Handlers
  const handleToggleDayNight = () => {
    if (sceneManager) {
      sceneManager.setDayNightCycleEnabled(!sceneManager.dayNightCycle.enabled);
      forceUpdate();
    }
  };

  const handleDayNightPeriodChange = (val: number) => {
    if (sceneManager) {
      sceneManager.setDayNightCyclePeriod(val);
      forceUpdate();
    }
  };

  const handleDayNightPhaseChange = (val: number) => {
    if (sceneManager) {
      sceneManager.setDayNightPhase(val);
      forceUpdate();
    }
  };

  // Separate Firefly Swarm Quantity Cycle Handlers
  const handleToggleFireflyCycle = () => {
    boidSim.setFireflyCycleEnabled(!boidSim.fireflyCycle.enabled);
    forceUpdate();
  };

  const handleFireflyPeriodChange = (val: number) => {
    boidSim.setFireflyCyclePeriod(val);
    forceUpdate();
  };

  const handleFireflyMinChange = (val: number) => {
    boidSim.setFireflyCycleMinMax(val, boidSim.fireflyCycle.maxCount);
    forceUpdate();
  };

  const handleFireflyMaxChange = (val: number) => {
    boidSim.setFireflyCycleMinMax(boidSim.fireflyCycle.minCount, val);
    forceUpdate();
  };

  const handleFireflyPhaseChange = (val: number) => {
    boidSim.setFireflyCyclePhase(val);
    forceUpdate();
  };

  // Benthic & Epibenthic Micro-Fauna Handlers
  const handleMicroCrabChange = (val: number) => {
    if (sceneManager) {
      sceneManager.microFaunaSim.setPopulationCounts({ crabs: val });
      sceneManager.microFaunaRenderer.rebuildMeshes();
      forceUpdate();
    }
  };

  const handleMicroSnailChange = (val: number) => {
    if (sceneManager) {
      sceneManager.microFaunaSim.setPopulationCounts({ snails: val });
      sceneManager.microFaunaRenderer.rebuildMeshes();
      forceUpdate();
    }
  };

  const handleMicroShrimpChange = (val: number) => {
    if (sceneManager) {
      sceneManager.microFaunaSim.setPopulationCounts({ shrimp: val });
      sceneManager.microFaunaRenderer.rebuildMeshes();
      forceUpdate();
    }
  };

  const handleMicroMedusaChange = (val: number) => {
    if (sceneManager) {
      sceneManager.microFaunaSim.setPopulationCounts({ medusae: val });
      sceneManager.microFaunaRenderer.rebuildMeshes();
      forceUpdate();
    }
  };

  // Day-Night Circadian Status
  const dayNightPhase = sceneManager?.dayNightCycle.currentPhase ?? 0.25;
  const dayNightEnabled = sceneManager?.dayNightCycle.enabled ?? true;
  const dayNightPeriod = sceneManager?.dayNightCycle.periodSeconds ?? 60;

  const totalMinutes = Math.floor(((dayNightPhase * 24 + 6) % 24) * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const timeStr = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

  let circadianName = 'High Noon';
  let CircadianIcon = Sun;
  if (hours >= 5 && hours < 8) {
    circadianName = 'Dawn';
    CircadianIcon = Sun;
  } else if (hours >= 8 && hours < 11) {
    circadianName = 'Morning';
    CircadianIcon = Sun;
  } else if (hours >= 11 && hours < 15) {
    circadianName = 'High Noon';
    CircadianIcon = Sun;
  } else if (hours >= 15 && hours < 18) {
    circadianName = 'Afternoon';
    CircadianIcon = Sun;
  } else if (hours >= 18 && hours < 20) {
    circadianName = 'Sunset';
    CircadianIcon = Sunset;
  } else if (hours >= 20 && hours < 23) {
    circadianName = 'Biolum Twilight';
    CircadianIcon = Sparkles;
  } else {
    circadianName = 'Midnight';
    CircadianIcon = Moon;
  }

  // Firefly Swarm Tide Status
  const fireflyCycle = boidSim.fireflyCycle;
  const fireflyPhase = fireflyCycle.currentPhase;
  const cosPhase = Math.cos(fireflyPhase);
  const sinPhase = Math.sin(fireflyPhase);
  let swarmTrendName = 'Waxing ↗';
  if (cosPhase < -0.8) swarmTrendName = 'Peak Bloom ✨';
  else if (cosPhase > 0.8) swarmTrendName = 'Trough 🌙';
  else if (sinPhase > 0) swarmTrendName = 'Waxing ↗';
  else swarmTrendName = 'Waning ↘';

  const tidePercent = Math.round((1 - Math.cos(fireflyPhase)) * 50);

  return (
    <div className="absolute top-20 right-4 z-20 flex items-start gap-2">
      {/* Toggle button */}
      <button
        id="btn-toggle-controls"
        aria-label="Toggle Control Panel"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700/60 text-slate-300 hover:text-white hover:border-cyan-500/50 shadow-lg transition-all cursor-pointer"
        title={isOpen ? 'Collapse Control Panel' : 'Expand World Controls'}
      >
        {isOpen ? (
          <ChevronRight className="w-4 h-4" />
        ) : (
          <>
            <ChevronLeft className="w-4 h-4 text-cyan-400" />
            <span className="text-[11px] font-mono hidden sm:inline">Controls</span>
          </>
        )}
      </button>

      {/* Control Card */}
      {isOpen && (
        <div className="w-80 bg-slate-900/95 border border-slate-700/70 rounded-2xl p-4 shadow-2xl flex flex-col gap-4 max-h-[calc(100vh-140px)] overflow-y-auto">
          {/* Interaction Tools */}
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold mb-2 block">
              Interaction Tool
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => onSelectTool('inspect')}
                className={`col-span-2 flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'inspect'
                    ? 'bg-sky-950/80 text-sky-300 border-sky-500 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <MousePointer className="w-4 h-4 text-sky-400" />
                  <span>Inspect & Focus Organism</span>
                </div>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-900 text-sky-300 font-mono text-[10px] border border-slate-700">
                  I
                </kbd>
              </button>

              <button
                onClick={() => onSelectTool('feed')}
                className={`flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'feed'
                    ? 'bg-amber-950/80 text-amber-300 border-amber-600 shadow-sm'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Cookie className="w-4 h-4 text-amber-400" />
                  <span>Feed Flakes</span>
                </div>
                <kbd className="px-1 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[9px]">
                  F
                </kbd>
              </button>

              <button
                onClick={() => onSelectTool('wafer')}
                className={`flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'wafer'
                    ? 'bg-amber-950/80 text-amber-300 border-amber-600 shadow-sm'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <CircleDot className="w-4 h-4 text-amber-400" />
                  <span>Crab Wafer</span>
                </div>
                <kbd className="px-1 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[9px]">
                  W
                </kbd>
              </button>

              <button
                onClick={() => onSelectTool('clean_glass')}
                className={`flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'clean_glass'
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-600 shadow-sm'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Eraser className="w-4 h-4 text-emerald-400" />
                  <span>Clean Glass</span>
                </div>
                <kbd className="px-1 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[9px]">
                  C
                </kbd>
              </button>

              <button
                onClick={() => onSelectTool('stir_water')}
                className={`flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'stir_water'
                    ? 'bg-cyan-950/80 text-cyan-300 border-cyan-600 shadow-sm'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Waves className="w-4 h-4 text-cyan-400" />
                  <span>Vortex &amp; Tap</span>
                </div>
                <kbd className="px-1 py-0.5 rounded bg-slate-900 text-slate-400 font-mono text-[9px]">
                  S
                </kbd>
              </button>

              <button
                onClick={() => onSelectTool('chrono_lens')}
                className={`col-span-2 flex items-center justify-between p-2 rounded-xl border text-xs font-medium transition-all ${
                  currentTool === 'chrono_lens'
                    ? 'bg-violet-950/80 text-violet-200 border-violet-500 shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-violet-400" />
                  <span>4D Chrono-Lens (Peek Past/Future)</span>
                </div>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-900 text-violet-300 font-mono text-[10px] border border-slate-700">
                  D
                </kbd>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 italic">
              {currentTool === 'inspect' && 'Click any fish, sea anemone, crab, snail, or shrimp to inspect its dossier and phenotypes.'}
              {currentTool === 'feed' && 'Click in the tank to drop sinking food flakes.'}
              {currentTool === 'wafer' && 'Click to drop substrate wafers for bottom-dwelling crabs.'}
              {currentTool === 'clean_glass' && 'Drag magnetic scrubber across the glass to scrape off algae.'}
              {currentTool === 'stir_water' && 'Click to tap glass or drag across water to paint glowing current vortices.'}
              {currentTool === 'chrono_lens' && 'Hover across the aquarium to locally bend 4D time (w + Δw) and solidify hidden echoes.'}
            </p>
            {currentTool === 'chrono_lens' && (() => {
              const targetW = wrapW(boidSim.currentTimeW + boidSim.chronoLens.offsetW);
              const targetBiome = sampleBiomeAt(targetW);
              const lensStats = boidSim.chronoLensStats;
              return (
                <div className="mt-2 p-2.5 rounded-xl bg-violet-950/40 border border-violet-800/60 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-violet-200">
                    <span>Lens Temporal Shift (Δw)</span>
                    <span className="font-semibold text-cyan-300 tabular-nums">
                      {boidSim.chronoLens.offsetW >= 0 ? '+' : ''}
                      {boidSim.chronoLens.offsetW.toFixed(0)}w ({targetW.toFixed(0)}w)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={boidSim.chronoLens.offsetW}
                    onChange={(e) => {
                      boidSim.setChronoLens(
                        true,
                        boidSim.chronoLens.x,
                        boidSim.chronoLens.y,
                        boidSim.chronoLens.z,
                        Number(e.target.value)
                      );
                      forceUpdate();
                    }}
                    className="w-full accent-violet-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-300">
                    <span className="text-violet-300 truncate">{targetBiome.primary.name}</span>
                    <span className="text-cyan-300 tabular-nums">
                      +{lensStats.revealedFish}🐟 +{lensStats.revealedFireflies}✨ · {lensStats.phasedOutFish} phased
                    </span>
                  </div>
                  <p className="text-[10px] leading-snug text-slate-400">
                    Visual projection only: revealed echoes stay non-interacting with organisms in another w-coordinate.
                  </p>
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    {[
                      { label: '-35w Past', val: -35 },
                      { label: '+28w Reef', val: 28 },
                      { label: '+45w Abyss', val: 45 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        onClick={() => {
                          boidSim.setChronoLens(
                            true,
                            boidSim.chronoLens.x,
                            boidSim.chronoLens.y,
                            boidSim.chronoLens.z,
                            preset.val
                          );
                          forceUpdate();
                        }}
                        className={`py-1 px-1.5 rounded text-[10px] font-mono border transition-all ${
                          Math.round(boidSim.chronoLens.offsetW) === preset.val
                            ? 'bg-violet-800/70 text-white border-violet-400'
                            : 'bg-slate-900/70 text-slate-300 border-slate-700 hover:bg-slate-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Camera Viewport Perspectives */}
          <div className="pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                <span>Camera Viewports</span>
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                Key: V
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((presetKey) => {
                const config = CAMERA_PRESETS[presetKey];
                const isActive = sceneManager?.activeCameraPreset === presetKey && !sceneManager?.isZenTour;

                return (
                  <button
                    key={presetKey}
                    onClick={() => {
                      if (sceneManager) {
                        sceneManager.setCameraPreset(presetKey);
                        forceUpdate();
                      }
                    }}
                    className={`flex flex-col text-left p-2 rounded-xl border transition-all ${
                      isActive
                        ? 'bg-cyan-950/80 text-cyan-200 border-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                        : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-xs font-medium">{config.name}</span>
                    <span className="text-[9px] text-slate-400 leading-tight mt-0.5 line-clamp-1">
                      {config.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Scalar Ecosystem & Process Regimes */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>Multi-Scalar Regimes</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60">
                {boidSim.boids.length + boidSim.fireflies.length} total
              </span>
            </div>

            {/* Regime Presets */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => handleApplyPreset('balanced')}
                className={`p-2 rounded-xl border text-xs text-left transition-all ${
                  boidSim.activePreset === 'balanced'
                    ? 'bg-cyan-950/80 text-cyan-200 border-cyan-600 shadow-sm'
                    : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="font-medium text-slate-100">Balanced</div>
                <div className="text-[10px] text-slate-400">Macro + Meso + Fireflies</div>
              </button>

              <button
                onClick={() => handleApplyPreset('firefly_bloom')}
                className={`p-2 rounded-xl border text-xs text-left transition-all ${
                  boidSim.activePreset === 'firefly_bloom'
                    ? 'bg-lime-950/80 text-lime-200 border-lime-500 shadow-sm'
                    : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="font-medium text-lime-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-lime-400" />
                  <span>Firefly Bloom</span>
                </div>
                <div className="text-[10px] text-slate-400">450 Synchronized Fireflies</div>
              </button>

              <button
                onClick={() => handleApplyPreset('leviathan_abyss')}
                className={`p-2 rounded-xl border text-xs text-left transition-all ${
                  boidSim.activePreset === 'leviathan_abyss'
                    ? 'bg-purple-950/80 text-purple-200 border-purple-600 shadow-sm'
                    : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="font-medium text-purple-300">Leviathan Abyss</div>
                <div className="text-[10px] text-slate-400">5 Apex Pelagic Giants</div>
              </button>

              <button
                onClick={() => handleApplyPreset('schooling_frenzy')}
                className={`p-2 rounded-xl border text-xs text-left transition-all ${
                  boidSim.activePreset === 'schooling_frenzy'
                    ? 'bg-amber-950/80 text-amber-200 border-amber-600 shadow-sm'
                    : 'bg-slate-800/50 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <div className="font-medium text-amber-300">Schooling Frenzy</div>
                <div className="text-[10px] text-slate-400">340 Agile Meso Schoolers</div>
              </button>
            </div>

            {/* Scale Sliders */}
            <div className="flex flex-col gap-2.5 pt-2">
              {/* 1. Macro Pelagic */}
              <div className="bg-slate-800/40 p-2 rounded-xl border border-purple-900/40">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-purple-300 flex items-center gap-1">
                    <span>Macro Pelagic</span>
                    <span className="text-[10px] text-slate-400 font-mono">(2.7x-3.1x)</span>
                  </span>
                  <span className="font-mono text-purple-300 font-semibold">{boidSim.macroCount} giants</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={boidSim.macroCount}
                  onChange={(e) => handleMacroChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-purple-400"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  High inertia solitary grazers; meso schools steer clear around their wake.
                </p>
              </div>

              {/* 2. Meso Schooling */}
              <div className="bg-slate-800/40 p-2 rounded-xl border border-cyan-900/40">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-cyan-300 flex items-center gap-1">
                    <span>Meso Schooling</span>
                    <span className="text-[10px] text-slate-400 font-mono">(0.85x-1.25x)</span>
                  </span>
                  <span className="font-mono text-cyan-300 font-semibold">{boidSim.mesoCount} fish</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={450}
                  step={10}
                  value={boidSim.mesoCount}
                  onChange={(e) => handleMesoChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Polarized schooling teleosts; coordinate turns and dash toward food flakes.
                </p>
              </div>

              {/* 3. Micro Fireflies & Population Cycle */}
              <div className="bg-slate-800/40 p-2.5 rounded-xl border border-lime-900/40 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-lime-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-lime-400" />
                    <span>Micro-Firefly Swarm</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-lime-300 font-semibold">{boidSim.fireflyCount} boids</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-lime-950 text-lime-300 border border-lime-800/60 font-mono">
                      {swarmTrendName}
                    </span>
                  </div>
                </div>

                {/* Firefly Separate Cycle Toggle & Period */}
                <div className="bg-slate-900/70 p-2 rounded-lg border border-lime-900/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-slate-300 flex items-center gap-1">
                      <span>Separate Swarm Tide</span>
                    </span>
                    <button
                      onClick={handleToggleFireflyCycle}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                        fireflyCycle.enabled
                          ? 'bg-lime-950 text-lime-300 border border-lime-700'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {fireflyCycle.enabled ? (
                        <>
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>Tidal Bloom: ON</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-2.5 h-2.5" />
                          <span>Hold Quantity</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Tunable Period Slider */}
                  {fireflyCycle.enabled ? (
                    <div className="flex flex-col gap-2 pt-1 border-t border-slate-800/70">
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                          <span>Bloom Cycle Period</span>
                          <span className="text-lime-400 font-semibold">{fireflyCycle.periodSeconds}s</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={180}
                          step={5}
                          value={fireflyCycle.periodSeconds}
                          onChange={(e) => handleFireflyPeriodChange(parseInt(e.target.value, 10))}
                          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                        />
                      </div>

                      {/* Swarm Min & Max Tuning */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                            <span>Trough Min</span>
                            <span className="text-lime-300">{fireflyCycle.minCount}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={150}
                            step={10}
                            value={fireflyCycle.minCount}
                            onChange={(e) => handleFireflyMinChange(parseInt(e.target.value, 10))}
                            className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                            <span>Peak Max</span>
                            <span className="text-lime-300">{fireflyCycle.maxCount}</span>
                          </div>
                          <input
                            type="range"
                            min={150}
                            max={500}
                            step={20}
                            value={fireflyCycle.maxCount}
                            onChange={(e) => handleFireflyMaxChange(parseInt(e.target.value, 10))}
                            className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                          />
                        </div>
                      </div>

                      {/* Tide Phase scrubber */}
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                          <span>Tide Scrubber</span>
                          <span className="text-lime-400 font-semibold">{tidePercent}% Full Bloom</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.PI * 2}
                          step={0.05}
                          value={fireflyCycle.currentPhase}
                          onChange={(e) => handleFireflyPhaseChange(parseFloat(e.target.value))}
                          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                        />
                      </div>
                    </div>
                  ) : (
                    /* Manual Firefly Count Slider when cycle paused */
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-mono">
                        <span>Manual Firefly Count</span>
                        <span className="text-lime-400">{boidSim.fireflyCount} fireflies</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={500}
                        step={10}
                        value={boidSim.fireflyCount}
                        onChange={(e) => handleFireflyChange(parseInt(e.target.value, 10))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                      />
                    </div>
                  )}
                </div>

                {/* Kuramoto Flash Synchronization Settings */}
                {boidSim.fireflyCount > 0 && (
                  <div className="bg-slate-900/60 p-2 rounded-lg border border-lime-900/30 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-lime-200 flex items-center gap-1">
                        <Zap className="w-3 h-3 text-lime-400" />
                        <span>Kuramoto Flash Sync</span>
                      </span>
                      <button
                        onClick={handleToggleKuramoto}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-all ${
                          boidSim.kuramotoEnabled
                            ? 'bg-lime-950 text-lime-300 border border-lime-700'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        {boidSim.kuramotoEnabled ? 'Synchronized' : 'Desync'}
                      </button>
                    </div>

                    {boidSim.kuramotoEnabled && (
                      <div>
                        <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                          <span>Coupling Strength (K)</span>
                          <span className="text-lime-400">{boidSim.kuramotoCoupling.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={5.0}
                          step={0.1}
                          value={boidSim.kuramotoCoupling}
                          onChange={(e) => handleCouplingChange(parseFloat(e.target.value))}
                          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-lime-400"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Gentle Tunable Circadian Day & Night Cycle */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <CircadianIcon className="w-3.5 h-3.5 text-amber-400" />
                <span>Day & Night Cycle</span>
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono font-semibold text-amber-300">{timeStr}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                  {circadianName}
                </span>
              </div>
            </div>

            {/* Auto-Cycle Toggle & Period Tuning */}
            <div className="bg-slate-800/40 p-2.5 rounded-xl border border-amber-900/30 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-300">Circadian Progression</span>
                <button
                  onClick={handleToggleDayNight}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                    dayNightEnabled
                      ? 'bg-amber-950 text-amber-300 border border-amber-700'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {dayNightEnabled ? (
                    <>
                      <Play className="w-2.5 h-2.5 fill-current" />
                      <span>Auto-Cycle: Active</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-2.5 h-2.5" />
                      <span>Manual Hold</span>
                    </>
                  )}
                </button>
              </div>

              {/* Tunable Day/Night Cycle Period Slider */}
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                  <span>Cycle Duration</span>
                  <span className="text-amber-400 font-semibold">{dayNightPeriod}s</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={240}
                  step={5}
                  value={dayNightPeriod}
                  onChange={(e) => handleDayNightPeriodChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
                />
              </div>

              {/* Time of Day Scrubber */}
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                  <span>Time of Day Scrubber</span>
                  <span className="text-amber-300">{timeStr} ({((dayNightPhase * 100)).toFixed(0)}%)</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={dayNightPhase}
                  onChange={(e) => handleDayNightPhaseChange(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
                />
              </div>

              {/* Quick Jump Anchors */}
              <div className="grid grid-cols-5 gap-1 pt-1 border-t border-slate-800">
                <button
                  onClick={() => onSelectLighting('daylight')}
                  className={`flex flex-col items-center py-1 rounded text-[9px] font-mono transition-all ${
                    lightingPreset === 'daylight'
                      ? 'bg-sky-950 text-sky-300 border border-sky-600'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                  title="06:00 Dawn"
                >
                  <Sun className="w-3 h-3 text-amber-300 mb-0.5" />
                  <span>Dawn</span>
                </button>

                <button
                  onClick={() => handleDayNightPhaseChange(0.25)}
                  className={`flex flex-col items-center py-1 rounded text-[9px] font-mono transition-all ${
                    Math.abs(dayNightPhase - 0.25) < 0.08
                      ? 'bg-sky-950 text-sky-200 border border-sky-500'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                  title="12:00 High Noon"
                >
                  <Sun className="w-3 h-3 text-sky-300 mb-0.5" />
                  <span>Noon</span>
                </button>

                <button
                  onClick={() => onSelectLighting('sunset')}
                  className={`flex flex-col items-center py-1 rounded text-[9px] font-mono transition-all ${
                    lightingPreset === 'sunset'
                      ? 'bg-orange-950 text-orange-200 border border-orange-600'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                  title="18:00 Sunset"
                >
                  <Sunset className="w-3 h-3 text-orange-400 mb-0.5" />
                  <span>Sunset</span>
                </button>

                <button
                  onClick={() => onSelectLighting('bioluminescent')}
                  className={`flex flex-col items-center py-1 rounded text-[9px] font-mono transition-all ${
                    lightingPreset === 'bioluminescent'
                      ? 'bg-teal-950 text-teal-200 border border-teal-500'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                  title="21:00 Twilight"
                >
                  <Sparkles className="w-3 h-3 text-teal-400 mb-0.5" />
                  <span>Twilight</span>
                </button>

                <button
                  onClick={() => onSelectLighting('midnight')}
                  className={`flex flex-col items-center py-1 rounded text-[9px] font-mono transition-all ${
                    lightingPreset === 'midnight'
                      ? 'bg-purple-950 text-purple-200 border border-purple-600'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200'
                  }`}
                  title="00:00 Midnight"
                >
                  <Moon className="w-3 h-3 text-purple-400 mb-0.5" />
                  <span>Night</span>
                </button>
              </div>
            </div>

            {/* Desk Lamp Toggle */}
            <button
              onClick={onToggleDeskLamp}
              className={`w-full flex items-center justify-between p-2 rounded-xl border text-xs transition-all ${
                deskLampOn
                  ? 'bg-amber-950/50 text-amber-200 border-amber-600/70'
                  : 'bg-slate-800/50 text-slate-400 border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                <Lamp className={`w-4 h-4 ${deskLampOn ? 'text-amber-400' : 'text-slate-500'}`} />
                <span>Desk Reading Lamp</span>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                  deskLampOn ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-800 text-slate-500'
                }`}
              >
                {deskLampOn ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          {/* Underwater Weather Regimes */}
          {sceneManager && (() => {
            const wSnap = sceneManager.weatherSystem.snapshot;
            const activeWeather: UnderwaterWeatherType = wSnap.activeWeather;
            const activeProfile = UNDERWATER_WEATHER_PROFILES[activeWeather];
            const weatherAutoCycle = sceneManager.weatherSystem.autoCycle;
            const weatherIntensity = sceneManager.weatherSystem.intensityScale;
            const weatherPeriod = sceneManager.weatherSystem.cyclePeriodSeconds;

            const renderWeatherIcon = (w: UnderwaterWeatherType) => {
              if (w === 'tidal_surge') return <Waves className="w-3.5 h-3.5 text-cyan-400" />;
              if (w === 'surface_storm') return <CloudRain className="w-3.5 h-3.5 text-indigo-300" />;
              if (w === 'marine_snow') return <Snowflake className="w-3.5 h-3.5 text-slate-200" />;
              if (w === 'silt_squall') return <Wind className="w-3.5 h-3.5 text-amber-300" />;
              if (w === 'biolum_bloom') return <Sparkles className="w-3.5 h-3.5 text-teal-300" />;
              return <Sun className="w-3.5 h-3.5 text-sky-300" />;
            };

            return (
              <div className="pt-3 border-t border-slate-800 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                    {renderWeatherIcon(activeWeather)}
                    <span>Underwater Weather</span>
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60">
                    {activeProfile.label}
                  </span>
                </div>

                <div className="bg-slate-800/40 p-2.5 rounded-xl border border-cyan-900/30 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-slate-300">Weather Progression</span>
                    <button
                      id="btn-weather-autocycle"
                      onClick={() => {
                        sceneManager.setWeatherAutoCycle(!weatherAutoCycle);
                        forceUpdate();
                      }}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                        weatherAutoCycle
                          ? 'bg-cyan-950 text-cyan-300 border border-cyan-700'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {weatherAutoCycle ? (
                        <>
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>Auto-Cycle: ON</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-2.5 h-2.5" />
                          <span>Locked Regime</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* 6 Weather Regime Pills */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {UNDERWATER_WEATHER_ORDER.map((weatherId) => {
                      const profile = UNDERWATER_WEATHER_PROFILES[weatherId];
                      const isActive = activeWeather === weatherId;
                      return (
                        <button
                          key={weatherId}
                          id={`btn-weather-${weatherId}`}
                          onClick={() => {
                            sceneManager.setWeatherType(weatherId, true);
                            forceUpdate();
                          }}
                          className={`flex items-center gap-1.5 p-2 rounded-xl border text-left text-[11px] transition-all ${
                            isActive
                              ? 'bg-cyan-950/80 text-cyan-200 border-cyan-500 shadow-[0_0_10px_rgba(6,182,212,0.2)]'
                              : 'bg-slate-900/60 text-slate-300 border-slate-700/80 hover:bg-slate-800'
                          }`}
                        >
                          {renderWeatherIcon(weatherId)}
                          <span className="font-medium truncate">{profile.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[10px] text-slate-400 italic leading-snug">
                    {activeProfile.description}
                  </p>

                  {/* Weather Intensity Scale Slider */}
                  <div>
                    <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                      <span>Weather Intensity</span>
                      <span className="text-cyan-300 font-semibold">{weatherIntensity.toFixed(2)}x</span>
                    </div>
                    <input
                      id="slider-weather-intensity"
                      type="range"
                      min={0.2}
                      max={1.5}
                      step={0.05}
                      value={weatherIntensity}
                      onChange={(e) => {
                        sceneManager.setWeatherIntensity(parseFloat(e.target.value));
                        forceUpdate();
                      }}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                    />
                  </div>

                  {/* Cycle Period Slider (when Auto-Cycle active) */}
                  {weatherAutoCycle && (
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400 mb-0.5 font-mono">
                        <span>Cycle Duration</span>
                        <span className="text-cyan-300 font-semibold">{Math.round(weatherPeriod)}s</span>
                      </div>
                      <input
                        id="slider-weather-period"
                        type="range"
                        min={20}
                        max={180}
                        step={5}
                        value={weatherPeriod}
                        onChange={(e) => {
                          sceneManager.setWeatherCyclePeriod(parseInt(e.target.value, 10));
                          forceUpdate();
                        }}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Benthic & Epibenthic Micro-Fauna */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <span className="text-sm leading-none">🦀</span>
                <span>Benthic Micro-Fauna</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800/60">
                {sceneManager ? sceneManager.microFaunaSim.entities.length : 18} Active
              </span>
            </div>

            {/* Quick Action Triggers */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  sceneManager?.dropSubstrateWafer();
                  forceUpdate();
                }}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-amber-950/40 border border-amber-800/60 text-[11px] text-amber-200 hover:bg-amber-950/70 transition-all shadow-sm"
                title="Drop sinking food wafer directly onto seabed sand for bottom crabs"
              >
                <CircleDot className="w-3.5 h-3.5 text-amber-400" />
                <span>Drop Wafer</span>
              </button>

              <button
                onClick={() => {
                  sceneManager?.startleMicroFauna();
                  forceUpdate();
                }}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-teal-950/40 border border-teal-800/60 text-[11px] text-teal-200 hover:bg-teal-950/70 transition-all shadow-sm"
                title="Tap tank glass to trigger crab threat displays, snail retractions, and shrimp escape darts"
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                <span>Tap & Startle</span>
              </button>
            </div>

            {/* Micro-Fauna Sliders */}
            <div className="bg-slate-800/40 p-2.5 rounded-xl border border-teal-900/30 flex flex-col gap-2.5">
              {/* Crabs */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                  <span className="flex items-center gap-1">
                    <span>🦀</span>
                    <span>Crabs (Hermit & Shore)</span>
                  </span>
                  <span className="text-teal-400">{sceneManager?.microFaunaSim.config.crabs ?? 4}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={sceneManager?.microFaunaSim.config.crabs ?? 4}
                  onChange={(e) => handleMicroCrabChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
                />
                <p className="text-[10px] text-slate-400 italic mt-0.5">
                  Tripod gait scuttle, forage sand dunes, defensive claw displays, and snatch sunken food.
                </p>
              </div>

              {/* Snails */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                  <span className="flex items-center gap-1">
                    <span>🐌</span>
                    <span>Snails (Nerite & Mystery)</span>
                  </span>
                  <span className="text-teal-400">{sceneManager?.microFaunaSim.config.snails ?? 4}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={sceneManager?.microFaunaSim.config.snails ?? 4}
                  onChange={(e) => handleMicroSnailChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
                />
                <p className="text-[10px] text-slate-400 italic mt-0.5">
                  Glide across glass and sand, actively grazing algae trails with rasping radulas.
                </p>
              </div>

              {/* Crystal Ghost Shrimp */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                  <span className="flex items-center gap-1">
                    <span>🦐</span>
                    <span>Crystal Ghost Shrimp</span>
                  </span>
                  <span className="text-cyan-400">{sceneManager?.microFaunaSim.config.shrimp ?? 6}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={sceneManager?.microFaunaSim.config.shrimp ?? 6}
                  onChange={(e) => handleMicroShrimpChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
                <p className="text-[10px] text-slate-400 italic mt-0.5">
                  Glass translucent body, fluttering swimmerets, perching on reef, and backward caridoid escape dart reflex.
                </p>
              </div>

              {/* Hydromedusae */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                  <span className="flex items-center gap-1">
                    <span>🪼</span>
                    <span>Hydromedusae (Micro-Jellyfish)</span>
                  </span>
                  <span className="text-cyan-300">{sceneManager?.microFaunaSim.config.medusae ?? 4}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={sceneManager?.microFaunaSim.config.medusae ?? 4}
                  onChange={(e) => handleMicroMedusaChange(parseInt(e.target.value, 10))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-300"
                />
                <p className="text-[10px] text-slate-400 italic mt-0.5">
                  Rhythmic umbrella contractions, cyan bioluminescent core, and hydrodynamic trailing tentacles.
                </p>
              </div>
            </div>
          </div>

          {/* Micro-Flora on Tank Glass */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                Glass Micro-Flora
              </span>
              <span className="text-xs font-mono text-emerald-400 font-semibold">
                {floraSim.coverage}% Algae
              </span>
            </div>

            {/* Coverage bar */}
            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${Math.min(100, floraSim.coverage)}%` }}
              />
            </div>

            {/* Auto Cleaning Snails & Reset */}
            <div className="flex items-center gap-2 mt-1">
              <button
                onClick={() => {
                  floraSim.setAutoCleaning(!floraSim.isAutoCleaning);
                  forceUpdate();
                }}
                className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] transition-all ${
                  floraSim.isAutoCleaning
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-600'
                    : 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                Auto-Clean Snails: {floraSim.isAutoCleaning ? 'Active' : 'Off'}
              </button>

              <button
                onClick={() => {
                  floraSim.clearAll();
                  forceUpdate();
                }}
                className="py-1.5 px-2.5 rounded-lg bg-slate-800/60 border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
                title="Wipe Glass Completely Clean"
              >
                Wipe Clean
              </button>
            </div>
          </div>

          {/* Screen Space Displacement (SSD Optics) */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5">
                <Waves className="w-3.5 h-3.5 text-teal-400" />
                Screen Space Displacement
              </span>
              <button
                id="btn-toggle-ssd"
                onClick={() => {
                  if (sceneManager?.ssdPass) {
                    sceneManager.ssdPass.config.enabled = !sceneManager.ssdPass.config.enabled;
                    forceUpdate();
                  }
                }}
                className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors ${
                  sceneManager?.ssdPass?.config.enabled
                    ? 'bg-teal-950/80 text-teal-300 border-teal-700/60'
                    : 'bg-slate-800/60 text-slate-400 border-slate-700'
                }`}
              >
                {sceneManager?.ssdPass?.config.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            {sceneManager?.ssdPass && (
              <div className="bg-slate-800/40 p-2.5 rounded-xl border border-teal-900/30 flex flex-col gap-2.5">
                {/* Displacement Strength Slider */}
                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                    <span>Displacement Strength</span>
                    <span className="text-teal-400">
                      {sceneManager.ssdPass.config.displacementStrength.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    id="slider-ssd-strength"
                    type="range"
                    min={0.0}
                    max={2.5}
                    step={0.05}
                    value={sceneManager.ssdPass.config.displacementStrength}
                    onChange={(e) => {
                      sceneManager.ssdPass.config.displacementStrength = parseFloat(e.target.value);
                      forceUpdate();
                    }}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
                  />
                  <p className="text-[10px] text-slate-400 italic mt-0.5">
                    Screen-space refractive distortion through water fluid and glass boundary meniscus.
                  </p>
                </div>

                {/* Chromatic Aberration Slider */}
                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-0.5 font-mono">
                    <span>Spectral Dispersion (CA)</span>
                    <span className="text-cyan-400">
                      {sceneManager.ssdPass.config.chromaticAberration.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    id="slider-ssd-chromatic"
                    type="range"
                    min={0.0}
                    max={2.0}
                    step={0.05}
                    value={sceneManager.ssdPass.config.chromaticAberration}
                    onChange={(e) => {
                      sceneManager.ssdPass.config.chromaticAberration = parseFloat(e.target.value);
                      forceUpdate();
                    }}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                  <p className="text-[10px] text-slate-400 italic mt-0.5">
                    Wavelength-dependent light prism split at fluid deflection boundaries.
                  </p>
                </div>

                {/* Wave Ripple Frequency & Speed */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[10px] text-slate-300 mb-0.5 font-mono">
                      <span>Ripple Freq</span>
                      <span className="text-teal-300">
                        {sceneManager.ssdPass.config.waveFrequency.toFixed(1)}
                      </span>
                    </div>
                    <input
                      id="slider-ssd-frequency"
                      type="range"
                      min={0.2}
                      max={3.0}
                      step={0.1}
                      value={sceneManager.ssdPass.config.waveFrequency}
                      onChange={(e) => {
                        sceneManager.ssdPass.config.waveFrequency = parseFloat(e.target.value);
                        forceUpdate();
                      }}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-slate-300 mb-0.5 font-mono">
                      <span>Wave Speed</span>
                      <span className="text-teal-300">
                        {sceneManager.ssdPass.config.waveSpeed.toFixed(1)}
                      </span>
                    </div>
                    <input
                      id="slider-ssd-speed"
                      type="range"
                      min={0.2}
                      max={3.0}
                      step={0.1}
                      value={sceneManager.ssdPass.config.waveSpeed}
                      onChange={(e) => {
                        sceneManager.ssdPass.config.waveSpeed = parseFloat(e.target.value);
                        forceUpdate();
                      }}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-teal-400"
                    />
                  </div>
                </div>

                {/* Toggles & Presets */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    id="btn-ssd-wake-toggle"
                    onClick={() => {
                      sceneManager.ssdPass.config.wakeInfluence = !sceneManager.ssdPass.config.wakeInfluence;
                      forceUpdate();
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-mono transition-all ${
                      sceneManager.ssdPass.config.wakeInfluence
                        ? 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60'
                        : 'bg-slate-800/60 text-slate-400 border-slate-700'
                    }`}
                  >
                    Fish Wakes: {sceneManager.ssdPass.config.wakeInfluence ? 'On' : 'Off'}
                  </button>

                  <button
                    id="btn-ssd-debug-toggle"
                    onClick={() => {
                      sceneManager.ssdPass.config.debugMode = !sceneManager.ssdPass.config.debugMode;
                      forceUpdate();
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg border text-[10px] font-mono transition-all ${
                      sceneManager.ssdPass.config.debugMode
                        ? 'bg-amber-950/80 text-amber-300 border-amber-700/60'
                        : 'bg-slate-800/60 text-slate-400 border-slate-700'
                    }`}
                  >
                    Vector Field: {sceneManager.ssdPass.config.debugMode ? 'Visible' : 'Off'}
                  </button>
                </div>

                {/* Quick Optics Presets */}
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    onClick={() => {
                      sceneManager.ssdPass.config.displacementStrength = 0.35;
                      sceneManager.ssdPass.config.chromaticAberration = 0.25;
                      sceneManager.ssdPass.config.waveFrequency = 0.7;
                      sceneManager.ssdPass.config.waveSpeed = 0.6;
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-[10px] text-slate-300 font-mono transition-colors"
                  >
                    Still
                  </button>
                  <button
                    onClick={() => {
                      sceneManager.ssdPass.config.displacementStrength = 0.85;
                      sceneManager.ssdPass.config.chromaticAberration = 0.65;
                      sceneManager.ssdPass.config.waveFrequency = 1.0;
                      sceneManager.ssdPass.config.waveSpeed = 1.0;
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-[10px] text-slate-300 font-mono transition-colors"
                  >
                    Natural
                  </button>
                  <button
                    onClick={() => {
                      sceneManager.ssdPass.config.displacementStrength = 1.55;
                      sceneManager.ssdPass.config.chromaticAberration = 1.15;
                      sceneManager.ssdPass.config.waveFrequency = 1.4;
                      sceneManager.ssdPass.config.waveSpeed = 1.3;
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-[10px] text-slate-300 font-mono transition-colors"
                  >
                    Currents
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Volumetric Atmosphere & Backdrop Translucency */}
          {sceneManager && (
            <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                  Backdrop Translucency
                </span>
                <span className="text-[11px] font-mono text-cyan-400">
                  {Math.round((1 - sceneManager.backdropOpacity) * 100)}% Translucent
                </span>
              </div>
              <div className="bg-slate-800/40 p-2.5 rounded-xl border border-slate-700/50 flex flex-col gap-2">
                <div className="flex justify-between text-[11px] text-slate-300 font-mono">
                  <span>Backdrop Opacity</span>
                  <span className="text-cyan-300">{(sceneManager.backdropOpacity * 100).toFixed(0)}%</span>
                </div>
                <input
                  id="slider-backdrop-opacity"
                  type="range"
                  min={0.2}
                  max={1.0}
                  step={0.02}
                  value={sceneManager.backdropOpacity}
                  onChange={(e) => {
                    sceneManager.setBackdropOpacity(parseFloat(e.target.value));
                    forceUpdate();
                  }}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
                <div className="flex justify-between text-[9px] text-slate-500 font-mono">
                  <span>Clear (20%)</span>
                  <span className="text-cyan-400/80">Slightly Translucent (82%)</span>
                  <span>Solid (100%)</span>
                </div>
                <p className="text-[10px] text-slate-400 italic">
                  Allows desk woodwork and ambient room environment to softly show through the 3-sided aquarium enclosure.
                </p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    onClick={() => {
                      sceneManager.setBackdropOpacity(0.55);
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-[10px] text-slate-300 font-mono transition-colors"
                  >
                    High Glass
                  </button>
                  <button
                    onClick={() => {
                      sceneManager.setBackdropOpacity(0.82);
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-700/50 text-[10px] text-cyan-300 font-mono transition-colors"
                  >
                    Slight (Default)
                  </button>
                  <button
                    onClick={() => {
                      sceneManager.setBackdropOpacity(1.0);
                      forceUpdate();
                    }}
                    className="flex-1 py-1 rounded bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-[10px] text-slate-300 font-mono transition-colors"
                  >
                    Solid Opaque
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4D Multi-Scalar Species Field Guide */}
          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
              Species & Ecosystem Field Guide ({SPECIES_CONFIGS.length + 10})
            </span>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Every fish morphs from one seamless fusiform surface with sculpted peduncles, forked caudal lobes, translucent fin membranes, and Strouhal burst-and-coast propulsion. Click any organism or reef feature in 3D to inspect it live.
            </p>
            <div className="flex flex-col gap-1.5">
              {SPECIES_CONFIGS.map((sp, idx) => {
                const rgbBody = `rgb(${Math.round(sp.bodyColor[0] * 255)}, ${Math.round(
                  sp.bodyColor[1] * 255
                )}, ${Math.round(sp.bodyColor[2] * 255)})`;
                const rgbBio = `rgb(${Math.round(sp.bioluminescentColor[0] * 255)}, ${Math.round(
                  sp.bioluminescentColor[1] * 255
                )}, ${Math.round(sp.bioluminescentColor[2] * 255)})`;
                const isMacro = sp.regime === 'macro_pelagic';

                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-slate-700/50 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-3.5 h-3.5 rounded-full border border-slate-600 shadow-sm"
                          style={{
                            backgroundColor: rgbBody,
                            boxShadow: `0 0 8px ${rgbBio}`,
                          }}
                        />
                        <span className="text-slate-200 font-medium">{sp.name}</span>
                      </div>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          isMacro
                            ? 'bg-purple-950 text-purple-300 border border-purple-800/60'
                            : 'bg-cyan-950 text-cyan-300 border border-cyan-800/60'
                        }`}
                      >
                        {isMacro ? 'Macro 2.7x' : 'Meso'}
                      </span>
                    </div>
                    {sp.description && (
                      <p className="text-[10px] text-slate-400 italic pl-5">{sp.description}</p>
                    )}
                  </div>
                );
              })}

              {/* Micro Firefly Entry in Guide */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-lime-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-3.5 h-3.5 rounded-full border border-lime-400 shadow-[0_0_8px_#84cc16] bg-lime-400"
                    />
                    <span className="text-slate-200 font-medium">Micro-Firefly Ostracods</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-lime-950 text-lime-300 border border-lime-800/60">
                    Micro 0.18x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Bioluminescent swarms synchronizing flashes with Kuramoto phase coupling and scattering from fish wakes.
                </p>
              </div>

              {/* Bioluminescent Hydromedusae */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-cyan-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-cyan-300 shadow-[0_0_8px_#38bdf8] bg-cyan-400/80" />
                    <span className="text-slate-200 font-medium">Bioluminescent Hydromedusae</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60">
                    Soft-Body 0.32x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Spring-damper mesoglea umbrella bell with radial canals, glowing manubrium, marginal rhopalia, vortex jet wakes, and 12 Verlet soft-body trailing tentacles.
                </p>
              </div>

              {/* Rainbow Comb Jellies */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-indigo-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-indigo-300 shadow-[0_0_8px_#818cf8] bg-indigo-400/80" />
                    <span className="text-slate-200 font-medium">Rainbow Comb Jellies</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/60">
                    Pelagic 8x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Translucent ctenophores cruising smoothly along curved 3D headings with shimmering iridescent ciliary comb-row diffraction bands.
                </p>
              </div>

              {/* Hermit & Shore Crabs */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-teal-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-orange-500 shadow-[0_0_8px_#f97316] bg-orange-500" />
                    <span className="text-slate-200 font-medium">Scarlet Hermit & Shore Crabs</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800/60">
                    Benthic 0.42x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Alternating tripod-gait shore & hermit crabs with sculpted gastric carapaces, spiral conch shells, 3-segment walking legs, and serrated chelae foraging sunken wafers.
                </p>
              </div>

              {/* Nerite & Mystery Snails */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-teal-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-amber-500 shadow-[0_0_8px_#f59e0b] bg-amber-600" />
                    <span className="text-slate-200 font-medium">Zebra Nerite & Mystery Snails</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800/60">
                    Benthic 0.35x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Helicospiral shells crawling across both dunes and the front glass on cohesive muscular soles with peristaltic waves, grazing biofilm algae.
                </p>
              </div>

              {/* Ghost Shrimp */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-teal-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-teal-300 shadow-[0_0_8px_#5eead4] bg-teal-300/70" />
                    <span className="text-slate-200 font-medium">Glass Ghost Shrimp</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800/60">
                    Benthic 0.30x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Segmented translucent crustaceans propelled by metachronal pleopod swimmeret ripples and rapid backward tail-flip evasions.
                </p>
              </div>

              {/* Rift Tube Worms & Sand Garden Eels */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-rose-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-rose-400 shadow-[0_0_8px_#fb7185] bg-rose-500" />
                    <span className="text-slate-200 font-medium">Rift Tube Worms & Garden Eels</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800/60">
                    Colonies 66x
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  44 hydrothermal rift tube worms anchored near volcanic vents alongside 22 front-sand garden eels that duck into burrows when startled.
                </p>
              </div>

              {/* Multi-Morphology Reef Corals */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-pink-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-pink-400 shadow-[0_0_8px_#f472b6] bg-pink-500" />
                    <span className="text-slate-200 font-medium">Reef Coral Colonies</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-pink-950 text-pink-300 border border-pink-800/60">
                    18 Colonies
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Seven calcareous growth forms (table plates, staghorns, pillars, scrolls, organ-pipes, brain boulders, lacy fans) with nocturnal polyp fluorescence and fish collision hulls.
                </p>
              </div>

              {/* Multi-Species Seaweed & Kelp */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-emerald-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-emerald-400 shadow-[0_0_8px_#34d399] bg-emerald-500" />
                    <span className="text-slate-200 font-medium">Seaweed, Kelp & Seagrass</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                    20 Clumps
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Bull kelp, sea lettuce, bladderwrack, feather caulerpa, ribbon eelgrass, and crimson dulse anchored on holdfasts and swaying with weather currents.
                </p>
              </div>

              {/* Multi-Phenotype Sea Anemones */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-slate-800/40 border border-fuchsia-900/50 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full border border-fuchsia-400 shadow-[0_0_8px_#e879f9] bg-fuchsia-500" />
                    <span className="text-slate-200 font-medium">Sea Anemone Guild</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-fuchsia-950 text-fuchsia-300 border border-fuchsia-800/60">
                    30 Individuals
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 italic pl-5">
                  Six phenotypes (bubble-tip, magnificent crown, tube, carpet, corkscrew, abyssal pompom) aligned to reef slopes with current-driven sway and startle retraction.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
