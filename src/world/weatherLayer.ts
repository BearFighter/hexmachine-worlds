/**
 * The weather over the map (campaign/weather.ts decides where): the fronts as cloud banks with real volume,
 * rain and snow hanging under them as precipitation shafts, and lightning in thunderstorms.
 *
 * Clouds: a raymarched volume, the method of Guerrilla's Nubis system (Schneider & Vos, "The Real-time
 * Volumetric Cloudscapes of Horizon Zero Dawn", SIGGRAPH 2015; "Nubis", SIGGRAPH 2017): a tiling 3D
 * Perlin-Worley noise eroded by a Worley detail noise, shaped by a 2D weather map (coverage, storm) and a
 * height profile with a flat base and a rounded top; lit by Beer-Lambert extinction with a short light march
 * toward the sun, the "powder" darkening of the cloud's lit face, and a two-lobe Henyey-Greenstein phase.
 *
 * Rain and snow: seen from this far up, rain is not drops but the grey, streaked curtains that hang from the
 * base of a raining cloud (precipitation shafts; flight simulators draw precipitation beneath the clouds,
 * as FlightGear and DCS's volumetric weather do). They are marched in the same volume: a vertically
 * stretched noise scrolled downward, slanted by the westerly wind, gathered into curtains, ending on the
 * ground (a height map of the tiles). Every noise read picks its mip level from the pixel's footprint, so
 * nothing finer than a pixel is drawn: no aliasing sparkle, which is what single drops make at this scale.
 * The ground under rain darkens (terrainMaterial.ts, aWeather.z).
 */
import * as THREE from 'three'
import type { Front, HexWeather } from '../campaign/weather'
import { cloudShadow } from './cloudShadow'
import { fromWorld, key, toWorld } from './hexgrid'

/**
 * Lightning inside the storm clouds (Damon, 2026-12-20: "clouds shouldn't all light up at once, it should be
 * sporadic, and way less bright to avoid epilepsy issues"). Each discharge is a light inside one cloud, feeding
 * that cloud's scattering and fading a cloud's width away, the way a point light is put in a raymarched cloud
 * volume; real intracloud lightning shows as a glow through the cloud, a fast rise and a slower fall with one
 * or two weaker return strokes. Photosensitivity (WCAG 2.3.1, three flashes or below threshold): at most two
 * strokes a discharge and `minGap` seconds between discharges, so never three flashes in a second; a small
 * part of the screen; and a peak a quarter of the old flash. The scene's lights do not flash at all.
 */
const LIGHTNING = { peak: 0.45, rise: 0.05, decay: 0.16, restrike: [0.16, 0.3] as const, minGap: 2.4, spread: 12 }

/** Cloud base and the top of the marched box, tile units (tile circumradius 1; mountains stand about 0.6). */
const CLOUD_BASE = 1.2
const BOX_TOP = 2.9
/** Weather map resolution over the box. */
const WMAP = 128
/** Tiling noise volume. */
const NOISE = 64
/** Ground height map resolution. */
const GMAP = 128

// ---------------------------------------------------------------- tiling noise (made once, on the CPU)

function hash3(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
const mod = (a: number, p: number) => ((a % p) + p) % p

/** Periodic gradient noise, period p cells over the unit cube; about -1..1. */
function perlin(x: number, y: number, z: number, p: number): number {
  const X = x * p
  const Y = y * p
  const Z = z * p
  const ix = Math.floor(X)
  const iy = Math.floor(Y)
  const iz = Math.floor(Z)
  const fx = X - ix
  const fy = Y - iy
  const fz = Z - iz
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const u = f(fx)
  const v = f(fy)
  const w = f(fz)
  let r = 0
  for (let c = 0; c < 8; c++) {
    const dx = c & 1
    const dy = (c >> 1) & 1
    const dz = (c >> 2) & 1
    const hx = mod(ix + dx, p)
    const hy = mod(iy + dy, p)
    const hz = mod(iz + dz, p)
    // a gradient on the unit sphere from the hash
    const a = hash3(hx, hy, hz, 11) * Math.PI * 2
    const b = hash3(hx, hy, hz, 23) * 2 - 1
    const s = Math.sqrt(1 - b * b)
    const g = (fx - dx) * Math.cos(a) * s + (fy - dy) * Math.sin(a) * s + (fz - dz) * b
    r += g * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w)
  }
  return r * 1.6
}

