/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Authoritative Mode-1 Internal Wave Physics Engine
 * Based on Garwood, Musgrave, & Lucas (2020) "Life in Internal Waves" (Oceanography 33(3):38-49).
 *
 * Implements:
 * 1. Linear progressive Mode-1 waves (Box 1 Eq. 3), Weakly nonlinear cosine-squared depression waves
 *    (Eq. 4), and Solitary waves / solitons (Eq. 5).
 * 2. Exact divergence-free internal wave velocities (Eqs. 1 & 2):
 *      w_iw = -c * d(eta)/dx,   u_iw = c * d(eta)/dz
 *    with vertical Mode-1 eigenfunction phi(z) = sin(pi * depth / H).
 * 3. Surface convergence & capillary-damping surface slick banding above wave troughs (Ewing 1950a,b).
 * 4. Box 2 environmental fields:
 *      - Stationary depth-dependent solar irradiance Q_I(y) (Eq. 6)
 *      - Along-isopycnal deformed temperature Q_T(rho(y - eta)), nutrients Q_N, and oxygen Q_O2 (Eq. 7).
 */

export type InternalWaveMode = 'linear' | 'weakly_nonlinear' | 'soliton';

export interface InternalWaveSample {
  /** Vertical isopycnal displacement eta (positive upward, negative downward depression) */
  etaUp: number;
  /** Horizontal wave velocity along propagation axis (units/s) */
  uProp: number;
  /** Vertical wave velocity w_iw (units/s) */
  vy: number;
  /** 3D world-space wave velocity X */
  vx: number;
  /** 3D world-space wave velocity Z */
  vz: number;
  /** Unperturbed equilibrium Y coordinate for parcel currently at Y: y_eq = y - etaUp (Eq. 7) */
  isopycnalEquilibriumY: number;
  /** Surface horizontal convergence -d(u_prop)/dx (>0 ahead of trough) */
  surfaceConvergence: number;
  /** Offset plankton/surface-film trough concentration factor [0..1] (peaks above troughs) */
  troughConcentration: number;
  /** Normalized depth-only solar irradiance Q_I(y) in [0..1] (Eq. 6) */
  irradiance: number;
  /** Along-isopycnal temperature at (x, y, z, t) in degrees Celsius (Eq. 7) */
  temperature: number;
  /** Temperature anomaly relative to unperturbed depth T(y - etaUp) - T(y) */
  temperatureAnomaly: number;
  /** Along-isopycnal normalized nutrient concentration [0..1] */
  nutrients: number;
  /** Along-isopycnal dissolved oxygen (mg/L) */
  oxygen: number;
}

export interface InternalWaveConfig {
  minY?: number;
  maxY?: number;
  amplitude?: number;
  wavelength?: number;
  waveSpeed?: number;
  nonlinearity?: number;
  mode?: InternalWaveMode;
  propagationAngleRad?: number;
  solitonSharpness?: number;
}

export function createEmptyInternalWaveSample(): InternalWaveSample {
  return {
    etaUp: 0,
    uProp: 0,
    vy: 0,
    vx: 0,
    vz: 0,
    isopycnalEquilibriumY: 0,
    surfaceConvergence: 0,
    troughConcentration: 0.5,
    irradiance: 0.5,
    temperature: 24.0,
    temperatureAnomaly: 0,
    nutrients: 0.5,
    oxygen: 7.0,
  };
}

export interface InternalWaveHorizontalSample {
  phase: number;
  etaNorm: number;
  dEtaDxNorm: number;
  d2EtaDx2Norm: number;
  troughConcentration: number;
}

export interface InternalWaveVerticalSample {
  phi: number;
  dPhiDy: number;
}

export class InternalWaveField {
  public minY: number;
  public maxY: number;
  public readonly waterDepth: number;

