/**
 * Observer Model (Wall-Clock Presence Boundary Adapter).
 *
 * Implements observer presence abstraction using real wall-clock user-idle timing:
 *  - ABSENT: tab hidden / blurred; simulation pauses background rendering without ecological drift
 *  - PRESENT: user tab is open or window in background
 *  - WATCHING: active viewport focus and camera gaze
 *  - INTERACTING: user is feeding, cleaning glass, stirring water, or tapping
 *  - INACTIVE: user idle in wall-clock time for extended duration (> _idleTimeoutSeconds)
 */

import { ObserverState } from '../antics/salience/AnticSalience';
export type { ObserverState };

export class ObserverModel {
  private _state: ObserverState = 'WATCHING';
  private _lastInteractionTimestamp: number = 0;
  private _idleTimeoutSeconds: number = 45.0;

  constructor(initialState: ObserverState = 'WATCHING') {
    this._state = initialState;
    this._lastInteractionTimestamp = Date.now() / 1000;
  }

  public get state(): ObserverState {
    return this._state;
  }

  public set state(s: ObserverState) {
    this._state = s;
  }

  public setState(s: ObserverState): void {
    this._state = s;
  }

  public recordInteraction(nowWallSeconds: number = Date.now() / 1000): void {
    this._state = 'INTERACTING';
    this._lastInteractionTimestamp = nowWallSeconds;
  }

  public recordFocus(): void {
    if (this._state !== 'INTERACTING') {
      this._state = 'WATCHING';
    }
  }

  public recordBlur(): void {
    this._state = 'ABSENT';
  }

  public update(nowWallSeconds: number = Date.now() / 1000): void {
    const idleSeconds = Math.max(0, nowWallSeconds - this._lastInteractionTimestamp);

    if (this._state === 'INTERACTING' && idleSeconds > 5.0) {
      this._state = 'WATCHING';
    } else if (this._state === 'WATCHING' && idleSeconds > this._idleTimeoutSeconds) {
      this._state = 'INACTIVE';
    }
  }
}
