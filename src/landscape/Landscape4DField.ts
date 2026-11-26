/**
 * Task 007 — Dynamic 4D Landscape Evolution, Geometry & Topology
 * Landscape4DField: Analytical 4D continuous field defining the evolving landscape manifold M^4.
 *
 * Models the visible 3D landscape Sigma_t^3 as a continuous section:
 * L_t(x, z) = L(x, z, w(t))
 */

import { SeededRandom } from '../core/random/SeededRandom';

export interface HarmonicMode4D {
  kx: number;
  kz: number;
  omegaW: number;
  amplitude: number;
  phase: number;
}

export interface LocalizedGeologicalFeature4D {
  id: string;
  cx: number;
  cz: number;
  cw: number;
  radiusX: number;
  radiusZ: number;
  radiusW: number;
  peakHeight: number;
}

export class Landscape4DField {
  public readonly seed: number;
  private random: SeededRandom;
  public readonly baseElevation: number = -6.72;

  // Analytical 4D spectral harmonic modes with incommensurate frequencies (golden ratio / irrationals)
  private modes: HarmonicMode4D[] = [];

  // Localized 4D geological formations that emerge, transform, and recede across w
  private geologicalFormations: LocalizedGeologicalFeature4D[] = [];

  // Cached evaluation state for high-frequency frame queries
  private preparedW: number = -999999;
  private modePhaseW: Float64Array = new Float64Array(16);
  private modeKSq: Float64Array = new Float64Array(16);
  private activeGf: {
    gf: LocalizedGeologicalFeature4D;
    dwSq: number;
    maxHorizSq: number;
    rxInv: number;
    rzInv: number;
    rx2Inv: number;
    rz2Inv: number;
  }[] = [];

  constructor(seed: number = 4242) {
    this.seed = seed;
    this.random = new SeededRandom(seed);
    this.initializeModes();
    this.initializeFormations();
    this.initializePrecomputedModeConstants();
  }

  private initializePrecomputedModeConstants(): void {
    const len = this.modes.length;
    this.modePhaseW = new Float64Array(len);
    this.modeKSq = new Float64Array(len);
    for (let i = 0; i < len; i++) {
      const m = this.modes[i];
      this.modeKSq[i] = m.kx * m.kx + m.kz * m.kz;
    }
  }

