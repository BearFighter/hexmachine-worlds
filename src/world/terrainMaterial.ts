/**
 * Painted-terrain material for Hexton tiles.
 *
 * Starts from the Chronokings tile shader (game/world/tile_vertex_color.gdshader): colour from height and
 * slope, darkened by the pipeline's baked occlusion (vertex R: 1 open, 0 crevice) and lit/shadowed by its
 * baked convexity (vertex G, 0.5 neutral). On top: procedural noise so no two patches of ground match,
 * family palettes (grass, rock, snow, forest canopy, settlements' walls and roofs, cut tile sides), and a
 * per-hex border band for ownership, selection and reachable hexes.
 */
import * as THREE from 'three'

/** Tile coordinates are circumradius 1 = 32.5 mm on the printed tile. */
export const MM = 1 / 32.5

export const FAMILY = {
  land: 0,
  forest: 1,
  highland: 2,
  marsh: 3,
  coast: 4,
  settlement: 5,
  fortress: 6,
} as const

const NOISE = /* glsl */ `
float hx_hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float hx_noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hx_hash(i + vec3(0, 0, 0)), hx_hash(i + vec3(1, 0, 0)), f.x),
                 mix(hx_hash(i + vec3(0, 1, 0)), hx_hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hx_hash(i + vec3(0, 0, 1)), hx_hash(i + vec3(1, 0, 1)), f.x),
                 mix(hx_hash(i + vec3(0, 1, 1)), hx_hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float hx_fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * hx_noise(p); p *= 2.03; a *= 0.5; }
  return s;
}
`

export interface TerrainUniforms {
  uFamily: { value: number }
  uTime: { value: number }
  uWaterMm: { value: number }
}

export function createTerrainMaterial(family: number, waterMm: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 })
  const uniforms: TerrainUniforms = {
    uFamily: { value: family },
    uTime: { value: 0 },
    uWaterMm: { value: waterMm },
  }
  mat.userData.uniforms = uniforms
  mat.customProgramCacheKey = () => 'hexton-terrain-v2'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 color;