  /** Maximum isopycnal displacement eta_max (world units, scaled to tank depth) */
  public amplitude: number;
  /** Horizontal wavelength lambda (world units) */
  public wavelength: number;
  /** Horizontal wave propagation speed c (world units / s) */
  public waveSpeed: number;
  /** Continuous blend [0 = pure linear Eq. 3, 1 = weakly nonlinear depression Eq. 4] */
  public nonlinearity: number;
  /** Explicit mathematical shape mode */
  public mode: InternalWaveMode;
  /** Propagation azimuth angle in XZ plane (radians, 0 = +X) */
  public propagationAngleRad: number;
  /** Width factor for solitary sech^2 wave packets */
  public solitonSharpness: number;

  // Derived cached propagation unit vector
  public propDirX: number = 1.0;
  public propDirZ: number = 0.0;
  private readonly horizontalScratch: InternalWaveHorizontalSample = {
    phase: 0,
    etaNorm: 0,
    dEtaDxNorm: 0,
    d2EtaDx2Norm: 0,
    troughConcentration: 0.5,
  };
  private readonly verticalScratch: InternalWaveVerticalSample = { phi: 0, dPhiDy: 0 };

  constructor(config: InternalWaveConfig = {}) {
    this.minY = config.minY ?? -6.78;
    this.maxY = config.maxY ?? 6.78;
    this.waterDepth = Math.max(1.0, this.maxY - this.minY);
    this.amplitude = config.amplitude ?? 1.35;
    this.wavelength = config.wavelength ?? 14.0;
    this.waveSpeed = config.waveSpeed ?? 0.55;
    this.mode = config.mode ?? 'weakly_nonlinear';
    this.nonlinearity = config.nonlinearity ?? (this.mode === 'linear' ? 0.0 : 0.65);
    this.propagationAngleRad = config.propagationAngleRad ?? 0.14;
    this.solitonSharpness = config.solitonSharpness ?? 1.65;
    this.updateDirectionCache();
  }

  public setPropagationAngle(angleRad: number): void {
    this.propagationAngleRad = angleRad;
    this.updateDirectionCache();
  }

  private updateDirectionCache(): void {
    this.propDirX = Math.cos(this.propagationAngleRad);
    this.propDirZ = Math.sin(this.propagationAngleRad);
  }

  public getWavenumber(): number {
    return (Math.PI * 2.0) / Math.max(2.0, this.wavelength);
  }

  public getAngularFrequency(): number {
    return this.getWavenumber() * this.waveSpeed;
  }

  /** Unperturbed stationary normalized irradiance Q_I(y) (Garwood Box 2 Eq. 6) */
  public sampleUnperturbedIrradiance(y: number): number {
    const depthNorm = Math.max(0.0, Math.min(1.0, (this.maxY - y) / this.waterDepth));
    // Type III exponential attenuation across water column
    return Math.exp(-2.1 * depthNorm);
  }

  /** Unperturbed temperature profile T_bar(y) in deg C (warmer near surface, cooler near floor) */
  public sampleUnperturbedTemperature(y: number): number {
    const depthNorm = Math.max(0.0, Math.min(1.0, (this.maxY - y) / this.waterDepth));
    return 25.8 - depthNorm * 3.4;
  }

  /** Unperturbed nutrient profile N_bar(y) [0..1] (higher in deep benthic water) */
  public sampleUnperturbedNutrients(y: number): number {
    const depthNorm = Math.max(0.0, Math.min(1.0, (this.maxY - y) / this.waterDepth));
    return 0.16 + 0.78 * Math.pow(depthNorm, 1.25);
  }

  /** Unperturbed dissolved oxygen O2_bar(y) in mg/L (higher near surface, lower near bed) */
  public sampleUnperturbedOxygen(y: number): number {
    const depthNorm = Math.max(0.0, Math.min(1.0, (this.maxY - y) / this.waterDepth));
    return 8.2 - depthNorm * 2.8;
  }

