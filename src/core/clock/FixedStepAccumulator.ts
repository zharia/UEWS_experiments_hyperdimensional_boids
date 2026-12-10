/**
 * Fixed-step driver for authoritative simulation kernels.
 *
 * Render deltas are accumulated; the callback always receives the same
 * integration interval. The fractional remainder is exposed solely for
 * presentation interpolation and is never fed back into the simulation.
 */
export interface FixedStepAdvance {
  steps: number;
  interpolationAlpha: number;
  remainderSeconds: number;
  backlogSeconds: number;
}

export class FixedStepAccumulator {
  private accumulator = 0;

  constructor(
    public readonly stepSeconds = 1 / 60,
    public readonly maxStepsPerAdvance = 4
  ) {
    if (!Number.isFinite(stepSeconds) || stepSeconds <= 0) {
      throw new RangeError('stepSeconds must be finite and positive');
    }
    if (!Number.isInteger(maxStepsPerAdvance) || maxStepsPerAdvance < 1) {
      throw new RangeError('maxStepsPerAdvance must be a positive integer');
    }
  }

  public get remainderSeconds(): number {
    return this.accumulator;
  }

  public reset(): void {
    this.accumulator = 0;
  }

  public advance(deltaSeconds: number, step: (fixedDt: number) => void): FixedStepAdvance {
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      this.accumulator += deltaSeconds;
    }

    let steps = 0;
    const epsilon = this.stepSeconds * 1e-10;
    while (
      this.accumulator + epsilon >= this.stepSeconds &&
      steps < this.maxStepsPerAdvance
    ) {
      step(this.stepSeconds);
      this.accumulator = Math.max(0, this.accumulator - this.stepSeconds);
      steps++;
    }

    const backlogSeconds = Math.max(0, this.accumulator - this.stepSeconds);
    return {
      steps,
      interpolationAlpha: Math.min(1, this.accumulator / this.stepSeconds),
      remainderSeconds: this.accumulator,
      backlogSeconds,
    };
  }
}
