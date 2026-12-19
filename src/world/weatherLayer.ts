/**
 * The weather over the map (campaign/weather.ts decides where): rain and snow falling on the hexes
 * under a front, the fronts themselves as cloud banks seen from afar, and lightning in thunderstorms.
 */
import * as THREE from 'three'
import type { Front, HexWeather } from '../campaign/weather'
import { toWorld } from './hexgrid'

/** Fall height above the table, tile units (tile circumradius 1; mountains stand about 0.6). */
const FALL_H = 1.5
const CLOUD_Y = 1.55
const MAX_FRONTS = 24

const precipVertex = /* glsl */ `
uniform float uTime;
uniform float uScale;
attribute vec3 aBase;
attribute vec2 aInfo;     // x: 0 rain, 1 snow; y: random 0..1
varying float vKind;
varying float vAlpha;
void main() {
  float snow = aInfo.x;
  float speed = mix(1.5, 0.11, snow) * (0.8 + 0.4 * aInfo.y);
  float y = ${FALL_H.toFixed(2)} - mod(aBase.y * ${FALL_H.toFixed(2)} + uTime * speed, ${FALL_H.toFixed(2)});
  vec3 p = vec3(aBase.x, y, aBase.z);
  // westerly wind: rain slants, snow drifts and wobbles
  p.x += mix((${FALL_H.toFixed(2)} - y) * 0.12, sin(uTime * 1.1 + aInfo.y * 40.0) * 0.035 + (${FALL_H.toFixed(2)} - y) * 0.08, snow);
  p.z += snow * cos(uTime * 0.9 + aInfo.y * 23.0) * 0.03;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(mix(0.05, 0.011, snow) * uScale / -mv.z, mix(14.0, 5.0, snow));
  vKind = snow;
  vAlpha = smoothstep(0.0, 0.12, y) * smoothstep(${FALL_H.toFixed(2)}, ${(FALL_H - 0.25).toFixed(2)}, y);
}`

const precipFragment = /* glsl */ `
varying float vKind;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a;
  vec3 col;
  if (vKind > 0.5) {
    a = 1.0 - smoothstep(0.25, 0.5, length(c));
    col = vec3(0.62, 0.64, 0.68);
  } else {
    a = (1.0 - smoothstep(0.03, 0.07, abs(c.x + c.y * 0.12))) * (1.0 - smoothstep(0.3, 0.5, abs(c.y)));
    col = vec3(0.30, 0.33, 0.36);
    a *= 0.5;
  }
  a *= vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
}`

const cloudVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const cloudFragment = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform float uFlash;
uniform int uCount;
uniform vec4 uShape[${MAX_FRONTS}];   // x, z, rx, rz
uniform vec4 uKind[${MAX_FRONTS}];    // angle, intensity, darkness, -
varying vec3 vWorld;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n3(p); p *= 2.07; a *= 0.5; } return s; }
void main() {
  float dens = 0.0;
  float dark = 0.0;
  for (int i = 0; i < ${MAX_FRONTS}; i++) {
    if (i >= uCount) break;
    vec4 s = uShape[i];
    vec4 k = uKind[i];
    vec2 d = vWorld.xz - s.xy;
    float ca = cos(k.x), sa = sin(k.x);
    float u = (d.x * ca + d.y * sa) / s.z;
    float v = (-d.x * sa + d.y * ca) / s.w;
    float f = k.y * max(0.0, 1.0 - (u * u + v * v) / 1.8);
    dens = max(dens, f);
    dark = max(dark, f * k.z);
  }
  vec2 drift = vec2(uTime * 0.035, uTime * 0.008);
  float n = fbm(vec3((vWorld.xz - drift) * 0.55, uTime * 0.02));
  float body = dens * 0.8 + n * 0.75 - 0.25;
  float a = smoothstep(0.35, 0.75, body) * 0.66 * uFade;
  if (a < 0.01) discard;
  // the storm's darkness follows the cloud's own shape (its thick heart), never the front's bare ellipse
  float heavy = min(0.6, dark * 1.3) * smoothstep(0.45, 0.95, body);
  // linear light (the picture is tone-mapped afterwards): lamp-warm tops, slate-dark bellies
  vec3 col = mix(vec3(0.50, 0.47, 0.42), vec3(0.075, 0.082, 0.098), heavy);
  col *= 0.62 + 0.55 * smoothstep(0.45, 0.9, body) + 0.2 * n;
  col += uFlash * vec3(0.7, 0.72, 0.8) * dark;
  gl_FragColor = vec4(col, a);
}`

export class WeatherLayer {
  readonly group = new THREE.Group()
  private precip: THREE.Points | null = null
  private readonly precipMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 800 } },
    vertexShader: precipVertex,
    fragmentShader: precipFragment,
    transparent: true,
    depthWrite: false,
  })
  private readonly cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 1 },
      uFlash: { value: 0 },
      uCount: { value: 0 },
      uShape: { value: Array.from({ length: MAX_FRONTS }, () => new THREE.Vector4()) },
      uKind: { value: Array.from({ length: MAX_FRONTS }, () => new THREE.Vector4()) },
    },
    vertexShader: cloudVertex,
    fragmentShader: cloudFragment,
    transparent: true,
    depthWrite: false,
  })
  private clouds: THREE.Mesh | null = null
  private storms = 0
  private nextFlash = 3
  private flashUntil = 0
  private sig = ''

  /** Rebuild for a new turn's weather. `cells` keyed "q,r" with their weather. */
  update(cells: Map<string, HexWeather>, fronts: Front[], stormy: Set<number>, sig: string): void {
    if (sig === this.sig) return
    this.sig = sig
    if (this.precip) {
      this.group.remove(this.precip)
      this.precip.geometry.dispose()
      this.precip = null
    }
    const base: number[] = []
    const info: number[] = []
    let seed = 1
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    this.storms = 0
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const [k, w] of cells) {
      const [q, r] = k.split(',').map(Number)
      const c = toWorld({ q, r })
      minX = Math.min(minX, c.x)
      maxX = Math.max(maxX, c.x)
      minZ = Math.min(minZ, c.z)
      maxZ = Math.max(maxZ, c.z)
      if (w.kind === 'clear') continue
      if (w.kind === 'storm') this.storms++
      const snow = w.kind === 'snow' || w.kind === 'blizzard' ? 1 : 0
      const n = Math.round((snow ? 700 : 520) * (0.35 + w.intensity))
      for (let i = 0; i < n; i++) {
        // uniform in the hexagon (circumradius 1, flat top): rejection sampling
        let x = 0
        let z = 0
        do {
          x = rnd() * 2 - 1
          z = (rnd() * 2 - 1) * 0.866
        } while (Math.abs(z) * 0.5 + Math.abs(x) * 0.866 > 0.866 || Math.abs(z) > 0.866)
        base.push(c.x + x, rnd(), c.z + z)
        info.push(snow, rnd())
      }
    }
    if (base.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3))
      g.setAttribute('aBase', new THREE.Float32BufferAttribute(base, 3))
      g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2))
      this.precip = new THREE.Points(g, this.precipMat)
      this.precip.frustumCulled = false
      this.precip.renderOrder = 3
      this.group.add(this.precip)
    }

    const u = this.cloudMat.uniforms
    const list = fronts.slice(0, MAX_FRONTS)
    u.uCount.value = list.length
    list.forEach((f, i) => {
      u.uShape.value[i].set(f.x, f.z, f.rx, f.rz)
      u.uKind.value[i].set(f.angle, Math.min(1, f.intensity * 1.4), stormy.has(i) ? 1 : Math.min(0.6, f.intensity * 0.6), 0)
    })
    if (!this.clouds && isFinite(minX)) {
      this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.cloudMat)
      this.clouds.renderOrder = 4
      this.clouds.visible = this.cloudsVisible
      this.group.add(this.clouds)
    }
    if (this.clouds && isFinite(minX)) {
      this.clouds.position.set((minX + maxX) / 2, CLOUD_Y, (minZ + maxZ) / 2)
      this.clouds.scale.set(maxX - minX + 8, 1, maxZ - minZ + 8)
    }
  }

  private cloudsVisible = true

  /** Show or hide the cloud banks (the rail's switch). Rain and snow stay. */
  setCloudsVisible(on: boolean): void {
    this.cloudsVisible = on
    if (this.clouds) this.clouds.visible = on
  }

  /** Per frame. Returns the lightning flash (0..1) for the scene lights. */
  tick(t: number, camera: THREE.PerspectiveCamera, viewportHeight: number, target: THREE.Vector3): number {
    this.precipMat.uniforms.uTime.value = t
    this.precipMat.uniforms.uScale.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    const u = this.cloudMat.uniforms
    u.uTime.value = t
    // cloud banks read from afar; close in they would hide the board, so they thin out
    u.uFade.value = THREE.MathUtils.smoothstep(camera.position.distanceTo(target), 5, 14)
    let flash = 0
    if (this.storms > 0) {
      if (t > this.nextFlash) {
        this.flashUntil = t + 0.09 + Math.random() * 0.12
        this.nextFlash = t + 2.5 + Math.random() * (9 / Math.min(4, this.storms))
      }
      if (t < this.flashUntil) flash = 0.6 + 0.4 * Math.random()
    }
    u.uFlash.value = flash
    return flash
  }

  dispose(): void {
    this.precip?.geometry.dispose()
    this.clouds?.geometry.dispose()
    this.precipMat.dispose()
    this.cloudMat.dispose()
  }
}
