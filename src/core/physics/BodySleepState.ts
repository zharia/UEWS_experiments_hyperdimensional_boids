/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Per-body sleeping and support-loss waking tracker.
 * Architecture pattern adapted from NeDO-Web-Sim for zero-dependency,
 * renderer-independent simulation updates (benthic debris, settled fronds,
 * pebbles, and low-energy resting organisms).
 */

export interface BodySleepConfig {
  /** Linear speed below which a body qualifies for sleep (world units / s). */
  readonly sleepLinearSpeed: number;
  /** Angular speed below which a body qualifies for sleep (rad / s). */
  readonly sleepAngularSpeed: number;
  /** Continuous quiet duration required before entering sleep (s). */
  readonly sleepDelaySec: number;
  /** Support elevation drop that immediately wakes a sleeping body (world units). */
  readonly supportLossEpsilon: number;
  /** Minimum external impulse magnitude that wakes a sleeping body. */
  readonly wakeImpulseThreshold: number;
}

export const DEFAULT_BODY_SLEEP_CONFIG: BodySleepConfig = {
  sleepLinearSpeed: 0.015,
  sleepAngularSpeed: 0.03,
  sleepDelaySec: 0.5,
  supportLossEpsilon: 0.01,
  wakeImpulseThreshold: 1e-3,
};

export interface BodySleepSnapshot {
  readonly sleeping: boolean;
  readonly quietTimeSec: number;
  readonly lastSupportY: number | null;
}

export interface BodySleepStepInput {
  readonly dtSec: number;
  readonly linearSpeed: number;
  readonly angularSpeed?: number;
  /** Current ground/support height directly beneath the body, if resting on support. */
  readonly supportY?: number | null;
  /** External impulse or disturbance magnitude applied this step. */
  readonly impulseMagnitude?: number;
}

/**
 * Tracks a single body's sleep state with immediate wake-on-impulse and
 * wake-on-support-loss (e.g., sand erosion, burrowing, or shifting rock).
 */
export class BodySleepState {
  private readonly config: BodySleepConfig;
  private _sleeping = false;
  private _quietTimeSec = 0;
  private _lastSupportY: number | null = null;

  constructor(config: Partial<BodySleepConfig> = {}) {
    this.config = { ...DEFAULT_BODY_SLEEP_CONFIG, ...config };
  }

  public get sleeping(): boolean {
    return this._sleeping;
  }

  public get quietTimeSec(): number {
    return this._quietTimeSec;
  }

  public get lastSupportY(): number | null {
    return this._lastSupportY;
  }

  /** Immediately wake the body and reset its sleep accumulation timer. */
  public wake(supportY?: number | null): void {
    this._sleeping = false;
    this._quietTimeSec = 0;
    if (supportY !== undefined) {
      this._lastSupportY = supportY !== null && Number.isFinite(supportY) ? supportY : null;
    }
  }

  public snapshot(): BodySleepSnapshot {
    return {
      sleeping: this._sleeping,
      quietTimeSec: this._quietTimeSec,
      lastSupportY: this._lastSupportY,
    };
  }

  public restore(snapshot: BodySleepSnapshot): void {
    this._sleeping = Boolean(snapshot.sleeping);
    this._quietTimeSec = Number.isFinite(snapshot.quietTimeSec)
      ? Math.max(0, snapshot.quietTimeSec)
      : 0;
    this._lastSupportY =
      snapshot.lastSupportY !== null && Number.isFinite(snapshot.lastSupportY)
        ? snapshot.lastSupportY
        : null;
  }

