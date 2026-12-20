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
  const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  // Gracefully accept legacy glTF 2.0 KHR_materials_pbrSpecularGlossiness assets without console spam.
  loader.register((parser) => ({
    name: "KHR_materials_pbrSpecularGlossiness",
    extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>) {
      const materialDef = parser.json.materials?.[materialIndex];
      const ext = materialDef?.extensions?.KHR_materials_pbrSpecularGlossiness;
      if (!ext) return null;
      const pending: Promise<unknown>[] = [];
      if (Array.isArray(ext.diffuseFactor)) {
        const [r = 1, g = 1, b = 1, a = 1] = ext.diffuseFactor;
        const c = materialParams.color as { setRGB?: (r: number, g: number, b: number) => void } | undefined;
        if (c?.setRGB) c.setRGB(r, g, b);
        if (a < 1) materialParams.opacity = a;
      }
      if (ext.diffuseTexture && !materialParams.map) {
        pending.push(parser.assignTexture(materialParams, "map", ext.diffuseTexture));
      }
      if (typeof ext.glossinessFactor === "number") {
        materialParams.roughness = Math.max(0.08, Math.min(1, 1 - ext.glossinessFactor));
      }
      return pending.length ? Promise.all(pending).then(() => undefined) : null;
    },
  }));
  return loader;
}
