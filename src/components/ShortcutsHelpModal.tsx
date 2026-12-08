/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  BookOpen,
  CloudRain,
  Compass,
  ExternalLink,
  Fish,
  Keyboard,
  Layers,
  MousePointer,
  Sparkles,
  Sprout,
  Waves,
  X,
} from 'lucide-react';
import { GITHUB_REPO_URL } from './DeskHeader';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keyLabel: string;
  action: string;
  category: string;
}

const SHORTCUTS: ShortcutItem[] = [
  { keyLabel: 'Space', action: 'Toggle Simulation Play / Pause', category: 'Time & Physics' },
  { keyLabel: 'T', action: 'Toggle 4D Time Toolbar (Expand / Collapse)', category: 'Time & Physics' },
  { keyLabel: 'I', action: 'Inspect & Select Organism Tool', category: 'Interaction' },
  { keyLabel: 'F', action: 'Feed Flakes Tool (Surface Pellets)', category: 'Interaction' },
  { keyLabel: 'W', action: 'Substrate Wafer Tool (Benthic Crabs)', category: 'Interaction' },
  { keyLabel: 'C', action: 'Clean Glass Scrubber Tool', category: 'Interaction' },
  { keyLabel: 'S', action: 'Vortex Current Wand & Tap Glass', category: 'Interaction' },
  { keyLabel: 'D', action: '4D Chrono-Lens Spatial Time Window', category: 'Interaction' },
  { keyLabel: 'V', action: 'Cycle Camera Perspective (Frontal / Benthic / Corner / Canopy)', category: 'Camera & Visuals' },
  { keyLabel: 'Z', action: 'Toggle Ambient Zen Cinematic Tour', category: 'Camera & Visuals' },
  { keyLabel: 'H', action: 'Hide / Show HUD Overlay (Cinema Mode)', category: 'Camera & Visuals' },
  { keyLabel: 'P', action: 'Capture High-Res Photo Snapshot', category: 'Camera & Visuals' },
  { keyLabel: 'L', action: 'Toggle Wood Desk Reading Lamp', category: 'Lighting' },
  { keyLabel: '1', action: 'Daylight Lighting Preset', category: 'Lighting' },
  { keyLabel: '2', action: 'Sunset Lighting Preset', category: 'Lighting' },
  { keyLabel: '3', action: 'Bioluminescent Twilight Preset', category: 'Lighting' },
  { keyLabel: '4', action: 'Midnight Abyssal Preset', category: 'Lighting' },
  { keyLabel: 'B', action: 'Performance Benchmarking HUD', category: 'Diagnostics' },
  { keyLabel: 'E', action: 'Ecosystem Intelligence & Causal Ledger', category: 'Diagnostics' },
  { keyLabel: 'G', action: '4D Landscape Evolution, Geometry & Topology HUD', category: 'Diagnostics' },
  { keyLabel: 'Esc', action: 'Deselect Organism / Close Modals', category: 'General' },
];

