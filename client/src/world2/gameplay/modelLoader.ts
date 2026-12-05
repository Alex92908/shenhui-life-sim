import type { WebGLRenderer } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

// Several licensed environment assets are Draco-compressed. Share one small
// decoder pool across the scene so all GLTF paths load the same asset format.
const draco = new DRACOLoader();
draco.setDecoderPath("./draco/");
draco.setWorkerLimit(2);
const ktx2 = new KTX2Loader().setTranscoderPath("./basis/");

export function configureGLTFRenderer(renderer: WebGLRenderer): void {
  ktx2.detectSupport(renderer);
}

export function createGLTFLoader(): GLTFLoader {
  return new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
}
