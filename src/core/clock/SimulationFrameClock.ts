/**
 * One render-frame boundary for the aquarium's shared simulation timeline.
 *
 * Wall/render time remains available for camera and presentation motion. The
 * returned simulation delta is the sole delta supplied to authoritative
 * simulation subsystems for that frame.
 */
export interface SimulationFrameStep {
  /** Clamped wall delta used for frame-rate-independent presentation motion. */
  frameDt: number;
  /** Shared simulation delta; zero while any authoritative kernel is paused. */
  simDt: number;
  /** Monotonic aquarium simulation time after this frame's advance. */
  elapsedTime: number;
}

export class SimulationFrameClock {
  public static readonly MAX_FRAME_DT_SECONDS = 0.05;
  private _elapsedTime = 0;

  constructor(initialElapsedTime = 0) {
    this._elapsedTime = Number.isFinite(initialElapsedTime)
      ? Math.max(0, initialElapsedTime)
      : 0;
  }

  public get elapsedTime(): number {
    return this._elapsedTime;
  }

  public reset(elapsedTime = 0): void {
    this._elapsedTime = Number.isFinite(elapsedTime)
      ? Math.max(0, elapsedTime)
      : 0;
  }

  public advance(rawFrameDt: number, paused: boolean, timeScale = 1): SimulationFrameStep {
    const frameDt = Number.isFinite(rawFrameDt)
      ? Math.min(SimulationFrameClock.MAX_FRAME_DT_SECONDS, Math.max(0, rawFrameDt))
      : 0;
    const safeTimeScale = Number.isFinite(timeScale) ? Math.max(0, Math.min(100, timeScale)) : 1;
    const simDt = paused ? 0 : frameDt * safeTimeScale;
    this._elapsedTime += simDt;
    return { frameDt, simDt, elapsedTime: this._elapsedTime };
  }
}
