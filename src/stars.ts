import * as THREE from 'three';
import { seeded } from './rng';
import { GALAXY_RADIUS, makeDustMaterial } from './stage';

/** The most numbers one sky can hold; beyond this the stars get too small to tell apart. */
export const MAX_STARS = 2000;

const STAR_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute float aSeed;
attribute vec3 aColor;
attribute float aSize;
attribute vec4 aFx; // x: flare 0..n, y: dim 0..1, z: has already won, w: label allowed
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;
varying float vFlare;
varying float vIntensity;
void main() {
  float flare = aFx.x;
  float won = aFx.z;
  float tw = 0.66 + 0.34 * sin(uTime * (0.9 + aSeed * 2.2) + aSeed * 40.0);
  tw *= 0.6 + 0.4 * fract(aSeed * 7.31);
  tw *= 0.92 + 0.08 * sin(uTime * (4.0 + aSeed * 6.0) + aSeed * 91.0);
  float size = aSize * (1.0 + flare * 1.7);
  vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
  vUv = position.xy * 2.0;
  vec3 gold = vec3(1.0, 0.66, 0.20);
  vec3 c = mix(aColor, gold, won);
  vColor = mix(c, c * c * 1.45, clamp(flare, 0.0, 1.0) * 0.8);
  vFlare = flare;
  vIntensity = mix(tw, 0.9, won) * aFx.y * (1.0 + flare * 3.2);
}`;

const STAR_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying float vFlare;
varying float vIntensity;
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float core = exp(-d * d * 110.0);
  float halo = exp(-d * 5.2) * 0.17;
  float spikes = (exp(-abs(vUv.x) * 80.0) + exp(-abs(vUv.y) * 80.0)) * exp(-d * 4.5);
  vec3 col = vColor * vColor * 1.3 * (halo + spikes * (0.06 + min(vFlare, 1.5) * 0.75));
  col += mix(vColor, vec3(1.0), 0.55) * core * 1.5;
  col *= vIntensity * smoothstep(1.0, 0.55, d);
  gl_FragColor = vec4(col, 1.0);
}`;

// Labels read the same per-star data as the stars, so there is one upload a
// frame, and work out their own opacity. A label with nothing to show is moved
// off screen, so the graphics card does no pixel work for it at all.
const LABEL_VERT = /* glsl */ `
attribute vec3 aOffset;
attribute vec2 aCell;
attribute vec4 aFx; // x: flare, y: dim, z: has already won, w: label allowed
uniform vec2 uGrid;
uniform float uSize;
uniform float uBase; // opacity of labels that are not flaring ("show every number")
varying vec2 vUv;
varying float vAlpha;
varying float vWon;
void main() {
  float flare = aFx.x;
  float alpha = max(uBase * aFx.y, min(1.0, max(0.0, flare - 0.4) * 2.2)) * aFx.w;
  vAlpha = alpha;
  vWon = aFx.z;
  vUv = vec2((aCell.x + uv.x) / uGrid.x, 1.0 - (aCell.y + 1.0 - uv.y) / uGrid.y);
  if (alpha < 0.004) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
  float s = uSize * (1.0 + alpha * 0.35);
  mv.xy += vec2(position.x * 2.0, position.y - 1.05 - min(flare, 1.5) * 0.55) * s;
  gl_Position = projectionMatrix * mv;
}`;

const LABEL_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vAlpha;
varying float vWon;
void main() {
  float a = texture2D(uAtlas, vUv).r * vAlpha;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.86, 0.91, 1.0), vec3(1.0, 0.78, 0.36), vWon);
  gl_FragColor = vec4(col * a * 0.95, 1.0);
}`;

// The spiral of dust lying in the galaxy's plane. The picture itself is painted
// once by the stage; here it is only laid flat and turned with the stars.
const DISC_SPAN = GALAXY_RADIUS * 2.7;

const DISC_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy + 0.5;
  vec3 p = vec3(position.x, 0.0, position.y) * ${DISC_SPAN.toFixed(1)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const DISC_FRAG = /* glsl */ `