  /**
   * Evaluates internal wave kinematics and environmental anomalies at (x, y, z, time).
   * Zero-allocation via pre-allocated `out` sample object. Pass `false` for
   * includeThermodynamics when a transport kernel only needs kinematics and nutrients;
   * thermodynamic output fields are then set to zero.
   */
  /**
   * Precomputes the horizontal wave shape for a fixed (x, z, time).
   * Reuse the result for every vertical sample in the same grid column.
   */
  public prepareHorizontal(
    x: number,
    z: number,
    time: number,
    out: InternalWaveHorizontalSample
  ): InternalWaveHorizontalSample {
    const k = this.getWavenumber();
    const phase = k * (x * this.propDirX + z * this.propDirZ) - this.getAngularFrequency() * time;
    let etaNorm = 0;
    let dEtaDxNorm = 0;
    let d2EtaDx2Norm = 0;
    let troughConcentration = 0.5;

    if (this.mode === 'soliton') {
      const wrapped = ((((phase + Math.PI) % (Math.PI * 2.0)) + Math.PI * 2.0) % (Math.PI * 2.0)) - Math.PI;
      const scale = 0.5 * this.solitonSharpness;
      const arg = wrapped * scale;
      const ch = Math.cosh(arg);
      const sech2 = 1.0 / (ch * ch);
      const th = Math.tanh(arg);
      etaNorm = -sech2;
      dEtaDxNorm = 2.0 * sech2 * th * k * scale;
      d2EtaDx2Norm = 2.0 * (k * scale) * (k * scale) * sech2 * (sech2 - 2.0 * th * th);
      troughConcentration = Math.max(0.0, Math.min(1.0, sech2));
    } else {
      const nl = this.mode === 'linear' ? 0.0 : Math.max(0.0, Math.min(1.0, this.nonlinearity));
      const cosP = Math.cos(phase);
      const sinP = Math.sin(phase);
      const halfCos = Math.cos(phase * 0.5);
      const cos2 = halfCos * halfCos;
      const etaLin = 0.5 * cosP;
      const dEtaLinDx = -0.5 * k * sinP;
      const d2EtaLinDx2 = -0.5 * k * k * cosP;
      const etaWnl = -cos2;
      const dEtaWnlDx = 0.5 * k * sinP;
      const d2EtaWnlDx2 = 0.5 * k * k * cosP;
      etaNorm = etaLin + (etaWnl - etaLin) * nl;
      dEtaDxNorm = dEtaLinDx + (dEtaWnlDx - dEtaLinDx) * nl;
      d2EtaDx2Norm = d2EtaLinDx2 + (d2EtaWnlDx2 - d2EtaLinDx2) * nl;
      const linTrough = 0.5 - 0.5 * cosP;
      troughConcentration = Math.max(0.0, Math.min(1.0, linTrough + (cos2 - linTrough) * nl));
    }

    out.phase = phase;
    out.etaNorm = etaNorm;
    out.dEtaDxNorm = dEtaDxNorm;
    out.d2EtaDx2Norm = d2EtaDx2Norm;
    out.troughConcentration = troughConcentration;
    return out;
  }

  /** Precomputes the Mode-1 vertical eigenfunction for a fixed depth. */
  public prepareVertical(y: number, out: InternalWaveVerticalSample): InternalWaveVerticalSample {
    const depthNorm = Math.max(0.0, Math.min(1.0, (this.maxY - y) / this.waterDepth));
    const piDepth = Math.PI * depthNorm;
    out.phi = Math.sin(piDepth);
    out.dPhiDy = -(Math.PI / this.waterDepth) * Math.cos(piDepth);
    return out;
  }

