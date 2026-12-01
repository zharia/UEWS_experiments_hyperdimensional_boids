/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UnderwaterWeatherType } from '../../types';

export interface UnderwaterWeatherProfile {
  id: UnderwaterWeatherType;
  label: string;
  shortLabel: string;
  description: string;
  flowAmplitudeX: number;
  flowAmplitudeY: number;
  flowAmplitudeZ: number;
  flowFrequencyHz: number;
  turbulenceBoost: number;
  turbidityBoost: number;
  surfaceChop: number;
  rainRippleRate: number;
  overcastDepth: number; // 0 = bright clear sun, 1 = deep overcast clouds
  thunderProbability: number; // events per second during peak storm
  snowDensityBoost: number; // additive particles
  snowFallSpeed: number; // downward settling speed
  snowSizeScale: number;
  benthicShearBoost: number;
  siltEmitRate: number; // saltation plumes per second
  biolumBoost: number;
  bloomBoost: number;
  causticModulation: number; // multiplier on surface caustics
  bubbleEffervescence: number; // extra vertical bubble/rain-entrainment rate
}

export const UNDERWATER_WEATHER_ORDER: readonly UnderwaterWeatherType[] = [
  'calm',
  'tidal_surge',
  'surface_storm',
  'marine_snow',
  'silt_squall',
  'biolum_bloom',
];

