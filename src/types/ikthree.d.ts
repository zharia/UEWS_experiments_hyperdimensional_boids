declare module '@upf-gti/ikthree' {
  import type { Object3D, Skeleton } from 'three';

  export interface IKJointTypes {
    readonly OMNI: 0;
    readonly HINGE: 1;
    readonly BALLSOCKET: 2;
  }

  export interface IKConfiguration {
    constraintsEnabler?: boolean;
    iterations?: number;
    thresholdTargetSq?: number;
    thresholdCosAngle?: number;
    thresholdAngle?: number;
    thresholdIterSqDist?: number;
  }

  export interface IKChainSolver {
    setConfiguration(options: IKConfiguration): void;
    createChain(
      chain: number[],
      constraints: Array<Record<string, unknown> | null> | null,
      target: Object3D,
      name?: string
    ): void;
    removeAllChains(): void;
    update(): void;
  }

  export class FABRIKSolver implements IKChainSolver {
    static readonly JOINTTYPES: IKJointTypes;
    constructor(skeleton: Skeleton);
    setConfiguration(options: IKConfiguration): void;
    createChain(chain: number[], constraints: Array<Record<string, unknown> | null> | null, target: Object3D, name?: string): void;
    removeAllChains(): void;
    update(): void;
  }

  export class CCDIKSolver implements IKChainSolver {
    static readonly JOINTTYPES: IKJointTypes;
    constructor(skeleton: Skeleton);
    setConfiguration(options: IKConfiguration): void;
    createChain(chain: number[], constraints: Array<Record<string, unknown> | null> | null, target: Object3D, name?: string): void;
    removeAllChains(): void;
    update(): void;
  }
}
