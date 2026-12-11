/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { BoidSimulation4D } from './simulation/boids4D';
import { ProceduralFloraSimulation } from './simulation/flora';
import { DeskHeader } from './components/DeskHeader';
import { TemporalTimeline } from './components/TemporalTimeline';
import { AquariumControls } from './components/AquariumControls';
import { FloraOverlay } from './components/FloraOverlay';
import { BenchmarkPanel } from './components/BenchmarkPanel';
import { BotanicalPanel } from './components/BotanicalPanel';
import { EcosystemInspectorModal } from './components/EcosystemInspectorModal';
import { LandscapeInspectorModal } from './components/LandscapeInspectorModal';
import { OrganismDossierCard } from './components/OrganismDossierCard';
import { ShortcutsHelpModal } from './components/ShortcutsHelpModal';
import { EcologySimulation } from './simulation/EcologySimulation';
import { AquariumSceneManager, CameraPreset, CAMERA_PRESETS } from './rendering/aquariumScene';
import { InspectedOrganism, InteractionTool, LightingPreset, SimulationStats } from './types';
import {
  DEFAULT_PROJECTION_CONFIG,
  SliceProjectionMode,
  SliceSelectionRule,
} from './space/Projection4D';
import { CANONICAL_LAMBDA_W } from './space/Metric4D';

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  // Core Simulation Singletons
  const [boidSim] = useState(() => new BoidSimulation4D(3, 190, 240));
  const [floraSim] = useState(() => new ProceduralFloraSimulation(1024, 512));
  const [ecologySim] = useState(() => new EcologySimulation());
  const [sceneManager, setSceneManager] = useState<AquariumSceneManager | null>(null);
  const [sceneStartupError, setSceneStartupError] = useState<string | null>(null);

  // App UI State (starts collapsed for maximum immersion)
  const [currentTool, setCurrentTool] = useState<InteractionTool>('inspect');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('daylight');
  const [deskLampOn, setDeskLampOn] = useState<boolean>(true);
  const [isHeaderExpanded, setIsHeaderExpanded] = useState<boolean>(false);
  const [isControlsOpen, setIsControlsOpen] = useState<boolean>(false);
  const [isTimeToolbarExpanded, setIsTimeToolbarExpanded] = useState<boolean>(false);
  const [isHudHidden, setIsHudHidden] = useState<boolean>(false);
  const manualHudHiddenRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const isPassiveModeRef = useRef<boolean>(false);

  const [currentTimeW, setCurrentTimeW] = useState<number>(50.0);
  const [timeDirection, setTimeDirection] = useState<number>(1);
  const [timeSpeed, setTimeSpeed] = useState<number>(0.45);
  const [showEchoes, setShowEchoes] = useState<boolean>(false);
  const [projectionMode, setProjectionMode] = useState<SliceProjectionMode>(DEFAULT_PROJECTION_CONFIG.mode);
  const [sliceRule, setSliceRule] = useState<SliceSelectionRule>(DEFAULT_PROJECTION_CONFIG.selectionRule);
  const [sliceThicknessW, setSliceThicknessW] = useState<number>(DEFAULT_PROJECTION_CONFIG.sliceThicknessW);
  const [adjacentStepW, setAdjacentStepW] = useState<number>(DEFAULT_PROJECTION_CONFIG.adjacentStepW);
  const [comparisonOffsetW, setComparisonOffsetW] = useState<number>(DEFAULT_PROJECTION_CONFIG.comparisonOffsetW);
  const [lambdaW, setLambdaW] = useState<number>(CANONICAL_LAMBDA_W);
  const [showBenchmark, setShowBenchmark] = useState<boolean>(false);
  const [showBotanical, setShowBotanical] = useState<boolean>(false);
  const [showEcology, setShowEcology] = useState<boolean>(false);
  const [showLandscape, setShowLandscape] = useState<boolean>(false);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);

  // Organism Focus & Zen Camera State
  const [inspectedOrganism, setInspectedOrganism] = useState<InspectedOrganism | null>(null);
  const [isTrackingCamera, setIsTrackingCamera] = useState<boolean>(true);
  const [isZenTour, setIsZenTour] = useState<boolean>(false);
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset>('front');
  const [snapshotFlash, setSnapshotFlash] = useState<boolean>(false);

  // HUD Quick Hotkey Feedback Toast
  const [hotkeyToast, setHotkeyToast] = useState<{ key: string; label: string } | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);

  const anyModalOpen = showShortcuts || showBenchmark || showBotanical || showEcology || showLandscape;

  // Refs synced each render so global listeners & intervals never thrash or capture stale closures
  const currentToolRef = useRef<InteractionTool>(currentTool);
  currentToolRef.current = currentTool;
  const anyModalOpenRef = useRef<boolean>(anyModalOpen);
  anyModalOpenRef.current = anyModalOpen;
  const inspectedOrganismRef = useRef<InspectedOrganism | null>(inspectedOrganism);
  inspectedOrganismRef.current = inspectedOrganism;
  const timeDirectionRef = useRef<number>(timeDirection);
  timeDirectionRef.current = timeDirection;
  const isZenTourRef = useRef<boolean>(isZenTour);
  isZenTourRef.current = isZenTour;
  const modalStateRef = useRef({
    showShortcuts,
    showBenchmark,
    showBotanical,
    showEcology,
    showLandscape,
  });
  modalStateRef.current = {
    showShortcuts,
    showBenchmark,
    showBotanical,
    showEcology,
    showLandscape,
  };

  const showHotkeyFeedback = (key: string, label: string) => {
    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    setHotkeyToast({ key, label });
    toastTimeoutRef.current = window.setTimeout(() => {
      setHotkeyToast(null);
    }, 1800);
  };

  // Telemetry stats
  const [stats, setStats] = useState<SimulationStats>({
    fps: 60,
    totalBoids: 433,
    visibleBoids: 433,
    macroCount: 3,
    mesoCount: 190,
    microCount: 240,
    currentTimeW: 50.0,
    timeDirection: 1,
    timeSpeed: 0.45,
    algaeCoverage: 0,
    foodCount: 0,
    kuramotoSync: 0.85,
    dayNightPhase: 0.25,
    dayNightPeriod: 60,
    dayNightEnabled: true,
    fireflyCyclePhase: 0.0,
    fireflyCyclePeriod: 40,
    fireflyCycleEnabled: true,
    fireflyMinCount: 35,
    fireflyMaxCount: 420,
    crabCount: 4,
    snailCount: 4,
    shrimpCount: 6,
    medusaCount: 4,
    totalMicroFauna: 18,
    weatherType: 'calm',
    weatherLabel: 'Clear Calm',
    weatherIntensity: 1.0,
    weatherAutoCycle: true,
  });

  // Mount Three.js Scene
  useEffect(() => {
    if (!canvasContainerRef.current) return;

    let manager: AquariumSceneManager;
    try {
      manager = new AquariumSceneManager(
        canvasContainerRef.current,
        boidSim,
        floraSim,
        ecologySim
      );
      setSceneStartupError(null);
    } catch (error) {
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      console.error('[Chronos Aquarium] Scene initialisation failed:', error);
      setSceneStartupError(detail);
      return;
    }
    manager.onOrganismSelect = (org) => {
      setInspectedOrganism(org);
      if (org) {
        setCurrentTool('inspect');
      }
    };
    manager.onCameraPresetChange = (preset) => {
      setActiveCameraPreset(preset);
    };
    setSceneManager(manager);

    // Telemetry update interval (runs at 3 Hz to minimize React state churn)
    const intervalId = setInterval(() => {
      // Sync inspected organism telemetry live
      if (manager.trackedOrganism) {
        const live = manager.getInspectedOrganismLiveData(manager.trackedOrganism.id);
        if (live) setInspectedOrganism(live);
      }

      // Count visible fish and fireflies in current 4D time slice
      let visible = 0;
      const boids = boidSim.boids;
      for (let i = 0; i < boids.length; i++) {
        if (boids[i].temporalAlpha > 0.15) visible++;
      }
      const fireflies = boidSim.fireflies;
      for (let i = 0; i < fireflies.length; i++) {
        if (fireflies[i].temporalAlpha > 0.15) visible++;
      }

      setCurrentTimeW(boidSim.currentTimeW);

      setStats({
        fps: manager.currentFps,
        totalBoids: boidSim.boids.length + boidSim.fireflies.length,
        visibleBoids: visible,
        macroCount: boidSim.macroCount,
        mesoCount: boidSim.mesoCount,
        microCount: boidSim.fireflies.length,
        currentTimeW: boidSim.currentTimeW,
        timeDirection: boidSim.timeFlowDirection,
        timeSpeed: boidSim.timeSpeed,
        algaeCoverage: floraSim.coverage,
        foodCount: boidSim.foodPellets.length,
        kuramotoSync: boidSim.kuramotoSync,
        dayNightPhase: manager.dayNightCycle.currentPhase,
        dayNightPeriod: manager.dayNightCycle.periodSeconds,
        dayNightEnabled: manager.dayNightCycle.enabled,
        fireflyCyclePhase: boidSim.fireflyCycle.currentPhase,
        fireflyCyclePeriod: boidSim.fireflyCycle.periodSeconds,
        fireflyCycleEnabled: boidSim.fireflyCycle.enabled,
        fireflyMinCount: boidSim.fireflyCycle.minCount,
        fireflyMaxCount: boidSim.fireflyCycle.maxCount,
        crabCount: manager.microFaunaSim.config.crabs,
        snailCount: manager.microFaunaSim.config.snails,
        shrimpCount: manager.microFaunaSim.config.shrimp,
        medusaCount: manager.microFaunaSim.config.medusae,
        totalMicroFauna: manager.microFaunaSim.entities.length,
        weatherType: manager.weatherSystem.snapshot.activeWeather,
        weatherLabel: manager.weatherSystem.snapshot.label,
        weatherIntensity: manager.weatherSystem.snapshot.intensityScale,
        weatherAutoCycle: manager.weatherSystem.snapshot.autoCycle,
        projectionMode: boidSim.projectionConfig.mode,
        sliceThicknessW: boidSim.temporalWindow,
      });
    }, 300);

    return () => {
      clearInterval(intervalId);
      if (toastTimeoutRef.current) {
        window.clearTimeout(toastTimeoutRef.current);
        toastTimeoutRef.current = null;
      }
      manager.destroy();
    };
  }, [boidSim, floraSim, ecologySim]);

  // Handlers
  const handleSelectTool = (tool: InteractionTool) => {
    setCurrentTool(tool);
    sceneManager?.setEcologyDisturbance(tool === 'clean_glass' ? 0.6 : 0.0);
    if (tool === 'chrono_lens') {
      sceneManager?.setChronoLensAtScreen(window.innerWidth * 0.45, window.innerHeight * 0.5, true);
    } else {
      sceneManager?.setChronoLensAtScreen(0, 0, false);
    }
  };

  const handleSelectLighting = (preset: LightingPreset) => {
    setLightingPreset(preset);
    if (sceneManager) {
      sceneManager.setLightingPreset(preset);
    }
  };

  const handleToggleDeskLamp = () => {
    if (sceneManager) {
      const newState = sceneManager.toggleDeskLamp();
      setDeskLampOn(newState);
    }
  };

  const handleScrubTime = (val: number) => {
    const wrapped = boidSim.scrubTimeW(val);
    setCurrentTimeW(wrapped);
    if (sceneManager) {
      sceneManager.landscapeSim.setTime4D(wrapped);
    }
  };

  const handleTogglePlay = (dir: number) => {
    const nextDir = boidSim.setTimeFlowDirection(dir);
    setTimeDirection(nextDir);
  };

  const handleSetSpeed = (speed: number) => {
    const clamped = boidSim.setTimeSpeed(speed);
    setTimeSpeed(clamped);
  };

  const handleToggleEchoes = () => {
    const next = boidSim.setTemporalEchoes(!showEchoes);
    setShowEchoes(next);
  };

  const handleProjectionModeChange = (mode: SliceProjectionMode) => {
    setProjectionMode(boidSim.setProjectionMode(mode));
  };

  const handleSliceRuleChange = (rule: SliceSelectionRule) => {
    setSliceRule(boidSim.setSliceSelectionRule(rule));
  };

  const handleSliceThicknessChange = (thicknessW: number) => {
    setSliceThicknessW(boidSim.setTemporalWindow(thicknessW));
  };

  const handleAdjacentStepChange = (stepW: number) => {
    setAdjacentStepW(boidSim.setAdjacentStepW(stepW));
  };

  const handleComparisonOffsetChange = (offsetW: number) => {
    setComparisonOffsetW(boidSim.setComparisonOffsetW(offsetW));
  };

  const handleLambdaWChange = (nextLambda: number) => {
    setLambdaW(boidSim.setTemporalWeight(nextLambda));
  };

  const handleInspectMismatchPair = (idA: string, idB: string) => {
    if (!sceneManager) return;
    sceneManager.inspectOrganismById(idA);
    sceneManager.setDiagnosticHighlightPair(idA, idB);
  };

  const handleToggleZenTour = () => {
    const next = sceneManager?.toggleZenTour() ?? !isZenTour;
    setIsZenTour(next);
    if (next) {
      setInspectedOrganism(null);
    }
  };

  const handleCycleCameraPreset = () => {
    if (sceneManager) {
      const next = sceneManager.cycleCameraPreset();
      setActiveCameraPreset(next);
      setIsZenTour(false);
    }
  };

  const handleCaptureSnapshot = () => {
    setSnapshotFlash(true);
    setTimeout(() => setSnapshotFlash(false), 220);
    sceneManager?.captureSnapshot();
  };

  const handleToggleTrackingCamera = () => {
    const next = !isTrackingCamera;
    setIsTrackingCamera(next);
    sceneManager?.setTrackingCamera(next);
  };

  const handleCloseDossier = () => {
    setInspectedOrganism(null);
    sceneManager?.clearInspectedOrganism();
  };

  // Immersive Idle Timer: auto-hide HUD after 10s, enter slow close-up tank tour after 18s
  useEffect(() => {
    const HUD_AUTO_HIDE_MS = 10_000;
    const PASSIVE_TOUR_IDLE_MS = 18_000;

    const wakeUserPresence = (fromKey?: string) => {
      lastActivityRef.current = performance.now();
      ecologySim.observer.recordInteraction();

      if (isPassiveModeRef.current) {
        isPassiveModeRef.current = false;
        sceneManager?.setPassiveMode(false);
        manualHudHiddenRef.current = false;
      }

      if (!manualHudHiddenRef.current && fromKey !== 'h') {
        setIsHudHidden(false);
      }
    };

    const onPointerDown = () => wakeUserPresence();
    const onWheel = () => wakeUserPresence();
    const onTouchStart = () => wakeUserPresence();
    const onPointerMove = (e: PointerEvent) => {
      const prev = lastPointerPosRef.current;
      if (!prev) {
        lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (dist > 4) {
        lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
        wakeUserPresence();
      }
    };
    const onActivityKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      wakeUserPresence(k);
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('wheel', onWheel, { passive: true, capture: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    window.addEventListener('keydown', onActivityKeyDown, true);

    const idleInterval = window.setInterval(() => {
      if (anyModalOpenRef.current) {
        lastActivityRef.current = performance.now();
        if (isPassiveModeRef.current) {
          isPassiveModeRef.current = false;
          sceneManager?.setPassiveMode(false);
        }
        return;
      }

      const elapsed = performance.now() - lastActivityRef.current;

      if (elapsed >= HUD_AUTO_HIDE_MS) {
        setIsHeaderExpanded(false);
        setIsControlsOpen(false);
        setIsTimeToolbarExpanded(false);
        setIsHudHidden(true);
      }

      if (elapsed >= PASSIVE_TOUR_IDLE_MS && sceneManager) {
        if (inspectedOrganismRef.current) {
          setInspectedOrganism(null);
          sceneManager.clearInspectedOrganism();
        }
        if (!isPassiveModeRef.current) {
          isPassiveModeRef.current = true;
          sceneManager.setPassiveMode(true);
        }
      }
    }, 500);

    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('touchstart', onTouchStart, true);
      window.removeEventListener('keydown', onActivityKeyDown, true);
      window.clearInterval(idleInterval);
    };
  }, [sceneManager, ecologySim]);

  // Keyboard shortcuts
  useEffect(() => {
    // Ensure window has focus when mounted
    try {
      window.focus();
    } catch {
      // ignore
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only ignore if the user is genuinely typing into a text field
      if (
        (e.target instanceof HTMLInputElement && ['text', 'search', 'email', 'password'].includes(e.target.type)) ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      const key = (e.key || '').toLowerCase();
      const code = e.code || '';

      // Spacebar: Play / Pause
      if (code === 'Space' || key === ' ' || key === 'spacebar') {
        e.preventDefault();
        const nextDir = timeDirectionRef.current === 0 ? 1 : 0;
        handleTogglePlay(nextDir);
        showHotkeyFeedback('SPACE', nextDir === 0 ? 'Simulation Paused' : 'Simulation Playing (1.0x)');
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
          document.activeElement.blur();
        }
        return;
      }

      // I: Inspect Tool
      if (key === 'i') {
        setCurrentTool('inspect');
        sceneManager?.setEcologyDisturbance(0.0);
        sceneManager?.setChronoLensAtScreen(0, 0, false);
        showHotkeyFeedback('I', 'Tool: Organism Inspector');
        return;
      }

      // F: Feed Flakes Tool + Spawn Flakes
      if (key === 'f') {
        setCurrentTool('feed');
        sceneManager?.setEcologyDisturbance(0.0);
        sceneManager?.setChronoLensAtScreen(0, 0, false);
        if (sceneManager) {
          sceneManager.dropFoodAtScreen(window.innerWidth / 2, window.innerHeight * 0.35);
        }
        showHotkeyFeedback('F', 'Feed Flakes (Flakes dropped)');
        return;
      }

      // W: Substrate Wafer Tool + Drop Wafer
      if (key === 'w') {
        setCurrentTool('wafer');
        sceneManager?.setEcologyDisturbance(0.0);
        sceneManager?.setChronoLensAtScreen(0, 0, false);
        if (sceneManager) {
          sceneManager.dropSubstrateWafer(0, 0);
        }
        showHotkeyFeedback('W', 'Substrate Wafer (Wafer dropped)');
        return;
      }

      // C: Clean Glass Tool
      if (key === 'c') {
        setCurrentTool('clean_glass');
        sceneManager?.setEcologyDisturbance(0.6);
        sceneManager?.setChronoLensAtScreen(0, 0, false);
        floraSim.cleanRadius(floraSim.width / 2, floraSim.height / 2, 80);
        showHotkeyFeedback('C', 'Clean Glass Scrubber');
        return;
      }

      // S: Stir Water Tool + Agitate Currents
      if (key === 's') {
        setCurrentTool('stir_water');
        sceneManager?.setEcologyDisturbance(0.0);
        sceneManager?.setChronoLensAtScreen(0, 0, false);
        if (sceneManager) {
          sceneManager.stirWaterAtScreen(window.innerWidth / 2, window.innerHeight / 2);
        }
        showHotkeyFeedback('S', 'Vortex Current Wand & Tap');
        return;
      }

      // D: 4D Chrono-Lens Spatial Time Window
      if (key === 'd') {
        setCurrentTool('chrono_lens');
        sceneManager?.setEcologyDisturbance(0.0);
        if (sceneManager) {
          sceneManager.setChronoLensAtScreen(window.innerWidth * 0.45, window.innerHeight * 0.5, true);
        }
        showHotkeyFeedback('D', '4D Chrono-Lens (Peek Past/Future)');
        return;
      }

      // V: Camera Perspective Preset
      if (key === 'v') {
        if (sceneManager) {
          const next = sceneManager.cycleCameraPreset();
          setActiveCameraPreset(next);
          setIsZenTour(false);
          showHotkeyFeedback('V', `Camera: ${CAMERA_PRESETS[next]?.name || next}`);
        }
        return;
      }

      // Z: Zen Cinematic Tour
      if (key === 'z') {
        const next = sceneManager?.toggleZenTour() ?? !isZenTourRef.current;
        setIsZenTour(next);
        if (next) {
          setInspectedOrganism(null);
        }
        showHotkeyFeedback('Z', `Zen Cinematic Tour: ${next ? 'ON' : 'OFF'}`);
        return;
      }

      // P: High-Res Photo Snapshot
      if (key === 'p') {
        handleCaptureSnapshot();
        showHotkeyFeedback('P', 'High-Res Photo Snapshot Captured');
        return;
      }

      // L: Desk Reading Lamp
      if (key === 'l') {
        if (sceneManager) {
          const newState = sceneManager.toggleDeskLamp();
          setDeskLampOn(newState);
          showHotkeyFeedback('L', `Desk Reading Lamp: ${newState ? 'ON' : 'OFF'}`);
        }
        return;
      }

      // T: Toggle 4D Time Toolbar (Expand / Collapse)
      if (key === 't') {
        setIsTimeToolbarExpanded((prev) => {
          const next = !prev;
          showHotkeyFeedback('T', `4D Time Toolbar: ${next ? 'Expanded' : 'Collapsed'}`);
          return next;
        });
        return;
      }

      // 1 - 4: Lighting Presets
      if (key === '1' || code === 'Digit1' || code === 'Numpad1') {
        handleSelectLighting('daylight');
        showHotkeyFeedback('1', 'Lighting: Daylight');
        return;
      }
      if (key === '2' || code === 'Digit2' || code === 'Numpad2') {
        handleSelectLighting('sunset');
        showHotkeyFeedback('2', 'Lighting: Golden Sunset');
        return;
      }
      if (key === '3' || code === 'Digit3' || code === 'Numpad3') {
        handleSelectLighting('bioluminescent');
        showHotkeyFeedback('3', 'Lighting: Bioluminescent Deep');
        return;
      }
      if (key === '4' || code === 'Digit4' || code === 'Numpad4') {
        handleSelectLighting('midnight');
        showHotkeyFeedback('4', 'Lighting: Midnight Moon');
        return;
      }

      // B: Benchmark HUD
      if (key === 'b') {
        setShowBenchmark((prev) => {
          showHotkeyFeedback('B', `Benchmark Diagnostics HUD: ${!prev ? 'OPEN' : 'CLOSED'}`);
          return !prev;
        });
        return;
      }

      // E: Ecosystem Inspector HUD
      if (key === 'e') {
        setShowEcology((prev) => {
          showHotkeyFeedback('E', `Ecosystem Inspector: ${!prev ? 'OPEN' : 'CLOSED'}`);
          return !prev;
        });
        return;
      }

      // G: 4D Landscape Evolution, Geometry & Topology HUD
      if (key === 'g') {
        setShowLandscape((prev) => {
          showHotkeyFeedback('G', `4D Landscape Inspector: ${!prev ? 'OPEN' : 'CLOSED'}`);
          return !prev;
        });
        return;
      }

      // H: Toggle HUD visibility manually (Cinema Mode)
      if (key === 'h') {
        setIsHudHidden((prev) => {
          const next = !prev;
          manualHudHiddenRef.current = next;
          showHotkeyFeedback('H', next ? 'Cinema Mode: HUD Hidden' : 'HUD Overlay Restored');
          return next;
        });
        return;
      }

      // ? or /: Shortcuts Help
      if (key === '?' || key === '/' || code === 'Slash') {
        setShowShortcuts((prev) => !prev);
        return;
      }

      // Escape: Close active overlays
      if (key === 'escape' || code === 'Escape') {
        const modals = modalStateRef.current;
        if (inspectedOrganismRef.current) {
          handleCloseDossier();
        } else if (modals.showShortcuts) {
          setShowShortcuts(false);
        } else if (modals.showBenchmark) {
          setShowBenchmark(false);
        } else if (modals.showBotanical) {
          setShowBotanical(false);
        } else if (modals.showEcology) {
          setShowEcology(false);
        } else if (modals.showLandscape) {
          setShowLandscape(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [sceneManager, floraSim]);

  return (
    <main
      tabIndex={0}
      onPointerDown={() => {
        try {
          window.focus();
        } catch {
          // ignore
        }
      }}
      className="relative w-screen h-screen overflow-hidden bg-slate-950 select-none focus:outline-none"
    >
      {/* Three.js 2.5D Canvas Viewport */}
      <div ref={canvasContainerRef} className="absolute inset-0 w-full h-full" />
      {sceneStartupError && (
        <section
          role="alert"
          className="absolute inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-6 text-slate-100"
        >
          <div className="w-full max-w-2xl rounded-lg border border-rose-500/40 bg-slate-900 p-6 shadow-2xl">
            <h1 className="text-lg font-semibold text-rose-300">Aquarium initialisation failed</h1>
            <p className="mt-2 text-sm text-slate-300">
              The application loaded, but its Three.js scene could not be created. The diagnostic below identifies the startup failure.
            </p>
            <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-black/40 p-3 text-xs text-rose-100">{sceneStartupError}</pre>
          </div>
        </section>
      )}

      {/* Interactive Flora Cleaning & Feeding Touch/Click Overlay */}
      <FloraOverlay
        currentTool={currentTool}
        floraSim={floraSim}
        sceneManager={sceneManager}
        isHudHidden={isHudHidden && !anyModalOpen}
      />

      {/* Immersive HUD Chrome Wrapper (collapsed on load, auto-hides during inactivity) */}
      <div
        className={`absolute inset-0 z-20 pointer-events-none transition-opacity duration-700 ${
          isHudHidden && !anyModalOpen ? 'opacity-0 [&_*]:!pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Top Header & Telemetry Badges */}
        <DeskHeader
          stats={stats}
          currentPhase={ecologySim.phaseEngine.currentPhase}
          isZenTour={isZenTour}
          cameraPresetName={CAMERA_PRESETS[activeCameraPreset]?.name}
          isExpanded={isHeaderExpanded}
          onToggleExpanded={setIsHeaderExpanded}
          onCycleCameraPreset={handleCycleCameraPreset}
          onToggleZenTour={handleToggleZenTour}
          onCaptureSnapshot={handleCaptureSnapshot}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onOpenBenchmark={() => setShowBenchmark(true)}
          onOpenBotanical={() => setShowBotanical(true)}
          onOpenEcology={() => setShowEcology(true)}
          onOpenLandscape={() => setShowLandscape(true)}
        />

        {/* Interactive Controls & Settings */}
        <AquariumControls
          currentTool={currentTool}
          onSelectTool={handleSelectTool}
          lightingPreset={lightingPreset}
          onSelectLighting={handleSelectLighting}
          deskLampOn={deskLampOn}
          onToggleDeskLamp={handleToggleDeskLamp}
          boidSim={boidSim}
          floraSim={floraSim}
          sceneManager={sceneManager}
          isOpen={isControlsOpen}
          onToggleOpen={setIsControlsOpen}
        />

        {/* Bottom 4D Temporal Timeline (Collapsed by default) */}
        <TemporalTimeline
          boidSim={boidSim}
          currentTimeW={currentTimeW}
          timeDirection={timeDirection}
          timeSpeed={timeSpeed}
          showEchoes={showEchoes}
          onScrubTime={handleScrubTime}
          onTogglePlay={handleTogglePlay}
          onSetSpeed={handleSetSpeed}
          onToggleEchoes={handleToggleEchoes}
          projectionMode={projectionMode}
          sliceRule={sliceRule}
          sliceThicknessW={sliceThicknessW}
          adjacentStepW={adjacentStepW}
          comparisonOffsetW={comparisonOffsetW}
          lambdaW={lambdaW}
          onSetProjectionMode={handleProjectionModeChange}
          onSetSliceRule={handleSliceRuleChange}
          onSetSliceThicknessW={handleSliceThicknessChange}
          onSetAdjacentStepW={handleAdjacentStepChange}
          onSetComparisonOffsetW={handleComparisonOffsetChange}
          onSetLambdaW={handleLambdaWChange}
          onInspectMismatchPair={handleInspectMismatchPair}
          isExpanded={isTimeToolbarExpanded}
          onToggleExpanded={setIsTimeToolbarExpanded}
        />

        {/* Live Organism Dossier Card HUD */}
        <OrganismDossierCard
          organism={inspectedOrganism}
          onClose={handleCloseDossier}
          isTrackingCamera={isTrackingCamera}
          onToggleTrackingCamera={handleToggleTrackingCamera}
          sceneManager={sceneManager}
          onHighlightPair={(idA, idB) => sceneManager?.setDiagnosticHighlightPair(idA, idB)}
        />
      </div>

      {/* Keyboard Shortcuts & Controls Modal */}
      <ShortcutsHelpModal
        isOpen={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />

      {/* Botanical Plant Morphology & Lifecycle Management HUD */}
      <BotanicalPanel
        isOpen={showBotanical}
        onClose={() => setShowBotanical(false)}
        lifecycleSim={sceneManager?.coralObjects?.plantLifecycleSim}
      />

      {/* Performance Benchmarking & Hitch Diagnostics HUD Modal */}
      <BenchmarkPanel
        isOpen={showBenchmark}
        onClose={() => setShowBenchmark(false)}
      />

      {/* Ecosystem Intelligence & Telemetry Inspector HUD */}
      <EcosystemInspectorModal
        isOpen={showEcology}
        onClose={() => setShowEcology(false)}
        ecologySim={ecologySim}
        sceneManager={sceneManager}
      />

      {/* Dynamic 4D Landscape Evolution, Geometry & Topology HUD */}
      <LandscapeInspectorModal
        isOpen={showLandscape}
        onClose={() => setShowLandscape(false)}
        landscapeSim={sceneManager?.landscapeSim}
      />

      {/* High-res camera shutter visual flash effect */}
      <div
        className={`absolute inset-0 bg-white transition-opacity duration-200 pointer-events-none z-50 ${
          snapshotFlash ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {/* Floating HUD Hotkey Confirmation Toast */}
      {hotkeyToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-900/95 border border-cyan-500/40 shadow-[0_0_24px_rgba(6,182,212,0.3)] text-white text-xs font-medium">
            <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700/60 font-mono text-[11px] font-bold">
              {hotkeyToast.key}
            </span>
            <span className="text-slate-200">{hotkeyToast.label}</span>
          </div>
        </div>
      )}

      {/* Subtle bottom room ambient vignette */}
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_120px_rgba(0,0,0,0.7)]" />
    </main>
  );
}
