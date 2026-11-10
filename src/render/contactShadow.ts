import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { HorizontalBlurShader } from 'three/examples/jsm/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

/**
 * Soft contact shadow under the lock (three.js "shadow_contact" technique): render the scene's
 * depth from below into a small target, blur it twice and show it on a ground plane.
 * Only re-rendered when something moved (`dirty`), so it costs nothing while idle.
 */
export class ContactShadow {
  static readonly LAYER = 1;
  readonly group = new Group();
  private _dirty = true;
  /** Seconds since something last marked the shadow dirty. */
  private quiet = 0;
  get dirty(): boolean {
    return this._dirty;
  }
  set dirty(v: boolean) {
    this._dirty = v;
    if (v) this.quiet = 0;
  }
  /** Low tier: don't redraw while pieces are moving; redraw once when motion has settled. */
  settleOnly = false;
  /** Off until the full look is loaded, so the first frame compiles no extra shaders. */
  enabled = false;
  private rt: WebGLRenderTarget;
  private rtBlur: WebGLRenderTarget;
  private plane: Mesh;
  private blurPlane: Mesh;
  private cam: OrthographicCamera;
  private depthMat = new MeshDepthMaterial();
  private hb = new ShaderMaterial(HorizontalBlurShader);
  private vb = new ShaderMaterial(VerticalBlurShader);

  /** Minimum seconds between re-renders while things move (0 = every frame). */
  minInterval = 0;
  private sinceUpdate = 1e9;

  constructor(size: number, height: number, res: number, private blur = 2.6, opacity = 0.72, private blurPasses = 2) {
    this.rt = new WebGLRenderTarget(res, res);
    this.rt.texture.generateMipmaps = false;
    this.rtBlur = new WebGLRenderTarget(res, res);
    this.rtBlur.texture.generateMipmaps = false;
    const geo = new PlaneGeometry(size, size).rotateX(Math.PI / 2);
    this.plane = new Mesh(geo, new MeshBasicMaterial({ map: this.rt.texture, opacity, transparent: true, depthWrite: false }));
    this.plane.renderOrder = 1;
    this.plane.scale.y = -1;
    this.group.add(this.plane);
    this.blurPlane = new Mesh(geo);
    this.blurPlane.visible = false;
    this.group.add(this.blurPlane);
    this.cam = new OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, height);
    this.cam.rotation.x = Math.PI / 2;
    this.cam.layers.set(ContactShadow.LAYER); // only objects on this layer cast it
    this.group.add(this.cam);
    this.depthMat.onBeforeCompile = (s) => {
      s.uniforms.darkness = { value: 1.5 };
      s.fragmentShader = 'uniform float darkness;\n' + s.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );');
    };
    this.depthMat.depthTest = this.depthMat.depthWrite = false;
    this.hb.depthTest = this.vb.depthTest = false;
  }

  private blurPass(renderer: WebGLRenderer, amount: number): void {
    const res = 256;
    this.blurPlane.visible = true;
    this.blurPlane.material = this.hb;
    this.hb.uniforms.tDiffuse.value = this.rt.texture;
    this.hb.uniforms.h.value = amount / res;
    renderer.setRenderTarget(this.rtBlur);
    renderer.render(this.blurPlane, this.cam);
    this.blurPlane.material = this.vb;
    this.vb.uniforms.tDiffuse.value = this.rtBlur.texture;
    this.vb.uniforms.v.value = amount / res;
    renderer.setRenderTarget(this.rt);
    renderer.render(this.blurPlane, this.cam);
    this.blurPlane.visible = false;
  }

  update(renderer: WebGLRenderer, scene: Scene, dt = 0): void {
    this.plane.visible = this.enabled;
    this.sinceUpdate += dt;
    this.quiet += dt;
    if (!this._dirty || !this.enabled || this.sinceUpdate < this.minInterval) return;
    if (this.settleOnly && this.quiet < 0.08) return;
    this.sinceUpdate = 0;
    this._dirty = false;
    const bg = scene.background;
    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    scene.background = null;
    scene.overrideMaterial = this.depthMat;
    this.plane.visible = false;
    renderer.setRenderTarget(this.rt);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scene, this.cam);
    scene.overrideMaterial = null;
    this.blurPass(renderer, this.blur);
    if (this.blurPasses > 1) this.blurPass(renderer, this.blur * 0.4);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearAlpha(prevAlpha);
    this.plane.visible = true;
    scene.background = bg;
  }
}
