import * as THREE from 'three';
import { BLOOM_BASE, ELEVATION, GALAXY_RADIUS, IDLE_TARGET, Stage } from './stage';
import { StarField } from './stars';

export type Phase =
  | 'idle' // galaxy turning, waiting for the host
  | 'charge' // a wave of light sweeps outward
  | 'storm' // stars flare at random, faster and faster
  | 'narrow' // a handful of candidates, the light hops between them and slows
  | 'lock' // one star left
  | 'fly' // camera travels to it
  | 'revealed' // number on screen, waiting for the host
  | 'hop' // quick draw: camera travels straight from one winner to the next
  | 'return'; // camera travels back

/** Length of each timed phase, in seconds. The whole draw runs about ten. */
const T = { charge: 1.0, storm: 3.2, narrow: 3.3, lock: 0.8, fly: 2.1, hop: 1.5, return: 1.9 };

const IDLE_SPIN = 0.035;

interface Hop {
  at: number;
  star: number;
  out: number[];
}

export interface ShowEvents {
  /** The camera has arrived and the winner's number should appear. */
  onReveal(star: number): void;
  onPhase(phase: Phase): void;
}

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const lerp = THREE.MathUtils.lerp;
const pick = <V>(a: V[]): V => a[Math.floor(Math.random() * a.length)];

/**
 * Choreography of a draw. The winner is decided before `start` is called;
 * nothing in here can change it. Every random choice in this file is for
 * looks only (which stars flare, which candidates act as decoys).
 */
export class Show {
  phase: Phase = 'idle';
  /** Show every star's number while idle. */
  showNumbers = false;
  /** Dim the idle galaxy so something can be shown in front of it. */
  curtain = false;

  private field!: StarField;
  private t = 0;
  private time = 0;
  private angle = 0;
  private spin = IDLE_SPIN;
  private push = 0;
  private bloomKick = 0;
  private sparkleIn = 1;

  private eligible: number[] = [];
  private winner = -1;
  private ringPrev = 0;
  private flareDebt = 0;
  private hops: Hop[] = [];
  private hopIdx = 0;
  private held = -1;
  private alive = new Set<number>();
  private curtainDrawn = false;

  private idlePos = new THREE.Vector3();
  private flyFrom = new THREE.Vector3();
  private flyTo = new THREE.Vector3();
  private star = new THREE.Vector3();
  private prevStar = new THREE.Vector3();
  private look = new THREE.Vector3();
  private pos = new THREE.Vector3();

  constructor(
    private stage: Stage,
    private events: ShowEvents,
  ) {}

  get clock(): number {
    return this.time;
  }

  setField(field: StarField): void {
    this.field = field;
    this.curtainDrawn = false;
    field.group.rotation.y = this.angle;
  }

  /** Begin a draw whose winner is star `winner`. `eligible` lists every star that could have won. */
  start(winner: number, eligible: number[]): void {
    if (this.phase !== 'idle') return;
    this.winner = winner;
    this.eligible = eligible;
    this.curtain = this.curtainDrawn = false;
    this.field.dimAll(1);
    this.enter('charge');
  }

  /** Quick draw: skip the build-up and fly straight from the winner on screen to star `winner`. */
  next(winner: number, eligible: number[]): void {
    if (this.phase !== 'revealed') return;
    this.winner = winner;
    this.eligible = eligible;
    this.enter('hop');
  }

  /** Host is done showing the winner; go back to the galaxy. */
  dismiss(): void {
    if (this.phase === 'revealed') this.enter('return');
  }