const GUIDE_SECTIONS = [
  {
    id: '4d-time',
    title: '1. What "4D" Means — The Continuous w-Axis',
    icon: Compass,
    accent: 'text-cyan-300 border-cyan-800/60 bg-cyan-950/40',
    summary:
      'Think of the glass aquarium as a 3D observation window gliding along a 100-unit circular ocean track (w from 0 to 100).',
    points: [
      'Four Seamless Biomes: Sunlit Kelp Shallows (w=0), Tropical Reef Crest (w=25), Twilight Mineral Basin (w=50), and Abyssal Glow (w=75) blend smoothly as w advances.',
      'Temporal Echoes: Fish and plankton swimming in adjacent w-slices fade out smoothly or linger as translucent iridescent ghosts when Echoes are enabled.',
      '4D Chrono-Lens (Hotkey D): Drag a live refractive portal across the glass to look forward or backward in w and materialize hidden fish, sunken ruins, or vents inside the lens.',
    ],
  },
  {
    id: 'fish-morph',
    title: '2. Living Fish Morphology & Locomotion',
    icon: Fish,
    accent: 'text-sky-300 border-sky-800/60 bg-sky-950/40',
    summary:
      'Every fish is sculpted live from a single closed fusiform manifold using continuous Gielis & D’Arcy Thompson math—zero pasted-on eyes or separate fin meshes.',
    points: [
      'Sculpted Anatomy & Shading: Narrow caudal peduncles, forked tail lobes, dorsal/anal crests, and swept pectoral foils render with sunlit translucent fin membranes, operculum contours, and wet specular highlights.',
      'Lighthill Gaits & Bergmann-Iollo Burst-and-Coast: Four swimming modes (Thunniform, Mobuliform wing-waves, serene Sub-Carangiform burst-and-coast, and Amiiform disc-ripples) adjust tail cadence by Strouhal efficiency while vision-angle turning and wake-vortex drafting keep schools flowing gracefully.',
      'Natural Posture & Steering: Up-stabilized 3D heading smoothing prevents flips, centripetal banking leans fish into turns, curious explorers circle reefs or glass, and fish slide tangentially along tank walls.',
      'Mood Chromatophores: Skin pigments pale during rest, shimmer while foraging, flash brightly when startled, and grow trailing filaments in deep abyssal w-zones.',
    ],
  },
  {
    id: 'reef-fauna',
    title: '3. Reef Corals, Seaweed, Anemones & Soft-Body Fauna',
    icon: Sprout,
    accent: 'text-emerald-300 border-emerald-800/60 bg-emerald-950/40',
    summary:
      'Dozens of multi-scalar benthic and pelagic organisms inhabit every layer of the water column and seabed.',
    points: [
      '18 Reef Corals & 20 Seaweed Clumps: Seven coral growth forms (tables, staghorns, pillars, scrolls, organ-pipes, brain boulders, lacy fans) and six swaying kelp/seagrass forms react to currents, caustics, and night glow.',
      '30 Multi-Phenotype Anemones: Bubble-tip, crown, cerianthid tube, carpet, corkscrew, and abyssal pompom anemones sway with water currents and retract defensively when startled.',
      'Soft-Body Jellyfish & Comb Jellies: Hydromedusae contract via spring-damper mesoglea physics with 12 Verlet-simulated trailing tentacles; comb jellies drift with iridescent ciliary diffraction bands.',
      'Kuramoto Fireflies & Benthic Crew: Bioluminescent plankton synchronize flashes via coupled oscillators alongside tripod-gait crabs, glass-grazing snails, ghost shrimp, rift tube worms, and retracting sand garden eels.',
      '8 Taxonomic Marine Orders: Clickable nudibranch sea slugs, sea stars, brittle stars, fluted giant Tridacna clams (which snap shut when startled), pygmy seahorses, chromatophore-flashing dwarf cuttlefish, crinoid feather stars, and pelagic salp chains.',
    ],
  },
  {
    id: 'weather-geo',
    title: '4. Internal Waves, Underwater Weather, GPU Lava & 4D Geology',
    icon: CloudRain,
    accent: 'text-indigo-300 border-indigo-800/60 bg-indigo-950/40',
    summary:
      'Mode-1 internal waves, weather, submarine caldera lava, biogeochemistry, and 4D seabed topography are coupled into one live physical world.',
    points: [
      'Mode-1 Internal Waves: Divergence-free linear, weakly nonlinear, and soliton thermocline waves displace temperature, nutrients, and oxygen beneath stationary sunlight, form surface convergence slicks, and guide plankton guilds and foraging fish into wave troughs.',
      '6 Weather Regimes & GPU Lava Flow: Weather cycles from Clear Calm through Surface Squalls and Silt Squalls, while a real-time GPU Bingham-plastic solver erupts glowing basaltic lava from the volcanic caldera spillway into cooling solidified levees.',
      '16 Evolving Landmarks & Volumetric Optics: Thermal smokers, limestone cleaning arches, caverns, basalt columns, and sunken monuments shift smoothly at 60 FPS alongside volumetric blooms, HDR highlight roll-off, and 6-layer Web Audio synthesis.',
      'Domain Ontology & Away-Mode Immersion: Explore the unified taxonomic/ecological graph inside Organism Dossiers or the Ecosystem HUD (E), or step away (18s idle / Zen Z) for a close-up tour framed by a subtle auto zoom-focus vignette.',
    ],
  },
];

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'guide' | 'controls'>('guide');

  if (!isOpen) return null;

  const categories = Array.from(new Set(SHORTCUTS.map((s) => s.category)));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200 select-none"
    >
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-800 flex items-center justify-center text-cyan-400">
              {activeTab === 'guide' ? <BookOpen className="w-4 h-4" /> : <Keyboard className="w-4 h-4" />}
            </div>
            <div>
              <h2 id="shortcuts-title" className="text-base font-semibold text-white font-['Space_Grotesk']">
                Simulation Guide &amp; Keyboard Controls
              </h2>
              <p className="text-xs text-slate-400 font-['Plus_Jakarta_Sans']">
                Understand what you are seeing and how Chronos Aquarium works
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-all cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 px-5 pt-3 pb-2 border-b border-slate-800/80 bg-slate-950/50">
          <button
            onClick={() => setActiveTab('guide')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all cursor-pointer border ${
              activeTab === 'guide'
                ? 'bg-cyan-950/90 text-cyan-300 border-cyan-700/70 shadow-sm'
                : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>How It Works &amp; Visual Guide</span>
          </button>
          <button
            onClick={() => setActiveTab('controls')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all cursor-pointer border ${
              activeTab === 'controls'
                ? 'bg-cyan-950/90 text-cyan-300 border-cyan-700/70 shadow-sm'
                : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Keyboard &amp; Mouse Controls</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 max-h-[66vh] overflow-y-auto space-y-4">
          {activeTab === 'guide' ? (
            <>
              {/* Quick Interaction Tip Banner */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/75 border border-slate-800 text-xs text-slate-300">
                <MousePointer className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-white">Try clicking directly in the tank:</span> Select any swimming fish, jellyfish, crab, coral, kelp clump, anemone, or sunken monument to open its live <span className="text-cyan-300">Organism Dossier</span>, or use the right-hand <span className="text-cyan-300">World Controls</span> drawer to change weather, tools, lighting, and populations.
                </div>
              </div>

              {/* Core Architecture Cards */}
              <div className="space-y-3">
                {GUIDE_SECTIONS.map((sec) => {
                  const Icon = sec.icon;
                  return (
                    <div
                      key={sec.id}
                      className="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800/90 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-md border flex items-center justify-center ${sec.accent}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <h3 className="text-xs font-semibold text-white font-['Space_Grotesk']">
                          {sec.title}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{sec.summary}</p>
                      <ul className="space-y-1.5 pl-1">
                        {sec.points.map((pt, idx) => (
                          <li key={idx} className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
                            <span className="text-cyan-500 mt-1 shrink-0">&bull;</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>

              {/* Inspector HUDs Callout */}
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Layers className="w-3.5 h-3.5 text-teal-400" />
                  Deep Telemetry HUDs:
                </span>
                <span><kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px]">E</kbd> Cognitive Ecology, Domain Ontology &amp; Causal Ledger</span>
                <span><kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px]">G</kbd> 4D Terrain &amp; Topology</span>
                <span><kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 font-mono text-[10px]">B</kbd> 60 FPS Benchmarks</span>
              </div>
            </>
          ) : (
            categories.map((cat) => (
              <div key={cat} className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400/90 font-semibold block">
                  {cat}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {SHORTCUTS.filter((s) => s.category === cat).map((s) => (
                    <div
                      key={s.keyLabel}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs"
                    >
                      <span className="text-slate-300 pr-2">{s.action}</span>
                      <kbd className="px-2 py-0.5 rounded-md bg-slate-800 text-cyan-300 font-mono text-[11px] border border-slate-700 shadow-sm shrink-0">
                        {s.keyLabel}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <Waves className="w-3.5 h-3.5 text-cyan-400" />
            <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px]">?</kbd> anytime to reopen this guide</span>
          </span>
          <div className="flex items-center gap-2">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 hover:text-cyan-300 transition-all font-mono text-[11px]"
            >
              <span>GitHub Docs &amp; Repo</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all cursor-pointer font-medium"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
