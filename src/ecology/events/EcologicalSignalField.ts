/**
 * Bounded, deterministic, spatially local ecological traces.
 * These are transient causal signals, not a second source of world state.
 */
import { IVector3D, Vector3D } from '../../space/physical/Vector3D';

export type EcologicalSignalType = 'feeding' | 'disturbance' | 'sediment' | 'alarm' | 'shelter';

export interface EcologicalSignal {
  readonly id: number;
  readonly type: EcologicalSignalType;
  readonly position: Vector3D;
  intensity: number;
  readonly decayRate: number;
}

export class EcologicalSignalField {
  private readonly signals: EcologicalSignal[] = [];
  private nextId = 1;

  constructor(public readonly capacity = 256) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Signal capacity must be a positive integer');
  }

  public emit(type: EcologicalSignalType, position: IVector3D, intensity: number, halfLifeSeconds: number): EcologicalSignal {
    const safeIntensity = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0;
    const safeHalfLife = Number.isFinite(halfLifeSeconds) ? Math.max(0.05, halfLifeSeconds) : 0.05;
    const signal: EcologicalSignal = {
      id: this.nextId++,
      type,
      position: new Vector3D(position.x, position.y, position.z),
      intensity: safeIntensity,
      decayRate: Math.LN2 / safeHalfLife,
    };
    if (this.signals.length >= this.capacity) this.signals.shift();
    this.signals.push(signal);
    return signal;
  }

  public update(simDt: number): void {
    if (!Number.isFinite(simDt) || simDt <= 0) return;
    const decayTime = Math.min(simDt, 200);
    for (let i = this.signals.length - 1; i >= 0; i--) {
      const signal = this.signals[i];
      signal.intensity *= Math.exp(-signal.decayRate * decayTime);
      if (signal.intensity < 0.005) this.signals.splice(i, 1);
    }
  }

  public queryInto(position: IVector3D, radius: number, out: EcologicalSignal[]): EcologicalSignal[] {
    out.length = 0;
    if (!Number.isFinite(radius) || radius < 0) return out;
    const radiusSq = radius * radius;
    for (const signal of this.signals) {
      const dx = signal.position.x - position.x;
      const dy = signal.position.y - position.y;
      const dz = signal.position.z - position.z;
      if (dx * dx + dy * dy + dz * dz <= radiusSq) out.push(signal);
    }
    return out;
  }

  public get size(): number { return this.signals.length; }
  public clear(): void { this.signals.length = 0; }
}