  private enter(phase: Phase): void {
    const f = this.field;
    this.phase = phase;
    this.t = 0;
    switch (phase) {
      case 'charge':
        this.ringPrev = -1;
        break;
      case 'storm':
        this.flareDebt = 0;
        break;
      case 'narrow':
        this.planHops();
        break;
      case 'lock':
        this.spin = 0;
        f.dimAll(0.2);
        f.dimTarget[this.winner] = 1;
        f.labelMask[this.winner] = 0;
        this.held = this.winner;
        break;
      case 'fly': {
        f.worldPosition(this.winner, this.star);
        this.flyFrom.copy(this.stage.camera.position);
        const away = this.pos.copy(this.flyFrom).sub(this.star).normalize();
        this.flyTo.copy(this.star).addScaledVector(away, f.starSize * 3.4);
        break;
      }
      case 'hop': {
        this.prevStar.copy(this.star);
        f.worldPosition(this.winner, this.star);
        f.dimTarget[this.winner] = 1;
        f.labelMask[this.winner] = 0;
        this.flareDebt = 0;
        this.flyFrom.copy(this.stage.camera.position);
        const away = this.pos.copy(this.flyFrom).sub(this.star).normalize();
        this.flyTo.copy(this.star).addScaledVector(away, f.starSize * 3.4);
        break;
      }
      case 'revealed':
        f.won[this.winner] = 1;
        f.flare[this.winner] = 3.2;
        f.dimAll(0.42);
        f.dimTarget[this.winner] = 1;
        this.bloomKick = 1.5;
        this.stage.fireBurst(this.star);
        this.events.onReveal(this.winner);
        break;
      case 'return':
        this.held = -1;
        this.curtainDrawn = this.curtain;
        f.dimAll(this.curtain ? 0.2 : 1);
        this.flyFrom.copy(this.stage.camera.position);
        break;
      case 'idle':
        f.labelMask.fill(1);
        this.winner = -1;
        this.sparkleIn = 1.2;
        break;
    }
    this.events.onPhase(phase);
  }

  /** Dim or restore the galaxy when the curtain setting has changed. */
  private syncCurtain(): void {
    if (this.curtain === this.curtainDrawn) return;
    this.curtainDrawn = this.curtain;
    this.field.dimAll(this.curtain ? 0.2 : 1);
  }

  /** Work out the order in which the light hops between the last candidates. */
  private planHops(): void {
    const f = this.field;
    const others = this.eligible.filter((i) => i !== this.winner);
    const alive = [this.winner];
    while (alive.length < 10 && others.length > 0) {
      alive.push(others.splice(Math.floor(Math.random() * others.length), 1)[0]);
    }
    const total = alive.length;
    f.dimAll(0.14);
    for (const i of alive) f.dimTarget[i] = 1;

    // Hops start quick and stretch out, like a wheel coming to rest.
    const times: number[] = [];
    for (let at = 0.15, gap = 0.07; at < T.narrow - 0.35; at += gap, gap *= 1.17) times.push(at);
    const n = times.length;

    this.hops = [];
    let prev = -1;
    for (let k = 0; k < n; k++) {
      let star: number;
      if (k === n - 1 || alive.length === 1) {
        star = this.winner;
      } else if (k === n - 2) {
        star = alive.find((i) => i !== this.winner)!;
      } else {
        const options = alive.filter((i) => i !== prev);
        star = pick(options.length ? options : alive);
      }
      const out: number[] = [];
      const keep = k === n - 1 ? 1 : Math.max(2, Math.round(lerp(total, 2, k / Math.max(1, n - 3))));
      while (alive.length > keep) {
        const droppable = alive.filter((i) => i !== this.winner && i !== star);
        if (!droppable.length) break;
        const gone = pick(droppable);
        alive.splice(alive.indexOf(gone), 1);
        out.push(gone);
      }
      this.hops.push({ at: times[k], star, out });
      prev = star;
    }
    this.hopIdx = 0;
    this.held = -1;
    this.alive = new Set(this.hops.length ? [this.winner, ...this.hops.flatMap((h) => h.out)] : [this.winner]);
  }

