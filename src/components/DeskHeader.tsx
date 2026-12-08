/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Brain,
  Camera,
  Clock,
  CloudRain,
  Cpu,
  ChevronDown,
  ChevronUp,
  Eye,
  Fish,
  HelpCircle,
  Moon,
  Mountain,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  Sunset,
  Video,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from 'lucide-react';
import { SimulationStats } from '../types';
import { aquariumAudio } from '../audio/aquariumAudio';

export const GITHUB_REPO_URL = 'https://github.com/zharia/UEWS_experiments_hyperdimensional_boids';

const GitHubMark: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 1.27a11 11 0 00-3.48 21.46c.55.09.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.29-1.21-1.63-1.21-1.63-.99-.68.07-.67.07-.67 1.09.08 1.67 1.13 1.67 1.13.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.4 0-1.19.42-2.17 1.12-2.93-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 015.46 0c2.08-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.74 1.12 2.93 0 4.2-2.55 5.12-4.98 5.39.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.52A11 11 0 0012 1.27z" />
  </svg>
);

interface DeskHeaderProps {
  stats: SimulationStats;
  currentPhase?: string;
  isZenTour?: boolean;
  cameraPresetName?: string;
  isExpanded?: boolean;
  onToggleExpanded?: (expanded: boolean) => void;
  onCycleCameraPreset?: () => void;
  onToggleZenTour?: () => void;
  onCaptureSnapshot?: () => void;
  onOpenShortcuts?: () => void;
  onOpenBenchmark?: () => void;
  onOpenBotanical?: () => void;
  onOpenEcology?: () => void;
  onOpenLandscape?: () => void;
}

