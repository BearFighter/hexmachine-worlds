/**
 * Painted-terrain material for Hexton tiles.
 *
 * Starts from the Chronokings tile shader (game/world/tile_vertex_color.gdshader): colour from height and
 * slope, darkened by the pipeline's baked occlusion (vertex R: 1 open, 0 crevice) and lit/shadowed by its
 * baked convexity (vertex G, 0.5 neutral). On top: procedural noise so no two patches of ground match,
 * family palettes (grass, rock, snow, forest canopy, settlements' walls and roofs, cut tile sides), and a
 * per-hex border band for ownership, selection and reachable hexes.
 *
 * Biomes (looks only, no game effect): one climate field over the whole map. Temperature falls toward the
 * north edge and with height, moisture comes from broad noise; both are seeded per campaign. Ground, leaf,
 * snow, heather, flowers and shore colours all read that field, so regions shade into each other across
 * tiles: boreal north, temperate meadows and autumn woods in the middle, dry golden steppe in the warm south.
 */
import { cloudShadow, CLOUD_SHADOW_GLSL } from './cloudShadow'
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
  farm: 7,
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

/**
 * Shared by every terrain material: x, y = climate noise offset (per campaign seed); z, w = the map's
 * southern and northern edge as "northness" (-world z), so temperature can run across the whole map.
 */
export const climate = { value: new THREE.Vector4(0, 0, -10, 10) }

/**
 * The time of year (campaign/weather.ts): x = temperature shift of the season, y = spring, z = autumn,
 * w = winter weight (summer is what is left). Shared by every terrain material.
 */
export const season = { value: new THREE.Vector4(0, 1, 0, 0) }

/**
 * How far out the camera is, 0 (close: the painting shows) to 1 (the whole world: realms read as coloured
 * territories). Set by the renderer every frame; shared by every terrain material.
 */
export const political = { value: 0 }

/**
 * The scene answering the players (docs/CRITIQUE-2.md, problem 4), shared by the land and the sea:
 * focus = a place the light swells over while the rest dims (x, z, radius, strength 0..1), its tint, and
 * sweep = a band of light crossing the illusion when the month turns (world x of the band, strength).
 */
export const stage = {
  focus: { value: new THREE.Vector4(0, 0, 4, 0) },
  tint: { value: new THREE.Vector3(1, 0.8, 0.5) },
  sweep: { value: new THREE.Vector2(0, 0) },
}
/** GLSL: declare the stage uniforms, and light a colour by them at a world position. */
export const STAGE_GLSL = /* glsl */ `
uniform vec4 uFocus;
uniform vec3 uFocusTint;
uniform vec2 uSweep;
vec3 hxStage(vec3 c, vec2 at) {
  float inF = 1.0 - smoothstep(uFocus.z * 0.75, uFocus.z * 1.7, length(at - uFocus.xy));
  c *= mix(1.0, mix(0.58, 1.16, inF), uFocus.w);
  c += uFocusTint * inF * uFocus.w * 0.035;
  float sw = exp(-pow((at.x - uSweep.x) / 2.2, 2.0)) * uSweep.y;
  return c * (1.0 + sw * 0.9) + vec3(1.0, 0.82, 0.55) * sw * 0.06;
}
`

export interface TerrainUniforms {
  uFamily: { value: number }
  uTime: { value: number }
  uWaterMm: { value: number }
  /** The baked shore field (renderer.ts, bakeShore): distance from dry land, and where it lies in the world. */
  uShore: { value: THREE.Texture | null }
  uShoreBox: { value: THREE.Vector4 }
  uShoreOn: { value: number }
  /** the shared season uniform (above), reachable from each material */
  uSeason: typeof season
}

export function createTerrainMaterial(family: number, waterMm: number): THREE.MeshStandardMaterial {
  // DoubleSide: the resin Hexton files are hollowed shells of overlapping bodies, and over half of some
  // tiles' top faces are wound upside down (measured: AA03 57%, AO01 54%; the FDM core tiles 0%). With
  // front faces only, those faces vanish and the table shows through. three flips the lighting normal on
  // faces seen from behind; the paint below does the same.
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide })
  const uniforms: TerrainUniforms = {
    uFamily: { value: family },
    uTime: { value: 0 },
    uWaterMm: { value: waterMm },
    uShore: { value: null },
    uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uShoreOn: { value: 0 },
    uSeason: season,
  }
  mat.userData.uniforms = uniforms
  mat.customProgramCacheKey = () => 'hexton-terrain-v37'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cloudShadow, { uClimate: climate, uPolitical: political, uFocus: stage.focus, uFocusTint: stage.tint, uSweep: stage.sweep })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 color;
