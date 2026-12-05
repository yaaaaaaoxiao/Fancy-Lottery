import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { NOISE } from './glsl';

export const FOV = 40;
/** How far above the galaxy's plane the idle camera sits. */
export const ELEVATION = THREE.MathUtils.degToRad(30);
export const GALAXY_RADIUS = 20;
export const IDLE_TARGET = new THREE.Vector3(0, -0.8, 0);
export const BLOOM_BASE = 0.5;

const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

// ---------------------------------------------------------------------------
// Two pictures never change: the nebula all around, and the spiral of dust in
// the galaxy's plane. Both come from expensive noise, so each is painted once
// into a texture and then just looked up every frame.
// ---------------------------------------------------------------------------

/** Side of the square pieces the one-off paintings are done in, in pixels. */
const TILE = 512;
/** Side of the dust picture. */
const DISC_SIZE = 2048;

const DISC_BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// A faint spiral of dust. It gives the scatter of stars a body, and turns with them.
const DISC_BAKE_FRAG = /* glsl */ `
varying vec2 vUv;
${NOISE}
void main() {
  float r = length(vUv);
  if (r > 1.0) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  // atan is undefined at the exact centre, and one bad pixel would spread through the glow pass.
  float angle = r > 1e-4 ? atan(vUv.y, vUv.x) : 0.0;
  // Two logarithmic arms, broken up by noise so they read as dust rather than stripes.
  float swirl = angle + 2.7 * log(r + 0.05);
  float cloud = fbm(vec3(vUv * 4.2, 1.7));
  float fine = fbm(vec3(vUv * 12.0, 6.1));
  float arms = pow(max(0.5 + 0.5 * cos(2.0 * swirl + (cloud - 0.5) * 2.4), 0.0), 1.8);
  float body = exp(-r * 3.0);
  float density = body * (0.22 + 1.5 * arms * cloud) * (0.45 + 1.1 * fine);
  density *= smoothstep(1.0, 0.5, r);
  // Dark lanes along the inside of the arms.
  density *= 1.0 - 0.55 * smoothstep(0.55, 0.8, fbm(vec3(vUv * 7.0, 11.3))) * arms;

  vec3 inner = vec3(1.0, 0.82, 0.72);
  vec3 mid = vec3(0.50, 0.32, 0.95);
  vec3 outer = vec3(0.14, 0.34, 0.90);
  vec3 col = mix(inner, mid, smoothstep(0.02, 0.26, r));
  col = mix(col, outer, smoothstep(0.22, 0.75, r));
  float core = exp(-r * r * 170.0);
  gl_FragColor = vec4(max(col * density * 0.17 + inner * core * 0.07, 0.0), 1.0);
}`;

