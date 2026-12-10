/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Morphological Identity, Species Bauplans & Hydrodynamic Coupling (Task 005 + Option 3).
 *
 * Core Principles:
 *   1. Morphology ≠ Posture ≠ Behaviour ≠ Animation
 *   2. "Fishiness without fish; organismic expression without anatomical simulation."
 *      Zero eyes, zero scales, zero explicit fin meshes.
 *   3. Single continuous topological manifold sculpted by D'Arcy Thompson coordinate
 *      transformations and Gielis superformula cross-sections conditioned on species bauplan.
 */

export type LocomotionRegime = 0 | 1 | 2 | 3;
export type EidonomyPattern = 0 | 1 | 2 | 3;

export interface SpeciesBauplanPrior {
  speciesIndex: number;
  bauplanName: string;
  gaitName: string;
  eidonomyName: string;
  locomotionRegime: LocomotionRegime;
  eidonomyPattern: EidonomyPattern;
  aspectCenter: number;
  aspectSpread: number;
  depthOffset: number;
  taperOffset: number;
  massOffset: number;
  lateralWingFlare: number;
  dorsalVentralKeel: number;
  gielisM: number;
  gielisN1: number;
  gielisN2: number;
  gielisN3: number;
  allometryFilament: number;
  turingFrequency: number;
  iridescenceBase: number;
  photophoreBase: number;
  /** Bergmann & Iollo (2010) Slide 27 linear undulatory envelope c1 */
  bcfC1: number;
  /** Bergmann & Iollo (2010) Slide 27 quadratic caudal whip coefficient c2 */
  bcfC2: number;
  /** Bergmann & Iollo (2010) Slide 27 dimensionless body wavelength lambda / L */
  bcfWavelength: number;
  /** Bergmann & Iollo (2010) Slide 40 lower coast velocity ratio alpha_i */
  burstLowRatio: number;
  /** Bergmann & Iollo (2010) Slide 40 upper burst velocity ratio alpha_f */
  burstHighRatio: number;
}

