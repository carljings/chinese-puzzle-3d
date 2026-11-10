// Post-processing chain for the mid / high tiers. Loaded with a dynamic import so the low tier
// never downloads it.
import { HalfFloatType, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type { QualityPreset } from '../quality';

export interface PostChain {
  render(dt: number): void;
  setSize(w: number, h: number): void;
  /** 0..1 extra bloom used by the finale flash. */
  setFlash(k: number): void;
  /** Focus distance for depth of field (world units). */
  setFocus(d: number): void;
}

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, q: QualityPreset): PostChain {
  const size = renderer.getDrawingBufferSize(new Vector2());
  const rt = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 0 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  let gtao: GTAOPass | null = null;
  if (q.ao > 0) {
    gtao = new GTAOPass(scene, camera, Math.round(size.x * q.ao), Math.round(size.y * q.ao));
    gtao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.0, thickness: 1.0, scale: 1.0, samples: q.ao < 1 ? 8 : 16 });
    gtao.blendIntensity = 0.8;
    composer.addPass(gtao);
    gtao.setSize(Math.round(size.x * q.ao), Math.round(size.y * q.ao)); // addPass resized it to full
  }
  let bloom: UnrealBloomPass | null = null;
  const baseBloom = 0.1;
  if (q.bloom) {
    bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), baseBloom, 0.4, 0.92);
    composer.addPass(bloom);
  }
  let bokeh: BokehPass | null = null;
  if (q.dof) {
    bokeh = new BokehPass(scene, camera, { focus: camera.position.distanceTo(new Vector3()), aperture: 0.0009, maxblur: 0.004 });
    composer.addPass(bokeh);
  }
  composer.addPass(new OutputPass());
  let smaa: SMAAPass | null = null;
  if (q.smaa) {
    smaa = new SMAAPass(size.x, size.y);
    composer.addPass(smaa);
  }
  return {
    render(dt) {
      composer.render(dt);
    },
    setSize(w, h) {
      // composer.setSize multiplies by the renderer pixel ratio
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      if (gtao) gtao.setSize(Math.round(w * renderer.getPixelRatio() * q.ao), Math.round(h * renderer.getPixelRatio() * q.ao));
    },
    setFlash(k) {
      if (bloom) {
        bloom.strength = baseBloom + 0.9 * k;
        bloom.threshold = 0.92 - 0.25 * k;
      }
    },
    setFocus(d) {
      if (bokeh) (bokeh.uniforms as Record<string, { value: number }>)['focus'].value = d;
    },
  };
}
