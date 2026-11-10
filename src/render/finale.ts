import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, PointLight, Points, PointsMaterial, Vector3, type Scene } from 'three';

/** Burst of warm sparks + a light pulse for the solved moment. Cheap: one Points draw call. */
export class FinaleFx {
  private points: Points;
  private vel: Float32Array;
  private light = new PointLight(new Color('#ffcf8a'), 0, 30, 1.6);
  private t = -1;
  private readonly N: number;
  readonly duration = 2.4;

  /** withLight: a real point light pulse (mid/high). Low tier skips it (an always-on extra light costs every pixel); the game pulses emissive instead. */
  constructor(scene: Scene, count = 140, readonly withLight = true) {
    this.N = count;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    this.vel = new Float32Array(count * 3);
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d')!;
    const grd = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,214,150,0.85)');
    grd.addColorStop(1, 'rgba(255,170,80,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 32, 32);
    const m = new PointsMaterial({ size: 0.32, map: new CanvasTexture(c), transparent: true, depthWrite: false, blending: AdditiveBlending, color: new Color(2.2, 1.6, 0.9), opacity: 0 });
    this.points = new Points(g, m);
    this.points.visible = false;
    this.points.frustumCulled = false;
    scene.add(this.points);
    if (withLight) scene.add(this.light);
  }

  get active(): boolean {
    return this.t >= 0;
  }

  /** 0..1 flash amount for bloom. */
  get flash(): number {
    if (this.t < 0) return 0;
    return Math.max(0, Math.sin(Math.min(1, this.t / 0.9) * Math.PI)) * Math.max(0, 1 - this.t / this.duration);
  }

  start(center = new Vector3()): void {
    const p = this.points.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < this.N; i++) {
      // random direction, slight upward bias
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = 2.5 + Math.random() * 4.5;
      this.vel[i * 3] = s * Math.cos(th) * sp;
      this.vel[i * 3 + 1] = u * sp * 0.8 + 2.2;
      this.vel[i * 3 + 2] = s * Math.sin(th) * sp;
      p.setXYZ(i, center.x + (Math.random() - 0.5), center.y + (Math.random() - 0.5), center.z + (Math.random() - 0.5));
    }
    p.needsUpdate = true;
    this.light.position.copy(center).add(new Vector3(0, 1.5, 0));
    this.points.visible = true;
    this.t = 0;
  }

  stop(): void {
    this.t = -1;
    this.points.visible = false;
    this.light.intensity = 0;
  }

  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    const p = this.points.geometry.getAttribute('position') as BufferAttribute;
    const a = p.array as Float32Array;
    const drag = Math.exp(-1.8 * dt);
    for (let i = 0; i < this.N; i++) {
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - 3.2 * dt;
      this.vel[i * 3 + 2] *= drag;
      a[i * 3] += this.vel[i * 3] * dt;
      a[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      a[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    p.needsUpdate = true;
    const k = this.t / this.duration;
    (this.points.material as PointsMaterial).opacity = Math.min(1, this.t * 8) * Math.max(0, 1 - k) ** 1.5;
    this.light.intensity = 60 * this.flash;
    if (this.t >= this.duration) this.stop();
  }
}