attribute vec3 aOwner;
attribute vec4 aState;
attribute float aProt;
varying float vProt;
varying vec3 vLocal;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vBake;
varying vec3 vOwner;
varying vec4 vState;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLocal = position;
vBake = color.rg;
vProt = aProt;
#ifdef USE_INSTANCING
vOwner = aOwner;
vState = aState;
#else
vOwner = vec3(0.0);
vState = vec4(0.0);
#endif`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 hxW = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
hxW = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
vWorldPos = hxW.xyz;
mat3 hxM = mat3(modelMatrix);
#ifdef USE_INSTANCING
hxM = hxM * mat3(instanceMatrix);
#endif
vWorldN = normalize(hxM * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform int uFamily;
uniform float uTime;
uniform float uWaterMm;
varying vec3 vLocal;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vBake;
varying vec3 vOwner;
varying vec4 vState;
varying float vProt;
${NOISE}
float hx_edgeDist(vec2 p) {
  // distance-to-centre measure of a flat-top hexagon (apothem 0.866 at the edges)
  vec2 a = abs(p);
  return max(a.y, dot(a, vec2(0.8660254, 0.5)));
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float hmm = vLocal.y * 32.5;                // height above the tile's ground plane, print mm
  vec3 n = normalize(vWorldN);
  float slope = 1.0 - clamp(n.y, 0.0, 1.0);  // 0 flat, 1 vertical
  float ao = vBake.r;
  float conv = (vBake.g - 0.5) * 2.0;
  vec3 wp = vWorldPos;
  float n1 = hx_fbm(wp * 9.0);
  float n2 = hx_fbm(wp * 31.0 + 7.3);
  float n3 = hx_noise(wp * 2.2 + 3.1);
  float edge = hx_edgeDist(vLocal.xz);

  // grass: two greens and a dry straw tint, broken up at three scales
  vec3 grassA = vec3(0.270, 0.320, 0.150);
  vec3 grassB = vec3(0.400, 0.420, 0.210);
  vec3 straw  = vec3(0.520, 0.470, 0.260);
  vec3 c = mix(grassA, grassB, smoothstep(0.3, 0.7, n1));
  c = mix(c, straw, smoothstep(0.55, 0.85, n3) * 0.55);
  c *= 0.88 + 0.24 * n2;

  // bare earth and rock on slopes
  vec3 dirt = vec3(0.400, 0.320, 0.220) * (0.85 + 0.3 * n2);
  vec3 rock = mix(vec3(0.390, 0.360, 0.320), vec3(0.580, 0.540, 0.480), smoothstep(0.3, 0.8, n1));
  rock *= 0.85 + 0.3 * n2;
  c = mix(c, dirt, smoothstep(0.30, 0.50, slope) * 0.8);
  c = mix(c, rock, smoothstep(0.48, 0.70, slope));

  // what stands up from the ground (trees, boulders, houses): see protrusion() in renderer.ts
  float lump = smoothstep(0.35, 1.1, vProt);

  // forest canopy on terrain tiles
  float canopy = (uFamily == 5 || uFamily == 6) ? 0.0 : lump;
  vec3 leaf = mix(vec3(0.120, 0.200, 0.085), vec3(0.230, 0.320, 0.115), smoothstep(0.25, 0.75, n2));
  leaf = mix(leaf, vec3(0.330, 0.300, 0.110), smoothstep(0.75, 0.95, n3) * 0.35);
  leaf *= 0.8 + 0.35 * smoothstep(0.0, 0.6, conv);   // sunlit crowns, darker undersides

  // highland: grey rock with height, snow on the flatter high faces, trees thin out up high
  if (uFamily == 2) {
    float hi = smoothstep(6.0, 14.0, hmm);
    c = mix(c, rock * 1.05, max(hi * 0.9, smoothstep(0.28, 0.5, slope) * smoothstep(3.0, 8.0, hmm)));
    canopy *= 1.0 - smoothstep(14.0, 20.0, hmm);
    float snow = smoothstep(20.0 + 3.0 * n1, 24.0 + 3.0 * n1, hmm) * (1.0 - smoothstep(0.45, 0.75, slope));
    c = mix(c, vec3(0.86, 0.88, 0.91), snow);
  }
  // a lone boulder rather than a tree where the lump is bare rock on a steep face
  c = mix(c, leaf, canopy);

  // marsh: olive reeds and peat
  if (uFamily == 3) {
    vec3 reed = mix(vec3(0.300, 0.320, 0.150), vec3(0.430, 0.400, 0.200), n2);
    c = mix(reed, c, canopy);
  }

  // shores: wet sand just above the waterline on coasts, mud on rivers
  float shore = (1.0 - smoothstep(uWaterMm, uWaterMm + 0.6 + 0.4 * n2, hmm)) * (1.0 - lump);
  vec3 sand = (uFamily == 4) ? vec3(0.680, 0.610, 0.440) : vec3(0.330, 0.290, 0.200);
  c = mix(c, sand * (0.9 + 0.2 * n2), shore);
  // beds below the water: dark, the water surface does the colouring
  c = mix(c, vec3(0.160, 0.170, 0.130), 1.0 - smoothstep(uWaterMm - 0.4, uWaterMm, hmm));

  // settlements: walls, roofs per building, cobbled streets
  if (uFamily == 5 || uFamily == 6) {
    float above = max(lump, smoothstep(3.5, 4.5, hmm));
    float cell = hx_noise(floor(wp * 22.0) + 0.5);
    vec3 roofTerracotta = vec3(0.520, 0.250, 0.160);
    vec3 roofSlate = vec3(0.250, 0.280, 0.320);
    vec3 roofThatch = vec3(0.520, 0.430, 0.250);
    vec3 roof = cell < 0.45 ? roofSlate : (cell < 0.8 ? roofTerracotta : roofThatch);
    roof *= 0.85 + 0.3 * n2;
    vec3 wall = mix(vec3(0.700, 0.650, 0.540), vec3(0.520, 0.480, 0.420), n1) * (0.9 + 0.2 * n2);
    vec3 stone = mix(vec3(0.450, 0.440, 0.420), vec3(0.620, 0.600, 0.560), n1) * (0.85 + 0.3 * n2);
    vec3 street = vec3(0.420, 0.390, 0.340) * (0.85 + 0.3 * n2);
    vec3 b = slope > 0.72 ? wall : roof;
    if (uFamily == 6) b = stone;
    float isBuilding = above;
    c = mix(c, b, isBuilding);
    float streetMask = (1.0 - above) * smoothstep(0.85, 0.55, slope) * smoothstep(1.4, 1.0, hmm + 0.4) ;
    c = mix(c, street, streetMask * 0.7);
  }

  // the cut sides of the tile slab: earth, like the edge of a diorama base
  float side = smoothstep(0.80, 0.86, edge) * (1.0 - smoothstep(0.25, 0.45, abs(n.y)));
  c = mix(c, vec3(0.200, 0.160, 0.120) * (0.8 + 0.3 * n2), side);

  // baked occlusion and convexity: dark crevices, drybrushed highlights
  c *= mix(0.42, 1.0, ao);
  c += vec3(0.10, 0.09, 0.07) * max(conv, 0.0) * (1.0 - side);
  c *= 1.0 - 0.25 * max(-conv, 0.0);

  // palette above is authored in sRGB; lighting works in linear
  c = pow(clamp(c, 0.0, 1.0), vec3(2.2));

  // ownership and selection bands along the hex border (top surfaces only)
  float top = smoothstep(0.2, 0.5, n.y);
  float band = smoothstep(0.775, 0.80, edge) * (1.0 - smoothstep(0.85, 0.862, edge)) * top;
  float inner = smoothstep(0.62, 0.80, edge) * (1.0 - smoothstep(0.85, 0.862, edge)) * top;
  if (vState.x > 0.0) {
    c = mix(c, vOwner, band * 0.85 * vState.x);
    c = mix(c, vOwner, inner * 0.18 * vState.x);
  }
  float pulse = 0.65 + 0.35 * sin(uTime * 3.0);
  if (vState.z > 0.0) c = mix(c, vec3(0.89, 0.57, 0.07), band * 0.75 * pulse);   // reachable / capital tile
  if (vState.y > 0.0) c = mix(c, vec3(1.0, 0.93, 0.75), band);                   // selected
  diffuseColor.rgb = c;
}`,
      )
  }
  return mat
}
