import { Spherical, Vector3 } from 'three';
import {
  applyMove,
  canMove,
  createState,
  isSolved,
  resetState,
  toMove,
  type PuzzleState,
} from './core/puzzle';
import type { Axis, Dir, PuzzleDef } from './core/types';
import type { Sound } from './audio/sound';
import { DEFAULT_CAMERA, DEFAULT_TARGET, type PieceView, type SceneHandles } from './render/scene';
import { easeInOutCubic, easeOutCubic, springStep } from './anim/easing';

export type StepOutcome = 'moved' | 'blocked' | 'removed';

interface Anim {
  fade: number; // current opacity
  fadeTarget: number;
  // position tween (grid units)
  from: Vector3;
  t: number;
  dur: number;
  ease: 'out' | 'spring' | 'slow';
  // key-pull wobble (radians, decays) around `wobAxis`
  wob: number;
  wobT: number;
  wobAxis: Axis;
  // finale spin about the stick's own long axis
  spin: number;
}

export const STEP_TIME = 0.16; // s, eased step
export const SPRING_TIME = 0.46; // s, key piece step with overshoot
export const FLY_TIME = 0.75; // s, freed piece flying out
const BOUNCE_TIME = 0.22;
const BOUNCE_DIST = 0.14;
const FLY_OUT = 4; // grid units a freed piece keeps flying before fading out
const SHAKE_TIME = 0.28;
const SHAKE_AMP = 0.07; // world units at the default camera distance (~18)
export const FINALE_TIME = 3.2;

/**
 * Glue between the pure puzzle state and the three.js views: applies moves, drives the eased
 * step / spring / bounce / fade animations, sounds, screen shake and the solved finale.
 */
export class Game {
  readonly state: PuzzleState;
  private anims: Anim[];
  private listeners: Array<() => void> = [];
  private scratch = new Vector3();
  private keyIndex: number;
  sound: Sound | null = null;

  constructor(readonly def: PuzzleDef, readonly s: SceneHandles) {
    this.state = createState(def);
    this.anims = def.pieces.map(() => ({ fade: 1, fadeTarget: 1, from: new Vector3(), t: 1, dur: 1, ease: 'out', wob: 0, wobT: 0, wobAxis: 0, spin: 0 }));
    this.keyIndex = def.key ? def.pieces.findIndex((p) => p.id === def.key) : -1;
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }
  private emit(): void {
    for (const f of this.listeners) f();
  }

  get solved(): boolean {
    return isSolved(this.state);
  }

  isRemoved(piece: number): boolean {
    return this.state.removed[piece];
  }

  /** True while any piece is still tweening (used by tests / recordings). */
  get busy(): boolean {
    return this.anims.some((a) => a.t < a.dur) || this.finaleT >= 0;
  }

  private tween(i: number, ease: Anim['ease'], dur: number): void {
    const a = this.anims[i];
    a.from.copy(this.s.views[i].pos);
    a.t = 0;
    a.dur = dur;
    a.ease = ease;
  }

  /** Try a single grid step. Animates the result. */
  step(piece: number, axis: Axis, dir: Dir): StepOutcome {
    const v = this.s.views[piece];
    if (this.state.removed[piece] || this.finaleT >= 0) return 'blocked';
    // Never animate diagonally: settle any in-flight step on another axis first.
    for (let a = 0; a < 3; a++) {
      if (a !== axis && Math.abs(v.pos.getComponent(a) - v.target.getComponent(a)) > 1e-3) v.pos.setComponent(a, v.target.getComponent(a));
    }
    const res = applyMove(this.state, piece, axis, dir);
    if (!res.moved) {
      this.bounce(v, axis, dir, piece);
      this.sound?.play('knock', 0.9);
      return 'blocked';
    }
    v.target.setComponent(axis, this.state.offsets[piece * 3 + axis]);
    const removed = res.removed.includes(piece);
    if (removed) {
      // keep flying out along the exit axis, then fade away
      v.target.setComponent(axis, v.target.getComponent(axis) + dir * FLY_OUT);
      this.anims[piece].fadeTarget = 0;
      this.tween(piece, 'out', FLY_TIME);
      if (piece === this.keyIndex) {
        // springy pull: a little wobble once it is clear of the lock
        const an = this.anims[piece];
        an.wob = 0.09;
        an.wobT = -0.18; // starts after it has travelled a bit
        an.wobAxis = ((axis + 1) % 3) as Axis;
      }
      this.sound?.play('pop', 1);
    } else {
      // the key piece springs (overshoots) into free space; others ease out
      const spring = piece === this.keyIndex && canMove(this.state, piece, axis, dir);
      this.tween(piece, spring ? 'spring' : 'out', spring ? SPRING_TIME : STEP_TIME);
      this.sound?.play('clack', 0.8);
    }
    for (const r of res.removed) {
      if (r !== piece) this.anims[r].fadeTarget = 0;
    }
    if (this.solved) this.startFinale();
    this.emit();
    return removed ? 'removed' : 'moved';
  }