export const SPECIES_BAUPLAN_PRIORS: SpeciesBauplanPrior[] = [
  {
    // 0: Titan Leviathan — Bergmann F1 Thunniform pelagic cruiser (c1=0.1, c2=0.9, lambda=1.25)
    speciesIndex: 0,
    bauplanName: 'Thunniform Pelagic Keel',
    gaitName: 'Thunniform Peduncle Thrust',
    eidonomyName: 'Counter-Shaded Photophore Chain',
    locomotionRegime: 0,
    eidonomyPattern: 0,
    aspectCenter: 1.09,
    aspectSpread: 0.44,
    depthOffset: 0.14,
    taperOffset: 0.04,
    massOffset: 0.12,
    lateralWingFlare: 0.22,
    dorsalVentralKeel: 0.62,
    gielisM: 4,
    gielisN1: 2.2,
    gielisN2: 1.55,
    gielisN3: 2.55,
    allometryFilament: 0.30,
    turingFrequency: 14.0,
    iridescenceBase: 0.44,
    photophoreBase: 0.62,
    bcfC1: 0.10,
    bcfC2: 0.90,
    bcfWavelength: 1.25,
    burstLowRatio: 0.44,
    burstHighRatio: 0.72,
  },
  {
    // 1: Celestial Ray — MPF Mobuliform disc + streamlined caudal stabilizer
    speciesIndex: 1,
    bauplanName: 'Mobuliform Wing Disc',
    gaitName: 'Mobuliform Spanwise Wave',
    eidonomyName: 'Ocellated Dorsal Constellation',
    locomotionRegime: 1,
    eidonomyPattern: 1,
    aspectCenter: 0.92,
    aspectSpread: 0.24,
    depthOffset: -0.34,
    taperOffset: -0.10,
    massOffset: 0.11,
    lateralWingFlare: 1.72,
    dorsalVentralKeel: -0.46,
    gielisM: 4,
    gielisN1: 1.45,
    gielisN2: 0.88,
    gielisN3: 3.35,
    allometryFilament: 0.84,
    turingFrequency: 9.5,
    iridescenceBase: 0.56,
    photophoreBase: 0.86,
    bcfC1: 0.12,
    bcfC2: 0.88,
    bcfWavelength: 1.25,
    burstLowRatio: 0.36,
    burstHighRatio: 0.64,
  },
  {
    // 2: Neon Tetra — Bergmann F3 Subcarangiform (c1=0.7, c2=0.3, lambda=0.75)
    speciesIndex: 2,
    bauplanName: 'Sub-Carangiform Fusiform',
    gaitName: 'Sub-Carangiform Burst-Coast',
    eidonomyName: 'Thin-Film Iridescent Band',
    locomotionRegime: 2,
    eidonomyPattern: 2,
    aspectCenter: 1.24,
    aspectSpread: 0.32,
    depthOffset: -0.20,
    taperOffset: 0.16,
    massOffset: 0.04,
    lateralWingFlare: 0.05,
    dorsalVentralKeel: 0.18,
    gielisM: 2,
    gielisN1: 2.4,
    gielisN2: 2.2,
    gielisN3: 2.0,
    allometryFilament: 0.18,
    turingFrequency: 18.0,
    iridescenceBase: 0.92,
    photophoreBase: 0.45,
    bcfC1: 0.70,
    bcfC2: 0.30,
    bcfWavelength: 0.75,
    burstLowRatio: 0.26,
    burstHighRatio: 0.56,
  },
  {
    // 3: Golden Guppy — Agile Subcarangiform/Anguilliform-leaning waver (c1=0.80, c2=0.20, lambda=0.68)
    speciesIndex: 3,
    bauplanName: 'Burst-Lyrate Manifold',
    gaitName: 'Burst-Coast Flutter',
    eidonomyName: 'Reticulated Turing Transition',
    locomotionRegime: 2,
    eidonomyPattern: 2,
    aspectCenter: 1.00,
    aspectSpread: 0.26,
    depthOffset: 0.02,
    taperOffset: -0.04,
    massOffset: -0.05,
    lateralWingFlare: 0.14,
    dorsalVentralKeel: 0.46,
    gielisM: 4,
    gielisN1: 2.0,
    gielisN2: 1.8,
    gielisN3: 2.2,
    allometryFilament: 0.76,
    turingFrequency: 16.5,
    iridescenceBase: 0.84,
    photophoreBase: 0.34,
    bcfC1: 0.78,
    bcfC2: 0.22,
    bcfWavelength: 0.68,
    burstLowRatio: 0.24,
    burstHighRatio: 0.52,
  },
  {
    // 4: Azure Discus — MPF Amiiform rim wave + Carangiform caudal sweep (c1=0.4, c2=0.6, lambda=1.0)
    speciesIndex: 4,
    bauplanName: 'Amiiform Compressed Disc',
    gaitName: 'Amiiform Margin Ripple',
    eidonomyName: 'Turing Labyrinth Striations',
    locomotionRegime: 3,
    eidonomyPattern: 3,
    aspectCenter: 0.82,
    aspectSpread: 0.14,
    depthOffset: 0.36,
    taperOffset: -0.14,
    massOffset: 0.06,
    lateralWingFlare: -0.38,
    dorsalVentralKeel: 0.92,
    gielisM: 4,
    gielisN1: 1.65,
    gielisN2: 2.85,
    gielisN3: 1.15,
    allometryFilament: 0.14,
    turingFrequency: 13.0,
    iridescenceBase: 0.68,
    photophoreBase: 0.42,
    bcfC1: 0.40,
    bcfC2: 0.60,
    bcfWavelength: 1.00,
    burstLowRatio: 0.24,
    burstHighRatio: 0.48,
  },
  {
    // 5: Bioluminescent Tang — Bergmann F2 Carangiform Reef-Blade (c1=0.4, c2=0.6, lambda=1.0)
    speciesIndex: 5,
    bauplanName: 'Carangiform Reef-Blade',
    gaitName: 'Carangiform Thrust',
    eidonomyName: 'Nocturnal Photophore Bars',
    locomotionRegime: 0,
    eidonomyPattern: 3,
    aspectCenter: 0.98,
    aspectSpread: 0.24,
    depthOffset: 0.24,
    taperOffset: 0.06,
    massOffset: 0.08,
    lateralWingFlare: -0.18,
    dorsalVentralKeel: 0.72,
    gielisM: 4,
    gielisN1: 1.9,
    gielisN2: 2.4,
    gielisN3: 1.5,
    allometryFilament: 0.24,
    turingFrequency: 11.5,
    iridescenceBase: 0.58,
    photophoreBase: 0.94,
    bcfC1: 0.40,
    bcfC2: 0.60,
    bcfWavelength: 1.00,
    burstLowRatio: 0.30,
    burstHighRatio: 0.58,
  },
];