attribute vec3 aOwner;
attribute vec4 aState;
attribute vec3 aRoof;
attribute vec3 aWeather;
attribute float aEdges;
varying float vEdges;
attribute float aProt;
attribute vec2 aCanopy;
attribute vec4 aBuilt;
varying float vBuilt;
varying vec3 vWin;
varying float vProt;
varying vec2 vCanopy;
varying vec3 vLocal;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vBake;
varying vec3 vOwner;
varying vec4 vState;
varying vec3 vRoof;
varying vec3 vWeather;
varying vec3 vTile;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLocal = position;
vBake = color.rg;
vProt = aProt;
vCanopy = aCanopy;
// aBuilt: built-up mask, then the window face (windows.ts): flag, foot mm, height mm. One attribute, as
// WebGL allows 16 and the tiles use them all.
vBuilt = aBuilt.x;
vWin = aBuilt.yzw;
#ifdef USE_INSTANCING
vOwner = aOwner;
vState = aState;
vRoof = aRoof;
vWeather = aWeather;
vEdges = aEdges;
#else
vEdges = 0.0;
vOwner = vec3(0.0);
vState = vec4(0.0);
vRoof = vec3(0.0);
vWeather = vec3(0.0);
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
vTile = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#ifdef USE_INSTANCING
vTile = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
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
uniform sampler2D uShore;
uniform vec4 uShoreBox;
uniform float uShoreOn;
uniform vec4 uClimate;
uniform vec4 uSeason;
uniform float uPolitical;${STAGE_GLSL}
varying float vEdges;
varying vec3 vRoof;
varying vec3 vWeather;
varying vec3 vLocal;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vBake;
varying vec3 vOwner;
varying vec4 vState;
varying vec3 vTile;
varying float vProt;
varying vec2 vCanopy;
varying float vBuilt;
varying vec3 vWin;
${CLOUD_SHADOW_GLSL}
${NOISE}
float hx_edgeDist(vec2 p) {
  // distance-to-centre measure of a flat-top hexagon (apothem 0.866 at the edges)
  vec2 a = abs(p);
  return max(a.y, dot(a, vec2(0.8660254, 0.5)));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // seams: the ground is lit as level ground over the last of a tile, so two rims that tilt differently
  // do not meet in a line of light and shade
  float hxLevel = smoothstep(0.70, 0.86, hx_edgeDist(vLocal.xz)) * (1.0 - smoothstep(0.35, 1.1, vProt)) * smoothstep(-0.6, 0.3, vLocal.y * 32.5);
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), hxLevel * 0.8));
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float hmm = vLocal.y * 32.5;                // height above the tile's ground plane, print mm
  // Coast tiles model their own sea as low ground. The ocean is one sheet with a moving swell, so that
  // modelled sea is not drawn, and the deep shows below the water. Ground under water right by dry land
  // (the foot of a beach, the low seam between two tiles of land) stays, and the sea thins out over it.
  // how far this ground is from the sea proper: above zero under the sea, below zero on land
  float seaField = 0.0;
  if (uWaterMm > 0.9 && uShoreOn > 0.5) {
    vec2 suv = vec2((vWorldPos.x - uShoreBox.x) * uShoreBox.z, (uShoreBox.y - vWorldPos.z) * uShoreBox.w);
    seaField = texture2D(uShore, suv).r;
  }
  // the hard cut at the coast line: whatever the shore field calls sea is not drawn, however high it
  // stands (the modelled waves' crests rise above the water); before the field is known, all under water
  if (uWaterMm > 0.9) {
    if (uShoreOn > 0.5) {
      if (seaField > 0.0) discard;
    } else if (hmm < uWaterMm - 0.01) discard;
  }
  vec3 n = normalize(vWorldN) * (gl_FrontFacing ? 1.0 : -1.0);
  float slope = 1.0 - clamp(n.y, 0.0, 1.0);  // 0 flat, 1 vertical
  float ao = vBake.r;
  float conv = (vBake.g - 0.5) * 2.0 * (gl_FrontFacing ? 1.0 : -1.0);   // baked along the stored normal
  vec3 wp = vWorldPos;
  float n1 = hx_fbm(wp * 9.0);
  float n2 = hx_fbm(wp * 31.0 + 7.3);
  float n3 = hx_noise(wp * 2.2 + 3.1);
  float edge = hx_edgeDist(vLocal.xz);

  // ---- climate: temperature (0 frozen .. 1 hot) and moisture (0 dry .. 1 wet), smooth across tiles
  vec2 cp = wp.xz + uClimate.xy;
  float north = clamp((-wp.z - uClimate.z) / max(uClimate.w - uClimate.z, 1.0), 0.0, 1.0);
  float temp = 0.95 - 0.8 * north + (hx_fbm(vec3(cp * 0.11, 1.7)) - 0.5) * 0.7;
  temp -= max(hmm - 4.0, 0.0) * 0.018;                       // colder with height
  temp = clamp(temp, 0.0, 1.0);
  float moist = clamp(0.62 + (hx_fbm(vec3(cp * 0.14, 8.3)) - 0.47) * 2.0, 0.0, 1.0);
  float cold = 1.0 - smoothstep(0.22, 0.45, temp);
  float hot = smoothstep(0.62, 0.85, temp);
  float mild = clamp(1.0 - cold - hot, 0.0, 1.0);
  // the season: temp (above) is the place's climate, tempS the weather of this time of year
  float spring = uSeason.y, autumnS = uSeason.z, winter = uSeason.w;
  float summer = clamp(1.0 - spring - autumnS - winter, 0.0, 1.0);
  float tempS = clamp(temp + uSeason.x, 0.0, 1.0);
  float coldS = 1.0 - smoothstep(0.22, 0.45, tempS);

  // ---- ground cover per biome (sRGB)
  vec3 tundra  = vec3(0.560, 0.540, 0.440);   // cold dry: pale lichen
  vec3 boreal  = vec3(0.270, 0.330, 0.230);   // cold wet: blue-green moss
  vec3 meadow  = vec3(0.540, 0.510, 0.290);   // mild dry: hay
  vec3 lush    = vec3(0.390, 0.440, 0.200);   // mild wet: meadow
  vec3 steppe  = vec3(0.640, 0.530, 0.290);   // hot dry: straw and dust
  vec3 savanna = vec3(0.480, 0.470, 0.210);   // hot wet: olive grass
  vec3 g = cold * mix(tundra, boreal, moist) + mild * mix(meadow, lush, moist) + hot * mix(steppe, savanna, moist);
  vec3 c = g * (0.82 + 0.28 * n1);
  c = mix(c, c * vec3(1.08, 1.05, 0.85), smoothstep(0.5, 0.9, n3) * 0.6);   // sun-bleached patches
  c *= 0.9 + 0.2 * n2;
  // grass through the year: fresh in spring, sun-dried in summer, browning in autumn, dead in winter
  c = mix(c, c * vec3(0.96, 1.05, 0.9), spring * (1.0 - cold) * 0.5);
  c = mix(c, mix(meadow, steppe, hot) * (0.85 + 0.3 * n1), summer * (1.0 - moist * 0.6) * (1.0 - cold) * 0.35);
  c = mix(c, c * vec3(1.02, 0.9, 0.74), autumnS * 0.55);
  c = mix(c, vec3(0.470, 0.430, 0.350) * (0.85 + 0.3 * n1), winter * (1.0 - hot * 0.5) * 0.55);
  // the open ground of this place, the same on every tile: what tiles are blended to at their rims
  vec3 openGround = c;

  // earth, worn paths in hollows, rock on slopes
  vec3 dirt = mix(vec3(0.420, 0.330, 0.220), vec3(0.560, 0.360, 0.220), hot) * (0.85 + 0.3 * n2);
  vec3 rock = mix(vec3(0.390, 0.360, 0.320), vec3(0.580, 0.540, 0.480), smoothstep(0.3, 0.8, n1));
  rock = mix(rock, rock * vec3(1.1, 0.95, 0.82), hot);         // warm sandstone in the south
  rock *= 0.85 + 0.3 * n2;
  float hollow = smoothstep(-0.1, -0.45, conv) * (1.0 - smoothstep(0.15, 0.35, slope)) * smoothstep(0.45, 0.7, n2);
  c = mix(c, dirt, max(smoothstep(0.30, 0.50, slope) * 0.8, hollow * 0.7));
  c = mix(c, rock, smoothstep(0.48, 0.70, slope));

  // heather on cool, wet hillsides
  float heather = (1.0 - winter * 0.6) * cold * 0.4 + mild * (1.0 - smoothstep(0.5, 0.7, temp));
  heather *= moist * smoothstep(0.12, 0.3, slope) * (1.0 - smoothstep(0.5, 0.65, slope)) * smoothstep(0.45, 0.75, n1);
  c = mix(c, vec3(0.440, 0.290, 0.360) * (0.85 + 0.3 * n2), clamp(heather * 1.4, 0.0, 0.8));

  // what stands up from the ground (trees, boulders, houses): see protrusion() in renderer.ts
  float lump = smoothstep(0.35, 1.1, vProt);
  // man-made: flat walls and roof planes (the normal hardly changes across them), unlike foliage
  float planar = 1.0 - smoothstep(0.04, 0.16, length(fwidth(n)));
  float built = lump * planar * smoothstep(0.6, 1.6, vProt);
  bool town = uFamily == 5;
  bool farm = uFamily == 7;
  bool fort = uFamily == 6;
  // castles: anything standing above the broad ground (the hill the castle sits on stays ground) that is
  // smooth like masonry rather than bumpy like tree crowns
  float fortStruct = fort ? smoothstep(1.0, 2.5, vBuilt) * max(planar, 1.0 - smoothstep(0.06, 0.14, vCanopy.y)) : 0.0;

  // ---- foliage: one colour per tree (cell), by climate
  float tree = hx_noise(floor(wp * 26.0) + 0.5);
  vec3 conifer = mix(vec3(0.090, 0.160, 0.120), vec3(0.150, 0.230, 0.150), n2);
  vec3 broad   = mix(vec3(0.120, 0.210, 0.090), vec3(0.220, 0.320, 0.120), n2);
  vec3 dry     = mix(vec3(0.300, 0.320, 0.130), vec3(0.420, 0.400, 0.170), n2);
  vec3 leaf = cold * conifer + mild * broad + hot * dry;
  // broadleaf woods follow the year: blossom and fresh green in spring, russet, orange and gold in
  // autumn (earliest in the cool belt), bare grey-brown twigs in winter; pines and southern scrub stay green
  // highland woods are pine forest: they stay green the year round
  float decid = mild * step(0.25, tree) * (uFamily == 2 ? 0.15 : 1.0);
  vec3 fall = tree < 0.5 ? vec3(0.640, 0.250, 0.070) : (tree < 0.75 ? vec3(0.760, 0.420, 0.090) : vec3(0.520, 0.120, 0.080));
  float turning = autumnS * (0.55 + 0.45 * (1.0 - smoothstep(0.35, 0.65, temp)));
  leaf = mix(leaf, leaf * vec3(1.08, 1.15, 1.0), spring * decid * 0.6);
  leaf = mix(leaf, tree < 0.33 ? vec3(0.900, 0.760, 0.800) : vec3(0.920, 0.900, 0.860), spring * decid * step(tree, 0.36) * 0.9);
  leaf = mix(leaf, fall * (0.85 + 0.3 * n2), decid * turning * step(0.15, hx_hash(floor(wp * 26.0) + 3.7)));
  leaf = mix(leaf, vec3(0.330, 0.290, 0.250) * (0.85 + 0.3 * n2), decid * winter);
  leaf = mix(leaf, conifer, step(tree, 0.25) * mild);          // a few pines among the broadleaves
  leaf *= 0.78 + 0.4 * smoothstep(0.0, 0.6, conv);            // sunlit crowns, darker undersides
  // woods: anything standing above the wide-window ground that is also bumpy like crowns
  float wood = smoothstep(0.5, 1.4, vCanopy.x) * smoothstep(0.05, 0.14, vCanopy.y);
  // not rock: mountain ridges are rugged and narrow too, so woods stop on steep, high ground
  wood *= 1.0 - smoothstep(0.5, 0.7, slope) * smoothstep(3.0, 6.0, hmm);
  if (uFamily == 2) wood *= 1.0 - smoothstep(5.0, 9.0, hmm);
  float canopy = (town || farm) ? 0.0 : max(lump, wood) * (1.0 - (fort ? fortStruct : built));

  // highland: grey rock with height, snowline lower in the cold north, trees thin out up high
  if (uFamily == 2) {
    float hi = smoothstep(6.0, 14.0, hmm);
    c = mix(c, rock * 1.05, max(hi * 0.9, smoothstep(0.28, 0.5, slope) * smoothstep(3.0, 8.0, hmm)));
    canopy *= 1.0 - smoothstep(14.0, 20.0, hmm);
  }
  float snowLine = mix(6.0, 26.0, smoothstep(0.0, 0.7, tempS)) + 3.0 * n1;
  float flatGround = 1.0 - smoothstep(0.2, 0.45, slope);
  float snow = smoothstep(snowLine, snowLine + 3.0, hmm + 6.0 * coldS) * (1.0 - smoothstep(0.45, 0.75, slope));
  snow = max(snow, coldS * smoothstep(0.55, 0.8, n1 + (1.0 - tempS) * 0.4) * flatGround * 0.85);
  // winter lies on all the cold ground; fresh snow where it is snowing this turn
  snow = max(snow, (1.0 - smoothstep(0.12, 0.3, tempS)) * winter * flatGround * smoothstep(0.25, 0.5, n1 + 0.25));
  snow = max(snow, vWeather.x * (1.0 - smoothstep(0.35, 0.7, slope)) * smoothstep(0.15, 0.45, n1 + vWeather.x * 0.4));

  c = mix(c, leaf, canopy);
  c = mix(c, vec3(0.880, 0.900, 0.930) * (0.92 + 0.1 * n2), snow * (1.0 - canopy * 0.6));

  // wildflowers speckle the mild, moist meadows
  float fl = hx_hash(floor(wp * 240.0));
  float flowers = step(0.982, fl) * (spring * 1.0 + summer * 0.8 + autumnS * 0.15) * mild * smoothstep(0.4, 0.7, moist) * (1.0 - lump) * (1.0 - smoothstep(0.1, 0.25, slope)) * (1.0 - snow);
  vec3 bloom = fl > 0.994 ? vec3(0.900, 0.870, 0.800) : (fl > 0.988 ? vec3(0.850, 0.740, 0.200) : vec3(0.560, 0.420, 0.700));
  c = mix(c, bloom, flowers);

  // marsh: reeds and peat, browner in the cold, greener in the warm
  if (uFamily == 3) {
    vec3 reed = mix(vec3(0.380, 0.340, 0.200), vec3(0.300, 0.340, 0.140), smoothstep(0.3, 0.7, temp));
    reed = mix(reed, vec3(0.250, 0.210, 0.150), smoothstep(0.6, 0.9, n3) * 0.5) * (0.85 + 0.3 * n2);
    c = mix(reed, c, canopy);
  }

  // shores: pale sand on warm coasts, grey shingle on cold ones, mud on rivers
  float wet = step(0.01, uWaterMm);                    // dry town and farm tiles have no waterline
  float shore = (1.0 - smoothstep(uWaterMm, uWaterMm + 0.6 + 0.4 * n2, hmm)) * (1.0 - lump) * wet;
  // sand only by the sea itself, not along a low seam between two tiles of land
  if (uWaterMm > 0.9) shore *= smoothstep(-0.40, -0.18, seaField);
  vec3 sand = (uFamily == 4) ? mix(vec3(0.520, 0.500, 0.460), vec3(0.760, 0.680, 0.500), smoothstep(0.2, 0.6, temp))
                              : vec3(0.330, 0.290, 0.200);
  c = mix(c, sand * (0.9 + 0.2 * n2), shore);
  // beds below the water: dark, the water surface does the colouring
  // (river and lake beds; what is left under the sea is the foot of the beach, and stays sand)
  c = mix(c, vec3(0.160, 0.170, 0.130), (1.0 - smoothstep(uWaterMm - 0.4, uWaterMm, hmm)) * wet * (uWaterMm > 0.9 ? 0.0 : 1.0));
  // surf: on sea shores (the sea stands higher than rivers) a line of wash runs up the beach and back
  if (uWaterMm > 0.9) {
    float run = 0.10 + 0.22 * (0.5 + 0.5 * sin(uTime * 0.9 + n3 * 9.0 + n1 * 4.0));
    float wash = smoothstep(uWaterMm - 0.05, uWaterMm + 0.02, hmm) * (1.0 - smoothstep(uWaterMm + run * 0.6, uWaterMm + run, hmm));
    c = mix(c, vec3(0.800, 0.840, 0.840), wash * (0.35 + 0.4 * n2) * (1.0 - lump) * smoothstep(-0.20, -0.05, seaField));
  }

  // buildings: lime-washed walls, roofs per building (slate north, terracotta south, thatch), stone forts
  // one roofing material per town (per tile), as real towns share theirs: slate in the cold north,
  // terracotta in the warm south, thatch for some; buildings differ only in weathering
  // A Fleets and Foundries city is one town over many tiles (citylayout.ts): its keep, districts, walls and
  // docks share one roofing and one stone (Damon, 2026-12-20: "cities should also maintain a uniform colour
  // across the keep, buildings, and walls"). The renderer puts the city's key in vState.w: 0.2 + key when the
  // tile's roofs are a realm's, -(0.2 + key) when they are not (a plain held tile is 1.4, a razed one 2).
  bool inCity = abs(vState.w) > 0.15 && abs(vState.w) < 1.3;
  float cityKey = abs(vState.w) - 0.2;
  float townHash = inCity ? hx_hash(vec3(cityKey * 977.0, 3.5, 0.5)) : hx_hash(floor(vTile * 7.0) + 0.5);
  float cell = hx_noise(floor(wp * 22.0) + 0.5);
  vec3 roofSlate = vec3(0.300, 0.300, 0.320);
  vec3 roofTerracotta = vec3(0.560, 0.270, 0.170);
  vec3 roofThatch = vec3(0.540, 0.450, 0.260);
  float southern = smoothstep(0.35, 0.75, temp);
  vec3 roof = townHash < 0.25 ? roofThatch : (townHash < 0.25 + 0.75 * southern ? roofTerracotta : roofSlate);
  // a realm's towns and farms are roofed in its colour (vState.w: the hex is held; castles keep stone)
  // ... painted slate under the same grime as everything else, not plastic (CRITIQUE 3.4)
  if (vState.w > 0.0 && vState.w < 1.5) roof = mix(vRoof, vRoof * 0.55, 0.35 + 0.3 * n2);
  if (vState.w > 1.5) roof = vec3(0.090, 0.075, 0.065);   // razed: burned-out roofs
  roof *= (0.82 + 0.3 * cell) * (0.9 + 0.2 * n2);
  roof = mix(roof, vec3(0.10, 0.09, 0.08), smoothstep(0.55, 0.9, n1) * 0.45);     // chimney soot
  // walls per town: soot-stained brick, dark timber and plaster, or grey stone
  float wallPick = hx_hash(floor(vTile * 7.0) + 9.5);
  vec3 wallBase = wallPick < 0.4 ? vec3(0.420, 0.240, 0.180) : (wallPick < 0.75 ? vec3(0.550, 0.500, 0.420) : vec3(0.470, 0.460, 0.440));
  if (inCity) wallBase = vec3(0.560, 0.530, 0.480);   // the keep's own ashlar, for every wall and house of the city
  vec3 wall = mix(wallBase, wallBase * 0.74, n1) * (0.9 + 0.2 * n2);
  vec3 stone = mix(vec3(0.450, 0.440, 0.420), vec3(0.620, 0.600, 0.560), n1) * (0.85 + 0.3 * n2);
  vec3 b = slope > 0.72 ? wall : roof;
  if (fort) {
    // masonry: coursed ashlar on the walls, each block its own shade, grime and damp at the foot of the
    // walls, lichen in wet climates; worn flagstones on wall-walks and roofs of keeps; dark slate on the
    // pitched roofs of towers. Castles keep their stone whoever holds them.
    float course = fract(hmm * 0.75);
    float block = hx_hash(floor(vec3(hmm * 0.75, (wp.x + wp.z) * 26.0, 0.0)) + 0.5);
    vec3 ashlar = mix(vec3(0.520, 0.490, 0.440), vec3(0.640, 0.610, 0.550), block) * (0.9 + 0.2 * n2);
    ashlar = mix(ashlar, ashlar * vec3(1.06, 0.98, 0.88), hot);                    // warm sandstone south
    ashlar *= 1.0 - 0.35 * smoothstep(0.82, 0.98, course);                         // mortar lines
    float foot = 1.0 - smoothstep(0.5, 3.5, vBuilt);
    ashlar = mix(ashlar, ashlar * vec3(0.62, 0.62, 0.58), foot * 0.8);             // grime and damp
    ashlar = mix(ashlar, vec3(0.330, 0.380, 0.250), moist * smoothstep(0.6, 0.85, n1) * 0.45);   // lichen
    vec3 flags = mix(vec3(0.560, 0.540, 0.500), vec3(0.680, 0.660, 0.610), hx_noise(floor(wp * 60.0) + 0.5)) * (0.88 + 0.2 * n2);
    vec3 slate = mix(vec3(0.200, 0.215, 0.250), vec3(0.290, 0.300, 0.330), cell) * (0.9 + 0.2 * n2);
    if (inCity) slate = roof;   // a city's keep is roofed as the city is
    vec3 fb = slope > 0.72 ? ashlar : (slope > 0.3 ? slate : flags);
    c = mix(c, fb, fortStruct);
    // trampled courtyard and approach: bare earth between the walls
    c = mix(c, dirt, (1.0 - fortStruct) * (1.0 - canopy) * smoothstep(0.2, 1.0, vBuilt) * 0.6);
  }
  if (town) {
    float above = max(lump, smoothstep(3.5, 4.5, hmm));
    c = mix(c, b, above);
    c *= 1.0 - 0.18 * smoothstep(0.5, 4.0, vBuilt);            // soot lies on the whole built-up quarter
    // lit windows: at dusk, in the Winter and under storm cloud some windows show a lamp (3.7). Only on flat
    // vertical house fronts big enough for a window, never on walls (windows.ts marks them: vWin = flag, foot
    // mm, height mm); one row per storey, 2-3 storeys at most (Damon, 2026-12-20).
    float duskAmt = max(max(uSeason.w, 0.6 * uSeason.z), vWeather.y * 0.8);
    vec3 fn = normalize(vec3(vWorldN.x, 0.0, vWorldN.z) + 1e-5);
    float lh = hmm - vWin.y;                                       // mm above the front's own foot
    float storeys = clamp(floor(vWin.z / 2.1 + 0.25), 1.0, 3.0);
    float storey = floor(lh / 2.1);
    float sy = fract(lh / 2.1);
    float u = dot(wp.xz, vec2(-fn.z, fn.x)) * 32.5;               // mm along the front
    float col = floor(u / 1.6);
    float ux = fract(u / 1.6);
    float lit = step(0.55, hx_hash(vec3(col, storey, floor(dot(wp.xz, fn.xz) * 32.5 * 4.0)) + 3.5));
    float pane = step(0.5, vWin.x) * step(storey, storeys - 1.0) * step(0.0, lh) * step(lh, vWin.z - 0.35)
      * step(0.35, sy) * step(sy, 0.75) * step(0.3, ux) * step(ux, 0.7) * lit;
    if (vState.w < 1.5) totalEmissiveRadiance += vec3(1.0, 0.56, 0.20) * pane * duskAmt * 1.7;
    vec3 street = vec3(0.420, 0.390, 0.340) * (0.85 + 0.3 * n2);
    float streetMask = (1.0 - above) * smoothstep(0.85, 0.55, slope) * smoothstep(1.4, 1.0, hmm + 0.4);
    c = mix(c, street, streetMask * 0.7);
  } else if (farm) {
    // farmland: each field bed its own crop (ripe wheat, green crop, ploughed earth), furrows across it,
    // hedges and shrubs green, barns and mills walled and roofed
    float bed = smoothstep(1.85, 2.2, hmm) * (1.0 - smoothstep(3.0, 3.4, hmm)) * (1.0 - smoothstep(0.35, 0.6, slope)) * (1.0 - lump) * (1.0 - built);
    float pick = hx_noise(vec3(floor(wp.xz * 2.6), 2.0) + 0.5);
    vec3 ploughed = vec3(0.430, 0.320, 0.210);
    vec3 cropSummer = pick < 0.4 ? mix(vec3(0.760, 0.620, 0.270), vec3(0.640, 0.560, 0.240), hot)
                    : (pick < 0.75 ? vec3(0.420, 0.500, 0.190) : ploughed);
    vec3 cropSpring = pick < 0.65 ? vec3(0.450, 0.560, 0.230) : ploughed;          // young shoots
    vec3 cropAutumn = pick < 0.5 ? vec3(0.700, 0.620, 0.400) : ploughed;           // stubble after harvest
    vec3 crop = cropSummer * summer + cropSpring * spring + cropAutumn * autumnS + ploughed * 0.85 * winter;
    crop *= 0.88 + 0.12 * sin(dot(wp.xz, vec2(0.8, 0.6)) * 260.0) + 0.1 * n2;
    c = mix(c, crop, bed);
    c = mix(c, leaf, lump * (1.0 - built));
    c = mix(c, b, built);
  } else if (!fort) {
    // towers, ruins and bridges standing on terrain tiles: old stone
    c = mix(c, slope > 0.72 ? stone : mix(stone, roofSlate, 0.4), built);
  }

  // razed: soot and ash over the town
  if (vState.w > 1.5) c *= mix(0.55, 0.85, n1);

  // the cut sides of the tile slab: earth, like the edge of a diorama base
  // Only below the ground plane: a hill or mountain that runs to the tile's edge keeps its own rock and
  // grass there, so the tile does not show as a hexagonal block standing on its neighbours.
  float side = smoothstep(0.80, 0.86, edge) * (1.0 - smoothstep(0.25, 0.45, abs(n.y))) * (1.0 - smoothstep(-0.6, 0.4, hmm));
  // Seams between tiles (Damon, 2026-12-19: "blend the seams between the inland tiles"). Over the last of
  // a tile its ground runs into the open ground of the place, which is the same on both sides of the
  // join, so a marsh, a mountain's foot or a town's yard no longer stops dead at the hex. Things that
  // stand up (trees, houses, walls), snow and water keep their own colour.
  float dryRim = mix(1.0, smoothstep(uWaterMm + 0.3, uWaterMm + 1.0, hmm), wet);
  float rim = smoothstep(0.66, 0.85, edge) * (1.0 - max(lump, wood)) * (1.0 - fortStruct) * dryRim * (1.0 - snow) * (1.0 - side);
  c = mix(c, openGround, rim * 0.9);
  // where one tile's rim sits lower than its neighbour's the cut shows as a low bank: turf, not a dark wall
  c = mix(c, mix(vec3(0.200, 0.160, 0.120), openGround * 0.8, 0.75) * (0.8 + 0.3 * n2), side);
  // The seam between tiles: each tile's occlusion was baked alone, so it darkens toward its own rim and
  // two tiles meet in a dark crease. Let the baked shade and relief fade out over the last of the tile.
  float seam = smoothstep(0.74, 0.86, edge) * (1.0 - side);
  ao = mix(ao, 1.0, seam * 0.85);
  conv *= 1.0 - seam;


  // baked occlusion and convexity: dark crevices, drybrushed highlights
  c *= mix(0.42, 1.0, ao);
  c += vec3(0.10, 0.09, 0.07) * max(conv, 0.0) * (1.0 - side);
  c *= 1.0 - 0.25 * max(-conv, 0.0);

  // weather: cloud shadow, wet ground under rain
  c *= 1.0 - hxCloudShade(wp);
  c *= 1.0 - 0.18 * vWeather.z * (1.0 - snow);

  // a shade grimmer overall: less saturated, a little darker (3.4)
  c = mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), c, 0.88) * 0.94;
  // The coast that closes the map round is scenery, and is painted exactly as the board is: any change of
  // tone there follows the hex edges and shows the board as a hexagon cut out of its own shore.

  // palette above is authored in sRGB; lighting works in linear
  c = pow(clamp(c, 0.0, 1.0), vec3(2.2));

  // ownership and selection bands along the hex border (top surfaces only)
  // ...and dry ground only: a line or a wash drawn on the sea bed shows through the water as a hard
  // hexagon in the sea
  float top = smoothstep(0.2, 0.5, n.y) * mix(1.0, smoothstep(uWaterMm - 0.1, uWaterMm + 0.5, hmm), step(0.01, uWaterMm));
  float band = smoothstep(0.775, 0.80, edge) * (1.0 - smoothstep(0.85, 0.862, edge)) * top;
  float inner = smoothstep(0.62, 0.80, edge) * (1.0 - smoothstep(0.85, 0.862, edge)) * top;
  if (vState.x > 0.0) {
    // A realm's frontier (edges whose neighbour is not this realm, aEdges) is a thick line of its colour
    // with a wash falling inward; edges inside the realm are a hairline, so its tiles run together.
    float outer = 0.0;
    float wash = 0.0;
    float hair = 0.0;
    float bits = vEdges + 0.5;
    for (int i = 0; i < 6; i++) {
      float a = radians(30.0 + 60.0 * float(i));
      float d = dot(vLocal.xz, vec2(cos(a), -sin(a)));
      float cut = 1.0 - smoothstep(0.85, 0.862, d);
      float on = mod(floor(bits / exp2(float(i))), 2.0);
      outer = max(outer, on * smoothstep(0.755, 0.785, d) * cut);
      wash = max(wash, on * smoothstep(0.42, 0.80, d) * cut);
      hair = max(hair, (1.0 - on) * smoothstep(0.842, 0.850, d) * cut);
    }
    float held = top * vState.x;
    c = mix(c, vOwner, held * uPolitical * 0.10);          // far out: the realm as a coloured territory
    c = mix(c, vOwner, held * wash * wash * 0.26);
    c = mix(c, vOwner, held * hair * 0.10);
    c = mix(c, vOwner, held * outer * 0.94);
  }
  // where the army may march, and the capital tiles on offer: ringed in gold, since the illusion's own
  // light is galvanic blue and a blue ring is lost in it. The chosen hex is ringed white-hot.
  vec3 gold = vec3(1.0, 0.62, 0.12);
  float pulse = 0.65 + 0.35 * sin(uTime * 3.0);
  if (vState.z > 0.0) {
    // a fine line set inside the hex, so it never covers a realm's frontier or reads as one
    float reach = smoothstep(0.685, 0.70, edge) * (1.0 - smoothstep(0.715, 0.73, edge)) * top;
    c = mix(c, gold * 1.3, reach * 0.85 * pulse);
    totalEmissiveRadiance += gold * reach * 0.4 * pulse;
  }
  if (vState.y > 0.0) {
    c = mix(c, vec3(1.0, 0.95, 0.85) * 1.5, band);
    totalEmissiveRadiance += vec3(1.0, 0.9, 0.7) * band * 0.6;
  }
  diffuseColor.rgb = hxStage(c, vWorldPos.xz);
}`,
      )
  }
  return mat
}


/**
 * The shadow a coast tile casts, cut at the coast line as the tile itself is (three.js: an object's
 * `customDepthMaterial` replaces the default depth material in the shadow pass). Without it the modelled
 * waves cut from the sea still threw their shadows on the water. Shares the tile material's uniforms.
 */
export function createCoastDepthMaterial(tile: THREE.MeshStandardMaterial): THREE.MeshDepthMaterial {
  const u = tile.userData.uniforms as TerrainUniforms
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterMm = u.uWaterMm
    shader.uniforms.uShore = u.uShore
    shader.uniforms.uShoreBox = u.uShoreBox
    shader.uniforms.uShoreOn = u.uShoreOn
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHxWorld;\nvarying float vHxY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 hxW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
hxW = instanceMatrix * hxW;
#endif
vHxWorld = (modelMatrix * hxW).xyz;
vHxY = transformed.y;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vHxWorld;\nvarying float vHxY;\nuniform float uWaterMm;\nuniform sampler2D uShore;\nuniform vec4 uShoreBox;\nuniform float uShoreOn;',
      )
      .replace(
        'void main() {',
        `void main() {
  if (uShoreOn > 0.5) {
    vec2 suv = vec2((vHxWorld.x - uShoreBox.x) * uShoreBox.z, (uShoreBox.y - vHxWorld.z) * uShoreBox.w);
    if (texture2D(uShore, suv).r > 0.0) discard;
  } else if (vHxY * 32.5 < uWaterMm - 0.01) discard;`,
      )
  }
  mat.customProgramCacheKey = () => 'hx-coast-depth-v1'
  return mat
}