export const UNDERWATER_WEATHER_PROFILES: Record<UnderwaterWeatherType, UnderwaterWeatherProfile> = {
  calm: {
    id: 'calm',
    label: 'Clear Calm',
    shortLabel: 'Calm',
    description: 'Laminar currents, sunlit caustics, and tranquil surface ripples.',
    flowAmplitudeX: 0.03,
    flowAmplitudeY: 0.005,
    flowAmplitudeZ: 0.015,
    flowFrequencyHz: 0.16,
    turbulenceBoost: 0.0,
    turbidityBoost: 0.0,
    surfaceChop: 0.05,
    rainRippleRate: 0.0,
    overcastDepth: 0.0,
    thunderProbability: 0.0,
    snowDensityBoost: 0,
    snowFallSpeed: 0.015,
    snowSizeScale: 1.0,
    benthicShearBoost: 0.0,
    siltEmitRate: 0.0,
    biolumBoost: 0.0,
    bloomBoost: 0.0,
    causticModulation: 1.0,
    bubbleEffervescence: 0.0,
  },
  tidal_surge: {
    id: 'tidal_surge',
    label: 'Tidal Surge',
    shortLabel: 'Surge',
    description: 'Rhythmic cross-tank tidal sweeps bending kelp, corals, and anemones.',
    flowAmplitudeX: 0.42,
    flowAmplitudeY: 0.055,
    flowAmplitudeZ: 0.19,
    flowFrequencyHz: 0.48,
    turbulenceBoost: 0.34,
    turbidityBoost: 0.07,
    surfaceChop: 0.52,
    rainRippleRate: 0.0,
    overcastDepth: 0.14,
    thunderProbability: 0.0,
    snowDensityBoost: 95,
    snowFallSpeed: 0.025,
    snowSizeScale: 1.08,
    benthicShearBoost: 0.24,
    siltEmitRate: 1.6,
    biolumBoost: 0.08,
    bloomBoost: 0.04,
    causticModulation: 0.92,
    bubbleEffervescence: 0.35,
  },
  surface_storm: {
    id: 'surface_storm',
    label: 'Surface Squall',
    shortLabel: 'Squall',
    description: 'Raindrops dimpling the meniscus, drifting storm clouds, and muffled lightning flashes.',
    flowAmplitudeX: 0.28,
    flowAmplitudeY: 0.09,
    flowAmplitudeZ: 0.16,
    flowFrequencyHz: 0.72,
    turbulenceBoost: 0.48,
    turbidityBoost: 0.13,
    surfaceChop: 0.95,
    rainRippleRate: 7.5,
    overcastDepth: 0.48,
    thunderProbability: 0.22,
    snowDensityBoost: 150,
    snowFallSpeed: 0.18,
    snowSizeScale: 1.05,
    benthicShearBoost: 0.18,
    siltEmitRate: 1.1,
    biolumBoost: 0.12,
    bloomBoost: 0.02,
    causticModulation: 0.48,
    bubbleEffervescence: 0.95,
  },
  marine_snow: {
    id: 'marine_snow',
    label: 'Marine Snowfall',
    shortLabel: 'Snowfall',
    description: 'Luminous curtains of organic marine snow and micro-plankton drifting gently downward.',
    flowAmplitudeX: 0.06,
    flowAmplitudeY: -0.04,
    flowAmplitudeZ: 0.04,
    flowFrequencyHz: 0.22,
    turbulenceBoost: 0.10,
    turbidityBoost: 0.09,
    surfaceChop: 0.14,
    rainRippleRate: 0.0,
    overcastDepth: 0.22,
    thunderProbability: 0.0,
    snowDensityBoost: 245,
    snowFallSpeed: 0.34,
    snowSizeScale: 1.28,
    benthicShearBoost: 0.02,
    siltEmitRate: 0.0,
    biolumBoost: 0.24,
    bloomBoost: 0.16,
    causticModulation: 0.76,
    bubbleEffervescence: 0.05,
  },
  silt_squall: {
    id: 'silt_squall',
    label: 'Benthic Silt Squall',
    shortLabel: 'Silt Squall',
    description: 'Near-bed turbulent eddies lifting golden sand and mineral saltation plumes off dune crests.',
    flowAmplitudeX: 0.36,
    flowAmplitudeY: 0.04,
    flowAmplitudeZ: 0.24,
    flowFrequencyHz: 0.62,
    turbulenceBoost: 0.56,
    turbidityBoost: 0.24,
    surfaceChop: 0.34,
    rainRippleRate: 0.0,
    overcastDepth: 0.26,
    thunderProbability: 0.0,
    snowDensityBoost: 185,
    snowFallSpeed: 0.05,
    snowSizeScale: 1.22,
    benthicShearBoost: 0.68,
    siltEmitRate: 5.5,
    biolumBoost: 0.05,
    bloomBoost: 0.05,
    causticModulation: 0.58,
    bubbleEffervescence: 0.15,
  },
  biolum_bloom: {
    id: 'biolum_bloom',
    label: 'Bioluminescent Current',
    shortLabel: 'Biolum',
    description: 'Swirling plankton eddies charged with cyan-emerald bioluminescence and nocturnal shimmer.',
    flowAmplitudeX: 0.18,
    flowAmplitudeY: 0.04,
    flowAmplitudeZ: 0.14,
    flowFrequencyHz: 0.38,
    turbulenceBoost: 0.26,
    turbidityBoost: 0.06,
    surfaceChop: 0.28,
    rainRippleRate: 0.0,
    overcastDepth: 0.32,
    thunderProbability: 0.0,
    snowDensityBoost: 210,
    snowFallSpeed: -0.02,
    snowSizeScale: 1.15,
    benthicShearBoost: 0.12,
    siltEmitRate: 0.4,
    biolumBoost: 0.85,
    bloomBoost: 0.28,
    causticModulation: 0.68,
    bubbleEffervescence: 0.20,
  },
};

export interface UnderwaterWeatherSnapshot {
  activeWeather: UnderwaterWeatherType;
  targetWeather: UnderwaterWeatherType;
  label: string;
  shortLabel: string;
  intensityScale: number;
  autoCycle: boolean;
  cyclePeriodSeconds: number;
  cycleElapsed: number;
  surgeFlowX: number;
  surgeFlowY: number;
  surgeFlowZ: number;
  turbulenceBoost: number;
  turbidityBoost: number;
  surfaceChop: number;
  rainRippleRate: number;
  cloudFlicker: number;
  thunderFlash: number;
  snowDensityBoost: number;
  snowFallSpeed: number;
  snowSizeScale: number;
  benthicShearBoost: number;
  siltEmitRate: number;
  biolumBoost: number;
  bloomBoost: number;
  causticModulation: number;
  bubbleEffervescence: number;
  particleMode: 'snow' | 'storm' | 'silt' | 'biolum';
  thunderJustTriggered: boolean;
}

/**
 * Authoritative Hydro-Meteorological Underwater Weather Engine.
 *
 * Produces zero-allocation smoothed snapshots combining macro weather regimes,
 * oscillating tidal surges, overcast cloud modulation, distant lightning flashes,
 * raindrop impact budgets, marine snowfall, and benthic silt squall drivers.
 */