/** Periodic Worley noise, inverted (1 at the feature points: billows), f cells over the unit cube. */
function worley(x: number, y: number, z: number, f: number, seed: number): number {
  const X = x * f
  const Y = y * f
  const Z = z * f
  const ix = Math.floor(X)
  const iy = Math.floor(Y)
  const iz = Math.floor(Z)
  let best = 9
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx
        const cy = iy + dy
        const cz = iz + dz
        const hx = mod(cx, f)
        const hy = mod(cy, f)
        const hz = mod(cz, f)
        const px = cx + hash3(hx, hy, hz, seed) - X
        const py = cy + hash3(hx, hy, hz, seed + 1) - Y
        const pz = cz + hash3(hx, hy, hz, seed + 2) - Z
        const d = px * px + py * py + pz * pz
        if (d < best) best = d
      }
  return 1 - Math.min(1, Math.sqrt(best))
}

let noiseTex: THREE.Data3DTexture | null = null
/**
 * R: Perlin-Worley (the cloud's base shape), G: Worley fbm (low frequency), B: Worley fbm (high
 * frequency: erosion of the edges, and the streaks of the rain). Tiles in all three axes.
 */
function cloudNoise(): THREE.Data3DTexture {
  if (noiseTex) return noiseTex
  const N = NOISE
  const data = new Uint8Array(N * N * N * 4)
  const remap = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)))
  let i = 0
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N
        const v = y / N
        const w = z / N
        const pn = 0.5 + 0.5 * (perlin(u, v, w, 4) * 0.6 + perlin(u, v, w, 8) * 0.3 + perlin(u, v, w, 16) * 0.1)
        const w1 = worley(u, v, w, 4, 1)
        const w2 = worley(u, v, w, 8, 7)
        const w3 = worley(u, v, w, 16, 13)
        const lo = w1 * 0.625 + w2 * 0.25 + w3 * 0.125
        const hi = w2 * 0.625 + w3 * 0.25 + worley(u, v, w, 24, 19) * 0.125
        const pw = remap(pn, lo - 1, 1)
        data[i++] = Math.round(pw * 255)
        data[i++] = Math.round(lo * 255)
        data[i++] = Math.round(hi * 255)
        data[i++] = 255
      }
  const t = new THREE.Data3DTexture(data, N, N, N)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.unpackAlignment = 1
  t.needsUpdate = true
  noiseTex = t
  return t
}

// ---------------------------------------------------------------- shaders

const vertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const fragment = /* glsl */ `
precision highp float;
precision highp sampler3D;
uniform sampler3D uNoise;
uniform sampler2D uWeather;   // r: cloud cover, g: storm darkness, b: precipitation, a: snow
uniform sampler2D uGround;    // r: ground height
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec4 uGroundBox;      // x0, z0, size, on
uniform float uTime;
uniform float uFade;          // clouds thin out close in
uniform float uCloudsOn;
uniform vec4 uBolt[2];        // lightning inside a storm cloud: xyz where, w how bright now
uniform float uPixel;         // world size of a pixel at distance 1
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmb;
varying vec3 vWorld;

const float CB = ${CLOUD_BASE.toFixed(2)};
const float NOISE_N = ${NOISE.toFixed(1)};
const float SHAPE_F = 0.30;    // shape noise repeats every 1/0.30 tile units
const float DETAIL_F = 1.45;
const vec3 WIND = vec3(0.028, 0.0, 0.007);

float remap(float v, float a, float b, float c, float d) { return c + (v - a) * (d - c) / (b - a); }

vec4 weather(vec3 p) {
  vec2 uv = (p.xz - uBoxMin.xz) / (uBoxMax.xz - uBoxMin.xz);
  return texture2D(uWeather, uv);
}
float ground(vec3 p) {
  if (uGroundBox.w < 0.5) return 0.0;
  vec2 uv = vec2((p.x - uGroundBox.x) / uGroundBox.z, (uGroundBox.y + uGroundBox.z - p.z) / uGroundBox.z);
  return texture2D(uGround, uv).r;
}
// mip level for a noise read at frequency f (repeats per tile unit) at ray distance t
float lodAt(float t, float f) { return max(0.0, log2(t * uPixel * f * NOISE_N)); }

/** Cloud thickness at this cover and storm: fair-weather cumulus is shallow, a thunderhead towers. */
float thickness(vec4 w) { return 0.25 + 0.7 * w.r + 0.9 * w.g; }
/** Where it rains there is cloud overhead, however thin the front is there. */
float cover(vec4 w) { return clamp(w.r * 1.1 + w.b * 0.45, 0.0, 1.0); }

float cloudDensity(vec3 p, vec4 w, float lod, bool detail) {
  float cov = cover(w);
  if (cov < 0.02) return 0.0;
  vec3 q = (p - WIND * uTime) * SHAPE_F;
  // heaps and towers: each column of cloud has its own top (cumulus congestus over a flat base)
  float col = textureLod(uNoise, vec3(q.x * 0.9, 0.21, q.z * 0.9), lod).g;
  float h = (p.y - CB) / (thickness(w) * (0.35 + 1.1 * col * col));
  if (h < 0.0 || h > 1.0) return 0.0;
  vec4 n = textureLod(uNoise, q * vec3(1.0, 1.4, 1.0), lod);
  float shape = remap(n.r, n.g - 1.0, 1.0, 0.0, 1.0);
  // flat base, round top (the height gradient of a cumulus)
  float prof = smoothstep(0.0, 0.08, h) * smoothstep(1.0, 0.35, h);
  float c = remap(shape * mix(0.55, 1.0, prof), 1.0 - cov * 0.85, 1.0, 0.0, 1.0) * prof;
  if (c <= 0.0) return 0.0;
  if (detail) {
    float d = textureLod(uNoise, (p - WIND * uTime * 1.6) * DETAIL_F + vec3(0.0, uTime * 0.01, 0.0), lod).b;
    // wispy at the base, billowy above (Schneider 2015)
    float e = mix(d, 1.0 - d, smoothstep(0.1, 0.5, h));
    c = remap(c, e * 0.5, 1.0, 0.0, 1.0);
  }
  return clamp(c * 2.5, 0.0, 1.0) * mix(0.6, 1.0, cov);
}

/** Rain or snow in the air below the cloud base. */
float precipDensity(vec3 p, out float snow, float t, out vec4 w) {
  snow = 0.0;
  w = vec4(0.0);
  float fallH = CB + 0.15 - p.y;
  if (fallH < 0.0) return 0.0;
  // the westerly wind: what reaches the ground left the cloud further west
  vec3 src = p - vec3(fallH * 0.22, 0.0, 0.0);
  w = weather(src);
  if (w.b < 0.01) return 0.0;
  snow = w.a;
  // curtains: rain falls in shafts, not as an even fog
  float cells = textureLod(uNoise, vec3(src.xz * 0.16 + uTime * 0.004, 0.37).xzy, 1.0).g;
  float curtain = mix(0.3, 1.0, smoothstep(0.28, 0.72, cells));
  // streaks: the noise stretched along the fall and scrolled down; rain fast and fine, snow slow and soft
  float fr = mix(1.6, 0.9, snow);
  vec3 sq = vec3(src.x * fr, (p.y + uTime * mix(1.1, 0.18, snow)) * mix(0.12, 0.45, snow), src.z * fr);
  float streak = textureLod(uNoise, sq, lodAt(t, fr)).b;
  streak = mix(smoothstep(0.35, 0.95, streak), smoothstep(0.2, 0.9, streak), snow);
  float d = w.b * curtain * (0.12 + 1.5 * streak * streak);
  // out of the cloud's base, and onto the ground
  d *= smoothstep(0.0, 0.45, fallH) ;
  d *= smoothstep(0.0, 0.12, p.y - ground(p));
  return d;
}

/** Light from the lightning inside the clouds reaching p: a glow about each discharge, gone a cloud's width away. */
float boltGlow(vec3 p) {
  float g = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 d = p - uBolt[i].xyz;
    g += uBolt[i].w * exp(-dot(d, d) / 0.9);
  }
  return g;
}

float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorld - ro);
  vec3 inv = 1.0 / rd;
  vec3 ta = (uBoxMin - ro) * inv;
  vec3 tb = (uBoxMax - ro) * inv;
  vec3 tmn = min(ta, tb);
  vec3 tmx = max(ta, tb);
  float t0 = max(max(max(tmn.x, tmn.y), tmn.z), 0.0);
  float t1 = min(min(tmx.x, tmx.y), tmx.z);
  if (t1 <= t0) discard;

  float cosT = dot(rd, uSunDir);
  float phase = mix(hg(cosT, 0.6), hg(cosT, -0.25), 0.35);
  // the key light, a little less coloured in the clouds than on the land (they are lit by the whole sky too)
  vec3 sunC = mix(vec3(dot(uSunCol, vec3(0.3, 0.55, 0.15))), uSunCol, 0.55);
  float stepL = clamp((t1 - t0) / 56.0, 0.03, 0.14);
  // interleaved gradient noise (Jimenez 2014): the start of each ray is jittered, so banding becomes grain
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + stepL * jit;
  float T = 1.0;
  vec3 L = vec3(0.0);
  for (int i = 0; i < 160; i++) {
    if (t > t1 || T < 0.02) break;
    vec3 p = ro + rd * t;
    // the ray has struck the ground
    if (p.y < CB && p.y < ground(p)) break;
    vec4 w = weather(p);
    float ds = stepL;
    float dc = 0.0;
    if (uCloudsOn > 0.5 && p.y >= CB) {
      dc = cloudDensity(p, w, lodAt(t, SHAPE_F) , true) * uFade;
      if (dc <= 0.0 && cover(w) < 0.02) ds = stepL * 2.5;
    }
    float snow;
    vec4 wp;
    float dp = p.y < CB + 0.15 ? precipDensity(p, snow, t, wp) : 0.0;
    if (dc > 0.001) {
      float sigma = 16.0 * dc;
      // light march toward the sun (base shape only)
      float lt = 0.0;
      float ls = 0.07;
      vec3 lp = p;
      for (int j = 0; j < 4; j++) {
        lp += uSunDir * ls;
        lt += cloudDensity(lp, weather(lp), 1.5, false) * ls;
        ls *= 1.6;
      }
      float storm = w.g;
      float beer = max(exp(-14.0 * lt * (1.0 + 0.5 * storm)), 0.6 * exp(-3.5 * lt));
      float powder = 1.0 - exp(-2.0 * sigma * 0.25);
      float hgt = clamp((p.y - CB) / thickness(w), 0.0, 1.0);
      vec3 sun = sunC * beer * mix(1.0, powder, 0.6) * phase * 2.6;
      vec3 amb = uAmb * mix(0.08, 0.7, hgt) * (1.0 - 0.8 * storm);
      vec3 S = sun * mix(1.0, 0.7, storm) + amb * mix(vec3(1.0), vec3(0.55, 0.58, 0.66), storm);
      S += boltGlow(p) * vec3(0.78, 0.82, 1.0);
      float tr = exp(-sigma * ds);
      L += T * S * (1.0 - tr);
      T *= tr;
    }
    if (dp > 0.001) {
      float sigma = dp * mix(2.6, 3.2, snow);
      // grey rain lit mostly by the sky, bright forward of the sun; snow white
      vec3 S = uAmb * mix(0.22, 0.8, snow) + sunC * mix(0.025, 0.12, snow) * (0.4 + 0.8 * hg(cosT, 0.5));
      S *= mix(vec3(0.66, 0.7, 0.76), vec3(1.0), snow) * (1.0 - 0.5 * wp.g * (1.0 - snow));
      S += boltGlow(p) * vec3(0.78, 0.82, 1.0) * 0.35 * (1.0 - snow);
      float tr = exp(-sigma * ds);
      L += T * S * (1.0 - tr);
      T *= tr;
    }
    t += ds;
  }
  float a = 1.0 - T;
  if (a < 0.004) discard;
  gl_FragColor = vec4(L, a);   // premultiplied
}`