  public evaluateAt(
    x: number,
    y: number,
    z: number,
    time: number,
    out: InternalWaveSample = createEmptyInternalWaveSample(),
    includeThermodynamics: boolean = true,
    preparedHorizontal?: InternalWaveHorizontalSample,
    preparedVertical?: InternalWaveVerticalSample
  ): InternalWaveSample {
    const H = this.waterDepth;
    const vertical = preparedVertical ?? this.prepareVertical(y, this.verticalScratch);
    const { phi, dPhiDy } = vertical;

    const horizontal = preparedHorizontal ?? this.prepareHorizontal(x, z, time, this.horizontalScratch);
    const { etaNorm, dEtaDxNorm, d2EtaDx2Norm, troughConcentration: troughConc } = horizontal;

    const A = this.amplitude;
    const c = this.waveSpeed;

    // Vertical isopycnal displacement eta (positive upward)
    const etaUp = A * phi * etaNorm;

    // Box 1 Eq. 1: w = -c * d(eta)/dx
    const vy = -c * A * phi * dEtaDxNorm;

    // Box 1 Eq. 2: u = c * d(eta)/dy
    const uProp = c * A * dPhiDy * etaNorm;
    const vx = uProp * this.propDirX;
    const vz = uProp * this.propDirZ;

    // Surface convergence -du/dx evaluated near upper boundary (-pi/H)
    const surfaceConvergence = -c * A * (-(Math.PI / H)) * dEtaDxNorm;
    void d2EtaDx2Norm; // kept conceptually aligned with trough curvature

    // Box 2 Eqs. 6 & 7
    const eqY = Math.max(this.minY, Math.min(this.maxY, y - etaUp));
    // The volumetric transport solver needs wave kinematics and along-isopycnal
    // nutrients, but not optical/thermal/oxygen diagnostics. Avoid evaluating
    // those independent profiles (including exp/pow calls) on its 4,704-voxel
    // inner loop. The default path remains the complete scientific sample.
    const irradiance = includeThermodynamics ? this.sampleUnperturbedIrradiance(y) : 0;
    const unperturbedTemp = includeThermodynamics ? this.sampleUnperturbedTemperature(y) : 0;
    const temperature = includeThermodynamics ? this.sampleUnperturbedTemperature(eqY) : 0;
    const nutrients = this.sampleUnperturbedNutrients(eqY);
    const oxygen = includeThermodynamics ? this.sampleUnperturbedOxygen(eqY) : 0;

    out.etaUp = etaUp;
    out.uProp = uProp;
    out.vy = vy;
    out.vx = vx;
    out.vz = vz;
    out.isopycnalEquilibriumY = eqY;
    out.surfaceConvergence = surfaceConvergence;
    out.troughConcentration = troughConc;
    out.irradiance = irradiance;
    out.temperature = temperature;
    out.temperatureAnomaly = temperature - unperturbedTemp;
    out.nutrients = nutrients;
    out.oxygen = oxygen;
    return out;
  }

  /**
   * Evaluates Ewing (1950a,b) surface film slick concentration [0..1] at horizontal coordinate (x, z, time).
   * Troughs concentrate buoyant films and dampen capillary ripples; crests remain rough.
   */
  public sampleSurfaceSlickFactor(x: number, z: number, time: number): number {
    const k = (Math.PI * 2.0) / Math.max(2.0, this.wavelength);
    const omega = k * this.waveSpeed;
    const xp = x * this.propDirX + z * this.propDirZ;
    const phase = k * xp - omega * time;

    if (this.mode === 'soliton') {
      const wrapped = ((((phase + Math.PI) % (Math.PI * 2.0)) + Math.PI * 2.0) % (Math.PI * 2.0)) - Math.PI;
      const ch = Math.cosh(wrapped * 0.5 * this.solitonSharpness);
      return Math.max(0.0, Math.min(1.0, 1.0 / (ch * ch)));
    }
    const nl = this.mode === 'linear' ? 0.0 : Math.max(0.0, Math.min(1.0, this.nonlinearity));
    const cosP = Math.cos(phase);
    const linTrough = 0.5 - 0.5 * cosP;
    const halfCos = Math.cos(phase * 0.5);
    const wnlTrough = halfCos * halfCos;
    return Math.max(0.0, Math.min(1.0, linTrough + (wnlTrough - linTrough) * nl));
  }
}
