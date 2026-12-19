/**
 * Water surface over the tiles. Hexton tiles model river beds, marsh pools and sea as low ground
 * (beds at 0.37-0.45 mm, sea swell 0.5-0.9 mm, carved roads 0.64-1.11 mm above the cut plane), so one
 * translucent sheet per hex at the right level shows the water without flooding roads.
 */
import * as THREE from 'three'

const NOISE = /* glsl */ `
float w_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float w_noise(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(w_hash(i), w_hash(i + vec2(1, 0)), f.x), mix(w_hash(i + vec2(0, 1)), w_hash(i + vec2(1, 1)), f.x), f.y);
}
float w_fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * w_noise(p); p *= 2.1; a *= 0.5; } return s; }
`

/**
 * The swell: a sum of Gerstner waves (Fournier and Reeves 1986; GPU Gems ch. 1, "Effective Water
 * Simulation from Physical Models"). Each wave moves the surface round a circle, so crests are pinched
 * and troughs are broad; its speed follows the deep-water rule, longer waves running faster. The same sum
 * gives the surface normal exactly, so light and foam follow the real shape of the water.
 * Lengths are in tile radii (a tile is one hex of the board); the table is a diorama, so the swell is low.
 */
const WAVES = /* glsl */ `
uniform float uTime;
const int HX_WAVES = 9;
// direction x, direction z, wavelength, steepness (wave number times amplitude). The wind blows one way
// and the waves spread to either side of it; no two lengths are a simple ratio of each other, or the
// crests would cross in a regular lattice.
vec4 hxWave(int i) {
  if (i == 0) return vec4(0.94, 0.34, 2.63, 0.070);
  if (i == 1) return vec4(0.72, 0.69, 1.71, 0.062);
  if (i == 2) return vec4(1.00, -0.08, 1.13, 0.056);
  if (i == 3) return vec4(0.53, 0.85, 0.79, 0.046);
  if (i == 4) return vec4(0.91, -0.41, 0.57, 0.040);
  if (i == 5) return vec4(0.80, 0.60, 0.43, 0.034);
  if (i == 6) return vec4(0.99, 0.16, 0.31, 0.030);
  if (i == 7) return vec4(0.38, 0.92, 0.23, 0.024);
  return vec4(0.86, -0.51, 0.17, 0.020);
}
// adds the first count waves at p: d the displacement of the surface, n its normal (start it at 0,1,0)
void hxSwell(vec2 p, int count, float open, inout vec3 d, inout vec3 n) {
  for (int i = 0; i < HX_WAVES; i++) {
    if (i >= count) break;
    vec4 w = hxWave(i);
    vec2 dir = normalize(w.xy);
    float k = 6.2831853 / w.z;
    float a = w.w / k * open;
    float ph = k * dot(dir, p) - sqrt(0.55 * k) * uTime;
    float c = cos(ph);
    float sn = sin(ph);
    d.xz += dir * (0.6 * a * c);
    d.y += a * sn;
    n.xz -= dir * (k * a * c);
    n.y -= 0.6 * k * a * sn;
  }
}
`

export function createWaterMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    // deep sea blue of its own: the room it stands in is dark, so it cannot borrow a sky's colour
    color: new THREE.Color(0.035, 0.15, 0.24),
    roughness: 0.5,
    metalness: 0.0,
    transparent: true,
    opacity: 0.93,
    envMapIntensity: 0.22,
  })
  const uniforms = { uTime: { value: 0 } }
  mat.userData.uniforms = uniforms
  mat.customProgramCacheKey = () => 'hexton-water-v7'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aSea;\nvarying vec2 vSea;\nvarying vec3 vWP;\nvarying vec3 vRest;\n${WAVES}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