export class UnderwaterWeatherSystem {
  public targetWeather: UnderwaterWeatherType = 'calm';
  public autoCycle: boolean = true;
  public cyclePeriodSeconds: number = 55.0;
  public intensityScale: number = 1.0;

  private cycleIndex: number = 0;
  private cycleTimer: number = 0;
  private thunderFlashValue: number = 0;
  private thunderCooldown: number = 2.0;
  private rngState: number = 42019;

  // Smoothed state accumulators (zero-allocation hysteresis)
  private curFlowAmpX = 0.03;
  private curFlowAmpY = 0.005;
  private curFlowAmpZ = 0.015;
  private curFlowFreq = 0.16;
  private curTurbBoost = 0.0;
  private curTurbidityBoost = 0.0;
  private curSurfaceChop = 0.05;
  private curRainRate = 0.0;
  private curOvercast = 0.0;
  private curThunderProb = 0.0;
  private curSnowDensity = 0.0;
  private curSnowFallSpeed = 0.015;
  private curSnowSize = 1.0;
  private curShearBoost = 0.0;
  private curSiltRate = 0.0;
  private curBiolumBoost = 0.0;
  private curBloomBoost = 0.0;
  private curCausticMod = 1.0;
  private curBubbleEff = 0.0;

  public readonly snapshot: UnderwaterWeatherSnapshot;

  constructor(initialWeather: UnderwaterWeatherType = 'calm', autoCycle: boolean = true) {
    this.targetWeather = initialWeather;
    this.autoCycle = autoCycle;
    const idx = UNDERWATER_WEATHER_ORDER.indexOf(initialWeather);
    this.cycleIndex = idx >= 0 ? idx : 0;

    const profile = UNDERWATER_WEATHER_PROFILES[initialWeather];
    this.snapToProfile(profile);

    this.snapshot = {
      activeWeather: initialWeather,
      targetWeather: initialWeather,
      label: profile.label,
      shortLabel: profile.shortLabel,
      intensityScale: this.intensityScale,
      autoCycle: this.autoCycle,
      cyclePeriodSeconds: this.cyclePeriodSeconds,
      cycleElapsed: 0,
      surgeFlowX: 0,
      surgeFlowY: 0,
      surgeFlowZ: 0,
      turbulenceBoost: profile.turbulenceBoost,
      turbidityBoost: profile.turbidityBoost,
      surfaceChop: profile.surfaceChop,
      rainRippleRate: profile.rainRippleRate,
      cloudFlicker: 1.0,
      thunderFlash: 0.0,
      snowDensityBoost: profile.snowDensityBoost,
      snowFallSpeed: profile.snowFallSpeed,
      snowSizeScale: profile.snowSizeScale,
      benthicShearBoost: profile.benthicShearBoost,
      siltEmitRate: profile.siltEmitRate,
      biolumBoost: profile.biolumBoost,
      bloomBoost: profile.bloomBoost,
      causticModulation: profile.causticModulation,
      bubbleEffervescence: profile.bubbleEffervescence,
      particleMode: 'snow',
      thunderJustTriggered: false,
    };
  }

  private snapToProfile(p: UnderwaterWeatherProfile): void {
    this.curFlowAmpX = p.flowAmplitudeX;
    this.curFlowAmpY = p.flowAmplitudeY;
    this.curFlowAmpZ = p.flowAmplitudeZ;
    this.curFlowFreq = p.flowFrequencyHz;
    this.curTurbBoost = p.turbulenceBoost;
    this.curTurbidityBoost = p.turbidityBoost;
    this.curSurfaceChop = p.surfaceChop;
    this.curRainRate = p.rainRippleRate;
    this.curOvercast = p.overcastDepth;
    this.curThunderProb = p.thunderProbability;
    this.curSnowDensity = p.snowDensityBoost;
    this.curSnowFallSpeed = p.snowFallSpeed;
    this.curSnowSize = p.snowSizeScale;
    this.curShearBoost = p.benthicShearBoost;
    this.curSiltRate = p.siltEmitRate;
    this.curBiolumBoost = p.biolumBoost;
    this.curBloomBoost = p.bloomBoost;
    this.curCausticMod = p.causticModulation;
    this.curBubbleEff = p.bubbleEffervescence;
  }

