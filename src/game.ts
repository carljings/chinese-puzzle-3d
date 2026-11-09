import { Vector3 } from 'three';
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
import { DEFAULT_TARGET, fitCameraToAspect, type PieceView, type SceneHandles } from './render/scene';

export type StepOutcome = 'moved' | 'blocked' | 'removed';

interface Anim {
  fade: number; // current opacity
  fadeTarget: number;
}

const BOUNCE_TIME = 0.22;
const BOUNCE_DIST = 0.14;
const MOVE_RATE = 16; // exponential approach per second
const FLY_OUT = 4; // grid units a freed piece keeps flying before fading out

/**
 * Glue between the pure puzzle state and the three.js views: applies moves,
 * drives smooth step / bounce / fade animations, and the final exploded view.
 */
export class Game {
  readonly state: PuzzleState;
  private anims: Anim[];
  private listeners: Array<() => void> = [];
  private scratch = new Vector3();

  constructor(readonly def: PuzzleDef, readonly s: SceneHandles) {
    this.state = createState(def);
    this.anims = def.pieces.map(() => ({ fade: 1, fadeTarget: 1 }));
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

  /** Try a single grid step. Animates the result. */
  step(piece: number, axis: Axis, dir: Dir): StepOutcome {
    const v = this.s.views[piece];
    if (this.state.removed[piece]) return 'blocked';
    // Never animate diagonally: settle any in-flight step on another axis first.
    for (let a = 0; a < 3; a++) {
      if (a !== axis && Math.abs(v.pos.getComponent(a) - v.target.getComponent(a)) > 1e-3) v.pos.setComponent(a, v.target.getComponent(a));
    }
    const res = applyMove(this.state, piece, axis, dir);
    if (!res.moved) {
      this.bounce(v, axis, dir, piece);
      return 'blocked';
    }
    v.target.setComponent(axis, this.state.offsets[piece * 3 + axis]);
    for (const r of res.removed) {
      if (r === piece) {
        // keep flying out along the exit axis, then fade away
        v.target.setComponent(axis, v.target.getComponent(axis) + dir * FLY_OUT);
        this.anims[r].fadeTarget = 0;
      }
    }
    if (this.solved) this.explode();
    this.emit();
    return res.removed.includes(piece) ? 'removed' : 'moved';
  }

  /** Blocked: recoil away from the obstacle (only if that side is free, so we never clip). */
  private bounce(v: PieceView, axis: Axis, dir: Dir, piece: number): void {
    v.bounceDir.set(0, 0, 0);
    if (canMove(this.state, piece, axis, (-dir) as Dir)) v.bounceDir.setComponent(axis, -dir);
    v.bounceT = BOUNCE_TIME;
    v.material.emissive.setRGB(0.35, 0.05, 0.02);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(18);
      } catch {
        /* ignore */
      }
    }
  }

  /** Solved: bring every piece back as a clean exploded view around the centre. */
  private explode(): void {
    const c = new Vector3();
    this.def.pieces.forEach((p, i) => {
      const v = this.s.views[i];
      const box = v.mesh.geometry.boundingBox!;
      box.getCenter(c).divideScalar(this.s.unit);
      // push away from the centre along the strongest off-axis component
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
      const sign = c.getComponent(best) >= 0 ? 1 : -1;
      const off = new Vector3();
      off.setComponent(best, sign * 3);
      // start slightly closer so pieces glide outward while fading in
      v.pos.copy(off).multiplyScalar(0.55);
      v.target.copy(off);
      this.anims[i].fade = 0;
      this.anims[i].fadeTarget = 1;
    });
    // pull the camera back so the whole exploded view fits
    this.camGoal = this.s.camera.position.distanceTo(this.s.controls.target) * 1.4;
  }
  private camGoal = 0;

  reset(): void {
    resetState(this.state, this.def);
    this.s.views.forEach((v, i) => {
      v.pos.set(this.state.offsets[i * 3], this.state.offsets[i * 3 + 1], this.state.offsets[i * 3 + 2]);
      v.target.copy(v.pos);
      v.bounceT = 0;
      v.material.emissive.setRGB(0, 0, 0);
      this.anims[i].fade = this.anims[i].fadeTarget = 1;
    });
    const { camera, controls } = this.s;
    this.camGoal = 0;
    fitCameraToAspect(camera);
    controls.target.copy(DEFAULT_TARGET);
    controls.update();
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
    const k = 1 - Math.exp(-MOVE_RATE * dt);
    if (this.camGoal > 0) {
      const { camera, controls } = this.s;
      this.scratch.copy(camera.position).sub(controls.target);
      const d = this.scratch.length();
      const nd = d + (this.camGoal - d) * (1 - Math.exp(-4 * dt));
      camera.position.copy(controls.target).addScaledVector(this.scratch, nd / d);
      if (Math.abs(nd - this.camGoal) < 0.01) this.camGoal = 0;
    }
    const u = this.s.unit;
    for (let i = 0; i < this.s.views.length; i++) {
      const v = this.s.views[i];
      v.pos.lerp(v.target, k);
      if (v.pos.distanceToSquared(v.target) < 1e-6) v.pos.copy(v.target);
      this.scratch.copy(v.pos);
      if (i === this.previewPiece && this.previewAmount !== 0) {
        this.scratch.setComponent(this.previewAxis, this.scratch.getComponent(this.previewAxis) + this.previewAmount);
      }
      if (v.bounceT > 0) {
        v.bounceT = Math.max(0, v.bounceT - dt);
        const t = 1 - v.bounceT / BOUNCE_TIME;
        this.scratch.addScaledVector(v.bounceDir, Math.sin(t * Math.PI) * BOUNCE_DIST);
        if (v.bounceT === 0) v.material.emissive.setRGB(i === this.highlighted ? 0.12 : 0, i === this.highlighted ? 0.08 : 0, i === this.highlighted ? 0.02 : 0);
      }
      v.group.position.copy(this.scratch).multiplyScalar(u);
      const a = this.anims[i];
      if (a.fade !== a.fadeTarget) {
        // fade only after most of the fly-out distance is covered
        const near = v.pos.distanceTo(v.target) < 1.2;
        if (a.fadeTarget > a.fade || near) a.fade += Math.sign(a.fadeTarget - a.fade) * Math.min(Math.abs(a.fadeTarget - a.fade), dt * 3);
        const m = v.material;
        m.transparent = a.fade < 1;
        m.opacity = a.fade;
        m.depthWrite = a.fade >= 1;
        v.group.visible = a.fade > 0.01;
      }
    }
  }
}
