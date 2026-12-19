/**
 * Water surface over the tiles. Hexton tiles model river beds, marsh pools and sea as low ground
 * (beds at 0.37-0.45 mm, sea swell 0.5-0.9 mm, carved roads 0.64-1.11 mm above the cut plane), so one
 * translucent sheet per hex at the right level shows the water without flooding roads.
 */
import * as THREE from 'three'
import { SQRT3 } from './hexgrid'

const NOISE = /* glsl */ `
float w_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float w_noise(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(w_hash(i), w_hash(i + vec2(1, 0)), f.x), mix(w_hash(i + vec2(0, 1)), w_hash(i + vec2(1, 1)), f.x), f.y);
}
float w_fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * w_noise(p); p *= 2.1; a *= 0.5; } return s; }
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
  mat.customProgramCacheKey = () => 'hexton-water-v4'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec3 vWP;\n${NOISE}`)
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
  vec3 bump = normalize(vec3((h0 - hx) * 0.7 * near, 1.0, (h0 - hz) * 0.7 * near));
  normal = normalize((viewMatrix * vec4(bump, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb *= 0.85 + 0.3 * w_fbm(vWP.xz * 3.0);`,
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

/** A flat hexagon for each (x, z, y) centre, merged into one geometry. */
export function hexSheet(cells: Array<{ x: number; z: number; y: number }>, radius = 1): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  cells.forEach((c, k) => {
    const base = k * 7
    pos.push(c.x, c.y, c.z)
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i
      pos.push(c.x + radius * Math.cos(a), c.y, c.z - radius * Math.sin(a))
    }
    for (let i = 0; i < 6; i++) idx.push(base, base + 1 + i, base + 1 + ((i + 1) % 6))
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  void SQRT3
  return g
}
