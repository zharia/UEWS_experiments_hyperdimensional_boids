/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Analytic signed-distance field (SDF) primitive library for renderer-agnostic
 * contact queries (plane, sphere, capsule, box, cylinder).
 * Mirrors the primitive family used in NeDO-Web-Sim for lightweight CPU/headless
 * debris, frond, and organism collision projection without WebGPU requirements.
 */

export type Vec3Tuple = readonly [number, number, number];

export type AnalyticSdfPrimitive =
  | { readonly kind: 'plane'; readonly normal: Vec3Tuple; readonly offset: number }
  | { readonly kind: 'sphere'; readonly center: Vec3Tuple; readonly radius: number }
  | { readonly kind: 'capsule'; readonly a: Vec3Tuple; readonly b: Vec3Tuple; readonly radius: number }
  | { readonly kind: 'box'; readonly center: Vec3Tuple; readonly halfExtents: Vec3Tuple }
  | { readonly kind: 'cylinder'; readonly center: Vec3Tuple; readonly radius: number; readonly halfHeight: number };

export interface SdfSample {
  /** Signed distance: > 0 outside, 0 on surface, < 0 penetrating. */
  readonly distance: number;
  /** Unit outward surface normal at the point. */
  readonly normal: Vec3Tuple;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeOrFallback(nx: number, ny: number, nz: number): Vec3Tuple {
  const len = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(len) || len < 1e-8) return [0, 1, 0];
  return [nx / len, ny / len, nz / len];
}

/**
 * Evaluate exact signed distance from point `p` to an analytic primitive.
 */
export function evaluateAnalyticSdfDistance(p: Vec3Tuple, primitive: AnalyticSdfPrimitive): number {
  const [px, py, pz] = p;
  switch (primitive.kind) {
    case 'plane': {
      const [nx, ny, nz] = normalizeOrFallback(primitive.normal[0], primitive.normal[1], primitive.normal[2]);
      return px * nx + py * ny + pz * nz - primitive.offset;
    }
    case 'sphere': {
      const dx = px - primitive.center[0];
      const dy = py - primitive.center[1];
      const dz = pz - primitive.center[2];
      return Math.hypot(dx, dy, dz) - Math.max(0, primitive.radius);
    }
    case 'capsule': {
      const [ax, ay, az] = primitive.a;
      const [bx, by, bz] = primitive.b;
      const abx = bx - ax;
      const aby = by - ay;
      const abz = bz - az;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      const t =
        abLenSq > 1e-12
          ? clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq, 0, 1)
          : 0;
      const cx = ax + abx * t;
      const cy = ay + aby * t;
      const cz = az + abz * t;
      return Math.hypot(px - cx, py - cy, pz - cz) - Math.max(0, primitive.radius);
    }
    case 'box': {
      const qx = Math.abs(px - primitive.center[0]) - Math.max(0, primitive.halfExtents[0]);
      const qy = Math.abs(py - primitive.center[1]) - Math.max(0, primitive.halfExtents[1]);
      const qz = Math.abs(pz - primitive.center[2]) - Math.max(0, primitive.halfExtents[2]);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
      const inside = Math.min(Math.max(qx, Math.max(qy, qz)), 0);
      return outside + inside;
    }
    case 'cylinder': {
      const dx = px - primitive.center[0];
      const dy = py - primitive.center[1];
      const dz = pz - primitive.center[2];
      const radial = Math.hypot(dx, dz) - Math.max(0, primitive.radius);
      const vertical = Math.abs(dy) - Math.max(0, primitive.halfHeight);
      const outside = Math.hypot(Math.max(radial, 0), Math.max(vertical, 0));
      const inside = Math.min(Math.max(radial, vertical), 0);
      return outside + inside;
    }
  }
}

/**
 * Evaluate both signed distance and unit outward normal using exact analytic
 * plane/sphere/capsule normals and central finite differences for box/cylinder.
 */
export function evaluateAnalyticSdf(p: Vec3Tuple, primitive: AnalyticSdfPrimitive): SdfSample {
  const distance = evaluateAnalyticSdfDistance(p, primitive);
  if (primitive.kind === 'plane') {
    return {
      distance,
      normal: normalizeOrFallback(primitive.normal[0], primitive.normal[1], primitive.normal[2]),
    };
  }
  if (primitive.kind === 'sphere') {
    return {
      distance,
      normal: normalizeOrFallback(
        p[0] - primitive.center[0],
        p[1] - primitive.center[1],
        p[2] - primitive.center[2]
      ),
    };
  }
  if (primitive.kind === 'capsule') {
    const [ax, ay, az] = primitive.a;
    const [bx, by, bz] = primitive.b;
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    const t =
      abLenSq > 1e-12
        ? clamp(((p[0] - ax) * abx + (p[1] - ay) * aby + (p[2] - az) * abz) / abLenSq, 0, 1)
        : 0;
    return {
      distance,
      normal: normalizeOrFallback(
        p[0] - (ax + abx * t),
        p[1] - (ay + aby * t),
        p[2] - (az + abz * t)
      ),
    };
  }

  const eps = 1e-4;
  const gx =
    evaluateAnalyticSdfDistance([p[0] + eps, p[1], p[2]], primitive) -
    evaluateAnalyticSdfDistance([p[0] - eps, p[1], p[2]], primitive);
  const gy =
    evaluateAnalyticSdfDistance([p[0], p[1] + eps, p[2]], primitive) -
    evaluateAnalyticSdfDistance([p[0], p[1] - eps, p[2]], primitive);
  const gz =
    evaluateAnalyticSdfDistance([p[0], p[1], p[2] + eps], primitive) -
    evaluateAnalyticSdfDistance([p[0], p[1], p[2] - eps], primitive);
  return { distance, normal: normalizeOrFallback(gx, gy, gz) };
}

/**
 * Push point `p` outside a primitive surface plus optional `contactRadius`.
 * Returns `{ position, penetrated, penetrationDepth, normal }`.
 */
export function projectOutOfAnalyticSdf(
  p: Vec3Tuple,
  primitive: AnalyticSdfPrimitive,
  contactRadius = 0
): {
  readonly position: Vec3Tuple;
  readonly penetrated: boolean;
  readonly penetrationDepth: number;
  readonly normal: Vec3Tuple;
} {
  const sample = evaluateAnalyticSdf(p, primitive);
  const margin = Math.max(0, contactRadius);
  const signedClearance = sample.distance - margin;
  if (signedClearance >= 0) {
    return {
      position: p,
      penetrated: false,
      penetrationDepth: 0,
      normal: sample.normal,
    };
  }
  const depth = -signedClearance;
  return {
    position: [
      p[0] + sample.normal[0] * depth,
      p[1] + sample.normal[1] * depth,
      p[2] + sample.normal[2] * depth,
    ],
    penetrated: true,
    penetrationDepth: depth,
    normal: sample.normal,
  };
}