  private nextRand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  public setWeather(weather: UnderwaterWeatherType, disableAutoCycle: boolean = true): void {
    this.targetWeather = weather;
    const idx = UNDERWATER_WEATHER_ORDER.indexOf(weather);
    if (idx >= 0) this.cycleIndex = idx;
    this.cycleTimer = 0;
    if (disableAutoCycle) {
      this.autoCycle = false;
    }
    const p = UNDERWATER_WEATHER_PROFILES[weather];
    this.snapshot.targetWeather = weather;
    this.snapshot.activeWeather = weather;
    this.snapshot.label = p.label;
    this.snapshot.shortLabel = p.shortLabel;
    this.snapshot.autoCycle = this.autoCycle;
  }

  public setAutoCycle(enabled: boolean): void {
    this.autoCycle = enabled;
    this.snapshot.autoCycle = enabled;
  }

  public setCyclePeriod(seconds: number): void {
    this.cyclePeriodSeconds = Math.max(15, Math.min(240, seconds));
    this.snapshot.cyclePeriodSeconds = this.cyclePeriodSeconds;
  }

  public setIntensityScale(scale: number): void {
    this.intensityScale = Math.max(0.2, Math.min(1.5, scale));
    this.snapshot.intensityScale = this.intensityScale;
  }

  public cycleNextWeather(): UnderwaterWeatherType {
    this.cycleIndex = (this.cycleIndex + 1) % UNDERWATER_WEATHER_ORDER.length;
    const next = UNDERWATER_WEATHER_ORDER[this.cycleIndex];
    this.setWeather(next, false);
    return next;
  }