  /**
   * Precomputes w-dependent temporal phases and active geological formations.
   * Eliminates thousands of redundant sinusoidal/distance evaluations per frame.
   */
  public prepareEvaluation(w: number): void {
    const wrappedW = ((w % 100.0) + 100.0) % 100.0;
    if (this.preparedW === wrappedW) return;
    this.preparedW = wrappedW;
    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      this.modePhaseW[i] = m.omegaW * wrappedW + m.phase;
    }
    this.activeGf = [];
    const gfLen = this.geologicalFormations.length;
    for (let j = 0; j < gfLen; j++) {
      const gf = this.geologicalFormations[j];
      const dw = this.getDeltaW(w, gf.cw) / gf.radiusW;
      const dwSq = dw * dw;
      if (dwSq < 1.0) {
        const rxInv = 1.0 / gf.radiusX;
        const rzInv = 1.0 / gf.radiusZ;
        this.activeGf.push({
          gf,
          dwSq,
          maxHorizSq: 1.0 - dwSq,
          rxInv,
          rzInv,
          rx2Inv: rxInv * rxInv,
          rz2Inv: rzInv * rzInv,
        });
      }
    }
  }

  /**
   * Initializes multi-scale 4D harmonic basis functions with integer harmonics of W_PERIOD = 100.0
   * ensuring rich multi-frequency evolution that is C^infinity periodic across Tau = 100 <-> 0.
   */
  private initializeModes(): void {
    const W_STEP = (Math.PI * 2.0) / 100.0;

    // Mode 1: Primary macro dune undulation (1 cycle per 100 Tau)
    this.modes.push({
      kx: 0.25,
      kz: 0.40,
      omegaW: 1 * W_STEP,
      amplitude: 0.35,
      phase: 0.0,
    });

    // Mode 2: Orthogonal macro dune (2 cycles per 100 Tau)
    this.modes.push({
      kx: 0.35,
      kz: -0.22,
      omegaW: 2 * W_STEP,
      amplitude: 0.25,
      phase: Math.PI * 0.3,
    });

    // Mode 3: Intermediate migratory ridge (3 cycles per 100 Tau)
    this.modes.push({
      kx: 0.65,
      kz: 0.55,
      omegaW: 3 * W_STEP,
      amplitude: 0.18,
      phase: Math.PI * 0.7,
    });

    // Mode 4: Current ripple crests (5 cycles per 100 Tau)
    this.modes.push({
      kx: 1.6,
      kz: 0.8,
      omegaW: 5 * W_STEP,
      amplitude: 0.12,
      phase: 0.2,
    });

    // Mode 5: Transverse cross-current ripple (4 cycles per 100 Tau)
    this.modes.push({
      kx: 2.4,
      kz: -1.2,
      omegaW: 4 * W_STEP,
      amplitude: 0.06,
      phase: 1.1,
    });

    // Mode 6: Fine benthic micro-hollows (5 cycles per 100 Tau)
    this.modes.push({
      kx: 4.0,
      kz: 3.0,
      omegaW: 5 * W_STEP,
      amplitude: 0.03,
      phase: 2.4,
    });

    // Mode 7..10: Seeded subtle wandering modes snapped to integer harmonics of 100 Tau
    for (let i = 0; i < 4; i++) {
      const kx = (this.random.next() - 0.5) * 1.8;
      const kz = (this.random.next() - 0.5) * 1.8;
      const harmonic = 1 + Math.floor(this.random.next() * 4);
      this.modes.push({
        kx,
        kz,
        omegaW: harmonic * W_STEP,
        amplitude: 0.04 + this.random.next() * 0.04,
        phase: this.random.next() * Math.PI * 2,
      });
    }
  }

  /**
   * Initializes 4D localized geological formations (hyper-ellipsoidal lumps in M^4).
   * As w traverses, a formation smoothly swells into existence in 3D, shifts, and recedes.
   */
  private initializeFormations(): void {
    // Formation 1: West shelf dune crest (emerges around w=0 to w=20)
    this.geologicalFormations.push({
      id: 'FORMATION_WEST_SHELF',
      cx: -6.5,
      cz: -1.5,
      cw: 10.0,
      radiusX: 5.5,
      radiusZ: 3.8,
      radiusW: 14.0,
      peakHeight: 0.38,
    });

    // Formation 2: East sand bank (peaks around w=25 to w=50)
    this.geologicalFormations.push({
      id: 'FORMATION_EAST_BANK',
      cx: 6.8,
      cz: 0.8,
      cw: 35.0,
      radiusX: 6.0,
      radiusZ: 4.2,
      radiusW: 16.0,
      peakHeight: 0.42,
    });

    // Formation 3: Central Trench depression (recedes and deepens)
    this.geologicalFormations.push({
      id: 'FORMATION_CENTRAL_TRENCH',
      cx: 0.5,
      cz: -2.2,
      cw: 60.0,
      radiusX: 4.8,
      radiusZ: 3.2,
      radiusW: 18.0,
      peakHeight: -0.35, // Depression
    });

    // Formation 4: Seafloor plateau (later epoch)
    this.geologicalFormations.push({
      id: 'FORMATION_SEABED_PLATEAU',
      cx: -2.0,
      cz: 2.4,
      cw: 85.0,
      radiusX: 5.2,
      radiusZ: 3.6,
      radiusW: 15.0,
      peakHeight: 0.36,
    });
  }

  /**
   * Computes smooth periodic 4D coordinate distance along w across geological epochs.
   */
  public getDeltaW(w: number, cw: number): number {
    const PERIOD_W = 100.0;
    const rawDeltaW = w - cw;
    return ((((rawDeltaW + PERIOD_W * 0.5) % PERIOD_W) + PERIOD_W) % PERIOD_W) - PERIOD_W * 0.5;
  }

  /**
   * Retrieves all geological formations participating in M^4.
   */
  public getGeologicalFormations(): LocalizedGeologicalFeature4D[] {
    return [...this.geologicalFormations];
  }

  /**
   * Retrieves a geological formation by its canonical ID or legacy alias.
   * Canonical IDs (Task 007B): FORMATION_WEST_SHELF, FORMATION_EAST_BANK,
   * FORMATION_CENTRAL_TRENCH, FORMATION_SEABED_PLATEAU.
   */
  public getGeologicalFormation(id: string): LocalizedGeologicalFeature4D | undefined {
    const legacyToCanonicalMap: Record<string, string> = {
      WEST_SHELF_DUNE: 'FORMATION_WEST_SHELF',
      EAST_SAND_BANK: 'FORMATION_EAST_BANK',
      CENTRAL_TRENCH: 'FORMATION_CENTRAL_TRENCH',
      SEABED_PLATEAU: 'FORMATION_SEABED_PLATEAU',
    };
    const targetId = legacyToCanonicalMap[id] ?? id;
    return this.geologicalFormations.find(f => f.id === targetId || f.id === id);
  }

  /**
   * Evaluates the isolated height contribution of a specific geological formation at (x, z, w).
   */
  public evaluateFormationContribution(id: string, x: number, z: number, w: number): number {
    const gf = this.getGeologicalFormation(id);
    if (!gf) return 0;

    const dw = this.getDeltaW(w, gf.cw) / gf.radiusW;
    const dwSq = dw * dw;
    if (dwSq >= 1.0) return 0;

    const dx = (x - gf.cx) / gf.radiusX;
    const dz = (z - gf.cz) / gf.radiusZ;
    const distSq4D = dx * dx + dz * dz + dwSq;

    if (distSq4D < 1.0) {
      const u = 1.0 - distSq4D;
      return gf.peakHeight * (u * u * u);
    }
    return 0;
  }

  /**
   * Evaluates the 4D landscape height H(x, z, w) at coordinates (x, z, w).
   * Exact, continuous, and C^infinity smooth.
   */
  public evaluateHeight(x: number, z: number, w: number): number {
    if (this.preparedW !== w) {
      this.prepareEvaluation(w);
    }
    let h = this.baseElevation;

    // 1. Spectral harmonic superposition
    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + this.modePhaseW[i];
      h += m.amplitude * Math.sin(theta);
    }

    // 2. Localized 4D geological formations (only iterate active formations for this w)
    const gfLen = this.activeGf.length;
    for (let j = 0; j < gfLen; j++) {
      const { gf, dwSq, maxHorizSq, rxInv, rzInv } = this.activeGf[j];
      const dx = (x - gf.cx) * rxInv;
      const dz = (z - gf.cz) * rzInv;
      const horizSq = dx * dx + dz * dz;

      if (horizSq < maxHorizSq) {
        const u = 1.0 - (horizSq + dwSq);
        h += gf.peakHeight * (u * u * u);
      }
    }

    return h;
  }

  /**
   * Evaluates the exact analytical gradient (dH/dx, dH/dz) at (x, z, w).
   */
  public evaluateGradient(x: number, z: number, w: number): { dx: number; dz: number } {
    if (this.preparedW !== w) {
      this.prepareEvaluation(w);
    }
    let dh_dx = 0;
    let dh_dz = 0;

    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + this.modePhaseW[i];
      const dTheta = m.amplitude * Math.cos(theta);
      dh_dx += dTheta * m.kx;
      dh_dz += dTheta * m.kz;
    }

    const gfLen = this.activeGf.length;
    for (let j = 0; j < gfLen; j++) {
      const { gf, dwSq, maxHorizSq, rxInv, rzInv } = this.activeGf[j];
      const dx = (x - gf.cx) * rxInv;
      const dz = (z - gf.cz) * rzInv;
      const horizSq = dx * dx + dz * dz;

      if (horizSq < maxHorizSq) {
        const u = 1.0 - (horizSq + dwSq);
        const factor = gf.peakHeight * 3.0 * (u * u) * -2.0;
        dh_dx += factor * (dx * rxInv);
        dh_dz += factor * (dz * rzInv);
      }
    }

    return { dx: dh_dx, dz: dh_dz };
  }

  /**
   * Evaluates exact analytical Hessian (second derivatives: d^2H/dx^2, d^2H/dz^2, d^2H/dxdz).
   */
  public evaluateHessian(x: number, z: number, w: number): { dxx: number; dzz: number; dxz: number } {
    if (this.preparedW !== w) {
      this.prepareEvaluation(w);
    }
    let dxx = 0;
    let dzz = 0;
    let dxz = 0;

    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + this.modePhaseW[i];
      const d2Theta = -m.amplitude * Math.sin(theta);
      dxx += d2Theta * m.kx * m.kx;
      dzz += d2Theta * m.kz * m.kz;
      dxz += d2Theta * m.kx * m.kz;
    }

    const gfLen = this.activeGf.length;
    for (let j = 0; j < gfLen; j++) {
      const { gf, dwSq, maxHorizSq, rxInv, rzInv, rx2Inv, rz2Inv } = this.activeGf[j];
      const dx = (x - gf.cx) * rxInv;
      const dz = (z - gf.cz) * rzInv;
      const horizSq = dx * dx + dz * dz;

      if (horizSq < maxHorizSq) {
        const u = 1.0 - (horizSq + dwSq);
        const A = gf.peakHeight;
        dxx += A * (24.0 * u * (dx * dx * rx2Inv) - 6.0 * u * u * rx2Inv);
        dzz += A * (24.0 * u * (dz * dz * rz2Inv) - 6.0 * u * u * rz2Inv);
        dxz += A * (24.0 * u * (dx * dz * rxInv * rzInv));
      }
    }

    return { dxx, dzz, dxz };
  }

  /**
   * High-speed analytical Laplacian evaluation: Tr(Hessian) = d^2H/dx^2 + d^2H/dz^2.
   * Directly evaluates the scalar diffusion term without computing off-diagonal dxz.
   */
  public evaluateLaplacian(x: number, z: number, w: number): number {
    if (this.preparedW !== w) {
      this.prepareEvaluation(w);
    }
    let lap = 0;

    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + this.modePhaseW[i];
      lap -= m.amplitude * Math.sin(theta) * this.modeKSq[i];
    }

    const gfLen = this.activeGf.length;
    for (let j = 0; j < gfLen; j++) {
      const { gf, dwSq, maxHorizSq, rxInv, rzInv, rx2Inv, rz2Inv } = this.activeGf[j];
      const dx = (x - gf.cx) * rxInv;
      const dz = (z - gf.cz) * rzInv;
      const horizSq = dx * dx + dz * dz;

      if (horizSq < maxHorizSq) {
        const u = 1.0 - (horizSq + dwSq);
        lap += gf.peakHeight * (24.0 * u * (dx * dx * rx2Inv + dz * dz * rz2Inv) - 6.0 * u * u * (rx2Inv + rz2Inv));
      }
    }

    return lap;
  }

  /**
   * Combined zero-redundancy evaluation of height and Laplacian.
   * Reuses trigonometric sin(theta) and spatial distance metrics in a single pass.
   */
  public evaluateHeightAndLaplacian(x: number, z: number, w: number): { height: number; laplacian: number } {
    if (this.preparedW !== w) {
      this.prepareEvaluation(w);
    }
    let h = this.baseElevation;
    let lap = 0;

    const mLen = this.modes.length;
    for (let i = 0; i < mLen; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + this.modePhaseW[i];
      const sinTheta = Math.sin(theta);
      const ampSin = m.amplitude * sinTheta;
      h += ampSin;
      lap -= ampSin * this.modeKSq[i];
    }

    const gfLen = this.activeGf.length;
    for (let j = 0; j < gfLen; j++) {
      const { gf, dwSq, maxHorizSq, rxInv, rzInv, rx2Inv, rz2Inv } = this.activeGf[j];
      const dx = (x - gf.cx) * rxInv;
      const dz = (z - gf.cz) * rzInv;
      const horizSq = dx * dx + dz * dz;

      if (horizSq < maxHorizSq) {
        const u = 1.0 - (horizSq + dwSq);
        h += gf.peakHeight * (u * u * u);
        lap += gf.peakHeight * (24.0 * u * (dx * dx * rx2Inv + dz * dz * rz2Inv) - 6.0 * u * u * (rx2Inv + rz2Inv));
      }
    }

    return { height: h, laplacian: lap };
  }

  /**
   * Evaluates the 4D temporal derivative dH/dw (rate of change along the fourth dimension).
   */
  public evaluateDw(x: number, z: number, w: number): number {
    let dh_dw = 0;

    for (let i = 0; i < this.modes.length; i++) {
      const m = this.modes[i];
      const theta = m.kx * x + m.kz * z + m.omegaW * w + m.phase;
      dh_dw += m.amplitude * m.omegaW * Math.cos(theta);
    }

    for (let j = 0; j < this.geologicalFormations.length; j++) {
      const gf = this.geologicalFormations[j];
      const dx = (x - gf.cx) / gf.radiusX;
      const dz = (z - gf.cz) / gf.radiusZ;
      const dw = this.getDeltaW(w, gf.cw) / gf.radiusW;
      const distSq4D = dx * dx + dz * dz + dw * dw;

      if (distSq4D < 1.0) {
        const factor = gf.peakHeight * 3.0 * Math.pow(1.0 - distSq4D, 2) * -2.0;
        dh_dw += factor * (dw / gf.radiusW);
      }
    }

    return dh_dw;
  }
}