const NEBULA_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const NEBULA_FRAG = /* glsl */ `
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  vec3 p = d * 1.35 + vec3(3.7, 1.9, 5.3);

  // Warp the noise with itself twice. This is what turns blobs into drifting, folded gas.
  vec3 q = vec3(fbm(p), fbm(p + vec3(5.2, 1.3, 2.8)), fbm(p + vec3(9.1, 4.7, 3.3)));
  vec3 r = vec3(
    fbm(p + 2.6 * q + vec3(1.7, 9.2, 4.1)),
    fbm(p + 2.6 * q + vec3(8.3, 2.8, 6.6)),
    fbm(p + 2.6 * q + vec3(3.1, 6.4, 0.9)));
  float f = fbm(p + 2.4 * r);

  // A band of light across the sky, like the Milky Way seen from inside.
  vec3 bandAxis = normalize(vec3(0.42, 0.78, -0.46));
  float lat = dot(d, bandAxis);
  float band = exp(-lat * lat / 0.06);

  // Most of the sky stays black; gas only shows where the noise runs high.
  float gas = smoothstep(0.46, 0.84, f + band * 0.14);

  // Colour changes slowly across the sky: cold blues and teals on one side,
  // violets and rose on the other, so no two corners of the screen match.
  float zone = fbm(d * 0.8 + vec3(2.3, 7.1, 4.4));
  vec3 blue = vec3(0.015, 0.07, 0.34);
  vec3 violet = vec3(0.19, 0.03, 0.42);
  vec3 rose = vec3(0.52, 0.05, 0.19);
  vec3 teal = vec3(0.0, 0.25, 0.29);
  vec3 cold = mix(blue, teal, smoothstep(0.44, 0.62, r.z));
  vec3 warm = mix(violet, rose, smoothstep(0.44, 0.62, r.y));
  vec3 tint = mix(cold, warm, smoothstep(0.40, 0.60, zone + (q.x - 0.5) * 0.5));

  vec3 col = vec3(0.0020, 0.0028, 0.0085);
  col += tint * pow(gas, 1.6) * 0.62;

  // Thin bright filaments where the gas folds over itself.
  float fold = abs(fbm(p * 2.2 + 3.0 * r) - 0.5) * 2.0;
  float filament = pow(max(1.0 - fold, 0.0), 9.0) * gas;
  col += mix(tint, vec3(1.0, 0.80, 0.74), 0.22) * filament * 0.42;

  // The band itself: a haze of stars too faint to resolve, cut by dark dust lanes.
  float grain = fbm(p * 3.1 + q * 1.5);
  col += vec3(0.060, 0.070, 0.125) * band * (0.35 + 0.9 * grain) * 0.42;
  col += vec3(0.15, 0.11, 0.09) * pow(band, 3.0) * grain * 0.16;
  float dust = smoothstep(0.50, 0.70, fbm(p * 2.6 + 1.6 * r + 20.0));
  col *= 1.0 - 0.82 * dust * smoothstep(0.15, 0.9, band);

  // Keep the part of the sky behind the galaxy quiet, so the numbered stars
  // are never fighting the backdrop. The gas ends up framing the stage.
  float behind = smoothstep(0.76, 0.96, dot(d, normalize(vec3(0.0, -0.5, -0.866))));
  col *= mix(1.0, 0.28, behind);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

// ---------------------------------------------------------------------------
// The sky as drawn every frame: the baked nebula plus crisp background stars.
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform samplerCube uNebula;
uniform float uTime;
uniform float uDim;
uniform float uPixel; // angle covered by one screen pixel, in radians

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// One star at most per cell of a grid laid through space. Sizes are set in
// screen pixels, so the stars stay sharp on any display.
vec3 starLayer(vec3 d, float scale, float keep) {
  vec3 cell = floor(d * scale);
  vec3 h = hash33(cell);
  vec3 spot = cell + 0.35 + 0.3 * hash33(cell + 17.0);
  float off = abs(length(spot) - scale);
  float px = length(d - normalize(spot)) / uPixel;
  float size = 0.9 + 1.7 * h.y * h.y;
  float s = smoothstep(size, 0.0, px) * step(off, 0.22) * step(h.z, keep);
  float bright = 0.10 + 2.6 * pow(h.x, 7.0);
  float twinkle = 0.78 + 0.22 * sin(uTime * (0.8 + 2.5 * h.y) + h.x * 60.0);
  float warmth = fract(h.x * 7.0 + h.z * 3.0);
  vec3 tint = mix(vec3(0.66, 0.78, 1.0), vec3(1.0, 0.86, 0.70), smoothstep(0.35, 0.95, warmth));
  tint = mix(tint, vec3(1.0), 0.35);
  return tint * s * s * bright * twinkle;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = textureCube(uNebula, d).rgb;

  // Stars crowd toward the band, as they do in the real sky.
  vec3 bandAxis = normalize(vec3(0.42, 0.78, -0.46));
  float lat = dot(d, bandAxis);
  float band = exp(-lat * lat / 0.09);
  float keep = mix(0.30, 1.0, band);
  col += starLayer(d, 64.0, keep);
  col += starLayer(d, 118.0, keep) * 0.75;
  col += starLayer(d, 171.0, keep) * 0.5;

  col *= uDim;
  // A little grain hides banding in the dark gradients on projectors.
  col += (hash33(d * 913.0 + uTime).x - 0.5) * 0.004;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const DUST_VERT = /* glsl */ `
attribute float aSize;
attribute float aBright;
uniform float uPixelRatio;
uniform float uDim;
uniform float uTime;
varying float vBright;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixelRatio;
  float tw = 0.8 + 0.2 * sin(uTime * (0.6 + aBright * 3.0) + aSize * 37.0);
  vBright = aBright * uDim * tw;
}`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vBright;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(uColor * a * a * vBright, 1.0);
}`;

