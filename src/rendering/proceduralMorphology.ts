/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

// ============================================================================
// MATHEMATICAL SMOOTH MINIMUM & MAXIMUM UTILITIES (INIGO QUILEZ FORMULATIONS)
// ============================================================================

/**
 * Polynomial smooth minimum (smoothly blends between two values / distance fields)
 */
export function smin(a: number, b: number, k: number = 0.1): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * Polynomial smooth maximum (smoothly intersects two values / distance fields)
 */
export function smax(a: number, b: number, k: number = 0.1): number {
  return -smin(-a, -b, k);
}

/**
 * Cubic smooth minimum with continuous first derivative (C1 continuity)
 */
export function sminCubic(a: number, b: number, k: number = 0.1): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * h * k * (1.0 / 6.0);
}

/**
 * Exponential smooth minimum for wide multi-scale blending
 */
export function sminExp(a: number, b: number, k: number = 16): number {
  const res = Math.exp(-k * a) + Math.exp(-k * b);
  return -Math.log(Math.max(0.00001, res)) / k;
}

// ============================================================================
// HIGH-FIDELITY BRACHYURAN CRAB CARAPACE (SEAMLESS WATERTIGHT MANIFOLD)
// ============================================================================

/**
 * Generates an anatomically authentic Brachyuran Shore Crab Carapace.
 * Constructed as a seamless watertight manifold disc with upper dorsal shield
 * and ventral sternum containing integrated coxal leg sockets.
 *
 * Sculpted with smooth-min and smooth-max distance blending:
 * - Mesogastric, protogastric, and cardiac vaults
 * - Cervical and epibranchial grooves
 * - 5 forward-curving anterolateral denticles (spines) per side
 * - Deep orbital notches for eyestalks and rostral frontal lobes
 * - Ventral coxal sockets for legs to insert seamlessly
 */
