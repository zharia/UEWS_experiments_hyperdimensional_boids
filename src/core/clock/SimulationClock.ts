/**
 * SimulationClock manages multi-scalar temporal progression.
 * Distinguishes:
 *  - wall clock (real elapsed time)
 *  - simulation clock (world time with acceleration/pausing)
 *  - distinct process frequency channels (locomotion 60Hz, perception 10Hz, behaviour 2Hz, antics 1Hz, ecology 0.1Hz, succession 0.02Hz)
 */

export interface ProcessTickTrigger {
  locomotion: boolean;
  perception: boolean;
  behaviour: boolean;
  antics: boolean;
  ecology: boolean;
  succession: boolean;
}

export interface ProcessChannelDts {
  locomotion: number;
  perception: number;
  behaviour: number;
  antics: number;
  ecology: number;
  succession: number;
}

export interface ClockSnapshot {
  wallTimeMs: number;
  simulationTimeSeconds: number;
  timeScale: number;
  isPaused: boolean;
  tickCount: number;
}

export class SimulationClock {
  // Real world tracking
  private _lastWallTimeMs: number = 0;
  private _wallTimeMs: number = 0;

  // Simulation time in seconds
  private _simulationTimeSeconds: number = 0;
  private _timeScale: number = 1.0;
  private _isPaused: boolean = false;
  private _tickCount: number = 0;

  // Process frequency period thresholds (seconds)
  public static readonly PERIOD_LOCOMOTION = 1.0 / 60.0; // 60 Hz
  public static readonly PERIOD_PERCEPTION = 1.0 / 10.0; // 10 Hz
  public static readonly PERIOD_BEHAVIOUR = 1.0 / 2.0;   // 2 Hz
  public static readonly PERIOD_ANTICS = 1.0 / 1.0;      // 1 Hz
  public static readonly PERIOD_ECOLOGY = 10.0;          // 0.1 Hz
  public static readonly PERIOD_SUCCESSION = 50.0;       // 0.02 Hz

  // Accumulated process timers
  private _accumLocomotion = 0;
  private _accumPerception = 0;
  private _accumBehaviour = 0;
  private _accumAntics = 0;
  private _accumEcology = 0;
  private _accumSuccession = 0;

  public static readonly MAX_RAW_DT_SECONDS = 0.2;
  public static readonly MAX_WALL_FALLBACK_DT_SECONDS = 0.1;

  constructor(initialSimTime: number = 0, initialScale: number = 1.0) {
    this._simulationTimeSeconds = Number.isFinite(initialSimTime) ? Math.max(0, initialSimTime) : 0;
    this._timeScale = Number.isFinite(initialScale) ? Math.max(0, Math.min(100.0, initialScale)) : 1.0;
    this._wallTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastWallTimeMs = this._wallTimeMs;
  }

  public get simulationTime(): number {
    return this._simulationTimeSeconds;
  }

  public set simulationTime(time: number) {
    if (!Number.isFinite(time)) return;
    this._simulationTimeSeconds = Math.max(0, time);
  }

  public get timeScale(): number {
    return this._timeScale;
  }

  public set timeScale(scale: number) {
    if (!Number.isFinite(scale)) return;
    this._timeScale = Math.max(0, Math.min(100.0, scale));
  }

  public get isPaused(): boolean {
    return this._isPaused;
  }

  public set isPaused(paused: boolean) {
    this._isPaused = paused;
  }

  public get tickCount(): number {
    return this._tickCount;
  }

  public get lastWallTimeMs(): number {
    return this._lastWallTimeMs;
  }

  public pause(): void {
    this._isPaused = true;
  }

  public resume(): void {
    this._isPaused = false;
    this.resetWallAnchor();
  }

  public setPaused(paused: boolean): boolean {
    if (paused) {
      this.pause();
    } else {
      this.resume();
    }
    return this._isPaused;
  }

  public togglePaused(): boolean {
    return this.setPaused(!this._isPaused);
  }

  public setTimeScale(scale: number): number {
    this.timeScale = scale;
    return this._timeScale;
  }

  public setSimulationTime(time: number): number {
    this.simulationTime = time;
    return this._simulationTimeSeconds;
  }

  public resetWallAnchor(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastWallTimeMs = now;
    this._wallTimeMs = now;
  }

  public reset(simTime: number = 0, timeScale: number = 1.0): void {
    this.simulationTime = simTime;
    this.timeScale = timeScale;
    this._isPaused = false;
    this._tickCount = 0;
    this._accumLocomotion = 0;
    this._accumPerception = 0;
    this._accumBehaviour = 0;
    this._accumAntics = 0;
    this._accumEcology = 0;
    this._accumSuccession = 0;
    this.resetWallAnchor();
  }