export interface MorphologicalSignature {
  /** Unique boid identifier */
  id: string | number;
  /** Species index reference */
  speciesIndex: number;
  /** Elongation ratio (aspect): 0.75 = compact disc, 1.45 = elongated spindle */
  aspect: number;
  /** Body depth / dorso-ventral height multiplier: 0.65 = slender, 1.40 = deep-bodied */
  bodyDepth: number;
  /** Taper ratio: 0.65 = blunt anterior, 1.35 = sharp tapered anterior */
  taper: number;
  /** Mass distribution centroid offset along spine: [-0.25, +0.25] (- = posterior, + = anterior) */
  massDistribution: number;
  /** Individual turn-response curvature bias; zero at rest. */
  curvatureTendency: number;
  /** Bending & torsional compliance under locomotion forces: [0.60, 1.60] */
  flexibility: number;
  /** Posterior locomotion expression intensity: [0.50, 1.50] */
  posteriorExpression: number;
  /** Subtle surface undulation / longitudinal ridge complexity: [0.10, 0.70] */
  surfaceComplexity: number;
  /** Controlled stable lateral asymmetry bias: [-0.15, +0.15] */
  asymmetryBias: number;
  /** Translucency / material sheen tendency: [0.30, 0.85] */
  translucency: number;

  // --- Option 3 Species Bauplan, Gielis, Eidonomy & Hydrodynamic Coupling ---
  bauplanName: string;
  gaitName: string;
  eidonomyName: string;
  locomotionRegime: LocomotionRegime;
  eidonomyPattern: EidonomyPattern;
  lateralWingFlare: number;
  dorsalVentralKeel: number;
  gielisM: number;
  gielisN1: number;
  gielisN2: number;
  gielisN3: number;
  allometryFilament: number;
  turingFrequency: number;
  iridescenceBase: number;
  photophoreBase: number;
  dragCoefficient: number;
  turnAuthority: number;
  glideEfficiency: number;
  /** Deterministic individual genetic pigment morph seed in [0, 1) */
  colorVariant: number;
  /** Bergmann & Iollo (2010) BCF undulatory swimming law coefficients */
  bcfC1: number;
  bcfC2: number;
  bcfWavelength: number;
  burstLowRatio: number;
  burstHighRatio: number;
}

/**
 * Deterministic PRNG float in [0, 1) derived from integer key and salt.
 */
function hashToFloat(n: number, salt: number = 0): number {
  let h = (n * 1610612741 + salt * 805306457) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296.0;
}

/**
 * Computes deterministic integer hash from string or number ID.
 */
export function hashBoidId(id: string | number): number {
  if (typeof id === 'number') {
    return Math.floor(id);
  }
  let hash = 5381;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) + hash) + id.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Derives physical hydrodynamic coefficients (Cd, turn agility, coasting glide ratio)
 * directly from a continuous morphological signature and allometric body geometry.
 */