export function createHighDetailCrabCarapaceGeometry(): THREE.BufferGeometry {
  const radialRings = 24;
  const angularSectors = 48;

  const vertices: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Crab carapace width & length proportions (wider than long)
  const halfWidth = 0.52;
  const halfLength = 0.38;

  // Function to compute boundary perimeter radius and tooth profile at angle theta
  // theta = 0 (right lateral), PI/2 (anterior front), PI (left lateral), 3PI/2 (posterior rear)
  function getCarapaceProfile(theta: number) {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Base fan-hexagonal contour
    let rBase = (halfWidth * halfLength) / Math.sqrt(
      Math.pow(halfLength * cosT, 2.0) + Math.pow(halfWidth * sinT, 2.0)
    );

    // Flatten posterior margin (rear)
    if (sinT < -0.2) {
      const rearFlatten = Math.pow(Math.max(0, -sinT - 0.2) / 0.8, 1.8) * 0.12;
      rBase -= rearFlatten;
    }

    // Anterolateral teeth: 5 triangular serrations on each side
    // Right side: theta between ~0.12*PI and 0.42*PI
    // Left side: theta between ~0.58*PI and 0.88*PI
    let toothSpine = 0.0;
    const isRightLateral = theta >= 0.10 * Math.PI && theta <= 0.44 * Math.PI;
    const isLeftLateral = theta >= 0.56 * Math.PI && theta <= 0.90 * Math.PI;

    if (isRightLateral || isLeftLateral) {
      const toothPhase = isRightLateral
        ? ((theta - 0.10 * Math.PI) / (0.34 * Math.PI)) * 5.0 * Math.PI * 2
        : ((theta - 0.56 * Math.PI) / (0.34 * Math.PI)) * 5.0 * Math.PI * 2;

      // Asymmetric forward-pointing saw-tooth wave
      const saw = (Math.sin(toothPhase) + 0.4 * Math.sin(toothPhase * 2.0));
      toothSpine = Math.max(0, saw) * 0.038;
    }

    // Frontal margin & orbital recesses for eyestalks (theta near PI/2)
    let orbitRecess = 0.0;
    if (sinT > 0.6) {
      const distOrbitR = Math.hypot(cosT - 0.36, sinT - 0.92);
      const distOrbitL = Math.hypot(cosT + 0.36, sinT - 0.92);
      const orbitDepthR = Math.exp(-distOrbitR * distOrbitR * 30.0) * 0.045;
      const orbitDepthL = Math.exp(-distOrbitL * distOrbitL * 30.0) * 0.045;
      orbitRecess = smax(orbitDepthR, orbitDepthL, 0.02);
    }

    return rBase + toothSpine - orbitRecess;
  }

  // --- 1. DORSAL SHIELD (UPPER CARAPACE) ---
  // Center apex vertex
  const dorsalCenterIdx = 0;
  vertices.push(0, 0.18, 0.02);
  uvs.push(0.5, 0.5);

  for (let ir = 1; ir <= radialRings; ir++) {
    const rFrac = ir / radialRings; // 0 to 1

    for (let is = 0; is < angularSectors; is++) {
      const theta = (is / angularSectors) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const maxR = getCarapaceProfile(theta);
      const curR = maxR * rFrac;

      const px = cosT * curR;
      const pz = sinT * curR;

      // Base parabolic dorsal dome
      let y = 0.18 * (1.0 - Math.pow(rFrac, 1.8));

      // Sculpted anatomical lobes via smooth-max and smooth-min:
      // A. Gastric vault (anterior central dome)
      const dGastric = Math.hypot(px, pz - 0.09);
      const gastricDome = Math.exp(-dGastric * dGastric * 22.0) * 0.065;

      // B. Cardiac dome (central posterior vault)
      const dCardiac = Math.hypot(px, pz + 0.10);
      const cardiacDome = Math.exp(-dCardiac * dCardiac * 25.0) * 0.055;

      // C. Branchial vaults (left and right lateral gill chambers)
      const dBranchL = Math.hypot(px + 0.22, pz + 0.02);
      const dBranchR = Math.hypot(px - 0.22, pz + 0.02);
      const branchL = Math.exp(-dBranchL * dBranchL * 24.0) * 0.052;
      const branchR = Math.exp(-dBranchR * dBranchR * 24.0) * 0.052;

      // Smooth-max blend of dorsal lobes
      let lobes = smax(gastricDome, cardiacDome, 0.035);
      lobes = smax(lobes, branchL, 0.035);
      lobes = smax(lobes, branchR, 0.035);

      // D. Cervical & Epibranchial grooves (creases carved with smin)
      const cervicalGrooveDist = Math.abs(pz - (0.02 - 0.15 * Math.pow(px / halfWidth, 2.0)));
      const cervicalGroove = Math.exp(-cervicalGrooveDist * cervicalGrooveDist * 90.0) * 0.028 * (1.0 - rFrac * 0.4);

      y = (y + lobes) - cervicalGroove;

      // Outer margin rim lip
      if (rFrac > 0.85) {
        const rimT = (rFrac - 0.85) / 0.15;
        y = smin(y, 0.015 + (1.0 - rimT) * 0.03, 0.02);
      }

      vertices.push(px, y, pz);
      uvs.push(0.5 + 0.5 * (px / halfWidth), 0.5 + 0.5 * (pz / halfLength));
    }
  }

  // Dorsal face indices: center fan (facing UP +Y)
  for (let is = 0; is < angularSectors; is++) {
    const nextS = (is + 1) % angularSectors;
    indices.push(dorsalCenterIdx, 1 + nextS, 1 + is);
  }

  // Dorsal face indices: concentric rings (facing UP +Y)
  for (let ir = 1; ir < radialRings; ir++) {
    const ringStart = 1 + (ir - 1) * angularSectors;
    const nextRingStart = 1 + ir * angularSectors;

    for (let is = 0; is < angularSectors; is++) {
      const nextS = (is + 1) % angularSectors;
      const a = ringStart + is;
      const b = ringStart + nextS;
      const c = nextRingStart + is;
      const d = nextRingStart + nextS;

      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // --- 2. VENTRAL STERNUM (UNDERBELLY WITH INTEGRATED COXAL LEG SOCKETS) ---
  const ventralOffset = vertices.length / 3;
  // Ventral center vertex
  vertices.push(0, -0.04, 0.0);
  uvs.push(0.5, 0.5);

  for (let ir = 1; ir <= radialRings; ir++) {
    const rFrac = ir / radialRings;

    for (let is = 0; is < angularSectors; is++) {
      const theta = (is / angularSectors) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const maxR = getCarapaceProfile(theta);
      const curR = maxR * rFrac;

      const px = cosT * curR;
      const pz = sinT * curR;

      // Base flattened sternum underbelly
      let y = -0.04 - (0.045 * (1.0 - Math.pow(rFrac, 1.5)));

      // At the perimeter (rFrac = 1), seamlessly match the dorsal shell rim!
      if (rFrac > 0.88) {
        const rimT = (rFrac - 0.88) / 0.12;
        y = y * (1.0 - rimT) + 0.015 * rimT;
      }

      // Sternal thoracic grooves and abdominal flap depression
      const isAbdomen = Math.abs(px) < 0.18 && pz < 0.12;
      if (isAbdomen) {
        y += 0.015; // Inset abdominal plastron
      }

      // Integrated coxal leg sockets: 4 walking legs + 1 claw socket on left and right
      // These are smooth spherical socket hollows carved into the sternum
      const side = px < 0 ? -1 : 1;
      const absX = Math.abs(px);
      for (let legI = 0; legI < 5; legI++) {
        const sockZ = -0.20 + legI * 0.11;
        const sockX = 0.32 - Math.abs(sockZ) * 0.15;
        const dSocket = Math.hypot(absX - sockX, pz - sockZ);
        if (dSocket < 0.09) {
          const socketHollow = Math.cos((dSocket / 0.09) * Math.PI * 0.5) * 0.035;
          y = smin(y, y + socketHollow, 0.015);
        }
      }

      vertices.push(px, y, pz);
      uvs.push(0.5 + 0.5 * (px / halfWidth), 0.5 + 0.5 * (pz / halfLength));
    }
  }

  // Ventral face indices: center fan (facing DOWN -Y)
  for (let is = 0; is < angularSectors; is++) {
    const nextS = (is + 1) % angularSectors;
    indices.push(ventralOffset, ventralOffset + 1 + is, ventralOffset + 1 + nextS);
  }

  // Ventral face indices: concentric rings (facing DOWN -Y)
  for (let ir = 1; ir < radialRings; ir++) {
    const ringStart = ventralOffset + 1 + (ir - 1) * angularSectors;
    const nextRingStart = ventralOffset + 1 + ir * angularSectors;

    for (let is = 0; is < angularSectors; is++) {
      const nextS = (is + 1) % angularSectors;
      const a = ringStart + is;
      const b = ringStart + nextS;
      const c = nextRingStart + is;
      const d = nextRingStart + nextS;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // --- 3. WATERTIGHT PERIMETER RIM CONNECTION ---
  // Connect outermost dorsal ring to outermost ventral ring
  const dorsalOutRing = 1 + (radialRings - 1) * angularSectors;
  const ventralOutRing = ventralOffset + 1 + (radialRings - 1) * angularSectors;

  for (let is = 0; is < angularSectors; is++) {
    const nextS = (is + 1) % angularSectors;
    const d1 = dorsalOutRing + is;
    const d2 = dorsalOutRing + nextS;
    const v1 = ventralOutRing + is;
    const v2 = ventralOutRing + nextS;

    indices.push(d1, d2, v1);
    indices.push(d2, v2, v1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

// ============================================================================
// CONTINUOUS ARTICULATED CRAB LEGS WITH SMOOTH CONDYLE JOINTS
// ============================================================================

/**
 * Creates anatomically articulated limb segments with smooth ball-and-socket condyles:
 * 1. Coxa: Basal socket joint with smooth articular collar that fits into the sternal socket
 * 2. Merus (Thigh): Long muscular segment with rounded proximal condyle and distal hinge socket
 * 3. Carpus/Propodus (Knee/Shin): Curved articular knee with smooth hinge fitting into merus
 * 4. Dactylus (Walking Claw): Tapered sharp curved chitin claw tip
 */
export function createHighDetailCrabLegGeometries(): {
  coxa: THREE.BufferGeometry;
  merus: THREE.BufferGeometry;
  carpusPropodus: THREE.BufferGeometry;
  dactylus: THREE.BufferGeometry;
} {
  const segs = 20;

  // 1. Coxa (Basal Socket Pivot): Rounded articular bulb with flared distal socket collar
  const coxaRings = 10;
  const coxaVerts: number[] = [];
  const coxaUvs: number[] = [];
  const coxaIndices: number[] = [];
  const coxaLength = 0.14;

  for (let ir = 0; ir <= coxaRings; ir++) {
    const t = ir / coxaRings;
    const y = t * coxaLength;
    // Proximal bulb (t=0) fits into carapace socket; flares to distal articular collar (t=1)
    const swell = Math.sin(t * Math.PI);
    const rx = smax(0.048, 0.065 * swell, 0.015);
    const rz = smax(0.042, 0.058 * swell, 0.015);

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      coxaVerts.push(Math.cos(angle) * rx, y, Math.sin(angle) * rz);
      coxaUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < coxaRings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      coxaIndices.push(a, b, a + 1);
      coxaIndices.push(b, b + 1, a + 1);
    }
  }

  const coxa = new THREE.BufferGeometry();
  coxa.setAttribute('position', new THREE.Float32BufferAttribute(coxaVerts, 3));
  coxa.setAttribute('uv', new THREE.Float32BufferAttribute(coxaUvs, 2));
  coxa.setIndex(coxaIndices);
  coxa.computeVertexNormals();

  // 2. Merus (Muscular Upper Thigh): Rounded proximal ball condyle, muscular belly, distal knee socket
  const merusRings = 14;
  const merusVerts: number[] = [];
  const merusUvs: number[] = [];
  const merusIndices: number[] = [];
  const merusLength = 0.32;

  for (let ir = 0; ir <= merusRings; ir++) {
    const t = ir / merusRings;
    const y = t * merusLength;

    // Muscular swelling profile smoothly blended
    const swell = Math.sin(t * Math.PI);
    const rx = smax(0.038, 0.055 * swell, 0.015);
    const rz = smax(0.030, 0.044 * swell, 0.015);

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      // Longitudinal dorsal ridge characteristic of brachyuran crab legs
      const ridge = Math.max(0, Math.cos(angle)) * 0.012 * swell;
      merusVerts.push(Math.cos(angle) * rx, y, Math.sin(angle) * (rz + ridge));
      merusUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < merusRings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      merusIndices.push(a, b, a + 1);
      merusIndices.push(b, b + 1, a + 1);
    }
  }

  const merus = new THREE.BufferGeometry();
  merus.setAttribute('position', new THREE.Float32BufferAttribute(merusVerts, 3));
  merus.setAttribute('uv', new THREE.Float32BufferAttribute(merusUvs, 2));
  merus.setIndex(merusIndices);
  merus.computeVertexNormals();

  // 3. Carpus & Propodus (Knee + Shin): Articular rounded knee condyle, tapers downward
  const cpRings = 14;
  const cpVerts: number[] = [];
  const cpUvs: number[] = [];
  const cpIndices: number[] = [];
  const cpLength = 0.28;

  for (let ir = 0; ir <= cpRings; ir++) {
    const t = ir / cpRings;
    const y = t * cpLength;
    // Rounded knee ball condyle at t=0, tapering toward ankle
    const kneeBulb = (1.0 - t) * 0.022;
    const rx = smin(0.040 + kneeBulb, 0.042 * (1.0 - t * 0.5) + 0.018, 0.012);
    const rz = rx * 0.85;

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      cpVerts.push(Math.cos(angle) * rx, y, Math.sin(angle) * rz);
      cpUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < cpRings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      cpIndices.push(a, b, a + 1);
      cpIndices.push(b, b + 1, a + 1);
    }
  }

  const carpusPropodus = new THREE.BufferGeometry();
  carpusPropodus.setAttribute('position', new THREE.Float32BufferAttribute(cpVerts, 3));
  carpusPropodus.setAttribute('uv', new THREE.Float32BufferAttribute(cpUvs, 2));
  carpusPropodus.setIndex(cpIndices);
  carpusPropodus.computeVertexNormals();

  // 4. Dactylus (Curved Pointed Chitin Claw Tip)
  const dactylRings = 12;
  const dactylVerts: number[] = [];
  const dactylUvs: number[] = [];
  const dactylIndices: number[] = [];
  const dactylLength = 0.20;

  for (let ir = 0; ir <= dactylRings; ir++) {
    const t = ir / dactylRings;
    const y = t * dactylLength;
    // Graceful curved claw arc
    const curveOffset = Math.pow(t, 2.0) * 0.045;
    // Taper to sharp tip
    const r = (1.0 - t) * 0.024 + 0.0035;

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      const x = Math.cos(angle) * r - curveOffset;
      const z = Math.sin(angle) * r * 0.8;
      dactylVerts.push(x, y, z);
      dactylUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < dactylRings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      dactylIndices.push(a, b, a + 1);
      dactylIndices.push(b, b + 1, a + 1);
    }
  }

  const dactylus = new THREE.BufferGeometry();
  dactylus.setAttribute('position', new THREE.Float32BufferAttribute(dactylVerts, 3));
  dactylus.setAttribute('uv', new THREE.Float32BufferAttribute(dactylUvs, 2));
  dactylus.setIndex(dactylIndices);
  dactylus.computeVertexNormals();

  return { coxa, merus, carpusPropodus, dactylus };
}

// ============================================================================
// HIGH-FIDELITY CRAB CHELIPEDS (CLAW PALM & SERRATED MOVABLE PINCER)
// ============================================================================

/**
 * Creates anatomically sculpted Crab Chelipeds (Claws):
 * 1. Propodus: Swollen muscular palm with seamless fixed lower finger (pollex)
 * 2. Movable Dactylus: Upper arched pincer with interlocking crushing teeth
 */
export function createHighDetailClawGeometries(): {
  propodus: THREE.BufferGeometry;
  dactylus: THREE.BufferGeometry;
} {
  const rings = 20;
  const segs = 20;
  const pVerts: number[] = [];
  const pUvs: number[] = [];
  const pIndices: number[] = [];

  for (let ir = 0; ir <= rings; ir++) {
    const t = ir / rings;
    const z = t * 0.36; // Along claw longitudinal length

    let rx: number;
    let ry: number;
    let offsetX = 0.0;
    let offsetY = 0.0;

    if (t < 0.52) {
      // Bulbous muscular palm (adductor muscle chamber)
      const swell = Math.sin((t / 0.52) * Math.PI);
      rx = smax(0.065, 0.105 * swell, 0.025);
      ry = smax(0.055, 0.095 * swell, 0.025);
    } else {
      // Fixed finger (pollex) curves smoothly inward with gripping tooth ledge
      const fT = (t - 0.52) / 0.48;
      rx = (1.0 - fT) * 0.055 + 0.009;
      ry = (1.0 - fT) * 0.048 + 0.007;
      offsetY = -fT * 0.035; // Curves downward
      offsetX = -fT * 0.022; // Inward curve
    }

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Crushing molar teeth along the inner cutting edge of pollex
      let toothBump = 0.0;
      if (t > 0.55 && sinA > 0.4 && cosA > 0.4) {
        toothBump = Math.max(0, Math.sin(t * 28.0)) * 0.008;
      }

      const x = cosA * (rx + toothBump) + offsetX;
      const y = sinA * (ry + toothBump) + offsetY;
      pVerts.push(x, y, z);
      pUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      pIndices.push(a, a + 1, b);
      pIndices.push(b, a + 1, b + 1);
    }
  }

  const propodus = new THREE.BufferGeometry();
  propodus.setAttribute('position', new THREE.Float32BufferAttribute(pVerts, 3));
  propodus.setAttribute('uv', new THREE.Float32BufferAttribute(pUvs, 2));
  propodus.setIndex(pIndices);
  propodus.computeVertexNormals();

  // Movable Upper Dactylus (Curved clamping pincer with interlocking teeth)
  const dRings = 16;
  const dVerts: number[] = [];
  const dUvs: number[] = [];
  const dIndices: number[] = [];

  for (let ir = 0; ir <= dRings; ir++) {
    const t = ir / dRings;
    const z = t * 0.22;
    const archY = -Math.pow(t, 1.7) * 0.055; // Arches down to meet lower pollex
    const archX = -t * 0.024;
    const r = (1.0 - t) * 0.042 + 0.008;

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      // Serrated gripping teeth along the bottom clamping edge
      const isTeethEdge = Math.cos(angle) > 0.5 && Math.sin(angle) < -0.3;
      const tooth = isTeethEdge ? Math.max(0, Math.sin(t * 32.0)) * 0.007 : 0.0;

      const x = Math.cos(angle) * (r + tooth) + archX;
      const y = Math.sin(angle) * (r + tooth) + archY;
      dVerts.push(x, y, z);
      dUvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < dRings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      dIndices.push(a, a + 1, b);
      dIndices.push(b, a + 1, b + 1);
    }
  }

  const dactylus = new THREE.BufferGeometry();
  dactylus.setAttribute('position', new THREE.Float32BufferAttribute(dVerts, 3));
  dactylus.setAttribute('uv', new THREE.Float32BufferAttribute(dUvs, 2));
  dactylus.setIndex(dIndices);
  dactylus.computeVertexNormals();

  return { propodus, dactylus };
}

// ============================================================================
// HIGH-RESOLUTION HERMIT CRAB CONCH SHELL
// ============================================================================

/**
 * Generates an authentic high-resolution logarithmic spiral conch shell.
 * 64 axial steps and 32 radial segments for completely smooth curvature,
 * smooth-min whorl sutures, and flared peristome aperture.
 */
export function createHighResolutionHermitShellGeometry(): THREE.BufferGeometry {
  const steps = 108;
  const innerSteps = 4;
  const totalSteps = steps + innerSteps;
  const radialSegments = 26;
  const turns = 4.5;

  const vertices: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Stepped conical-turbinate marine whelk/cerith shell:
  // Combines linear axial spire progression with gentle exponential whorl growth so every
  // turn steps clearly behind the body whorl instead of telescoping inside it.
  const a = 0.011;
  const b = 0.086;
  const tubeRatio = 0.86;

  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const offset = new THREE.Vector3();

  const thetaMax = turns * Math.PI * 2;
  const rMax = a * Math.exp(b * thetaMax);
  const syAt = (t: number, rS: number) => -(t * 0.42 + (rS - a) * 1.18);
  const dsyDth = (rS: number) => -(0.42 / thetaMax + b * rS * 1.18);

  const endCenterX = Math.cos(thetaMax) * rMax;
  const endCenterZ = Math.sin(thetaMax) * rMax;
  const endCenterY = syAt(1.0, rMax);
  const endRadius = rMax * tubeRatio * 1.12;

  for (let i = 0; i <= totalSteps; i++) {
    let sx: number;
    let sy: number;
    let sz: number;
    let rMod: number;
    let t: number;
    let theta: number;
    let innerBlend = 0;

    if (i <= steps) {
      t = i / steps;
      theta = t * thetaMax;

      const rSpiral = a * Math.exp(b * theta);
      sx = Math.cos(theta) * rSpiral;
      sz = Math.sin(theta) * rSpiral;
      sy = syAt(t, rSpiral);

      const tipSeal = Math.max(0.06, Math.min(1.0, Math.pow(t / 0.05, 0.7)));
      // Sculpted axial whelk ribs & flared peristome aperture lip
      const axialRib = 1.0 + Math.sin(theta * 7.0) * 0.055 * Math.min(1.0, t * 2.0);
      const apertureFlare = 1.0 + Math.pow(Math.max(0, (t - 0.86) / 0.14), 2.0) * 0.14;
      rMod = rSpiral * tubeRatio * tipSeal * axialRib * apertureFlare;

      const dxDth = (-Math.sin(theta) + b * Math.cos(theta)) * rSpiral;
      const dzDth = (Math.cos(theta) + b * Math.sin(theta)) * rSpiral;
      tangent.set(dxDth, dsyDth(rSpiral), dzDth).normalize();

      normal.set(Math.cos(theta), 0.12, Math.sin(theta)).normalize();
      binormal.crossVectors(tangent, normal).normalize();
    } else {
      // Deep shaded inner shell chamber behind the aperture opening
      innerBlend = (i - steps) / innerSteps;
      t = 1.0;
      theta = thetaMax;
      const dxDth = (-Math.sin(thetaMax) + b * Math.cos(thetaMax)) * rMax;
      const dzDth = (Math.cos(thetaMax) + b * Math.sin(thetaMax)) * rMax;
      tangent.set(dxDth, dsyDth(rMax), dzDth).normalize();
      normal.set(Math.cos(thetaMax), 0.12, Math.sin(thetaMax)).normalize();
      binormal.crossVectors(tangent, normal).normalize();

      const recessDist = innerBlend * endRadius * 0.68;
      sx = endCenterX - tangent.x * recessDist;
      sy = endCenterY - tangent.y * recessDist;
      sz = endCenterZ - tangent.z * recessDist;
      rMod = endRadius * (1.0 - innerBlend * 0.92);
    }

    for (let j = 0; j <= radialSegments; j++) {
      const isSeam = j === 0 || j === radialSegments;
      const uRad = isSeam ? 0 : j / radialSegments;
      const angle = uRad * Math.PI * 2;
      const cosR = isSeam ? 1.0 : Math.cos(angle);
      const sinR = isSeam ? 0.0 : Math.sin(angle);

      offset
        .set(0, 0, 0)
        .addScaledVector(normal, cosR * rMod * 1.04)
        .addScaledVector(binormal, sinR * rMod * 0.92);

      vertices.push(sx + offset.x, sy + offset.y, sz + offset.z);
      uvs.push(t, j / radialSegments);

      if (innerBlend > 0) {
        const shade = 1.0 - innerBlend * 0.78;
        colors.push(0.22 * shade, 0.14 * shade, 0.09 * shade);
      } else {
        // Mottled marine calcareous ivory-ochre with burnt-sienna spiral bands & rib highlights
        const spiralBand = 0.5 + 0.5 * Math.sin(angle * 3.0 + theta * 0.35);
        const mottle = 0.08 * Math.sin(theta * 9.0 + angle * 5.0);
        const sutureDark = sinR > 0.65 ? 1.0 - (sinR - 0.65) * 0.55 : 1.0;
        const rCol = (0.78 - spiralBand * 0.22 + mottle) * sutureDark;
        const gCol = (0.65 - spiralBand * 0.24 + mottle * 0.7) * sutureDark;
        const bCol = (0.47 - spiralBand * 0.20 + mottle * 0.4) * sutureDark;
        colors.push(
          Math.max(0.18, Math.min(1.0, rCol)),
          Math.max(0.14, Math.min(1.0, gCol)),
          Math.max(0.10, Math.min(1.0, bCol))
        );
      }
    }
  }

  // Outward-facing triangle winding (+normal away from spiral tube centerline)
  for (let i = 0; i < totalSteps; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const aIdx = i * (radialSegments + 1) + j;
      const bIdx = aIdx + radialSegments + 1;
      indices.push(aIdx, aIdx + 1, bIdx);
      indices.push(bIdx, aIdx + 1, bIdx + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Orient conical marine shell for a crawling hermit crab:
  // Wide body whorl wraps snugly around the rear thorax with ventral-front aperture at +Z
  // and conical spire trailing smoothly backward (-Z) at a low natural ~16° carry angle.
  geometry.rotateY(4.32);
  geometry.rotateX(-1.44);
  geometry.rotateY(-0.10);

  const posAttr = geometry.attributes.position;
  const stride = radialSegments + 1;
  let apX = 0;
  let apZ = 0;
  for (let j = 0; j < radialSegments; j++) {
    const idx = steps * stride + j;
    apX += posAttr.getX(idx);
    apZ += posAttr.getZ(idx);
  }
  apX /= radialSegments;
  apZ /= radialSegments;

  geometry.computeBoundingBox();
  const box = (geometry.boundingBox || new THREE.Box3()).clone();
  const boxMidX = (box.min.x + box.max.x) * 0.5;

  // Center shell horizontally over crab midline, rest shell belly low (y >= 0.012), and pull aperture around +0.11
  geometry.translate(-apX * 0.45 - boxMidX * 0.55, 0.012 - box.min.y, 0.11 - apZ);

  return geometry;
}

// ============================================================================
// HIGH-RESOLUTION GASTROPOD SNAIL SHELL & ORGANIC FOOT
// ============================================================================

export function createSpiralSnailShellGeometry(isNerite: boolean): THREE.BufferGeometry {
  const steps = isNerite ? 72 : 96;
  const innerSteps = 4;
  const totalSteps = steps + innerSteps;
  const radialSegments = 24;
  const turns = isNerite ? 2.0 : 3.25;

  const vertices: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Equiangular helicospiral: Nerite is a compact low dome; Mystery has 3 distinct rounded apple-snail whorls.
  const a = isNerite ? 0.014 : 0.0095;
  const b = isNerite ? 0.225 : 0.168;
  const spireDrop = isNerite ? 0.20 : 1.02;
  const tubeRatio = isNerite ? 0.78 : 0.61;

  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const offset = new THREE.Vector3();

  const thetaMax = turns * Math.PI * 2;
  const rMax = a * Math.exp(b * thetaMax);
  const endCenterX = Math.cos(thetaMax) * rMax;
  const endCenterZ = Math.sin(thetaMax) * rMax;
  const endCenterY = -(rMax - a) * spireDrop;
  const endRadius = rMax * tubeRatio * 1.09;

  for (let i = 0; i <= totalSteps; i++) {
    let sx: number;
    let sy: number;
    let sz: number;
    let rMod: number;
    let t: number;
    let theta: number;
    let innerBlend = 0;

    if (i <= steps) {
      t = i / steps;
      theta = t * thetaMax;

      const rSpiral = a * Math.exp(b * theta);
      sx = Math.cos(theta) * rSpiral;
      sz = Math.sin(theta) * rSpiral;
      sy = -(rSpiral - a) * spireDrop;

      // Smoothly seal the apex tip at t=0 with a tiny positive radius to avoid zero-area normal singularities
      const tipSeal = Math.max(0.06, Math.min(1.0, Math.pow(t / 0.05, 0.7)));
      const flare = 1.0 + Math.pow(Math.max(0, (t - 0.90) / 0.10), 2.0) * 0.09;
      rMod = rSpiral * tubeRatio * tipSeal * flare;

      tangent
        .set(
          -Math.sin(theta) + b * Math.cos(theta),
          -b * spireDrop,
          Math.cos(theta) + b * Math.sin(theta)
        )
        .normalize();

      normal.set(Math.cos(theta), 0.10, Math.sin(theta)).normalize();
      binormal.crossVectors(tangent, normal).normalize();
    } else {
      // Recessed inner peristome collar so looking into the mouth shows solid shaded shell interior
      innerBlend = (i - steps) / innerSteps;
      t = 1.0;
      theta = thetaMax;
      tangent
        .set(
          -Math.sin(thetaMax) + b * Math.cos(thetaMax),
          -b * spireDrop,
          Math.cos(thetaMax) + b * Math.sin(thetaMax)
        )
        .normalize();
      normal.set(Math.cos(thetaMax), 0.10, Math.sin(thetaMax)).normalize();
      binormal.crossVectors(tangent, normal).normalize();

      const recessDist = innerBlend * endRadius * 0.42;
      sx = endCenterX - tangent.x * recessDist;
      sy = endCenterY - tangent.y * recessDist;
      sz = endCenterZ - tangent.z * recessDist;
      rMod = endRadius * (1.0 - innerBlend * 0.94);
    }

    for (let j = 0; j <= radialSegments; j++) {
      const isSeam = j === 0 || j === radialSegments;
      const uRad = isSeam ? 0 : j / radialSegments;
      const angle = uRad * Math.PI * 2;
      const cosR = isSeam ? 1.0 : Math.cos(angle);
      const sinR = isSeam ? 0.0 : Math.sin(angle);

      offset
        .set(0, 0, 0)
        .addScaledVector(normal, cosR * rMod)
        .addScaledVector(binormal, sinR * rMod * (isNerite ? 0.90 : 0.96));

      vertices.push(sx + offset.x, sy + offset.y, sz + offset.z);
      uvs.push(t, j / radialSegments);

      if (innerBlend > 0) {
        // Dark umbilical shadow recess inside the aperture mouth
        const shade = 1.0 - innerBlend * 0.72;
        colors.push(0.28 * shade, 0.18 * shade, 0.10 * shade);
      } else if (isNerite) {
        // Zebra Nerite: deep espresso shell with bold undulating golden-cream axial chevron bands
        const zigzag = Math.sin(theta * 5.2 + Math.sin(angle * 2.0) * 1.35);
        const stripe = zigzag > 0.10 ? 1.0 : 0.0;
        colors.push(
          0.22 + stripe * 0.62,
          0.15 + stripe * 0.47,
          0.09 + stripe * 0.20
        );
      } else {
        // Golden Mystery Snail: warm luminous golden-amber shell with subtle suture & growth banding
        const growthBand = 0.92 + 0.08 * Math.sin(theta * 4.5 + angle * 1.0);
        const sutureShadow = sinR > 0.62 ? 1.0 - (sinR - 0.62) * 0.52 : 1.0;
        const lipWarmth = t > 0.92 ? 0.05 : 0.0;
        colors.push(
          Math.min(1.0, 0.94 * growthBand * sutureShadow + lipWarmth),
          Math.min(1.0, 0.70 * growthBand * sutureShadow + lipWarmth * 0.5),
          Math.min(1.0, 0.18 * growthBand * sutureShadow)
        );
      }
    }
  }

  // Winding ordered so vertex normals point outward (+normal away from spiral tube axis)
  for (let i = 0; i < totalSteps; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const aIdx = i * (radialSegments + 1) + j;
      const bIdx = aIdx + radialSegments + 1;
      indices.push(aIdx, aIdx + 1, bIdx);
      indices.push(bIdx, aIdx + 1, bIdx + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Dextral gastropod carriage posture:
  // Align aperture forward (+Z) onto the emerging neck, and tilt spire backward-right-up (-Z, -X, +Y).
  const turnRemainder = (turns % 1) * Math.PI * 2;
  geometry.rotateY(-turnRemainder - (isNerite ? 0.30 : 0.36));
  geometry.rotateX(isNerite ? -0.22 : -0.32);
  geometry.rotateZ(isNerite ? -0.14 : -0.22);

  geometry.computeBoundingBox();
  const box = geometry.boundingBox || new THREE.Box3();
  const centerX = (box.min.x + box.max.x) * 0.5;
  const centerZ = (box.min.z + box.max.z) * 0.5;

  // Seat base cleanly atop the body saddle (y >= 0.055) and horizontally centered
  geometry.translate(-centerX, 0.055 - box.min.y, -centerZ);

  return geometry;
}

export function createOrganicSnailFootGeometry(): THREE.BufferGeometry {
  const zSegments = 36;
  const radSegments = 24;
  const verts: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= zSegments; iz++) {
    const tz = iz / zSegments;
    const z = -0.44 + tz * 0.91; // Sleek oval gastropod body (-0.44 tail to +0.47 snout margin)

    // Real gastropod foot planform: slender tapered tail behind, smooth oval mid-body, softly rounded snout apron
    const frontCap = tz > 0.84 ? Math.sqrt(Math.max(0.0004, 1.0 - Math.pow((tz - 0.84) / 0.16, 2))) : 1.0;
    const backTaper = tz < 0.30 ? Math.pow(Math.max(0.0004, tz / 0.30), 0.70) : 1.0;
    const neckWaist = tz > 0.62 ? 1.0 - 0.18 * Math.sin(((tz - 0.62) / 0.38) * Math.PI * 0.8) : 1.0;
    const midSwell = (0.145 + 0.020 * Math.sin(tz * Math.PI)) * neckWaist;
    const halfWidth = Math.max(0.006, midSwell * frontCap * backTaper);

    // Sculpted sagittal silhouette:
    // - Low flat tail (0.03..0.045) carrying the operculum cleanly behind the shell
    // - Narrow central visceral hump tucked strictly INSIDE the shell cavity (tz ~ 0.28..0.56)
    // - Smoothly descending muscular neck bridging naturally from shell mouth to head/snout (tz ~ 0.54..1.0)
    const baseSkirt = 0.038 * Math.pow(frontCap * backTaper, 0.45);
    const visceralFactor =
      tz > 0.28 && tz < 0.56 ? Math.sin(((tz - 0.28) / 0.28) * Math.PI) : 0;
    const visceralStalk = visceralFactor * 0.125;
    const neckArch =
      tz > 0.50 ? Math.sin(((tz - 0.50) / 0.50) * Math.PI * 0.72) * 0.046 : 0;
    const dorsalHeight = baseSkirt + visceralStalk + neckArch;
    const soleY = 0.003;

    // Subtle transverse muscular pedal wave shading on the ventral creeping sole
    const pedalWave = 0.5 + 0.5 * Math.sin(tz * Math.PI * 11.0);

    for (let ir = 0; ir <= radSegments; ir++) {
      const isSeam = ir === 0 || ir === radSegments;
      const uRad = isSeam ? 0 : ir / radSegments;
      const angle = uRad * Math.PI * 2;
      const cosA = isSeam ? 1.0 : Math.cos(angle);
      const sinA = isSeam ? 0.0 : Math.sin(angle);

      // Keep the raised visceral stalk narrower so it stays tucked inside the shell cavity without poking out
      const visceralNarrow = 1.0 - 0.56 * visceralFactor * Math.max(0, sinA);
      let x = cosA * halfWidth * visceralNarrow;
      let y: number;
      if (sinA >= 0) {
        const skirtFlare = (1.0 - Math.pow(sinA, 0.72)) * 0.015 * frontCap * backTaper;
        x += cosA * skirtFlare;
        const domeProfile = Math.pow(sinA, 0.68);
        y = soleY + 0.007 + dorsalHeight * domeProfile;

        // Warm creamy-buff base vertex colors (species material color applies final tint)
        const mottle = 0.03 * Math.sin(uRad * 14.0 + tz * 18.0) * Math.cos(tz * 12.0 - uRad * 8.0);
        const edgeLight = (1.0 - sinA) * 0.05;
        colors.push(
          Math.min(1.0, 0.94 + edgeLight + mottle),
          Math.min(1.0, 0.85 + edgeLight * 0.85 + mottle * 0.7),
          Math.min(1.0, 0.68 + edgeLight * 0.6 + mottle * 0.4)
        );
      } else {
        // Flat closed downward-facing creeping sole (y < 0.01) for crisp sand/glass contact
        const edgeBlend = 1.0 + sinA;
        const seamFlare = edgeBlend * edgeBlend * 0.015 * frontCap * backTaper;
        x += cosA * seamFlare;
        y = soleY + (1.0 + sinA * 0.65) * 0.0042;

        // Pale cream ventral sole with subtle transverse muscular locomotion waves
        const band = 0.93 + 0.06 * pedalWave;
        colors.push(0.98 * band, 0.93 * band, 0.78 * band);
      }

      verts.push(x, y, z);
      uvs.push(ir / radSegments, tz);
    }
  }

  // Winding ordered so dorsal normals point +Y and ventral sole normals point -Y
  for (let iz = 0; iz < zSegments; iz++) {
    for (let ir = 0; ir < radSegments; ir++) {
      const a = iz * (radSegments + 1) + ir;
      const b = a + radSegments + 1;
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

export function createSnailTentacleGeometry(): THREE.BufferGeometry {
  // Slender, graceful tapered gastropod tentacle extending forward along +Z with gentle upward arc.
  // Built symmetric in X with smooth taper to a fine tip (zero bulbous club).
  const rings = 14;
  const segs = 10;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = 0.26;

  for (let ir = 0; ir <= rings; ir++) {
    const t = ir / rings;
    const z = t * length;
    const curveY = Math.sin(t * Math.PI * 0.72) * 0.030 + t * 0.020;
    const r = 0.013 * (1.0 - t * 0.80);

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r + curveY;
      verts.push(x, y, z);
      uvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

// ============================================================================
// STREAMLINED GHOST SHRIMP (CALM, REALISTIC EPIBENTHIC DECAPOD)
// ============================================================================

export function createShrimpCarapaceGeometry(): THREE.BufferGeometry {
  const zRings = 24;
  const radialSegs = 20;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = 0.56;

  for (let iz = 0; iz <= zRings; iz++) {
    const t = iz / zRings;
    const z = -0.22 + t * length;

    let rx: number;
    let ry: number;
    let offsetY = 0.0;

    if (t < 0.72) {
      const bodyT = t / 0.72;
      const swell = Math.sin(bodyT * Math.PI * 0.85 + 0.15);
      rx = smax(0.08, 0.135 * swell, 0.02);
      ry = smax(0.09, 0.145 * swell, 0.02);
      offsetY = 0.015;
    } else {
      const rostT = (t - 0.72) / 0.28;
      rx = (1.0 - rostT) * 0.065 + 0.008;
      ry = (1.0 - rostT) * 0.075 + 0.008;
      offsetY = 0.015 + rostT * 0.045;
    }

    for (let is = 0; is <= radialSegs; is++) {
      const angle = (is / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let toothR = 0.0;
      if (sinA > 0.75 && t > 0.3) {
        toothR = Math.max(0, Math.sin(t * 36.0)) * 0.012;
      }

      let lateralExp = 0.0;
      if (t < 0.65 && Math.abs(cosA) > 0.6) {
        lateralExp = 0.016 * Math.sin((t / 0.65) * Math.PI);
      }

      const x = cosA * (rx + lateralExp);
      const y = sinA * (ry + toothR) + offsetY;
      verts.push(x, y, z);
      uvs.push(is / radialSegs, t);
    }
  }

  for (let iz = 0; iz < zRings; iz++) {
    for (let is = 0; is < radialSegs; is++) {
      const a = iz * (radialSegs + 1) + is;
      const b = a + radialSegs + 1;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

export function createShrimpSomiteGeometry(index: number): THREE.BufferGeometry {
  const zRings = 10;
  const radialSegs = 16;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = 0.16;

  const taper = 1.0 - index * 0.085;
  const isHump = index === 2;

  for (let iz = 0; iz <= zRings; iz++) {
    const t = iz / zRings;
    const z = -length * 0.5 + t * length;

    let rx = 0.105 * taper;
    let ry = 0.115 * taper;
    if (isHump) {
      ry *= 1.18;
    }

    for (let is = 0; is <= radialSegs; is++) {
      const angle = (is / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let pleuraExtend = 0.0;
      if (sinA < 0.0 && Math.abs(cosA) > 0.3) {
        pleuraExtend = 0.024 * taper * Math.abs(cosA);
      }

      const x = cosA * rx;
      const y = sinA * ry - pleuraExtend;
      verts.push(x, y, z);
      uvs.push(is / radialSegs, t);
    }
  }

  for (let iz = 0; iz < zRings; iz++) {
    for (let is = 0; is < radialSegs; is++) {
      const a = iz * (radialSegs + 1) + is;
      const b = a + radialSegs + 1;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

export function createShrimpTelsonGeometry(): THREE.BufferGeometry {
  const zRings = 12;
  const segs = 12;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = 0.22;

  for (let iz = 0; iz <= zRings; iz++) {
    const t = iz / zRings;
    const z = -t * length;
    const rx = (1.0 - t * 0.85) * 0.038;
    const ry = (1.0 - t * 0.85) * 0.022;

    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      const x = Math.cos(angle) * rx;
      const y = Math.sin(angle) * ry;
      verts.push(x, y, z);
      uvs.push(is / segs, t);
    }
  }

  for (let iz = 0; iz < zRings; iz++) {
    for (let is = 0; is < segs; is++) {
      const a = iz * (segs + 1) + is;
      const b = a + segs + 1;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

export function createShrimpUropodGeometry(isExopod: boolean): THREE.BufferGeometry {
  const rings = 10;
  const segs = 10;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = isExopod ? 0.24 : 0.20;

  for (let ir = 0; ir <= rings; ir++) {
    const t = ir / rings;
    const z = -t * length;
    const width = Math.sin(t * Math.PI * 0.75 + 0.25) * (isExopod ? 0.075 : 0.06);

    for (let is = 0; is <= segs; is++) {
      const tx = (is / segs - 0.5) * 2.0;
      const x = tx * width;
      const y = -Math.pow(tx, 2.0) * 0.01;
      verts.push(x, y, z);
      uvs.push(is / segs, t);
    }
  }

  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}

export function createShrimpPereiopodSegmentGeometry(
  startT: number,
  endT: number
): THREE.BufferGeometry {
  if (!Number.isFinite(startT) || !Number.isFinite(endT) || startT < 0 || endT > 1 || endT <= startT) {
    throw new RangeError('Shrimp pereiopod segment bounds must satisfy 0 <= startT < endT <= 1.');
  }
  const rings = 6;
  const segs = 8;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const totalLength = 0.26;
  const curve = (t: number) => Math.sin(t * Math.PI * 0.6) * 0.04;
  const startCurve = curve(startT);

  for (let ir = 0; ir <= rings; ir++) {
    const localT = ir / rings;
    const t = startT + (endT - startT) * localT;
    const y = -localT * (endT - startT) * totalLength;
    const z = curve(t) - startCurve;
    const radius = (1.0 - t * 0.5) * 0.012;
    for (let is = 0; is <= segs; is++) {
      const angle = (is / segs) * Math.PI * 2;
      verts.push(Math.cos(angle) * radius, y, z + Math.sin(angle) * radius);
      uvs.push(is / segs, localT);
    }
  }
  for (let ir = 0; ir < rings; ir++) {
    for (let is = 0; is < segs; is++) {
      const a = ir * (segs + 1) + is;
      const b = a + segs + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createShrimpPereiopodGeometry(hasChela: boolean): THREE.BufferGeometry {
  // Compatibility wrapper: the legacy whole-limb silhouette is now assembled
  // from three independently articulated segments by the shrimp renderer.
  void hasChela;
  return createShrimpPereiopodSegmentGeometry(0, 1);
}