  /**
   * Advances the simulation clock by raw elapsed delta (or measures from wall time if dt not provided).
   * Returns a trigger mask indicating which multi-scalar processes should execute this tick.
   */
  public advance(rawDtSeconds?: number, applyTimeScale: boolean = true): {
    simDt: number;
    triggers: ProcessTickTrigger;
    channelDts: ProcessChannelDts;
  } {
    const currentWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const wallFallbackDt = Math.max(
      0,
      Math.min(SimulationClock.MAX_WALL_FALLBACK_DT_SECONDS, (currentWallMs - this._lastWallTimeMs) / 1000)
    );
    const wallDt =
      rawDtSeconds !== undefined
        ? Number.isFinite(rawDtSeconds)
          ? Math.max(0, rawDtSeconds)
          : 0
        : wallFallbackDt;
    this._lastWallTimeMs = currentWallMs;
    this._wallTimeMs = currentWallMs;

    if (this._isPaused || this._timeScale <= 0 || wallDt <= 0) {
      return {
        simDt: 0,
        triggers: {
          locomotion: false,
          perception: false,
          behaviour: false,
          antics: false,
          ecology: false,
          succession: false,
        },
        channelDts: {
          locomotion: 0,
          perception: 0,
          behaviour: 0,
          antics: 0,
          ecology: 0,
          succession: 0,
        },
      };
    }

    const clampedWallDt = Math.min(SimulationClock.MAX_RAW_DT_SECONDS, wallDt);
    const simDt = clampedWallDt * (applyTimeScale ? this._timeScale : 1.0);
    this._simulationTimeSeconds += simDt;
    this._tickCount++;

    // Accumulate for multi-scalar sub-processes
    this._accumLocomotion += simDt;
    this._accumPerception += simDt;
    this._accumBehaviour += simDt;
    this._accumAntics += simDt;
    this._accumEcology += simDt;
    this._accumSuccession += simDt;

    const triggers: ProcessTickTrigger = {
      locomotion: this._accumLocomotion >= SimulationClock.PERIOD_LOCOMOTION,
      perception: this._accumPerception >= SimulationClock.PERIOD_PERCEPTION,
      behaviour: this._accumBehaviour >= SimulationClock.PERIOD_BEHAVIOUR,
      antics: this._accumAntics >= SimulationClock.PERIOD_ANTICS,
      ecology: this._accumEcology >= SimulationClock.PERIOD_ECOLOGY,
      succession: this._accumSuccession >= SimulationClock.PERIOD_SUCCESSION,
    };

    const channelDts: ProcessChannelDts = {
      locomotion: triggers.locomotion
        ? this._accumLocomotion - (this._accumLocomotion % SimulationClock.PERIOD_LOCOMOTION)
        : 0,
      perception: triggers.perception
        ? this._accumPerception - (this._accumPerception % SimulationClock.PERIOD_PERCEPTION)
        : 0,
      behaviour: triggers.behaviour
        ? this._accumBehaviour - (this._accumBehaviour % SimulationClock.PERIOD_BEHAVIOUR)
        : 0,
      antics: triggers.antics
        ? this._accumAntics - (this._accumAntics % SimulationClock.PERIOD_ANTICS)
        : 0,
      ecology: triggers.ecology
        ? this._accumEcology - (this._accumEcology % SimulationClock.PERIOD_ECOLOGY)
        : 0,
      succession: triggers.succession
        ? this._accumSuccession - (this._accumSuccession % SimulationClock.PERIOD_SUCCESSION)
        : 0,
    };

    if (triggers.locomotion) this._accumLocomotion %= SimulationClock.PERIOD_LOCOMOTION;
    if (triggers.perception) this._accumPerception %= SimulationClock.PERIOD_PERCEPTION;
    if (triggers.behaviour) this._accumBehaviour %= SimulationClock.PERIOD_BEHAVIOUR;
    if (triggers.antics) this._accumAntics %= SimulationClock.PERIOD_ANTICS;
    if (triggers.ecology) this._accumEcology %= SimulationClock.PERIOD_ECOLOGY;
    if (triggers.succession) this._accumSuccession %= SimulationClock.PERIOD_SUCCESSION;

    return { simDt, triggers, channelDts };
  }

  public captureSnapshot(): ClockSnapshot {
    return {
      wallTimeMs: this._wallTimeMs,
      simulationTimeSeconds: this._simulationTimeSeconds,
      timeScale: this._timeScale,
      isPaused: this._isPaused,
      tickCount: this._tickCount,
    };
  }

  public restoreSnapshot(snapshot: ClockSnapshot): void {
    this.simulationTime = snapshot.simulationTimeSeconds;
    this.timeScale = snapshot.timeScale;
    this._isPaused = snapshot.isPaused;
    this._tickCount = snapshot.tickCount;
    this.resetWallAnchor();
  }
}