export function computeMorphologicalHydrodynamics(sig: {
  aspect: number;
  bodyDepth: number;
  taper: number;
  flexibility: number;
  lateralWingFlare: number;
  dorsalVentralKeel: number;
}): {
  dragCoefficient: number;
  turnAuthority: number;
  glideEfficiency: number;
} {
  // Frontal profile penalty mitigated by anterior taper & streamlining
  const frontalArea = sig.bodyDepth * (1.0 + Math.max(0, sig.lateralWingFlare) * 0.25);
  const streamlineFactor = clamp(sig.aspect / Math.max(0.65, frontalArea), 0.45, 1.8);
  const taperReduction = 1.0 - (sig.taper - 0.65) * 0.22;
  const dragCoefficient = clamp(0.28 / streamlineFactor * taperReduction, 0.12, 0.42);

  // Compact flexible bodies pivot quickly; wide-winged rays have higher added-mass rotational inertia
  const wingAddedMass = 1.0 + Math.max(0, sig.lateralWingFlare) * 0.22;
  const turnAuthority = clamp((0.75 + sig.flexibility * 0.28) / (wingAddedMass * Math.pow(sig.aspect, 0.2)), 0.68, 1.38);

  // Winged rays & high-aspect fusiforms glide further per stroke
  const liftSurface = 1.0 + Math.max(0, sig.lateralWingFlare) * 0.26 + Math.max(0, sig.aspect - 1.0) * 0.22;
  const glideEfficiency = clamp(liftSurface * (1.15 - dragCoefficient), 0.65, 1.45);

  return {
    dragCoefficient: parseFloat(dragCoefficient.toFixed(3)),
    turnAuthority: parseFloat(turnAuthority.toFixed(3)),
    glideEfficiency: parseFloat(glideEfficiency.toFixed(3)),
  };
}

/**
 * Generates a correlated, bounded morphological signature for a boid conditioned on its species bauplan.
 */