// ---------------------------------------------------------------- the layer

export class WeatherLayer {
  readonly group = new THREE.Group()
  private readonly weatherData = new Uint8Array(WMAP * WMAP * 4)
  private readonly weatherTex = new THREE.DataTexture(this.weatherData, WMAP, WMAP, THREE.RGBAFormat)
  private groundTex: THREE.DataTexture = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RedFormat, THREE.FloatType)
  private readonly mat: THREE.ShaderMaterial
  private readonly box: THREE.Mesh
  private storms = 0
  private nextFlash = 3
  /** Where the storm clouds are (world x, z): lightning starts inside one of them. */
  private stormAt: { x: number; z: number }[] = []
  /** The discharges under way: where, when each began, and its strokes (delay s, strength). */
  private bolts: { at: THREE.Vector3; t0: number; strokes: [number, number][] }[] = []
  private sig = ''
  private table: { x: number; z: number; a: number; b: number } | null = null
  private last: { cells: Map<string, HexWeather>; fronts: Front[]; stormy: Set<number> } | null = null

  constructor() {
    this.weatherTex.magFilter = this.weatherTex.minFilter = THREE.LinearFilter
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: null },
        uWeather: { value: this.weatherTex },
        uGround: { value: this.groundTex },
        uBoxMin: { value: new THREE.Vector3() },
        uBoxMax: { value: new THREE.Vector3() },
        uGroundBox: { value: new THREE.Vector4(0, 0, 1, 0) },
        uTime: { value: 0 },
        uFade: { value: 1 },
        uCloudsOn: { value: 1 },
        uBolt: { value: [new THREE.Vector4(), new THREE.Vector4()] },
        uPixel: { value: 0.001 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color(1, 1, 1) },
        uAmb: { value: new THREE.Color(0.3, 0.3, 0.3) },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })
    this.box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.mat)
    this.box.renderOrder = 4
    this.box.frustumCulled = false
    this.box.visible = false
    this.group.add(this.box)
  }

  /** The table's water edge (an ellipse): the weather stays over the table. */
  setTable(x: number, z: number, a: number, b: number): void {
    const t = this.table
    if (t && t.x === x && t.z === z && t.a === a && t.b === b) return
    this.table = { x, z, a, b }
    if (this.last) this.build()
  }

  /**
   * The tiles' height from straight above (renderer.bakeShore's height map, -1 where there is no tile),
   * so rain ends on the ground. `x0`, `z0`: the world corner of pixel (0, 0)'s edge, row 0 at z0 + size.
   */
  setGround(px: Float32Array, n: number, x0: number, z0: number, size: number): void {
    const out = new Float32Array(GMAP * GMAP)
    const k = n / GMAP
    for (let y = 0; y < GMAP; y++)
      for (let x = 0; x < GMAP; x++) {
        let m = 0
        for (let j = 0; j < k; j++)
          for (let i = 0; i < k; i++) {
            const v = px[((y * k + j) * n + x * k + i) * 4]
            if (v > m) m = v
          }
        out[y * GMAP + x] = m
      }
    this.groundTex.dispose()
    this.groundTex = new THREE.DataTexture(out, GMAP, GMAP, THREE.RedFormat, THREE.FloatType)
    this.groundTex.magFilter = this.groundTex.minFilter = THREE.LinearFilter
    this.groundTex.needsUpdate = true
    this.mat.uniforms.uGround.value = this.groundTex
    this.mat.uniforms.uGroundBox.value.set(x0, z0, size, 1)
  }

  /** Rebuild for a new turn's weather. `cells` keyed "q,r" with their weather. */
  update(cells: Map<string, HexWeather>, fronts: Front[], stormy: Set<number>, sig: string): void {
    if (sig === this.sig) return
    this.sig = sig
    this.last = { cells, fronts, stormy }
    this.build()
  }

  /** The weather map over the box: cloud cover and storm from the fronts, rain and snow from the hexes. */
  private build(): void {
    if (!this.last) return
    const { cells, fronts, stormy } = this.last
    this.storms = 0
    this.stormAt = []
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const [k, w] of cells) {
      const [q, r] = k.split(',').map(Number)
      const c = toWorld({ q, r })
      minX = Math.min(minX, c.x - 4)
      maxX = Math.max(maxX, c.x + 4)
      minZ = Math.min(minZ, c.z - 4)
      maxZ = Math.max(maxZ, c.z + 4)
      if (w.kind === 'storm') {
        this.storms++
        this.stormAt.push({ x: c.x, z: c.z })
      }
    }
    if (!isFinite(minX)) {
      this.box.visible = false
      this.shade()
      return
    }
    const tb = this.table
    if (tb) {
      minX = tb.x - tb.a
      maxX = tb.x + tb.a
      minZ = tb.z - tb.b
      maxZ = tb.z + tb.b
    }
    const u = this.mat.uniforms
    u.uBoxMin.value.set(minX, 0, minZ)
    u.uBoxMax.value.set(maxX, BOX_TOP, maxZ)
    this.box.position.set((minX + maxX) / 2, BOX_TOP / 2, (minZ + maxZ) / 2)
    this.box.scale.set(maxX - minX, BOX_TOP, maxZ - minZ)

    const prec = new Float32Array(WMAP * WMAP)
    const snow = new Float32Array(WMAP * WMAP)
    const d = this.weatherData
    for (let j = 0; j < WMAP; j++)
      for (let i = 0; i < WMAP; i++) {
        const x = minX + ((i + 0.5) / WMAP) * (maxX - minX)
        const z = minZ + ((j + 0.5) / WMAP) * (maxZ - minZ)
        let cov = 0
        let dark = 0
        fronts.forEach((f, n) => {
          const dx = x - f.x
          const dz = z - f.z
          const ca = Math.cos(f.angle)
          const sa = Math.sin(f.angle)
          const fu = (dx * ca + dz * sa) / f.rx
          const fv = (-dx * sa + dz * ca) / f.rz
          // the same cloud field as campaign/weather.ts gives each hex
          const c = Math.min(1, f.intensity * 1.4) * Math.max(0, 1 - (fu * fu + fv * fv) / 1.8)
          cov = Math.max(cov, c)
          dark = Math.max(dark, c * (stormy.has(n) ? 1 : Math.min(0.6, f.intensity * 0.6)))
        })
        // nothing past the table's edge
        let inside = 1
        if (tb) {
          const ex = (x - tb.x) / tb.a
          const ez = (z - tb.z) / tb.b
          inside = 1 - THREE.MathUtils.smoothstep(Math.sqrt(ex * ex + ez * ez), 0.82, 0.97)
        }
        const h = fromWorld(x, z)
        const w = cells.get(key(h.q, h.r))
        const o = j * WMAP + i
        if (w && w.kind !== 'clear') {
          prec[o] = (0.35 + 0.65 * w.intensity) * inside
          snow[o] = w.kind === 'snow' || w.kind === 'blizzard' ? 1 : 0
        }
        d[o * 4] = Math.round(Math.min(1, cov) * inside * 255)
        d[o * 4 + 1] = Math.round(Math.min(1, dark) * 255)
      }
    // soften the hex edges of the falls: two box blurs, about a third of a hex across
    const blur = (a: Float32Array, r: number) => {
      const tmp = new Float32Array(a.length)
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < WMAP; j++)
          for (let i = 0; i < WMAP; i++) {
            let s = 0
            let n = 0
            for (let k = -r; k <= r; k++) {
              const ii = pass ? i : i + k
              const jj = pass ? j + k : j
              if (ii < 0 || jj < 0 || ii >= WMAP || jj >= WMAP) continue
              s += a[jj * WMAP + ii]
              n++
            }
            tmp[j * WMAP + i] = s / n
          }
        a.set(tmp)
      }
    }
    const r = Math.max(1, Math.round((0.35 / (maxX - minX)) * WMAP))
    blur(prec, r)
    blur(prec, r)
    blur(snow, r)
    for (let o = 0; o < WMAP * WMAP; o++) {
      d[o * 4 + 2] = Math.round(Math.min(1, prec[o]) * 255)
      d[o * 4 + 3] = Math.round(Math.min(1, snow[o]) * 255)
    }
    this.weatherTex.needsUpdate = true
    if (!u.uNoise.value) u.uNoise.value = cloudNoise()
    this.box.visible = true
    // the land and the sea take their cloud shadows from the same map and noise (cloudShadow.ts)
    cloudShadow.uCsMap.value = this.weatherTex
    cloudShadow.uCsNoise.value = u.uNoise.value
    cloudShadow.uCsBox.value.set(minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ))
    this.shade()
  }

  /** Show or hide the cloud banks (the rail's switch). Rain and snow stay. */
  setCloudsVisible(on: boolean): void {
    this.mat.uniforms.uCloudsOn.value = on ? 1 : 0
    this.shade()
  }

  /** Clouds cast shadows while they are drawn. */
  private shade(): void {
    cloudShadow.uCsSun.value.w = this.box.visible && this.mat.uniforms.uCloudsOn.value > 0.5 && cloudShadow.uCsMap.value ? 1 : 0
  }

  /** The scene's key light (direction toward it, colour times intensity) and its sky fill. */
  setLight(sunDir: THREE.Vector3, sun: THREE.Color, fill: THREE.Color): void {
    const u = this.mat.uniforms
    u.uSunDir.value.copy(sunDir).normalize()
    const sd = u.uSunDir.value as THREE.Vector3
    cloudShadow.uCsSun.value.set(sd.x, sd.y, sd.z, cloudShadow.uCsSun.value.w)
    u.uSunCol.value.copy(sun)
    u.uAmb.value.copy(fill)
  }

  /** Per frame. Returns the lightning flash (0..1) for the scene lights. */
  tick(t: number, camera: THREE.PerspectiveCamera, viewportHeight: number, target: THREE.Vector3): number {
    const u = this.mat.uniforms
    u.uTime.value = t
    cloudShadow.uCsTime.value = t
    u.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, viewportHeight)
    // cloud banks read from afar; close in they would hide the board, so they thin out
    u.uFade.value = THREE.MathUtils.smoothstep(camera.position.distanceTo(target), 5, 14)
    // Lightning (LIGHTNING below): now and then one storm cloud lights from inside. Never the whole sky.
    const bolt = u.uBolt.value as THREE.Vector4[]
    if (this.stormAt.length && t > this.nextFlash) {
      const c = this.stormAt[Math.floor(Math.random() * this.stormAt.length)]
      const at = new THREE.Vector3(c.x + (Math.random() - 0.5) * 1.2, CLOUD_BASE + 0.25 + Math.random() * 0.5, c.z + (Math.random() - 0.5) * 1.2)
      // a first stroke and, two times in three, a weaker one after it
      const strokes: [number, number][] = [[0, 1]]
      if (Math.random() < 0.66) strokes.push([LIGHTNING.restrike[0] + Math.random() * (LIGHTNING.restrike[1] - LIGHTNING.restrike[0]), 0.35 + Math.random() * 0.3])
      this.bolts.push({ at, t0: t, strokes })
      if (this.bolts.length > 2) this.bolts.shift()
      // more storms, more often; never sooner than the least gap
      this.nextFlash = t + LIGHTNING.minGap + Math.random() * (LIGHTNING.spread / Math.min(4, this.stormAt.length))
    }
    let flash = 0
    for (let i = 0; i < 2; i++) {
      const b = this.bolts[i]
      let now = 0
      if (b)
        for (const [delay, strength] of b.strokes) {
          const dt = t - b.t0 - delay
          if (dt > 0) now += strength * Math.min(1, dt / LIGHTNING.rise) * Math.exp(-Math.max(0, dt - LIGHTNING.rise) / LIGHTNING.decay)
        }
      now = Math.min(1, now) * LIGHTNING.peak
      if (b) bolt[i].set(b.at.x, b.at.y, b.at.z, now)
      else bolt[i].set(0, 0, 0, 0)
      flash = Math.max(flash, now / LIGHTNING.peak)
    }
    this.bolts = this.bolts.filter((b) => t - b.t0 < 2)
    return flash
  }

  dispose(): void {
    this.box.geometry.dispose()
    this.mat.dispose()
    this.weatherTex.dispose()
    this.groundTex.dispose()
  }
}