  update(dt: number): void {
    const f = this.field;
    const s = this.stage;
    this.time += dt;
    this.t += dt;

    let spinTarget = IDLE_SPIN;
    let pushTarget = 0;
    let bloomTarget = BLOOM_BASE;
    let ambientTarget = 1;
    // Steady labels stay faint (and fainter in a crowded sky) so they never wash out the stars.
    let labelTarget = this.showNumbers ? THREE.MathUtils.clamp(190 / f.count, 0.12, 0.7) : 0;

    switch (this.phase) {
      case 'idle': {
        this.syncCurtain();
        if (this.curtain) {
          ambientTarget = 0.5;
          labelTarget = 0;
          break;
        }
        // Now and then a star winks and shows its number.
        this.sparkleIn -= dt;
        if (this.sparkleIn <= 0) {
          f.light(Math.floor(Math.random() * f.count), 0.75);
          this.sparkleIn = 0.25 + Math.random() * 0.6;
        }
        break;
      }
      case 'charge': {
        const k = Math.min(1, this.t / T.charge);
        const ring = easeOut(k) * GALAXY_RADIUS * 1.05;
        for (let i = 0; i < f.count; i++) {
          const r = f.radial[i];
          if (r > this.ringPrev && r <= ring) f.light(i, 0.4);
        }
        this.ringPrev = ring;
        spinTarget = 0.42;
        pushTarget = 0.03;
        bloomTarget = BLOOM_BASE + 0.15;
        if (k >= 1) this.enter('storm');
        break;
      }
      case 'storm': {
        const k = Math.min(1, this.t / T.storm);
        const perSecond = Math.max(5, this.eligible.length * lerp(0.07, 0.5, k * k));
        this.flareDebt += perSecond * dt;
        while (this.flareDebt >= 1) {
          this.flareDebt -= 1;
          f.light(pick(this.eligible), 1);
        }
        spinTarget = 0.42;
        pushTarget = 0.09;
        bloomTarget = BLOOM_BASE + 0.25;
        if (k >= 1) this.enter('narrow');
        break;
      }
      case 'narrow': {
        while (this.hopIdx < this.hops.length && this.t >= this.hops[this.hopIdx].at) {
          const hop = this.hops[this.hopIdx++];
          this.held = hop.star;
          f.light(hop.star, 1.25);
          for (const i of hop.out) {
            f.dimTarget[i] = 0.14;
            this.alive.delete(i);
          }
        }
        // Candidates still in the running burn steadily brighter than the rest.
        for (const i of this.alive) f.light(i, 0.38);
        spinTarget = 0;
        pushTarget = 0.13;
        bloomTarget = BLOOM_BASE + 0.2;
        ambientTarget = 0.75;
        if (this.t >= T.narrow) this.enter('lock');
        break;
      }
      case 'lock': {
        f.flare[this.winner] = 1.25 + 0.45 * Math.sin(this.t * 16);
        spinTarget = 0;
        pushTarget = 0.13;
        bloomTarget = BLOOM_BASE + 0.35;
        ambientTarget = 0.6;
        labelTarget = 0;
        if (this.t >= T.lock) this.enter('fly');
        break;
      }
      case 'fly': {
        const k = Math.min(1, this.t / T.fly);
        f.flare[this.winner] = lerp(1.2, 0.7, k);
        spinTarget = 0;
        pushTarget = 0.13;
        bloomTarget = BLOOM_BASE + 0.35;
        ambientTarget = 0.6;
        labelTarget = 0;
        if (k >= 1) this.enter('revealed');
        break;
      }
      case 'hop': {
        const k = Math.min(1, this.t / T.hop);
        // A scatter of flares on the way keeps the sky alive.
        if (k < 0.6) {
          this.flareDebt += Math.max(4, this.eligible.length * 0.08) * dt;
          while (this.flareDebt >= 1) {
            this.flareDebt -= 1;
            f.light(pick(this.eligible), 0.9);
          }
        }
        f.light(this.winner, lerp(0.3, 1.2, k));
        bloomTarget = BLOOM_BASE + 0.3;
        ambientTarget = 0.65;
        labelTarget = 0;
        if (k >= 1) this.enter('revealed');
        break;
      }
      case 'revealed': {
        f.light(this.winner, 0.5);
        spinTarget = 0;
        ambientTarget = 0.7;
        labelTarget = 0;
        break;
      }
      case 'return': {
        // The results board may come up while the camera is still pulling back.
        this.syncCurtain();
        if (this.curtain) {
          ambientTarget = 0.5;
          labelTarget = 0;
        }
        if (this.t >= T.return) this.enter('idle');
        break;
      }
    }

    // The star the light currently rests on stays lit until the next hop.
    if (this.held >= 0 && (this.phase === 'narrow' || this.phase === 'lock')) {
      f.light(this.held, 1);
    }

    // Galaxy rotation. It must be fully stopped before the camera flies in.
    const still =
      this.phase === 'lock' || this.phase === 'fly' || this.phase === 'revealed' || this.phase === 'hop';
    this.spin = still ? 0 : this.spin + (spinTarget - this.spin) * (1 - Math.exp(-dt * 2.4));
    this.angle += this.spin * dt;
    f.group.rotation.y = this.angle;

    // Mood
    const soft = 1 - Math.exp(-dt * 3);
    this.push += (pushTarget - this.push) * (1 - Math.exp(-dt * 1.2));
    this.bloomKick *= Math.exp(-dt * 2.2);
    s.bloom.strength += (bloomTarget + this.bloomKick - s.bloom.strength) * (1 - Math.exp(-dt * 8));
    s.ambient += (ambientTarget - s.ambient) * soft;
    s.calm = this.phase === 'idle' && !this.curtain;
    f.ambient = s.ambient;
    f.baseLabel += (labelTarget - f.baseLabel) * soft;

    this.placeCamera();
    f.update(dt, this.time);
  }

