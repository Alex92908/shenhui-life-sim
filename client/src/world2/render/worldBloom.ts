import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const horizontal = new THREE.Vector2(1, 0);
const vertical = new THREE.Vector2(0, 1);

/** Keep the stock five-scale glow, then apply it in the tone-mapping pass. */
export class WorldBloomPass extends UnrealBloomPass {
  private readonly clearColorBefore = new THREE.Color();

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    renderer.getClearColor(this.clearColorBefore);
    const alpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    const draw = (target: THREE.WebGLRenderTarget, material: THREE.ShaderMaterial) => {
      this.fsQuad.material = material;
      renderer.setRenderTarget(target);
      renderer.clear(true, false, false);
      this.fsQuad.render(renderer);
    };
    const bright = this.materialHighPassFilter;
    try {
      bright.uniforms.tDiffuse!.value = read.texture;
      bright.uniforms.luminosityThreshold!.value = this.threshold;
      draw(this.renderTargetBright, bright);

      let input = this.renderTargetBright;
      for (let i = 0; i < this.nMips; i++) {
        const blur = this.separableBlurMaterials[i]!;
        const h = this.renderTargetsHorizontal[i]!;
        const v = this.renderTargetsVertical[i]!;
        blur.uniforms.colorTexture!.value = input.texture;
        blur.uniforms.direction!.value = horizontal;
        draw(h, blur);
        blur.uniforms.colorTexture!.value = h.texture;
        blur.uniforms.direction!.value = vertical;
        draw(v, blur);
        input = v;
      }
      this.compositeMaterial.uniforms.bloomStrength!.value = this.strength;
      this.compositeMaterial.uniforms.bloomRadius!.value = this.radius;
      draw(this.renderTargetsHorizontal[0]!, this.compositeMaterial);
    } finally {
      renderer.setClearColor(this.clearColorBefore, alpha);
      renderer.autoClear = autoClear;
    }
  }
}

export function createBloomOutputPass(bloom: WorldBloomPass): OutputPass {
  const output = new OutputPass();
  Object.assign(output.uniforms, { tBloom: { value: bloom.renderTargetsHorizontal[0]!.texture } });
  output.material.fragmentShader = output.material.fragmentShader
    .replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse; uniform sampler2D tBloom;")
    .replace("gl_FragColor = texture2D( tDiffuse, vUv );", `
      gl_FragColor = texture2D( tDiffuse, vUv );
      vec4 glow = texture2D( tBloom, vUv );
      gl_FragColor.rgb += glow.rgb * glow.a;
    `);
  return output;
}