uniform sampler2D uDisc;
uniform float uDim;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uDisc, vUv).rgb * uDim, 1.0);
}`;

const CELL_W = 128;
const CELL_H = 64;

const additive = {
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  depthTest: false,
} as const;

/**
 * One star per number in the range, laid out as a slowly turning galaxy.
 * Star `i` stands for the number `min + i`.
 */
export class StarField {
  readonly group = new THREE.Group();
  /** Local position of each star, xyz. */
  readonly positions: Float32Array;
  /** Distance of each star from the galaxy's centre. */
  readonly radial: Float32Array;
  /** How strongly each star is flaring right now. Fades by itself. */
  readonly flare: Float32Array;
  /** Brightness each star is easing toward, 0..1. */
  readonly dimTarget: Float32Array;
  /** 1 when the number has already won. */
  readonly won: Uint8Array;
  /** 0 hides a star's number label even while it flares. */
  readonly labelMask: Float32Array;
  /** Label opacity for stars that are not flaring (the "show all numbers" mode). */
  baseLabel = 0;
  /** Brightness of the unnumbered dust and core glow, 0..1. */
  ambient = 1;
  /** Typical star size in world units, for framing the winner. */
  readonly starSize: number;

  private dim: Float32Array;
  /** Flare, dim, won and label mask of every star, sent to the graphics card once a frame. */
  private fx: THREE.InstancedBufferAttribute;
  private starMat: THREE.ShaderMaterial;
  private labelMat: THREE.ShaderMaterial;
  private dustMat: THREE.ShaderMaterial;
  private glowMat: THREE.ShaderMaterial;
  private atlas: THREE.CanvasTexture;
  private disposables: { dispose(): void }[] = [];

  constructor(
    readonly min: number,
    readonly count: number,
    pixelRatio: number,
    /** The dust picture painted by the stage. It belongs to the stage and outlives this field. */
    discTexture: THREE.Texture,
  ) {
    const n = count;
    const rand = seeded(min * 7919 + count * 104729 + 17);
    const gauss = () => {
      const u = Math.max(rand(), 1e-9);
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
    };

    // Fewer numbers get bigger stars, more numbers get smaller ones.
    const scale = THREE.MathUtils.clamp(Math.sqrt(600 / n), 0.62, 2.2);
    this.starSize = 1.5 * scale;

    // --- Layout: an even scatter over a disc, so no two stars sit on top of each other.
    this.positions = new Float32Array(n * 3);
    this.radial = new Float32Array(n);
    const R = GALAXY_RADIUS;
    let minDist = 0.82 * Math.sqrt((Math.PI * R * R) / n);
    for (let i = 0; i < n; i++) {
      let x = 0;
      let z = 0;
      let r = 0;
      for (let tries = 0; ; tries++) {
        r = R * Math.sqrt(rand());
        const th = rand() * Math.PI * 2;
        x = Math.cos(th) * r;
        z = Math.sin(th) * r;
        let ok = true;
        const md2 = minDist * minDist;
        for (let j = 0; j < i; j++) {
          const dx = this.positions[j * 3] - x;
          const dz = this.positions[j * 3 + 2] - z;
          if (dx * dx + dz * dz < md2) {
            ok = false;
            break;
          }
        }
        if (ok) break;
        if (tries > 30) {
          minDist *= 0.96;
          tries = 0;
        }
      }
      const t = r / R;
      this.positions[i * 3] = x;
      this.positions[i * 3 + 1] = gauss() * 1.25 * (1 - 0.6 * t * t);
      this.positions[i * 3 + 2] = z;
      this.radial[i] = r;
    }

    this.flare = new Float32Array(n);
    this.dim = new Float32Array(n).fill(1);
    this.dimTarget = new Float32Array(n).fill(1);
    this.won = new Uint8Array(n);
    this.labelMask = new Float32Array(n).fill(1);

    // --- Stars
    const palette = [
      [0.5, 0.68, 1.0],
      [0.5, 0.68, 1.0],
      [0.82, 0.88, 1.0],
      [0.82, 0.88, 1.0],
      [0.45, 0.9, 1.0],
      [0.74, 0.58, 1.0],
      [0.62, 0.74, 1.0],
      [1.0, 0.56, 0.86],
      [0.5, 1.0, 0.84],
    ];
    const seeds = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      seeds[i] = rand();
      const c = palette[Math.floor(rand() * palette.length)];
      colors.set(c, i * 3);
      sizes[i] = this.starSize * (0.75 + rand() ** 2.5 * 0.9);
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    this.disposables.push(quad);

    const starGeo = new THREE.InstancedBufferGeometry();
    starGeo.index = quad.index;
    starGeo.setAttribute('position', quad.getAttribute('position'));
    // Stars and labels share the position and per-frame buffers.
    const offsets = new THREE.InstancedBufferAttribute(this.positions, 3);
    starGeo.setAttribute('aOffset', offsets);
    starGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    starGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
    starGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.fx.setUsage(THREE.DynamicDrawUsage);
    starGeo.setAttribute('aFx', this.fx);
    starGeo.instanceCount = n;
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: { uTime: { value: 0 } },
      ...additive,
    });
    const stars = new THREE.Mesh(starGeo, this.starMat);
    stars.frustumCulled = false;
    stars.renderOrder = 2;

    // --- Number labels, all drawn once into a single texture.
    const cols = Math.ceil(Math.sqrt(n / 2));
    const rows = Math.ceil(n / cols);
    const canvas = document.createElement('canvas');
    canvas.width = cols * CELL_W;
    canvas.height = rows * CELL_H;
    // White on black: only the brightness is kept, as a one-channel texture a quarter the size.
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontAt = (px: number) => `600 ${px}px "Unbounded Variable", system-ui, sans-serif`;
    const cells = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const text = String(min + i);
      let px = 34;
      ctx.font = fontAt(px);
      const w = ctx.measureText(text).width;
      if (w > CELL_W - 14) {
        px = Math.floor((px * (CELL_W - 14)) / w);
        ctx.font = fontAt(px);
      }
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      ctx.fillText(text, cx * CELL_W + CELL_W / 2, cy * CELL_H + CELL_H / 2 + 2);
      cells[i * 2] = cx;
      cells[i * 2 + 1] = cy;
    }
    this.atlas = new THREE.CanvasTexture(canvas);
    this.atlas.format = THREE.RedFormat;
    this.atlas.colorSpace = THREE.NoColorSpace;
    this.atlas.generateMipmaps = true;
    this.atlas.minFilter = THREE.LinearMipmapLinearFilter;
    this.atlas.magFilter = THREE.LinearFilter;
    this.atlas.anisotropy = 4;

    const labelGeo = new THREE.InstancedBufferGeometry();
    labelGeo.index = quad.index;
    labelGeo.setAttribute('position', quad.getAttribute('position'));
    labelGeo.setAttribute('uv', quad.getAttribute('uv'));
    labelGeo.setAttribute('aOffset', offsets);
    labelGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
    labelGeo.setAttribute('aFx', this.fx);
    labelGeo.instanceCount = n;
    this.labelMat = new THREE.ShaderMaterial({
      vertexShader: LABEL_VERT,
      fragmentShader: LABEL_FRAG,
      uniforms: {
        uAtlas: { value: this.atlas },
        uGrid: { value: new THREE.Vector2(cols, rows) },
        uSize: { value: 0.85 * scale },
        uBase: { value: 0 },
      },
      ...additive,
    });
    const labels = new THREE.Mesh(labelGeo, this.labelMat);
    labels.frustumCulled = false;
    labels.renderOrder = 3;

    // --- Unnumbered dust in loose spiral arms, so the disc reads as a galaxy.
    const dustN = 3200;
    const dp = new Float32Array(dustN * 3);
    const ds = new Float32Array(dustN);
    const db = new Float32Array(dustN);
    for (let i = 0; i < dustN; i++) {
      const r = R * 1.12 * Math.sqrt(Math.random());
      const arm = Math.floor(Math.random() * 3);
      const th = (arm * Math.PI * 2) / 3 + r * 0.17 + (Math.random() - 0.5) * 1.5 * Math.random();
      dp[i * 3] = Math.cos(th) * r;
      dp[i * 3 + 1] = (Math.random() - 0.5) * 1.6 * (1 - 0.5 * (r / R));
      dp[i * 3 + 2] = Math.sin(th) * r;
      ds[i] = 1 + Math.random() * 1.5;
      db[i] = 0.1 + Math.random() ** 2 * 0.3;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(ds, 1));
    dustGeo.setAttribute('aBright', new THREE.BufferAttribute(db, 1));
    this.dustMat = makeDustMaterial(0x8f9dff);
    this.dustMat.uniforms.uPixelRatio.value = pixelRatio;
    const dust = new THREE.Points(dustGeo, this.dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = 1;

    // --- The spiral dust disc.
    this.glowMat = new THREE.ShaderMaterial({
      vertexShader: DISC_VERT,
      fragmentShader: DISC_FRAG,
      uniforms: { uDisc: { value: discTexture }, uDim: { value: 1 } },
      side: THREE.DoubleSide,
      ...additive,
    });
    const glow = new THREE.Mesh(quad, this.glowMat);
    glow.frustumCulled = false;
    glow.renderOrder = 0;

    this.group.add(glow, dust, stars, labels);
    this.disposables.push(
      starGeo,
      labelGeo,
      dustGeo,
      this.starMat,
      this.labelMat,
      this.dustMat,
      this.glowMat,
      this.atlas,
    );
  }

  /** Light a star up. It fades back by itself unless lit again. */
  light(i: number, level = 1): void {
    if (this.flare[i] < level) this.flare[i] = level;
  }

  /** Set the brightness every star eases toward. */
  dimAll(target: number): void {
    this.dimTarget.fill(target);
  }

  worldPosition(i: number, out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return out.fromArray(this.positions, i * 3).applyMatrix4(this.group.matrixWorld);
  }

  setPixelRatio(pr: number): void {
    this.dustMat.uniforms.uPixelRatio.value = pr;
  }

  update(dt: number, time: number): void {
    const n = this.count;
    const fade = Math.exp(-dt / 0.24);
    const ease = 1 - Math.exp(-dt * 5);
    const fx = this.fx.array as Float32Array;
    const { flare, dim, dimTarget, won, labelMask } = this;
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      fx[o] = flare[i] *= fade;
      fx[o + 1] = dim[i] += (dimTarget[i] - dim[i]) * ease;
      fx[o + 2] = won[i];
      fx[o + 3] = labelMask[i];
    }
    this.fx.needsUpdate = true;
    this.labelMat.uniforms.uBase.value = this.baseLabel;
    this.starMat.uniforms.uTime.value = time;
    this.dustMat.uniforms.uTime.value = time;
    this.dustMat.uniforms.uDim.value = this.ambient;
    this.glowMat.uniforms.uDim.value = this.ambient;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}