  /** Blocked: recoil away from the obstacle (only if that side is free, so we never clip) + shake. */
  private bounce(v: PieceView, axis: Axis, dir: Dir, piece: number): void {
    v.bounceDir.set(0, 0, 0);
    if (canMove(this.state, piece, axis, (-dir) as Dir)) v.bounceDir.setComponent(axis, -dir);
    v.bounceT = BOUNCE_TIME;
    v.material.emissive.setRGB(0.35, 0.05, 0.02);
    const sh = this.s.shake;
    sh.t = sh.dur = SHAKE_TIME;
    sh.amp = SHAKE_AMP * (this.s.camera.position.distanceTo(this.s.controls.target) / 18);
    this.shakeCount++;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(18);
      } catch {
        /* ignore */
      }
    }
  }
  shakeCount = 0;

  /** Hints remaining this round (OPC: 3 per game). */
  hintsLeft = 3;
  static readonly HINTS_PER_GAME = 3;
  private hintPiece: number | null = null;
  private hintUntil = 0;

  // ---------------- solved finale ----------------
  private finaleT = -1;
  private explodeDir: Vector3[] = [];
  private camStart = { r: 0, theta: 0, phi: 0 };
  private sph = new Spherical();

  /** Exploded offset for each piece: along its strongest off-axis direction. */
  private computeExplodeDirs(): void {
    const c = new Vector3();
    this.explodeDir = this.def.pieces.map((p, i) => {
      const v = this.s.views[i];
      // centre of the voxels (independent of the currently loaded geometry)
      const vox = p.voxels;
      c.set(0, 0, 0);
      for (const q of vox) c.add(this.scratch.set(q[0] + 0.5, q[1] + 0.5, q[2] + 0.5));
      c.divideScalar(vox.length);
      void v;
      const longAxis = p.axis === 'x' ? 0 : p.axis === 'y' ? 1 : 2;
      let best = -1;
      let bestAbs = -1;
      for (let a = 0; a < 3; a++) {
        if (a === longAxis) continue;
        const val = Math.abs(c.getComponent(a));
        if (val > bestAbs) {
          bestAbs = val;
          best = a;
        }
      }
      const d = new Vector3();
      d.setComponent(best, c.getComponent(best) >= 0 ? 1 : -1);
      return d;
    });
  }

  private startFinale(): void {
    this.computeExplodeDirs();
    this.finaleT = 0;
    this.def.pieces.forEach((_, i) => {
      const v = this.s.views[i];
      const a = this.anims[i];
      v.pos.copy(this.explodeDir[i]).multiplyScalar(1.15);
      v.target.copy(this.explodeDir[i]).multiplyScalar(this.explodeDir[i].y !== 0 ? 1.75 : 3);
      a.from.copy(v.pos);
      a.t = 0;
      a.dur = 2.3;
      a.ease = 'slow';
      a.fade = 0;
      a.fadeTarget = 1;
      a.wob = 0;
      a.spin = 0;
    });
    const off = this.scratch.copy(this.s.camera.position).sub(this.s.controls.target);
    this.sph.setFromVector3(off);
    this.camStart = { r: this.sph.radius, theta: this.sph.theta, phi: this.sph.phi };
    this.s.fx?.start(new Vector3(0, 0, 0));
    this.sound?.play('pop', 1);
    this.sound?.play('clack', 0.7, 0.12);
    this.sound?.play('clack', 0.6, 0.27);
    this.sound?.play('clack', 0.5, 0.45);
    this.finaleCount++;
  }
  finaleCount = 0;

  get finaleProgress(): number {
    return this.finaleT < 0 ? -1 : Math.min(1, this.finaleT / FINALE_TIME);
  }

  private updateFinale(dt: number): void {
    if (this.finaleT < 0) return;
    this.finaleT += dt;
    const t = this.finaleT;
    // camera: back off while the pieces burst out, then a slow push-in with a gentle orbit
    const out = easeOutCubic(Math.min(1, t / 0.9));
    const push = easeInOutCubic(Math.min(1, Math.max(0, (t - 0.9) / (FINALE_TIME - 0.9))));
    const r = this.camStart.r * (1 + 0.45 * out - 0.17 * push);
    this.sph.set(r, this.camStart.phi, this.camStart.theta + 0.5 * easeInOutCubic(Math.min(1, t / FINALE_TIME)));
    this.s.camera.position.setFromSpherical(this.sph).add(this.s.controls.target);
    // slow spin about each stick's own axis, settling back to 0
    const spinK = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.5) / 2.2)));
    // warm glow on the wood with the flash (all tiers; low tier has no point light)
    const fl = this.s.fx ? this.s.fx.flash : 0;
    for (const v of this.s.views) v.material.emissive.setRGB(0.45 * fl, 0.28 * fl, 0.1 * fl);
    this.anims.forEach((a, i) => (a.spin = (i % 2 ? -1 : 1) * 0.3 * spinK));
    if (t >= FINALE_TIME) {
      this.finaleT = -1;
      for (const v of this.s.views) v.material.emissive.setRGB(0, 0, 0);
      this.anims.forEach((a) => (a.spin = 0));
    }
  }

  reset(): void {
    resetState(this.state, this.def);
    this.finaleT = -1;
    this.hintsLeft = Game.HINTS_PER_GAME;
    this.clearHintGlow();
    this.s.fx?.stop();
    this.s.views.forEach((v, i) => {
      v.pos.set(this.state.offsets[i * 3], this.state.offsets[i * 3 + 1], this.state.offsets[i * 3 + 2]);
      v.target.copy(v.pos);
      v.bounceT = 0;
      v.material.emissive.setRGB(0, 0, 0);
      const a = this.anims[i];
      a.fade = a.fadeTarget = 1;
      a.t = a.dur = 1;
      a.wob = a.spin = 0;
      v.group.rotation.set(0, 0, 0);
    });
    const { camera, controls } = this.s;
    camera.position.copy(DEFAULT_CAMERA);
    controls.target.copy(DEFAULT_TARGET);
    this.s.fitView();
    if (this.s.contact) this.s.contact.dirty = true;
    this.emit();
  }

  /** Play the data file's known solution (debug / demo). */
  async playSolution(stepMs = 120): Promise<void> {
    for (const m of this.def.solution) {
      const mv = toMove(this.def, m);
      this.step(mv.piece, mv.axis, mv.dir);
      if (stepMs > 0) await new Promise((r) => setTimeout(r, stepMs));
    }
  }

  canStep(piece: number, axis: Axis, dir: Dir): boolean {
    return canMove(this.state, piece, axis, dir);
  }

  /** Partial-step preview offset (cells) for one piece; piece -1 clears it. */
  setPreview(piece: number, axis: Axis, amount: number): void {
    this.previewPiece = piece;
    this.previewAxis = axis;
    this.previewAmount = amount;
  }
  private previewPiece = -1;
  private previewAxis: Axis = 0;
  private previewAmount = 0;


  /** Index of the next solution piece that can move now, or -1. */
  nextHintPiece(): number {
    if (this.solved) return -1;
    for (const m of this.def.solution) {
      const mv = toMove(this.def, m);
      if (this.state.removed[mv.piece]) continue;
      if (canMove(this.state, mv.piece, mv.axis, mv.dir)) return mv.piece;
    }
    return -1;
  }

  /**
   * Spend one hint: highlight the next solution piece (gold glow ~2.5s).
   * Returns false if none left or nothing to hint.
   */
  useHint(): boolean {
    if (this.solved || this.hintsLeft <= 0) return false;
    const piece = this.nextHintPiece();
    if (piece < 0) return false;
    this.hintsLeft--;
    this.hintPiece = piece;
    this.hintUntil = performance.now() + 2500;
    this.applyHintGlow();
    this.emit();
    return true;
  }

  private applyHintGlow(): void {
    const piece = this.hintPiece;
    this.s.views.forEach((v, i) => {
      if (v.bounceT > 0) return;
      if (i === piece) v.material.emissive.setRGB(0.55, 0.32, 0.04);
      else if (i !== this.highlighted) v.material.emissive.setRGB(0, 0, 0);
    });
  }

  private clearHintGlow(): void {
    this.hintPiece = null;
    this.hintUntil = 0;
    this.s.views.forEach((v, i) => {
      if (v.bounceT > 0) return;
      if (i === this.highlighted) v.material.emissive.setRGB(0.12, 0.08, 0.02);
      else v.material.emissive.setRGB(0, 0, 0);
    });
  }

  setHighlight(piece: number | null): void {
    this.s.views.forEach((v, i) => {
      if (v.bounceT > 0) return;
      if (i === piece) v.material.emissive.setRGB(0.12, 0.08, 0.02);
      else v.material.emissive.setRGB(0, 0, 0);
    });
    this.highlighted = piece;
  }
  private highlighted: number | null = null;

  /** Per-frame animation. No allocations. */
  update(dt: number): void {
    this.updateFinale(dt);
    if (this.hintPiece !== null && performance.now() >= this.hintUntil) this.clearHintGlow();
    const u = this.s.unit;
    let moved = false;
    for (let i = 0; i < this.s.views.length; i++) {
      const v = this.s.views[i];
      const a = this.anims[i];
      if (a.t < a.dur) {
        a.t = Math.min(a.dur, a.t + dt);
        const x = a.t / a.dur;
        const k = a.ease === 'spring' ? springStep(x) : a.ease === 'slow' ? easeInOutCubic(x) : easeOutCubic(x);
        v.pos.lerpVectors(a.from, v.target, k);
        if (a.t >= a.dur) v.pos.copy(v.target);
        moved = true;
      } else if (!v.pos.equals(v.target)) {
        v.pos.copy(v.target);
        moved = true;
      }
      this.scratch.copy(v.pos);
      if (i === this.previewPiece && this.previewAmount !== 0) {
        this.scratch.setComponent(this.previewAxis, this.scratch.getComponent(this.previewAxis) + this.previewAmount);
        moved = true;
      }
      if (v.bounceT > 0) {
        v.bounceT = Math.max(0, v.bounceT - dt);
        const t = 1 - v.bounceT / BOUNCE_TIME;
        // quick recoil, damped rebound
        this.scratch.addScaledVector(v.bounceDir, Math.sin(t * Math.PI) * Math.exp(-2.2 * t) * BOUNCE_DIST * 1.6);
        if (v.bounceT === 0) {
          if (i === this.hintPiece) v.material.emissive.setRGB(0.55, 0.32, 0.04);
          else if (i === this.highlighted) v.material.emissive.setRGB(0.12, 0.08, 0.02);
          else v.material.emissive.setRGB(0, 0, 0);
        }
        moved = true;
      }
      v.group.position.copy(this.scratch).multiplyScalar(u);
      // key wobble + finale spin (rotations about the piece's centre)
      let rx = 0, ry = 0, rz = 0;
      if (a.wob > 0) {
        a.wobT += dt;
        if (a.wobT > 0) {
          const w = a.wob * Math.exp(-a.wobT * 5) * Math.sin(a.wobT * 26);
          if (a.wobAxis === 0) rx = w;
          else if (a.wobAxis === 1) ry = w;
          else rz = w;
          if (a.wobT > 1.2) a.wob = 0;
        }
      }
      if (a.spin !== 0) {
        const la = this.def.pieces[i].axis;
        if (la === 'x') rx += a.spin;
        else if (la === 'y') ry += a.spin;
        else rz += a.spin;
      }
      if (rx || ry || rz || v.group.rotation.x || v.group.rotation.y || v.group.rotation.z) {
        this.rotateAboutCentre(v, rx, ry, rz);
        moved = true;
      }
      if (a.fade !== a.fadeTarget) {
        // fade out only after most of the fly-out distance is covered
        const near = v.pos.distanceTo(v.target) < 1.2;
        if (a.fadeTarget > a.fade || near) a.fade += Math.sign(a.fadeTarget - a.fade) * Math.min(Math.abs(a.fadeTarget - a.fade), dt * 3);
        const m = v.material;
        m.transparent = a.fade < 1;
        m.opacity = a.fade;
        m.depthWrite = a.fade >= 1;
        v.group.visible = a.fade > 0.01;
        moved = true;
      }
    }
    if (moved) if (this.s.contact) this.s.contact.dirty = true;
  }

  private rotCentre = new Vector3();
  private rotTmp = new Vector3();
  /** Rotate a piece group about its voxel centre (group origin is the puzzle origin). */
  private rotateAboutCentre(v: PieceView, rx: number, ry: number, rz: number): void {
    const p = this.def.pieces[v.index];
    const c = this.rotCentre.set(0, 0, 0);
    for (const q of p.voxels) c.add(this.rotTmp.set(q[0] + 0.5, q[1] + 0.5, q[2] + 0.5));
    c.divideScalar(p.voxels.length).multiplyScalar(this.s.unit);
    v.group.rotation.set(rx, ry, rz);
    // position = base + c - R*c
    this.rotTmp.copy(c).applyEuler(v.group.rotation);
    v.group.position.add(c).sub(this.rotTmp);
  }
}