  /**
   * Advance the sleep state machine.
   * Returns `true` if the body is awake and should be integrated this step,
   * or `false` if the body remains asleep and integration may be skipped.
   */
  public step(input: BodySleepStepInput): boolean {
    const dt = Number.isFinite(input.dtSec) && input.dtSec > 0 ? input.dtSec : 0;
    const linear = Number.isFinite(input.linearSpeed) ? Math.abs(input.linearSpeed) : 0;
    const angular = Number.isFinite(input.angularSpeed) ? Math.abs(input.angularSpeed!) : 0;
    const impulse = Number.isFinite(input.impulseMagnitude) ? Math.abs(input.impulseMagnitude!) : 0;
    const currentSupportY =
      input.supportY !== undefined && input.supportY !== null && Number.isFinite(input.supportY)
        ? input.supportY
        : null;

    // Wake immediately on external impulse/disturbance.
    if (impulse >= this.config.wakeImpulseThreshold) {
      this.wake(currentSupportY);
      return true;
    }

    // Wake immediately when supporting ground drops or disappears (support-loss waking).
    if (this._lastSupportY !== null) {
      if (currentSupportY === null || this._lastSupportY - currentSupportY > this.config.supportLossEpsilon) {
        this.wake(currentSupportY);
        return true;
      }
    }

    if (currentSupportY !== null) {
      this._lastSupportY = currentSupportY;
    }

    if (linear <= this.config.sleepLinearSpeed && angular <= this.config.sleepAngularSpeed) {
      this._quietTimeSec += dt;
      if (this._quietTimeSec >= this.config.sleepDelaySec) {
        this._sleeping = true;
      }
    } else {
      this._sleeping = false;
      this._quietTimeSec = 0;
    }

    return !this._sleeping;
  }
}

/**
 * Lightweight fixed-size sleep registry for instanced/pooled debris or benthic
 * bodies. Avoids object churn inside per-frame loops.
 */
export class BodySleepPool {
  private readonly sleepingFlags: Uint8Array;
  private readonly quietTimers: Float32Array;
  private readonly lastSupport: Float32Array;
  private readonly hasSupport: Uint8Array;
  private readonly config: BodySleepConfig;

  constructor(capacity: number, config: Partial<BodySleepConfig> = {}) {
    const safeCap = Math.max(1, Math.floor(capacity));
    this.config = { ...DEFAULT_BODY_SLEEP_CONFIG, ...config };
    this.sleepingFlags = new Uint8Array(safeCap);
    this.quietTimers = new Float32Array(safeCap);
    this.lastSupport = new Float32Array(safeCap);
    this.hasSupport = new Uint8Array(safeCap);
  }

  public get capacity(): number {
    return this.sleepingFlags.length;
  }

  public isSleeping(index: number): boolean {
    return this.sleepingFlags[index] === 1;
  }

  public wake(index: number): void {
    this.sleepingFlags[index] = 0;
    this.quietTimers[index] = 0;
  }

  public wakeInSphere(
    positions: Float32Array,
    cx: number,
    cy: number,
    cz: number,
    radius: number
  ): number {
    const r2 = radius * radius;
    let woken = 0;
    for (let i = 0; i < this.sleepingFlags.length; i++) {
      if (this.sleepingFlags[i] === 0) continue;
      const o = i * 3;
      const dx = positions[o]! - cx;
      const dy = positions[o + 1]! - cy;
      const dz = positions[o + 2]! - cz;
      if (dx * dx + dy * dy + dz * dz <= r2) {
        this.wake(i);
        woken++;
      }
    }
    return woken;
  }

  public stepBody(
    index: number,
    dtSec: number,
    linearSpeed: number,
    supportY: number | null = null,
    impulseMagnitude = 0
  ): boolean {
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    if (impulseMagnitude >= this.config.wakeImpulseThreshold) {
      this.wake(index);
      if (supportY !== null && Number.isFinite(supportY)) {
        this.lastSupport[index] = supportY;
        this.hasSupport[index] = 1;
      }
      return true;
    }

    if (this.hasSupport[index] === 1) {
      if (
        supportY === null ||
        !Number.isFinite(supportY) ||
        this.lastSupport[index]! - supportY > this.config.supportLossEpsilon
      ) {
        this.wake(index);
        if (supportY !== null && Number.isFinite(supportY)) {
          this.lastSupport[index] = supportY;
          this.hasSupport[index] = 1;
        } else {
          this.hasSupport[index] = 0;
        }
        return true;
      }
    }

    if (supportY !== null && Number.isFinite(supportY)) {
      this.lastSupport[index] = supportY;
      this.hasSupport[index] = 1;
    }

    if (Math.abs(linearSpeed) <= this.config.sleepLinearSpeed) {
      this.quietTimers[index] = this.quietTimers[index]! + dt;
      if (this.quietTimers[index]! >= this.config.sleepDelaySec) {
        this.sleepingFlags[index] = 1;
      }
    } else {
      this.sleepingFlags[index] = 0;
      this.quietTimers[index] = 0;
    }

    return this.sleepingFlags[index] === 0;
  }
}
