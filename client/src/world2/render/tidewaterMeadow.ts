import type * as THREE from "three";
import type { SliceGreenArea } from "../cityData";

export interface TidewaterMeadow {
  update(
    focus: { x: number; z: number },
    dt: number,
    greenAreas: readonly SliceGreenArea[] | undefined,
    visible: boolean,
  ): void;
  dispose(): void;
}

export function createTidewaterMeadow(
  _scene: THREE.Scene,
  _groundHeightAt: (x: number, z: number) => number,
): TidewaterMeadow {
  return {
    update() {},
    dispose() {},
  };
}