const BURST_VERT = /* glsl */ `
attribute vec3 aDir;
attribute float aSpeed;
attribute float aSeed;
uniform float uAge;
uniform vec3 uOrigin;
uniform float uScale;
varying float vLife;
varying float vSeed;
void main() {
  float k = 1.0 - exp(-uAge * (1.1 + aSeed * 1.2));
  vec3 p = uOrigin + aDir * aSpeed * k;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float life = clamp(1.0 - uAge / (1.4 + aSeed * 1.8), 0.0, 1.0);
  vLife = life * life;
  vSeed = aSeed;
  gl_PointSize = max(1.0, (0.05 + aSeed * 0.12) * uScale / -mv.z) * (0.4 + 0.6 * life);
}`;

const BURST_FRAG = /* glsl */ `
varying float vLife;
varying float vSeed;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  vec3 col = mix(vec3(1.0, 0.70, 0.25), vec3(1.0, 0.95, 0.85), vSeed);
  gl_FragColor = vec4(col * a * a * vLife * 2.2, 1.0);
}`;

const METEOR_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const METEOR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uLife; // 0..1 over the meteor's flight
uniform float uDim;
void main() {
  float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float tail = pow(vUv.x, 2.5);
  float head = exp(-pow((1.0 - vUv.x) * 26.0, 2.0)) * pow(across, 2.0) * 2.5;
  float a = tail * pow(across, 4.0) + head;
  float fade = sin(uLife * 3.14159);
  gl_FragColor = vec4(vec3(0.80, 0.90, 1.0) * a * fade * 1.5 * uDim, 1.0);
}`;

const additive = {
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  depthTest: false,
} as const;

export function makeDustMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: {
      uPixelRatio: { value: 1 },
      uDim: { value: 1 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
    },
    ...additive,
  });
}

/** One piece of a one-off painting: a square of one face of one texture. */
interface Tile {
  target: THREE.WebGLRenderTarget;
  /** Face of a cube map, 0 for a flat picture. */
  face: number;
  scene: THREE.Scene;
  camera: THREE.Camera;
  x: number;
  y: number;
  size: number;
  /** The last piece of its picture. */
  last: boolean;
}

/** Renderer, camera, glow post-processing, and everything that is not a numbered star. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000);
  readonly bloom: UnrealBloomPass;
  /** Camera distance at which the whole galaxy fits the current window. */
  idleDistance = 45;
  /** Brightness of the backdrop (sky and far stars), 0..1. */
  ambient = 1;
  /** True while nothing is happening on stage. Shooting stars only cross a calm sky. */
  calm = true;
  pixelRatio = 1;
  /** False while the sky is still being painted, at startup and after the graphics come back. */
  ready = false;
  /** The spiral of dust in the galaxy's plane, painted once and shared with every star field. */
  readonly discTexture: THREE.Texture;

  /** Called when the stage becomes ready to show, and when it stops being ready. */
  onReady: ((ready: boolean) => void) | null = null;
  /** Called when the drawing resolution changes, so point sizes elsewhere can follow. */
  onPixelRatio: ((pixelRatio: number) => void) | null = null;
  /** Called when the browser takes the graphics away, and when it gives them back. */
  onContext: ((state: 'lost' | 'restored') => void) | null = null;

  /** Share of the display's own resolution that is drawn, 1 = all of it. Lowered on slow machines. */
  private quality = 1;
  /** Set when the canvas size or the resolution has changed; applied once at the next frame. */
  private dirty = true;
  private lost = false;
  /** When the previous frame was asked for, to know how far apart frames really are. */
  private lastFrame = 0;
  private tiles: Tile[] = [];
  private nextTile = 0;
  /** One pixel in the paintings' own number format (16-bit floats). */
  private probe = new Uint16Array(4);

  private composer: EffectComposer;
  private skyMat: THREE.ShaderMaterial;
  private farMat: THREE.ShaderMaterial;
  private burstMat: THREE.ShaderMaterial;
  private burst: THREE.Points;
  private burstAge = 99;

  private meteor: THREE.Mesh;
  private meteorMat: THREE.ShaderMaterial;
  private meteorLife = -1;
  private meteorIn = 4;
  private meteorFrom = new THREE.Vector3();
  private meteorPath = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      // Nothing here is hidden behind anything else: every layer adds its light to the one below.
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x000000, 1);

    // Sky
    const nebula = this.planNebula();
    this.discTexture = this.planDisc();
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uNebula: { value: nebula },
        uTime: { value: 0 },
        uDim: { value: 1 },
        uPixel: { value: 0.001 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), this.skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);

    // A sparse set of nearer background stars. They shift a little as the
    // camera travels, which is what makes the flight feel deep.
    const farCount = 1100;
    const pos = new Float32Array(farCount * 3);
    const size = new Float32Array(farCount);
    const bright = new Float32Array(farCount);
    for (let i = 0; i < farCount; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 150 + Math.random() * 260;
      pos[i * 3] = s * Math.cos(th) * r;
      pos[i * 3 + 1] = u * r;
      pos[i * 3 + 2] = s * Math.sin(th) * r;
      size[i] = 1.4 + Math.random() ** 3 * 3.2;
      bright[i] = 0.14 + Math.random() ** 3 * 0.6;
    }
    const farGeo = new THREE.BufferGeometry();
    farGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    farGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    farGeo.setAttribute('aBright', new THREE.BufferAttribute(bright, 1));
    this.farMat = makeDustMaterial(0xc4d0ff);
    const far = new THREE.Points(farGeo, this.farMat);
    far.frustumCulled = false;
    far.renderOrder = -5;
    this.scene.add(far);

    // Shooting star
    this.meteorMat = new THREE.ShaderMaterial({
      vertexShader: METEOR_VERT,
      fragmentShader: METEOR_FRAG,
      uniforms: { uLife: { value: 0 }, uDim: { value: 1 } },
      side: THREE.DoubleSide,
      ...additive,
    });
    this.meteor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.meteorMat);
    this.meteor.frustumCulled = false;
    this.meteor.visible = false;
    this.meteor.renderOrder = -4;
    this.scene.add(this.meteor);

    // Burst particles for the reveal.
    const n = 700;
    const dir = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      dir[i * 3] = s * Math.cos(th);
      dir[i * 3 + 1] = u;
      dir[i * 3 + 2] = s * Math.sin(th);
      speed[i] = 1.2 + Math.random() ** 2 * 6.5;
      seed[i] = Math.random();
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    burstGeo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    burstGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    burstGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.burstMat = new THREE.ShaderMaterial({
      vertexShader: BURST_VERT,
      fragmentShader: BURST_FRAG,
      uniforms: {
        uAge: { value: 99 },
        uOrigin: { value: new THREE.Vector3() },
        uScale: { value: 1000 },
      },
      ...additive,
    });
    this.burst = new THREE.Points(burstGeo, this.burstMat);
    this.burst.frustumCulled = false;
    this.burst.visible = false;
    this.burst.renderOrder = 10;
    this.scene.add(this.burst);

    // Glow. The buffers carry no depth, for the same reason the canvas does not.
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
    );
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_BASE, 0.55, 0.3);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    // Dragging a window edge fires many resize events a second, and each one would rebuild
    // every glow buffer. They are noted here and applied once, at the next frame.
    window.addEventListener('resize', () => (this.dirty = true));
    this.watchDisplay();

    // The browser can take the graphics away at any time, for example when a laptop switches
    // graphics cards. The library rebuilds its own objects when they come back; the two
    // paintings exist only on the graphics card, so they are painted again.
    canvas.addEventListener('webglcontextlost', () => {
      this.lost = true;
      this.setReady(false);
      this.onContext?.('lost');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.dirty = true;
      this.nextTile = 0;
      this.onContext?.('restored');
    });
  }

  /** Moving the window to a display with a different pixel density fires no resize event. */
  private watchDisplay(): void {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        this.dirty = true;
        this.watchDisplay();
      },
      { once: true },
    );
  }

  /** Line up the pieces of the nebula painting: a cube map all around the stage. */
  private planNebula(): THREE.CubeTexture {
    // Sharp enough for this display at full screen, and no larger: on a small
    // laptop that is close to half the work and half the memory.
    const tallest =
      Math.max(window.screen?.height ?? 0, window.innerHeight) * Math.min(window.devicePixelRatio || 1, 2);
    const limit = Math.floor(Math.min(2048, this.renderer.capabilities.maxCubemapSize) / TILE) * TILE;
    const size = THREE.MathUtils.clamp(Math.ceil((tallest * 1.9) / TILE) * TILE, Math.min(1024, limit), limit);

    const target = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), material));
    // One camera per face of the cube, set up the way the library's own cube rendering does it.
    const rig = new THREE.CubeCamera(0.1, 100, target);
    rig.coordinateSystem = this.renderer.coordinateSystem;
    rig.updateCoordinateSystem();
    rig.updateMatrixWorld();
    for (let face = 0; face < 6; face++) {
      this.planTiles(target, face, scene, rig.children[face] as THREE.Camera, size);
    }
    return target.texture;
  }

  /** Line up the pieces of the dust painting: one flat picture. */
  private planDisc(): THREE.Texture {
    const size = Math.min(DISC_SIZE, Math.floor(this.renderer.capabilities.maxTextureSize / TILE) * TILE);
    const target = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType,
      // Seen at a shallow angle and from far away, so it needs the smaller copies to stay smooth.
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
      depthBuffer: false,
    });
    const scene = new THREE.Scene();
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: DISC_BAKE_VERT,
        fragmentShader: DISC_BAKE_FRAG,
        depthWrite: false,
        depthTest: false,
      }),
    );
    quad.frustumCulled = false;
    scene.add(quad);
    this.planTiles(target, 0, scene, new THREE.Camera(), size);
    return target.texture;
  }

  private planTiles(
    target: THREE.WebGLRenderTarget,
    face: number,
    scene: THREE.Scene,
    camera: THREE.Camera,
    size: number,
  ): void {
    for (let y = 0; y < size; y += TILE) {
      for (let x = 0; x < size; x += TILE) {
        this.tiles.push({ target, face, scene, camera, x, y, size: Math.min(TILE, size - x, size - y), last: false });
      }
    }
    this.tiles[this.tiles.length - 1].last = true;
  }

  /**
   * Paint as many pieces as fit in a few milliseconds. Painting everything in
   * one go froze the page for the whole time it took, which is seconds on a
   * weak graphics chip and long enough for the browser to give up on it.
   */
  private paint(budgetMs: number): void {
    const r = this.renderer;
    const started = performance.now();
    while (this.nextTile < this.tiles.length) {
      const t = this.tiles[this.nextTile++];
      t.target.scissorTest = true;
      t.target.scissor.set(t.x, t.y, t.size, t.size);
      // The smaller copies of a picture are made once, after its last piece.
      t.target.texture.mipmapsAutoUpdate = t.last;
      r.setRenderTarget(t.target, t.face);
      r.render(t.scene, t.camera);
      r.setRenderTarget(null);
      // Drawing calls return at once and the graphics card works on afterwards. Reading a pixel
      // of the piece back is the one call that waits for it, which is what makes the clock mean
      // anything. It has to be a pixel of this piece: reading elsewhere does not wait for it.
      r.readRenderTargetPixels(t.target, t.x, t.y, 1, 1, this.probe, t.face);
      if (performance.now() - started > budgetMs) break;
    }
    if (this.nextTile >= this.tiles.length) this.setReady(true);
  }

  private setReady(ready: boolean): void {
    if (this.ready === ready) return;
    this.ready = ready;
    this.onReady?.(ready);
  }

  /** Draw a share of the display's resolution: 1 is all of it, 0.5 half as many pixels each way. */
  setQuality(quality: number): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.dirty = true;
  }

  private resize(): void {
    this.dirty = false;
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const before = this.pixelRatio;
    this.pixelRatio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2) * this.quality);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.idleDistance = fitDistance(w / h);
    this.farMat.uniforms.uPixelRatio.value = this.pixelRatio;
    this.skyMat.uniforms.uPixel.value = (2 * TAN_HALF_FOV) / (h * this.pixelRatio);
    this.burstMat.uniforms.uScale.value = (h * this.pixelRatio) / (2 * TAN_HALF_FOV);
    if (this.pixelRatio !== before) this.onPixelRatio?.(this.pixelRatio);
  }

  fireBurst(origin: THREE.Vector3): void {
    (this.burstMat.uniforms.uOrigin.value as THREE.Vector3).copy(origin);
    this.burstAge = 0;
    this.burst.visible = true;
  }

  /** Send a shooting star across the upper part of the view. */
  private launchMeteor(): void {
    const cam = this.camera;
    const depth = 240;
    const viewH = 2 * depth * TAN_HALF_FOV;
    const viewW = viewH * cam.aspect;
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const back = new THREE.Vector3();
    cam.matrixWorld.extractBasis(right, up, back);

    const side = Math.random() < 0.5 ? -1 : 1;
    const slope = THREE.MathUtils.degToRad(12 + Math.random() * 26);
    const dx = Math.cos(slope) * side;
    const dy = -Math.sin(slope);
    const travel = viewW * (0.22 + Math.random() * 0.2);

    this.meteorFrom
      .copy(cam.position)
      .addScaledVector(back, -depth)
      .addScaledVector(right, (Math.random() - 0.5) * 0.8 * viewW - dx * travel * 0.5)
      .addScaledVector(up, (0.12 + Math.random() * 0.3) * viewH);
    this.meteorPath.copy(right).multiplyScalar(dx).addScaledVector(up, dy).multiplyScalar(travel);

    this.meteor.quaternion.copy(cam.quaternion);
    this.meteor.rotateZ(Math.atan2(dy, dx));
    this.meteor.scale.set(viewW * (0.07 + Math.random() * 0.06), viewH * 0.0045, 1);
    this.meteorLife = 0;
    this.meteor.visible = true;
  }

  private updateMeteor(dt: number): void {
    if (this.meteorLife < 0) {
      if (!this.calm) return;
      this.meteorIn -= dt;
      if (this.meteorIn <= 0) this.launchMeteor();
      return;
    }
    this.meteorLife += dt / 0.85;
    if (this.meteorLife >= 1) {
      this.meteorLife = -1;
      this.meteor.visible = false;
      this.meteorIn = 6 + Math.random() * 11;
      return;
    }
    // Ease out: fast entry, slowing as it burns up.
    const k = 1 - (1 - this.meteorLife) ** 2;
    this.meteor.position.copy(this.meteorFrom).addScaledVector(this.meteorPath, k);
    this.meteorMat.uniforms.uLife.value = this.meteorLife;
    this.meteorMat.uniforms.uDim.value = this.ambient;
  }

  render(dt: number, time: number): void {
    const now = performance.now();
    const gap = this.lastFrame ? now - this.lastFrame : 0;
    this.lastFrame = now;
    if (this.lost) return;
    if (this.dirty) this.resize();
    if (!this.ready) {
      // Paint for 12 ms a frame so the page stays lively. When frames are far apart anyway
      // (a slow machine, a browser saving power), spend up to half the gap, or the sky would
      // take that many slow frames to appear.
      this.paint(Math.min(250, Math.max(12, gap * 0.5)));
      return;
    }
    this.skyMat.uniforms.uTime.value = time;
    this.skyMat.uniforms.uDim.value = this.ambient;
    this.farMat.uniforms.uTime.value = time;
    this.farMat.uniforms.uDim.value = this.ambient;
    this.updateMeteor(dt);
    if (this.burst.visible) {
      this.burstAge += dt;
      this.burstMat.uniforms.uAge.value = this.burstAge;
      if (this.burstAge > 3.4) this.burst.visible = false;
    }
    this.composer.render(dt);
  }
}

/** Smallest camera distance at which the whole galaxy disc is on screen with a margin. */
function fitDistance(aspect: number): number {
  const cam = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 2000);
  const v = new THREE.Vector3();
  const fits = (d: number): boolean => {
    cam.position.set(0, Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d);
    cam.lookAt(IDLE_TARGET);
    cam.updateMatrixWorld(true);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      v.set(Math.cos(a) * GALAXY_RADIUS, 0, Math.sin(a) * GALAXY_RADIUS).project(cam);
      if (Math.abs(v.x) > 0.92 || Math.abs(v.y) > 0.86) return false;
    }
    return true;
  };
  let lo = 8;
  let hi = 600;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