// the sheet lies still in the world, so its own coordinates are the world's
vRest = position;
vSea = aSea;
{
  // the three long waves move the surface; the short ones are too fine for the mesh and are lit only
  vec3 hxD = vec3(0.0);
  vec3 hxN = vec3(0.0, 1.0, 0.0);
  hxSwell(position.xz, 3, aSea.x, hxD, hxN);
  transformed += hxD;
}`,
      )
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\nvarying vec3 vRest;\nvarying vec2 vSea;\nvec3 hxSurf;\nfloat hxFoam;\n${WAVES}\n${NOISE}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 p = vWP.xz * 14.0;
  float e = 0.05;
  float t = uTime * 0.35;
  float h0 = w_fbm(p + vec2(t, t * 0.6));
  float hx = w_fbm(p + vec2(e, 0.0) + vec2(t, t * 0.6));
  float hz = w_fbm(p + vec2(0.0, e) + vec2(t, t * 0.6));
  // ripples fade out with distance so far water does not shimmer
  float near = 1.0 - smoothstep(4.0, 18.0, length(vWP - cameraPosition));
  // the swell's own normal, with the fine ripples laid over it
  vec3 bump = normalize(hxSurf + vec3((h0 - hx) * 0.7 * near, 0.0, (h0 - hz) * 0.7 * near));
  normal = normalize((viewMatrix * vec4(bump, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 hxD = vec3(0.0);
  hxSurf = vec3(0.0, 1.0, 0.0);
  // crests bend: the short waves are read a little off their place, by a slow drift of the water
  vec2 hxBend = (vec2(w_fbm(vRest.xz * 0.9 + 3.7), w_fbm(vRest.xz * 0.9 - 11.3)) - 0.5) * 0.55;
  hxSwell(vRest.xz, 3, vSea.x, hxD, hxSurf);
  {
    vec3 fineD = vec3(0.0);
    vec3 fineN = vec3(0.0, 1.0, 0.0);
    hxSwell(vRest.xz + hxBend, 9, vSea.x, fineD, fineN);
    vec3 longD = vec3(0.0);
    vec3 longN = vec3(0.0, 1.0, 0.0);
    hxSwell(vRest.xz + hxBend, 3, vSea.x, longD, longN);
    hxD += fineD - longD;
    hxSurf += fineN - longN;
  }
  diffuseColor.rgb *= 0.85 + 0.3 * w_fbm(vWP.xz * 3.0);
  // shoal water over the shelf round the land is greener and paler than the deep
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.260, 0.300), vSea.y * 0.55);
  // light through the tops of the waves
  diffuseColor.rgb += vec3(0.010, 0.060, 0.060) * smoothstep(0.0, 0.03, hxD.y) * vSea.x;
  // whitecaps: where the crests are pinched hardest, broken up by noise and drifting with the swell
  float pinch = 1.0 - hxSurf.y;
  float chop = w_fbm(vRest.xz * 11.0 + vec2(uTime * 0.12, -uTime * 0.07));
  hxFoam = smoothstep(0.125, 0.150, pinch + (chop - 0.5) * 0.05) * vSea.x;
  // torn into streaks along the crest
  hxFoam *= smoothstep(0.35, 0.6, w_fbm(vRest.xz * 31.0 - vec2(uTime * 0.3, 0.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.700, 0.770, 0.790), hxFoam * 0.7);
  diffuseColor.a = mix(diffuseColor.a, 1.0, hxFoam);
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
// painted-model water: keep the sky reflection a sheen, not a mirror at low angles
reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.06));
// and the lamp a soft glint, not a white sheet across the far sea
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.10));`,
      )
  }
  return mat
}

/**
 * A flat hexagon for each (x, z, y) centre, merged into one geometry. With `detail` above 1 each hexagon
 * is cut into that many rows of small triangles, fine enough for the swell to move it. `seaAt` gives each
 * vertex its swell (0 still water, 1 open sea) and how shoal the water is there (0 deep, 1 by the land).
 */
export function hexSheet(
  cells: Array<{ x: number; z: number; y: number }>,
  radius = 1,
  detail = 1,
  seaAt?: (x: number, z: number) => [number, number],
): THREE.BufferGeometry {
  const pos: number[] = []
  const sea: number[] = []
  const put = (x: number, y: number, z: number) => {
    pos.push(x, y, z)
    const s = seaAt ? seaAt(x, z) : [0, 0]
    sea.push(s[0], s[1])
  }
  for (const c of cells)
    for (let i = 0; i < 6; i++) {
      const a0 = (Math.PI / 3) * i
      const a1 = (Math.PI / 3) * (i + 1)
      const ax = radius * Math.cos(a0), az = -radius * Math.sin(a0)
      const bx = radius * Math.cos(a1), bz = -radius * Math.sin(a1)
      // the triangle centre, corner i, corner i + 1, in rows
      const at = (u: number, v: number) => [c.x + (ax * u + bx * v) / detail, c.z + (az * u + bz * v) / detail]
      for (let u = 0; u < detail; u++)
        for (let v = 0; u + v < detail; v++) {
          const p0 = at(u, v), p1 = at(u + 1, v), p2 = at(u, v + 1)
          put(p0[0], c.y, p0[1]); put(p1[0], c.y, p1[1]); put(p2[0], c.y, p2[1])
          if (u + v < detail - 1) {
            const p3 = at(u + 1, v + 1)
            put(p1[0], c.y, p1[1]); put(p3[0], c.y, p3[1]); put(p2[0], c.y, p2[1])
          }
        }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aSea', new THREE.Float32BufferAttribute(sea, 2))
  g.computeVertexNormals()
  return g
}
