/**
 * Water surface over the tiles. Hexton tiles model river beds, marsh pools and sea as low ground
 * (beds at 0.37-0.45 mm, sea swell 0.5-0.9 mm, carved roads 0.64-1.11 mm above the cut plane), so one
 * translucent sheet per hex at the right level shows the water without flooding roads.
 */
import { cloudShadow, CLOUD_SHADOW_GLSL } from './cloudShadow'
import * as THREE from 'three'
import { political, stage, STAGE_GLSL } from './terrainMaterial'

/**
 * Campaign sea hexes on the ocean (island-chain maps, docs/rules/ISLAND-CHAIN-MAPS.md). A sea hex has no
 * tile mesh, so its holder, frontier and selection are drawn by the water itself. The method is the cell
 * data texture of Catlike Coding's Hex Map (part 20, "Cell Shader Data"): one texel per cell, written by
 * the CPU when the campaign changes and read by the shader, so the water mesh is built once and stays one
 * seamless sheet. Here the shader finds a fragment's cell from its world position (hexgrid.ts fromWorld,
 * cube rounding) instead of from vertex data, because the sheet's triangles do not follow the cells.
 *
 * Texel (q - qMin, r - rMin), RGBA float: rgb the holder's colour (linear), a = flags + 16 * (holder + 1).
 * Flags: 1 a campaign sea hex, 2 selected, 4 reachable or highlighted. Land hexes are written too (flag 0),
 * holder only, so a realm's frontier is not drawn between its own sea and its own land.
 */
export const CELL_SEA = 1
export const CELL_SELECTED = 2
export const CELL_REACH = 4

