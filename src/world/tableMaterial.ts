import * as THREE from 'three'

/**
 * The war table under the illusion (Damon: "a warcaster's magical illusion on a table, a full 3D
 * hologram"). Dark oiled oak, and on it the working that conjures the world: rings of galvanic light and
 * a band of script turning slowly round the map, a lattice of light where the illusion stands, and the
 * glow it throws on the wood. The world itself floats above this (renderer.ts). Looks only.
 */
/**
 * Where the table ends, in radii of the working (the ellipse through the map's corners is 1): just past the
 * outermost ring of script (Damon, 2026-12-20: "make it so the edge of the table matches the furthest rune
 * ring on the table, not a huge amount passed it"). The script bands are a fixed width in world units, so
 * the rim's radius depends on the size of the working.
 */
export function tableRim(half: { x: number; y: number }): number {
  const unit = 1 / (Math.hypot(half.x, half.y) * Math.SQRT2)
  return OUTER_SCRIPT + unit * (OUTER_SCRIPT_W + RIM_MARGIN)
}
/** Where the hall stands round the table, in radii of the working: where the table's edge used to be. */
export const HALL_RIM = 1.42
/** The outer ring of script starts here (radii) and is this wide (world units). */
const OUTER_SCRIPT = 1.03
const OUTER_SCRIPT_W = 0.8
/** Bare oak between the outer script and the rim (world units). */
const RIM_MARGIN = 0.35

export function createTableMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      /** centre of the map (world x, z) and its half-size: the working is an ellipse about it */
      uCentre: { value: new THREE.Vector2(0, 0) },
      uHalf: { value: new THREE.Vector2(20, 14) },
      uTime: { value: 0 },
      /** how far the working has turned, and how brightly it burns (1 = at rest) */
      uSpin: { value: 0 },
      uPower: { value: 0.3 },
      /** the table's edge, in radii of the working (tableRim) */
      uRim: { value: 1.42 },
    },
    vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec2 uCentre;
uniform vec2 uHalf;
uniform float uTime;
uniform float uSpin;
uniform float uPower;
uniform float uRim;
varying vec3 vWorld;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}
float hexEdge(vec2 p) {
  vec2 s = vec2(3.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g);
  return max(g.y, dot(g, vec2(0.8660254, 0.5)));
}
float line(float x, float at, float w) { return 1.0 - smoothstep(0.0, w, abs(x - at)); }
// a band of script: cells round the ring, each a small figure of strokes
float script(float ang, float v, float cells, float seed) {
  float a = ang / 6.2831853 * cells;
  float cell = floor(a);
  vec2 uv = vec2(fract(a), v);
  if (uv.x < 0.16 || uv.x > 0.84 || uv.y < 0.12 || uv.y > 0.88) return 0.0;
  vec2 gf = vec2((uv.x - 0.16) / 0.68 * 3.0, (uv.y - 0.12) / 0.76 * 5.0);
  vec2 g = floor(gf);
  vec2 f = abs(fract(gf) - 0.5);
  float k = h21(g + vec2(cell * 7.13 + seed, cell * 3.71));
  // each small square of the figure holds a thin stroke, upright or across, or nothing
  float stroke = k > 0.72 ? step(f.x, 0.17) : k > 0.42 ? step(f.y, 0.17) : 0.0;
  return stroke * step(0.15, h21(vec2(cell, seed)));     // a few gaps between words
}

void main() {
  vec2 p = vWorld.xz;
  vec2 q = p - uCentre;
  // the working is an ellipse about the map: r = 1 on the ellipse through the map's corners
  vec2 e = q / (uHalf * 1.4142);
  float r = length(e);
  // the table has an edge (hall.ts builds its rim); beyond it is the hall
  if (r > uRim) discard;
  float ang = atan(e.y, e.x);
  float unit = 1.0 / length(uHalf * 1.4142);         // one world unit in r, near enough

  // dark oiled oak, grain running across the table
  float grain = fbm(vec2(p.x * 0.35, p.y * 5.5) + fbm(p * 0.4) * 2.0);
  vec3 oak = mix(vec3(0.050, 0.036, 0.026), vec3(0.105, 0.070, 0.045), grain);
  oak *= 0.8 + 0.3 * vnoise(vec2(p.x * 0.2, p.y * 40.0));
  oak *= 0.45 + 0.55 * (1.0 - smoothstep(0.7, 1.6, r));
  vec3 c = pow(oak, vec3(2.2));

  // the light of the working
  vec3 galvanic = vec3(0.22, 0.62, 1.0);
  float glow = 0.0;
  float t = uSpin;
  glow += line(r, 0.86, unit * 0.05) * 1.6;
  glow += line(r, 0.985, unit * 0.035) * 1.2;
  glow += line(r, 1.01, unit * 0.09) * 2.2;
  float around = 6.2831853 / unit;                   // the way round the working, in world units
  float band = (r - 0.895) / (unit * 1.5);           // the script, between the two inner rings
  if (band > 0.0 && band < 1.0) glow += script(mod(ang + t, 6.2831853), band, floor(around / 0.95), 3.0) * 0.85;
  float outer = (r - ${OUTER_SCRIPT.toFixed(3)}) / (unit * ${OUTER_SCRIPT_W.toFixed(3)});           // a second, finer line of it turning the other way
  if (outer > 0.0 && outer < 1.0) glow += script(mod(ang - t * 1.7 + 6.2831853, 6.2831853), outer, floor(around / 0.5), 11.0) * 0.5;
  // spokes at the eight points
  float spoke = abs(mod(ang + 0.3926991, 0.7853982) - 0.3926991) * r / unit;
  // (they end with the outer script, inside the rim)
  float spokeEnd = ${OUTER_SCRIPT.toFixed(3)} + unit * ${OUTER_SCRIPT_W.toFixed(3)};
  glow += (1.0 - smoothstep(0.0, 0.05, spoke)) * smoothstep(1.01, 1.03, r) * (1.0 - smoothstep(spokeEnd - unit * 0.2, spokeEnd, r)) * 1.2;
  // the lattice the illusion stands on: hexes of light, strongest under the map, breathing slowly
  float lattice = smoothstep(0.80, 0.86, hexEdge(p)) * smoothstep(0.86, 0.90, r) * (1.0 - smoothstep(1.0, 1.25, r));
  glow += lattice * (0.055 + 0.03 * sin(uTime * 0.7 + r * 9.0));
  // and the light it throws on the wood
  float pool = (1.0 - smoothstep(0.0, 1.25, r));
  c += galvanic * pool * pool * 0.030 * uPower;
  c *= 1.0 + pool * 0.6 * min(uPower, 1.3);

  float flicker = 0.9 + 0.1 * vnoise(vec2(uTime * 1.3, ang * 3.0));
  c += galvanic * glow * flicker * uPower;

  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}