export const DeskHeader: React.FC<DeskHeaderProps> = ({
  stats,
  currentPhase = 'COLONISATION',
  isZenTour = false,
  cameraPresetName,
  isExpanded: controlledExpanded,
  onToggleExpanded,
  onCycleCameraPreset,
  onToggleZenTour,
  onCaptureSnapshot,
  onOpenShortcuts,
  onOpenBenchmark,
  onOpenBotanical,
  onOpenEcology,
  onOpenLandscape,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const setIsExpanded = (next: boolean) => {
    onToggleExpanded?.(next);
    setInternalExpanded(next);
  };

  const [isMuted, setIsMuted] = useState(aquariumAudio.getIsMuted());
  const [volume, setVolumeState] = useState(aquariumAudio.getVolume());
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);

  const handleToggleSound = () => {
    const nextMuted = aquariumAudio.toggleMute();
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolumeState(val);
    aquariumAudio.setVolume(val);
    if (isMuted && val > 0) {
      const nextMuted = aquariumAudio.toggleMute();
      setIsMuted(nextMuted);
    }
  };

  // Circadian Time of Day formatting (Phase 0.0 = 06:00 Dawn, 0.25 = 12:00 Noon)
  const totalMinutes = Math.floor((((stats.dayNightPhase ?? 0.25) * 24 + 6) % 24) * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const timeStr = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

  let circadianLabel = 'Daylight';
  let CircadianIcon = Sun;
  let circadianBadgeColor = 'text-amber-300 border-amber-800/50 bg-amber-950/50';

  if (hours >= 5 && hours < 9) {
    circadianLabel = 'Dawn';
    CircadianIcon = Sun;
    circadianBadgeColor = 'text-amber-300 border-amber-800/50 bg-amber-950/50';
  } else if (hours >= 9 && hours < 17) {
    circadianLabel = 'Midday';
    CircadianIcon = Sun;
    circadianBadgeColor = 'text-sky-300 border-sky-800/50 bg-sky-950/50';
  } else if (hours >= 17 && hours < 20) {
    circadianLabel = 'Sunset';
    CircadianIcon = Sunset;
    circadianBadgeColor = 'text-orange-300 border-orange-800/50 bg-orange-950/50';
  } else if (hours >= 20 && hours < 23) {
    circadianLabel = 'Twilight';
    CircadianIcon = Sparkles;
    circadianBadgeColor = 'text-teal-300 border-teal-800/50 bg-teal-950/50';
  } else {
    circadianLabel = 'Midnight';
    CircadianIcon = Moon;
    circadianBadgeColor = 'text-purple-300 border-purple-800/50 bg-purple-950/50';
  }

  // Firefly Swarm Tide State
  const fireflyPhase = stats.fireflyCyclePhase ?? 0;
  const sinPhase = Math.sin(fireflyPhase);
  const cosPhase = Math.cos(fireflyPhase);
  let swarmTrend = 'Waxing ↗';
  if (cosPhase < -0.8) {
    swarmTrend = 'Peak Bloom ✨';
  } else if (cosPhase > 0.8) {
    swarmTrend = 'Trough 🌙';
  } else if (sinPhase > 0) {
    swarmTrend = 'Waxing ↗';
  } else {
    swarmTrend = 'Waning ↘';
  }

  // Underwater Weather Badge Formatting
  let WeatherIcon = Sun;
  let weatherBadgeClass = 'text-sky-300 border-sky-800/50 bg-slate-900/80';
  if (stats.weatherType === 'tidal_surge') {
    WeatherIcon = Waves;
    weatherBadgeClass = 'text-cyan-300 border-cyan-700/60 bg-cyan-950/60';
  } else if (stats.weatherType === 'surface_storm') {
    WeatherIcon = CloudRain;
    weatherBadgeClass = 'text-indigo-200 border-indigo-700/60 bg-indigo-950/60';
  } else if (stats.weatherType === 'marine_snow') {
    WeatherIcon = Snowflake;
    weatherBadgeClass = 'text-slate-100 border-slate-600/60 bg-slate-900/80';
  } else if (stats.weatherType === 'silt_squall') {
    WeatherIcon = Wind;
    weatherBadgeClass = 'text-amber-200 border-amber-700/60 bg-amber-950/60';
  } else if (stats.weatherType === 'biolum_bloom') {
    WeatherIcon = Sparkles;
    weatherBadgeClass = 'text-teal-200 border-teal-700/60 bg-teal-950/60';
  }

  if (!isExpanded) {
    return (
      <header className="absolute top-3 left-4 right-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
        {/* Compact Brand + Expand HUD button */}
        <div className="flex items-center gap-2 bg-slate-900/85 px-2.5 py-1.5 rounded-xl border border-slate-700/60 shadow-lg pointer-events-auto">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-cyan-600 to-teal-400 flex items-center justify-center shadow-inner">
            <Fish className="w-3.5 h-3.5 text-slate-950 stroke-[2.2]" />
          </div>
          <span className="text-xs font-semibold tracking-wide text-slate-100 font-['Space_Grotesk']">
            Chronos Aquarium
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 pl-1.5 border-l border-slate-700/70">
            <CircadianIcon className="w-3 h-3 text-amber-300" />
            <span>{timeStr}</span>
          </span>
          <button
            id="btn-toggle-header-hud"
            onClick={() => setIsExpanded(true)}
            title="Expand Telemetry & Inspectors"
            className="flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-cyan-300 border border-slate-700/70 text-[10px] font-mono transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span className="hidden sm:inline">HUD</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        {/* Minimal Quick Actions */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {onToggleZenTour && (
            <button
              onClick={onToggleZenTour}
              title={isZenTour ? 'Exit Zen Camera Tour (Hotkey: Z)' : 'Engage Ambient Zen Camera Tour (Hotkey: Z)'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer shadow-sm ${
                isZenTour
                  ? 'bg-purple-950/90 text-purple-200 border-purple-400 shadow-[0_0_12px_rgba(168,85,247,0.3)]'
                  : 'bg-slate-900/85 text-slate-300 border-slate-700/70 hover:text-white hover:border-slate-600'
              }`}
            >
              <Video className="w-3.5 h-3.5 text-purple-400" />
              <span className="hidden sm:inline">{isZenTour ? 'Zen Tour' : 'Tour'}</span>
            </button>
          )}

          {/* Audio Toggle & Volume Slider Popover */}
          <div className="relative flex items-center">
            <button
              onClick={handleToggleSound}
              onMouseEnter={() => setShowVolumeSlider(true)}
              title={isMuted ? 'Turn on relaxing aquarium ambient audio' : 'Mute aquarium audio'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
                !isMuted
                  ? 'bg-cyan-950/90 text-cyan-300 border-cyan-700 shadow-sm hover:bg-cyan-900'
                  : 'bg-slate-900/85 text-slate-400 border-slate-700/70 hover:text-slate-200 hover:border-slate-600'
              }`}
            >
              {!isMuted ? (
                <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>

            {showVolumeSlider && (
              <div
                onMouseLeave={() => setShowVolumeSlider(false)}
                className="absolute top-full right-0 mt-1.5 p-2.5 bg-slate-900/95 border border-slate-700 rounded-xl shadow-2xl flex items-center gap-2 z-30"
              >
                <VolumeX
                  className="w-3.5 h-3.5 text-slate-400 cursor-pointer hover:text-white"
                  onClick={() => {
                    if (!isMuted) handleToggleSound();
                  }}
                />
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.02"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-24 accent-cyan-400 cursor-pointer"
                />
                <Volume2
                  className="w-3.5 h-3.5 text-cyan-400 cursor-pointer hover:scale-110"
                  onClick={() => {
                    if (isMuted) handleToggleSound();
                  }}
                />
              </div>
            )}
          </div>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open GitHub repository"
            title="View Source & Research Documentation on GitHub"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/70 hover:border-slate-500 text-xs font-mono transition-all cursor-pointer shadow-sm"
          >
            <GitHubMark className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">GitHub</span>
          </a>

          {onOpenShortcuts && (
            <button
              onClick={onOpenShortcuts}
              title="Simulation Visual Guide & Keyboard Controls (Hotkey: ?)"
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/70 transition-all cursor-pointer shadow-sm"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="absolute top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
      {/* Brand & Concept */}
      <div className="flex items-center gap-3 bg-slate-900/90 px-4 py-2 rounded-xl border border-slate-700/60 shadow-lg pointer-events-auto">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-600 to-teal-400 flex items-center justify-center shadow-inner">
          <Fish className="w-5 h-5 text-slate-950 stroke-[2.2]" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-wide text-slate-100 font-['Space_Grotesk']">
              Chronos Aquarium
            </h1>
            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/60">
              4D Boids
            </span>
          </div>
          <p className="text-[11px] text-slate-400 font-['Plus_Jakarta_Sans']">
            2.5D Desk Environment &bull; GPU Light Scattering &bull; Glass Flora
          </p>
        </div>
        <button
          id="btn-toggle-header-hud"
          onClick={() => setIsExpanded(false)}
          title="Collapse Top HUD"
          className="ml-1 p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/70 transition-colors cursor-pointer"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>

      {/* Telemetry HUD Badges */}
      <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
        {/* FPS & Performance Diagnostics trigger */}
        <button
          onClick={onOpenBenchmark}
          title="Open Performance Benchmarking & Hitch Diagnostics (Hotkey: B)"
          className="flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-800/95 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-cyan-500/50 text-xs font-mono text-emerald-400 transition-all cursor-pointer group shadow-sm"
        >
          <Activity className="w-3.5 h-3.5 text-emerald-400 group-hover:scale-110 transition-transform" />
          <span>{stats.fps} FPS</span>
          <span className="text-[10px] text-cyan-400 opacity-60 group-hover:opacity-100 hidden sm:inline">⚡ Perf</span>
        </button>

        {/* Circadian Day/Night Diurnal Clock */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono shadow-sm ${circadianBadgeColor}`}
          title={`Circadian Diurnal Phase: ${((stats.dayNightPhase ?? 0.25) * 100).toFixed(0)}% (Cycle period: ${stats.dayNightPeriod ?? 60}s, ${stats.dayNightEnabled ? 'Auto-cycling' : 'Manual'})`}
        >
          <CircadianIcon className="w-3.5 h-3.5" />
          <span>{timeStr}</span>
          <span className="text-[10px] opacity-75">{circadianLabel}</span>
        </div>

        {/* Underwater Weather Telemetry Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono shadow-sm ${weatherBadgeClass}`}
          title={`Underwater Weather: ${stats.weatherLabel} • Intensity: ${Math.round(stats.weatherIntensity * 100)}% • ${stats.weatherAutoCycle ? 'Auto-Cycling' : 'Locked Regime'}`}
        >
          <WeatherIcon className="w-3.5 h-3.5" />
          <span>{stats.weatherLabel}</span>
          <span className="text-[10px] opacity-75 hidden xl:inline">
            {stats.weatherIntensity.toFixed(1)}x
          </span>
        </div>

        {/* 4D Temporal Coordinate */}
        <div className="flex items-center gap-1.5 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-cyan-800/60 text-xs font-mono text-cyan-300 shadow-sm">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span>T = {stats.currentTimeW.toFixed(1)} &tau;</span>
        </div>

        {/* Firefly Swarm Tide */}
        {stats.microCount > 0 && (
          <div
            className="flex items-center gap-1.5 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-lime-800/60 text-xs font-mono text-lime-300 shadow-sm"
            title={`Separate Firefly Population Cycle: ${stats.microCount} fireflies (Range: ${stats.fireflyMinCount}-${stats.fireflyMaxCount}, Period: ${stats.fireflyCyclePeriod}s)`}
          >
            <Sparkles className="w-3.5 h-3.5 text-lime-400" />
            <span className="text-lime-200">{stats.microCount}</span>
            <span className="text-[10px] text-lime-400/90">{swarmTrend}</span>
          </div>
        )}

        {/* Benthic Micro-Fauna Badge */}
        {stats.totalMicroFauna > 0 && (
          <div
            className="flex items-center gap-1.5 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-teal-800/60 text-xs font-mono text-teal-300 shadow-sm"
            title={`Micro-Fauna: ${stats.crabCount} Crabs, ${stats.snailCount} Snails, ${stats.shrimpCount} Ghost Shrimp, ${stats.medusaCount} Hydromedusae`}
          >
            <span className="text-sm leading-none">🦀</span>
            <span className="text-teal-200">{stats.totalMicroFauna}</span>
            <span className="text-[10px] text-teal-400/90 hidden xl:inline">Benthic</span>
          </div>
        )}

        {/* Population & Visibility */}
        <div className="flex items-center gap-1.5 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800 text-xs font-mono text-slate-300">
          <Eye className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {stats.visibleBoids} <span className="text-slate-500">/ {stats.totalBoids}</span>
          </span>
          <span className="text-[10px] text-slate-400 ml-0.5">visible</span>
        </div>

        {/* Multi-Scalar Breakdown */}
        <div className="hidden md:flex items-center gap-2 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800 text-[11px] font-mono">
          <span className="text-purple-300" title="Macro Pelagic Leviathans (Scale 2.7x-3.1x)">
            {stats.macroCount} Macro
          </span>
          <span className="text-slate-600">&bull;</span>
          <span className="text-cyan-300" title="Meso Schooling Teleosts (Scale 0.85x-1.25x)">
            {stats.mesoCount} Meso
          </span>
          <span className="text-slate-600">&bull;</span>
          <span className="text-lime-300" title="Micro-Firefly Bioluminescent Plankton (Scale 0.12x-0.24x)">
            {stats.microCount} Fireflies
          </span>
        </div>

        {/* Kuramoto Flash Coherence */}
        {stats.microCount > 0 && (
          <div className="hidden lg:flex items-center gap-1.5 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-lime-800/50 text-[11px] font-mono text-lime-300 shadow-sm" title="Kuramoto oscillator flash phase coherence parameter">
            <span className="w-2 h-2 rounded-full bg-lime-400 shadow-[0_0_6px_rgba(163,230,53,0.85)] inline-block" />
            <span>Sync: {Math.round(stats.kuramotoSync * 100)}%</span>
          </div>
        )}

        {/* Ecology Intelligence Inspector Modal Trigger */}
        {onOpenEcology && (
          <button
            id="btn-header-ecology"
            onClick={onOpenEcology}
            title="Inspect Artificial Ecology, Drives, Memory, Antics, and Ecological Epochs"
            className="flex items-center gap-1.5 bg-teal-950/90 hover:bg-teal-900/95 px-2.5 py-1.5 rounded-lg border border-teal-700/60 text-xs font-mono text-teal-300 transition-all cursor-pointer shadow-sm group"
          >
            <Brain className="w-3.5 h-3.5 text-teal-400 group-hover:scale-110 transition-transform" />
            <span>Ecology: {currentPhase}</span>
          </button>
        )}

        {/* Botanical Plant Morphology & Lifecycle Modal Trigger */}
        {onOpenBotanical && (
          <button
            id="btn-header-botanical"
            onClick={onOpenBotanical}
            title="Inspect Botanical Morphology, Splats, and Lifecycle Growth/Senescence Simulation"
            className="flex items-center gap-1.5 bg-emerald-950/90 hover:bg-emerald-900/95 px-2.5 py-1.5 rounded-lg border border-emerald-700/60 text-xs font-mono text-emerald-300 transition-all cursor-pointer shadow-sm group"
          >
            <Sprout className="w-3.5 h-3.5 text-emerald-400 group-hover:scale-110 transition-transform" />
            <span>Botanical Flora</span>
          </button>
        )}

        {/* Dynamic 4D Landscape Evolution Modal Trigger */}
        {onOpenLandscape && (
          <button
            id="btn-header-landscape"
            onClick={onOpenLandscape}
            title="Inspect Dynamic 4D Landscape Evolution, Geometry & Topology (Hotkey: G)"
            className="flex items-center gap-1.5 bg-amber-950/90 hover:bg-amber-900/95 px-2.5 py-1.5 rounded-lg border border-amber-700/60 text-xs font-mono text-amber-300 transition-all cursor-pointer shadow-sm group"
          >
            <Mountain className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform" />
            <span>4D Landscape</span>
          </button>
        )}

        {/* GPU Acceleration Tag */}
        <div className="hidden sm:flex items-center gap-1 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-400">
          <Cpu className="w-3 h-3 text-cyan-400" />
          <span>GPU Shaders</span>
        </div>

        {/* Screen Space Displacement (SSD) Refraction Badge */}
        <div
          className="hidden md:flex items-center gap-1 bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-teal-800/60 text-[11px] font-mono text-teal-300"
          title="Screen Space Displacement: Real-time fluid refraction, boid school wakes, and chromatic dispersion optics active"
        >
          <Waves className="w-3 h-3 text-teal-400" />
          <span>SSD Refraction</span>
        </div>

        {/* Camera Perspective Cycle Button */}
        {onCycleCameraPreset && (
          <button
            onClick={onCycleCameraPreset}
            title="Switch Camera Perspective Preset (Hotkey: V)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800/90 text-slate-300 hover:text-cyan-300 hover:border-cyan-700 text-xs font-mono transition-all cursor-pointer shadow-sm"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden md:inline">{cameraPresetName || 'View'}</span>
          </button>
        )}

        {/* Ambient Zen Cinematic Tour Toggle */}
        {onToggleZenTour && (
          <button
            onClick={onToggleZenTour}
            title={isZenTour ? 'Exit Zen Camera Tour (Hotkey: Z)' : 'Engage Ambient Zen Camera Tour (Hotkey: Z)'}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer shadow-sm ${
              isZenTour
                ? 'bg-purple-950/90 text-purple-200 border-purple-400 shadow-[0_0_12px_rgba(168,85,247,0.3)]'
                : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <Video className="w-3.5 h-3.5 text-purple-400" />
            <span className="hidden sm:inline">{isZenTour ? 'Zen Tour On' : 'Zen Tour'}</span>
          </button>
        )}

        {/* High-Res Snapshot Capture */}
        {onCaptureSnapshot && (
          <button
            onClick={onCaptureSnapshot}
            title="Capture High-Res Photo Snapshot (Hotkey: P)"
            className="flex items-center gap-1.5 bg-slate-900/80 hover:bg-slate-800/90 text-slate-300 hover:text-cyan-300 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-cyan-700 text-xs font-mono transition-all cursor-pointer shadow-sm"
          >
            <Camera className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Photo</span>
          </button>
        )}

        {/* Audio Toggle & Volume Slider Popover */}
        <div className="relative flex items-center">
          <button
            onClick={handleToggleSound}
            onMouseEnter={() => setShowVolumeSlider(true)}
            title={isMuted ? 'Turn on relaxing aquarium ambient audio' : 'Mute aquarium audio'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
              !isMuted
                ? 'bg-cyan-950/90 text-cyan-300 border-cyan-700 shadow-sm hover:bg-cyan-900'
                : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            {!isMuted ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>{Math.round(volume * 100)}%</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                <span>Audio Muted</span>
              </>
            )}
          </button>

          {/* Volume slider popover on hover or when expanded */}
          {showVolumeSlider && (
            <div
              onMouseLeave={() => setShowVolumeSlider(false)}
              className="absolute top-full right-0 mt-1.5 p-2.5 bg-slate-900/95 border border-slate-700 rounded-xl shadow-2xl flex items-center gap-2 z-30 animate-in fade-in duration-150"
            >
              <VolumeX
                className="w-3.5 h-3.5 text-slate-400 cursor-pointer hover:text-white"
                onClick={() => {
                  if (!isMuted) handleToggleSound();
                }}
              />
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-24 accent-cyan-400 cursor-pointer"
              />
              <Volume2
                className="w-3.5 h-3.5 text-cyan-400 cursor-pointer hover:scale-110"
                onClick={() => {
                  if (isMuted) handleToggleSound();
                }}
              />
            </div>
          )}
        </div>

        {/* GitHub Repository & Research Documentation Link */}
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open GitHub repository"
          title="View Source & Research Documentation on GitHub"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800/90 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-600 text-xs font-mono transition-all cursor-pointer shadow-sm"
        >
          <GitHubMark className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">GitHub</span>
        </a>

        {/* Simulation Guide & Keyboard Controls */}
        {onOpenShortcuts && (
          <button
            onClick={onOpenShortcuts}
            title="Simulation Visual Guide & Keyboard Controls (Hotkey: ?)"
            className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 hover:border-slate-700 transition-all cursor-pointer shadow-sm"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