  public update(dt: number, elapsedTime: number): UnderwaterWeatherSnapshot {
    const safeDt = Math.max(0, Math.min(0.1, dt));

    // 1. Optional automatic hydro-meteorological cycling
    if (this.autoCycle && this.cyclePeriodSeconds > 0) {
      this.cycleTimer += safeDt;
      if (this.cycleTimer >= this.cyclePeriodSeconds) {
        this.cycleTimer -= this.cyclePeriodSeconds;
        this.cycleIndex = (this.cycleIndex + 1) % UNDERWATER_WEATHER_ORDER.length;
        this.targetWeather = UNDERWATER_WEATHER_ORDER[this.cycleIndex];
      }
    }

    const target = UNDERWATER_WEATHER_PROFILES[this.targetWeather];
    const scale = this.intensityScale;
    const alpha = 1.0 - Math.exp(-safeDt / 2.2);

    // Smoothly interpolate all weather drivers
    this.curFlowAmpX += (target.flowAmplitudeX * scale - this.curFlowAmpX) * alpha;
    this.curFlowAmpY += (target.flowAmplitudeY * scale - this.curFlowAmpY) * alpha;
    this.curFlowAmpZ += (target.flowAmplitudeZ * scale - this.curFlowAmpZ) * alpha;
    this.curFlowFreq += (target.flowFrequencyHz - this.curFlowFreq) * alpha;
    this.curTurbBoost += (target.turbulenceBoost * scale - this.curTurbBoost) * alpha;
    this.curTurbidityBoost += (target.turbidityBoost * scale - this.curTurbidityBoost) * alpha;
    this.curSurfaceChop += (target.surfaceChop * scale - this.curSurfaceChop) * alpha;
    this.curRainRate += (target.rainRippleRate * scale - this.curRainRate) * alpha;
    this.curOvercast += (Math.min(0.82, target.overcastDepth * scale) - this.curOvercast) * alpha;
    this.curThunderProb += (target.thunderProbability * scale - this.curThunderProb) * alpha;
    this.curSnowDensity += (target.snowDensityBoost * scale - this.curSnowDensity) * alpha;
    this.curSnowFallSpeed += (target.snowFallSpeed * (0.7 + 0.3 * scale) - this.curSnowFallSpeed) * alpha;
    this.curSnowSize += ((1.0 + (target.snowSizeScale - 1.0) * scale) - this.curSnowSize) * alpha;
    this.curShearBoost += (target.benthicShearBoost * scale - this.curShearBoost) * alpha;
    this.curSiltRate += (target.siltEmitRate * scale - this.curSiltRate) * alpha;
    this.curBiolumBoost += (target.biolumBoost * scale - this.curBiolumBoost) * alpha;
    this.curBloomBoost += (target.bloomBoost * scale - this.curBloomBoost) * alpha;
    const targetCaustic = Math.max(0.28, 1.0 - (1.0 - target.causticModulation) * scale);
    this.curCausticMod += (targetCaustic - this.curCausticMod) * alpha;
    this.curBubbleEff += (target.bubbleEffervescence * scale - this.curBubbleEff) * alpha;

    // 2. Multi-harmonic hydrodynamic surge wave
    const omega = this.curFlowFreq * Math.PI * 2.0;
    const surgeMain = Math.sin(elapsedTime * omega) * 0.72 + Math.sin(elapsedTime * omega * 0.43 + 1.1) * 0.28;
    const surgeCross = Math.cos(elapsedTime * omega * 0.81 + 0.6) * 0.75 + Math.sin(elapsedTime * omega * 1.37) * 0.25;
    const surgeVert = Math.sin(elapsedTime * omega * 1.15 + 2.0);

    // 3. Passing storm cloud shadow modulation
    const cloudBand =
      0.5 +
      0.5 *
        (Math.sin(elapsedTime * 0.38) * 0.6 +
          Math.cos(elapsedTime * 0.83 + 1.4) * 0.4);
    const cloudFlicker = Math.max(0.32, 1.0 - this.curOvercast * (0.45 + 0.55 * cloudBand));

    // 4. Distant surface lightning / atmospheric sheet flash during squalls
    let thunderJustTriggered = false;
    this.thunderFlashValue *= Math.exp(-safeDt * 5.2);
    if (this.thunderFlashValue < 0.002) this.thunderFlashValue = 0;

    if (this.thunderCooldown > 0) {
      this.thunderCooldown = Math.max(0, this.thunderCooldown - safeDt);
    } else if (this.curThunderProb > 0.02 && safeDt > 0) {
      if (this.nextRand() < this.curThunderProb * safeDt) {
        this.thunderFlashValue = Math.min(1.0, 0.55 + this.nextRand() * 0.45);
        this.thunderCooldown = 2.8 + this.nextRand() * 4.5;
        thunderJustTriggered = true;
      }
    }

    // Derive primary visual particle mode from current weather
    let particleMode: UnderwaterWeatherSnapshot['particleMode'] = 'snow';
    if (this.targetWeather === 'surface_storm') particleMode = 'storm';
    else if (this.targetWeather === 'silt_squall') particleMode = 'silt';
    else if (this.targetWeather === 'biolum_bloom') particleMode = 'biolum';

    // Populate zero-allocation snapshot
    const snap = this.snapshot;
    snap.activeWeather = this.targetWeather;
    snap.targetWeather = this.targetWeather;
    snap.label = target.label;
    snap.shortLabel = target.shortLabel;
    snap.intensityScale = this.intensityScale;
    snap.autoCycle = this.autoCycle;
    snap.cyclePeriodSeconds = this.cyclePeriodSeconds;
    snap.cycleElapsed = this.cycleTimer;
    snap.surgeFlowX = this.curFlowAmpX * surgeMain;
    snap.surgeFlowY = this.curFlowAmpY * surgeVert;
    snap.surgeFlowZ = this.curFlowAmpZ * surgeCross;
    snap.turbulenceBoost = this.curTurbBoost;
    snap.turbidityBoost = this.curTurbidityBoost;
    snap.surfaceChop = this.curSurfaceChop;
    snap.rainRippleRate = this.curRainRate;
    snap.cloudFlicker = cloudFlicker;
    snap.thunderFlash = this.thunderFlashValue;
    snap.snowDensityBoost = this.curSnowDensity;
    snap.snowFallSpeed = this.curSnowFallSpeed;
    snap.snowSizeScale = this.curSnowSize;
    snap.benthicShearBoost = this.curShearBoost;
    snap.siltEmitRate = this.curSiltRate;
    snap.biolumBoost = this.curBiolumBoost;
    snap.bloomBoost = this.curBloomBoost;
    snap.causticModulation = this.curCausticMod;
    snap.bubbleEffervescence = this.curBubbleEff;
    snap.particleMode = particleMode;
    snap.thunderJustTriggered = thunderJustTriggered;

    return snap;
  }
}