export function generateMorphologicalSignature(
  boidId: string | number,
  speciesIndex: number = 0,
  seed: number = 5001
): MorphologicalSignature {
  const hash = hashBoidId(boidId) ^ (seed * 1013);
  const safeSp = ((Math.floor(speciesIndex) % SPECIES_BAUPLAN_PRIORS.length) + SPECIES_BAUPLAN_PRIORS.length) % SPECIES_BAUPLAN_PRIORS.length;
  const prior = SPECIES_BAUPLAN_PRIORS[safeSp];

  const rAspect = hashToFloat(hash, 1);
  const rDepth = hashToFloat(hash, 2);
  const rTaper = hashToFloat(hash, 3);
  const rFlex = hashToFloat(hash, 4);
  const rCurve = hashToFloat(hash, 5);
  const rAsym = hashToFloat(hash, 6);
  const rSurf = hashToFloat(hash, 7);
  const rPost = hashToFloat(hash, 8);
  const rTrans = hashToFloat(hash, 9);
  const rWing = hashToFloat(hash, 10);
  const rFilament = hashToFloat(hash, 11);
  const rColorVariant = hashToFloat(hash, 12);

  // Aspect anchored by species prior, bounded strictly in [0.75, 1.45]
  const aspect = clamp(prior.aspectCenter + (rAspect - 0.5) * prior.aspectSpread, 0.75, 1.45);

  // Body depth combines species bauplan depth prior with inverse aspect correlation, bounded in [0.65, 1.40]
  const depthCorrelation = 1.12 - aspect * 0.30 + prior.depthOffset;
  const bodyDepth = clamp(depthCorrelation * (0.86 + rDepth * 0.28), 0.65, 1.40);

  // Anterior taper anchored by species streamline prior, bounded in [0.65, 1.35]
  const taper = clamp(0.88 + prior.taperOffset + (rTaper - 0.5) * 0.42, 0.65, 1.35);

  // Mass distribution centroid offset in [-0.24, +0.24]
  const massDistribution = clamp(
    prior.massOffset + (rDepth * 0.4 + (1.0 - rAspect) * 0.4 - 0.4) * 0.22,
    -0.24,
    0.24
  );

  // Subtle individual active-turn response bias
  const curvatureTendency = (rCurve - 0.5) * 0.30;

  // Flexibility correlates positively with aspect (strictly bounded [0.60, 1.60])
  const flexibility = clamp((0.64 + aspect * 0.48) * (0.86 + rFlex * 0.28), 0.60, 1.60);

  // Posterior locomotion expression [0.55, 1.45]
  const posteriorExpression = clamp(0.65 + rPost * 0.65 + prior.allometryFilament * 0.16, 0.55, 1.45);

  // Surface complexity [0.12, 0.68]
  const surfaceComplexity = clamp(0.16 + rSurf * 0.44 + (prior.eidonomyPattern === 3 ? 0.08 : 0.0), 0.12, 0.68);

  // Controlled, bounded asymmetry bias [-0.12, +0.12]
  const asymmetryBias = (rAsym - 0.5) * 0.24;

  // Translucency [0.32, 0.85]
  const translucency = clamp(0.36 + rTrans * 0.38 + (safeSp === 1 ? 0.1 : 0.0), 0.32, 0.85);

  // Bauplan continuous parameters (Gielis + Thompson warps)
  const lateralWingFlare = clamp(prior.lateralWingFlare + (rWing - 0.5) * 0.22, -0.50, 2.00);
  const dorsalVentralKeel = clamp(prior.dorsalVentralKeel + (rDepth - 0.5) * 0.16, -0.60, 1.15);
  const allometryFilament = clamp(prior.allometryFilament + (rFilament - 0.5) * 0.16, 0.0, 1.0);
  const turingFrequency = parseFloat((prior.turingFrequency * (0.92 + rSurf * 0.16)).toFixed(2));
  const iridescenceBase = clamp(prior.iridescenceBase + (rTrans - 0.5) * 0.16, 0.2, 1.0);
  const photophoreBase = clamp(prior.photophoreBase + (rPost - 0.5) * 0.14, 0.1, 1.0);

  const hydro = computeMorphologicalHydrodynamics({
    aspect,
    bodyDepth,
    taper,
    flexibility,
    lateralWingFlare,
    dorsalVentralKeel,
  });

  return {
    id: boidId,
    speciesIndex: safeSp,
    aspect: parseFloat(aspect.toFixed(3)),
    bodyDepth: parseFloat(bodyDepth.toFixed(3)),
    taper: parseFloat(taper.toFixed(3)),
    massDistribution: parseFloat(massDistribution.toFixed(3)),
    curvatureTendency: parseFloat(curvatureTendency.toFixed(3)),
    flexibility: parseFloat(flexibility.toFixed(3)),
    posteriorExpression: parseFloat(posteriorExpression.toFixed(3)),
    surfaceComplexity: parseFloat(surfaceComplexity.toFixed(3)),
    asymmetryBias: parseFloat(asymmetryBias.toFixed(3)),
    translucency: parseFloat(translucency.toFixed(3)),

    bauplanName: prior.bauplanName,
    gaitName: prior.gaitName,
    eidonomyName: prior.eidonomyName,
    locomotionRegime: prior.locomotionRegime,
    eidonomyPattern: prior.eidonomyPattern,
    lateralWingFlare: parseFloat(lateralWingFlare.toFixed(3)),
    dorsalVentralKeel: parseFloat(dorsalVentralKeel.toFixed(3)),
    gielisM: prior.gielisM,
    gielisN1: prior.gielisN1,
    gielisN2: prior.gielisN2,
    gielisN3: prior.gielisN3,
    allometryFilament: parseFloat(allometryFilament.toFixed(3)),
    turingFrequency,
    iridescenceBase: parseFloat(iridescenceBase.toFixed(3)),
    photophoreBase: parseFloat(photophoreBase.toFixed(3)),
    dragCoefficient: hydro.dragCoefficient,
    turnAuthority: hydro.turnAuthority,
    glideEfficiency: hydro.glideEfficiency,
    colorVariant: parseFloat(rColorVariant.toFixed(3)),
    bcfC1: prior.bcfC1,
    bcfC2: prior.bcfC2,
    bcfWavelength: prior.bcfWavelength,
    burstLowRatio: prior.burstLowRatio,
    burstHighRatio: prior.burstHighRatio,
  };
}