const CELLS = /* glsl */ `
uniform sampler2D uCells;
uniform vec4 uCellBox; // qMin, rMin, width, height
uniform float uCellsOn;
uniform float uPolitical;
vec2 hxAxial(vec2 p) {
  float q = p.x / 1.5;
  float r = -p.y / 1.7320508 - q * 0.5;
  vec3 c = vec3(q, r, -q - r);
  vec3 rc = floor(c + 0.5);
  vec3 d = abs(rc - c);
  if (d.x > d.y && d.x > d.z) rc.x = -rc.y - rc.z;
  else if (d.y > d.z) rc.y = -rc.x - rc.z;
  return rc.xy;
}
vec4 hxCell(vec2 a) {
  vec2 t = a - uCellBox.xy;
  if (t.x < 0.0 || t.y < 0.0 || t.x >= uCellBox.z || t.y >= uCellBox.w) return vec4(0.0);
  return texture2D(uCells, (t + 0.5) / uCellBox.zw);
}
float hxFlag(float a, float bit) { return mod(floor(mod(a, 16.0) / bit), 2.0); }
float hxHolder(float a) { return floor(a / 16.0); }
vec2 hxDir(int i) {
  if (i == 0) return vec2(1.0, 0.0);
  if (i == 1) return vec2(0.0, 1.0);
  if (i == 2) return vec2(-1.0, 1.0);
  if (i == 3) return vec2(-1.0, 0.0);
  if (i == 4) return vec2(0.0, -1.0);
  return vec2(1.0, -1.0);
}
`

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
// The shore: how far each point of the sea is from dry land, in tile radii, baked once from the tiles
// themselves seen from above (renderer.ts, bakeShore; the method is the depth cache of the Crest ocean
// system and the per-island distance field of Atlas). Far out, and before the bake, it reads 4.
uniform sampler2D uShore;
uniform vec4 uShoreBox;
uniform float uShoreOn;
// the map's centre and half-size: the illusion is brightest over the land and falls away to its edge
uniform vec2 uCentre;
uniform vec2 uHalf;${STAGE_GLSL}
float hxShore(vec2 p) {
  vec2 uv = vec2((p.x - uShoreBox.x) * uShoreBox.z, (uShoreBox.y - p.y) * uShoreBox.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 4.0;
  return mix(4.0, max(texture2D(uShore, uv).r, 0.0), uShoreOn);
}
// the swell feels the bottom and dies as it comes in (GPU Gems ch. 1: amplitude by depth)
float hxOpen(float shore) { return smoothstep(0.03, 1.5, shore); }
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
  const uniforms = {
    uTime: { value: 0 },
    uShore: { value: null as THREE.Texture | null },
    uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uShoreOn: { value: 0 },
    uCentre: { value: new THREE.Vector2(0, 0) },
    uHalf: { value: new THREE.Vector2(20, 14) },
    uCells: { value: null as THREE.Texture | null },
    uCellBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uCellsOn: { value: 0 },
  }
  mat.userData.uniforms = uniforms
  mat.customProgramCacheKey = () => 'hexton-water-v17'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cloudShadow, { uFocus: stage.focus, uFocusTint: stage.tint, uSweep: stage.sweep, uPolitical: political })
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
  hxSwell(position.xz, 3, aSea.x * hxOpen(hxShore(position.xz)), hxD, hxN);
  transformed += hxD;
}`,
      )
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\nvarying vec3 vRest;\nvarying vec2 vSea;\nvec3 hxSurf;\nfloat hxFoam;\nfloat hxDim;\n${CLOUD_SHADOW_GLSL}\n${WAVES}\n${NOISE}\n${CELLS}`)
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
  float shore = hxShore(vRest.xz);
  float open = vSea.x * hxOpen(shore);
  // crests bend: the short waves are read a little off their place, by a slow drift of the water
  vec2 hxBend = (vec2(w_fbm(vRest.xz * 0.9 + 3.7), w_fbm(vRest.xz * 0.9 - 11.3)) - 0.5) * 0.55;
  hxSwell(vRest.xz, 3, open, hxD, hxSurf);
  {
    vec3 fineD = vec3(0.0);
    vec3 fineN = vec3(0.0, 1.0, 0.0);
    hxSwell(vRest.xz + hxBend, 9, open, fineD, fineN);
    vec3 longD = vec3(0.0);
    vec3 longN = vec3(0.0, 1.0, 0.0);
    hxSwell(vRest.xz + hxBend, 3, open, longD, longN);
    hxD += fineD - longD;
    hxSurf += fineN - longN;
  }
  diffuseColor.rgb *= 0.85 + 0.3 * w_fbm(vWP.xz * 3.0);
  diffuseColor.rgb *= 1.0 - hxCloudShade(vWP);
  // shoal water over the shelf round the land is greener and paler than the deep
  float shoal = vSea.x * (1.0 - smoothstep(0.15, 2.4, shore));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.260, 0.300), shoal * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.130, 0.360, 0.360), vSea.x * (1.0 - smoothstep(0.0, 0.35, shore)) * 0.5);
  // light through the tops of the waves
  diffuseColor.rgb += vec3(0.010, 0.060, 0.060) * smoothstep(0.0, 0.03, hxD.y) * open;
  // whitecaps: where the crests are pinched hardest, broken up by noise and drifting with the swell
  float pinch = 1.0 - hxSurf.y;
  float chop = w_fbm(vRest.xz * 11.0 + vec2(uTime * 0.12, -uTime * 0.07));
  hxFoam = smoothstep(0.125, 0.150, pinch + (chop - 0.5) * 0.05) * open;
  // torn into streaks along the crest
  hxFoam *= smoothstep(0.35, 0.6, w_fbm(vRest.xz * 31.0 - vec2(uTime * 0.3, 0.0)));

  // Surf. Waves turn to face the shore as they slow in the shallows, so near land their phase is the
  // distance to shore: crests run along the coast and roll in. They rise, break into foam inside a
  // breaking range and are spent at the waterline (the shape of the shore wave in Unity's HDRP water).
  // Some are let pass and their length drifts along the coast, or they would come in like a drill.
  float surf = vSea.x * (1.0 - smoothstep(0.18, 0.75, shore)) * uShoreOn;
  if (surf > 0.001) {
    float drift = w_fbm(vRest.xz * 0.7 + 5.1);
    float ph = shore * (13.0 + drift * 5.0) + uTime * 1.15 + drift * 9.0;
    float roll = pow(0.5 + 0.5 * sin(ph), 3.0);
    float sets = smoothstep(0.42, 0.62, w_fbm(vRest.xz * 0.9 + vec2(uTime * 0.06, 7.0)));
    // the slope of the roller, toward the shore
    float e = 0.04;
    vec2 toSea = vec2(hxShore(vRest.xz + vec2(e, 0.0)) - hxShore(vRest.xz - vec2(e, 0.0)), hxShore(vRest.xz + vec2(0.0, e)) - hxShore(vRest.xz - vec2(0.0, e)));
    toSea = toSea / max(length(toSea), 1e-4);
    hxSurf.xz -= toSea * cos(ph) * 0.10 * surf * sets;
    diffuseColor.rgb += vec3(0.008, 0.028, 0.028) * roll * surf * sets;
    // breaking: the crest whitens as it comes into the last stretch, in torn lines
    float breaking = smoothstep(0.55, 0.9, roll) * (1.0 - smoothstep(0.10, 0.55, shore)) * sets;
    breaking *= smoothstep(0.30, 0.62, w_fbm(vRest.xz * 23.0 + vec2(0.0, uTime * 0.25)));
    // the wash at the waterline: comes up with each wave and drains back, lacy at its edge
    float reach = 0.045 + 0.05 * (0.5 + 0.5 * sin(ph + 1.2)) * (0.5 + 0.5 * sets);
    float wash = (1.0 - smoothstep(reach * 0.55, reach, shore)) * smoothstep(0.25, 0.55, w_fbm(vRest.xz * 37.0 - vec2(uTime * 0.2, 0.0)) + (1.0 - shore / reach) * 0.35);
    hxFoam = max(hxFoam, max(breaking, wash) * vSea.x);
  }
  // The illusion is a thing of light in a dark hall (CRITIQUE-2, problem 7): the land holds the light, and
  // the far sea goes down into mist and darkness toward the edge of the working.
  float hxEdge = smoothstep(0.36, 0.93, length((vRest.xz - uCentre) / (uHalf * 1.4142)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.020, 0.032), hxEdge * 0.9);
  hxFoam *= 1.0 - hxEdge * 0.8;
  hxDim = hxEdge;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.700, 0.770, 0.790), hxFoam * 0.7);
  // Campaign sea hexes (CELLS above): the same bands as a land tile's (terrainMaterial.ts), drawn on the
  // water at the cell's rest position, so they lie still while the swell moves under them.
  if (uCellsOn > 0.5) {
    vec2 cq = hxAxial(vRest.xz);
    vec4 me = hxCell(cq);
    if (hxFlag(me.a, 1.0) > 0.5) {
      vec2 centre = vec2(1.5 * cq.x, -1.7320508 * (cq.y + cq.x * 0.5));
      vec2 local = vRest.xz - centre;
      float holder = hxHolder(me.a);
      float edge = 0.0, outer = 0.0, wash = 0.0, hair = 0.0;
      for (int i = 0; i < 6; i++) {
        float ang = radians(30.0 + 60.0 * float(i));
        float d = dot(local, vec2(cos(ang), -sin(ang)));
        edge = max(edge, d);
        float on = holder > 0.5 && hxHolder(hxCell(cq + hxDir(i)).a) != holder ? 1.0 : 0.0;
        outer = max(outer, on * smoothstep(0.755, 0.785, d));
        wash = max(wash, on * smoothstep(0.42, 0.80, d));
        // the grid only where two sea hexes meet: drawn round the coast it rings every island in a hex
        // wall (Damon, 2026-12-20: "surrounded by hex shaped breakwaters")
        float sea = hxFlag(hxCell(cq + hxDir(i)).a, 1.0);
        hair = max(hair, (1.0 - on) * sea * smoothstep(0.842, 0.850, d));
      }
      float held = step(0.5, holder) * (1.0 - hxFoam);
      vec3 own = me.rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, own, held * (uPolitical * 0.10 + wash * wash * 0.26 + hair * 0.10));
      diffuseColor.rgb = mix(diffuseColor.rgb, own, held * outer * 0.94);
      diffuseColor.a = mix(diffuseColor.a, 1.0, held * outer);
      // every sea hex in play is outlined faintly, so the sea reads as a board of hexes (a hairline only)
      float grid = smoothstep(0.835, 0.850, edge) * (1.0 - step(0.5, holder));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.42, 0.46), grid * 0.35 * (1.0 - hxEdge));
      vec3 gold = vec3(1.0, 0.62, 0.12);
      float pulse = 0.65 + 0.35 * sin(uTime * 3.0);
      if (hxFlag(me.a, 4.0) > 0.5) {
        float ring = smoothstep(0.685, 0.70, edge) * (1.0 - smoothstep(0.715, 0.73, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, gold * 1.3, ring * 0.85 * pulse);
        diffuseColor.a = mix(diffuseColor.a, 1.0, ring);
      }
      if (hxFlag(me.a, 2.0) > 0.5) {
        float band = smoothstep(0.775, 0.80, edge) * (1.0 - smoothstep(0.85, 0.862, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.85) * 1.5, band);
        diffuseColor.a = mix(diffuseColor.a, 1.0, band);
      }
    }
  }
  diffuseColor.rgb = hxStage(diffuseColor.rgb, vRest.xz);
  diffuseColor.a = mix(diffuseColor.a, 1.0, hxFoam);
  // the sea thins to nothing where it meets the land, so it lies on the beach and is not cut off by it
  diffuseColor.a *= mix(1.0, smoothstep(0.01, 0.10, shore), vSea.x * uShoreOn * (1.0 - hxFoam));
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
// painted-model water: keep the sky reflection a sheen, not a mirror at low angles
reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.06));
// and the lamp a soft glint, not a white sheet across the far sea
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.10)) * (1.0 - hxDim * 0.9);
reflectedLight.indirectSpecular *= 1.0 - hxDim * 0.9;`,
      )
  }
  return mat
}

/**
 * A flat hexagon for each (x, z, y) centre, merged into one geometry. With `detail` above 1 each hexagon
 * is cut into that many rows of small triangles, fine enough for the swell to move it. `seaAt` gives each
 * vertex whether it is sea (1) or still inland water (0); how close the shore is comes from the baked
 * shore field, not from the mesh.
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