  private placeCamera(): void {
    const cam = this.stage.camera;
    const d = this.stage.idleDistance;
    const sway = Math.sin(this.time * 0.11) * 0.05;
    const el = ELEVATION + Math.sin(this.time * 0.07 + 1.3) * 0.015;
    this.idlePos.set(
      Math.sin(sway) * Math.cos(el) * d,
      Math.sin(el) * d,
      Math.cos(sway) * Math.cos(el) * d,
    );
    this.idlePos.lerp(IDLE_TARGET, this.push);

    switch (this.phase) {
      case 'fly': {
        const k = Math.min(1, this.t / T.fly);
        this.pos.lerpVectors(this.flyFrom, this.flyTo, easeInOut(k));
        // Turn toward the star first, then travel.
        this.look.lerpVectors(IDLE_TARGET, this.star, easeOut(Math.min(1, k * 1.7)));
        break;
      }
      case 'hop': {
        const k = Math.min(1, this.t / T.hop);
        const e = easeInOut(k);
        this.pos.lerpVectors(this.flyFrom, this.flyTo, e);
        // A shallow arc reads as a deliberate move rather than a slide.
        this.pos.y += Math.sin(Math.PI * e) * this.flyFrom.distanceTo(this.flyTo) * 0.07;
        this.look.lerpVectors(this.prevStar, this.star, easeOut(Math.min(1, k * 1.6)));
        break;
      }
      case 'revealed': {
        // Keep drifting very slightly so the picture never freezes.
        const drift = 1 + 0.03 * Math.sin(this.t * 0.5);
        this.pos.copy(this.flyTo).sub(this.star).multiplyScalar(drift).add(this.star);
        this.look.copy(this.star);
        break;
      }
      case 'return': {
        const k = easeInOut(Math.min(1, this.t / T.return));
        this.pos.lerpVectors(this.flyFrom, this.idlePos, k);
        this.look.lerpVectors(this.star, IDLE_TARGET, k);
        break;
      }
      default:
        this.pos.copy(this.idlePos);
        this.look.copy(IDLE_TARGET);
    }
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
  }
}
