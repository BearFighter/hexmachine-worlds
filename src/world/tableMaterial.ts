import * as THREE from 'three'

/**
 * The war table under the illusion (Damon: "a warcaster's magical illusion on a table, a full 3D
 * hologram"). Dark oiled oak, and on it the working that conjures the world: rings of galvanic light and
 * a band of script turning slowly round the map, a lattice of light where the illusion stands, and the
 * glow it throws on the wood. The world itself floats above this (renderer.ts). Looks only.
 */
/** Where the hall stands round the table, in radii of the working (the ellipse through the map's corners is 1). */
export const TABLE_RIM = 1.42
/**
 * Where the sea ends, in radii of the working: the table's wooden edge closes round it (Damon, 2026-12-20:
 * "make the wooden edge of the table match the edge of the water").
 */
export const WATER_EDGE = 0.9

const COMMON = /* glsl */ `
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
`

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
varying vec3 vWorld;

${COMMON}
void main() {
  vec2 p = vWorld.xz;
  vec2 q = p - uCentre;
  // the working is an ellipse about the map: r = 1 on the ellipse through the map's corners
  vec2 e = q / (uHalf * 1.4142);
  float r = length(e);
  // the table has an edge (hall.ts builds its rim); beyond it is the hall
  if (r > ${(WATER_EDGE * 1.07).toFixed(3)}) discard;
  // dark oiled oak, grain running across the table
  float grain = fbm(vec2(p.x * 0.35, p.y * 5.5) + fbm(p * 0.4) * 2.0);
  vec3 oak = mix(vec3(0.050, 0.036, 0.026), vec3(0.105, 0.070, 0.045), grain);
  oak *= 0.8 + 0.3 * vnoise(vec2(p.x * 0.2, p.y * 40.0));
  oak *= 0.45 + 0.55 * (1.0 - smoothstep(0.7, 1.6, r));
  vec3 c = pow(oak, vec3(2.2));

  vec3 galvanic = vec3(0.22, 0.62, 1.0);
  // and the light it throws on the wood
  float pool = (1.0 - smoothstep(0.0, 1.25, r));
  c += galvanic * pool * pool * 0.030 * uPower;
  c *= 1.0 + pool * 0.6 * min(uPower, 1.3);

  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}

/**
 * The working that conjures the world, now above the water just inside its edge (Damon, 2026-12-20: "put
 * the magic ring above the water inside the edge of the water"): rings of galvanic light, two bands of
 * script turning against each other, and spokes at the eight points, all measured in from the water's
 * edge in world units. It shares the table's uniforms, so it turns and flares with the conjuring.
 * The mesh is a flat ring in radii of the working (scale it by the working's half-axes times sqrt 2).
 */
export function createWorkingMaterial(table: THREE.ShaderMaterial): THREE.ShaderMaterial {
  const u = table.uniforms
  return new THREE.ShaderMaterial({
    uniforms: { uCentre: u.uCentre, uHalf: u.uHalf, uTime: u.uTime, uSpin: u.uSpin, uPower: u.uPower },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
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
varying vec3 vWorld;
${COMMON}
void main() {
  vec2 e = (vWorld.xz - uCentre) / (uHalf * 1.4142);
  float r = length(e);
  float unit = 1.0 / length(uHalf * 1.4142);         // one world unit in r, near enough
  float d = (${WATER_EDGE.toFixed(3)} - r) / unit;              // world units in from the water's edge
  if (d < 0.0 || d > 2.4) discard;
  float ang = atan(e.y, e.x);
  float t = uSpin;
  float around = 6.2831853 * r / unit;               // the way round the working here, in world units
  float glow = 0.0;
  glow += line(d, 0.18, 0.06) * 2.2;
  glow += line(d, 0.98, 0.035) * 1.2;
  glow += line(d, 2.18, 0.05) * 1.6;
  float outer = (d - 0.28) / 0.6;                    // the finer script by the edge, turning one way
  if (outer > 0.0 && outer < 1.0) glow += script(mod(ang - t * 1.7 + 6.2831853, 6.2831853), outer, floor(around / 0.5), 11.0) * 0.5;
  float inner = (d - 1.08) / 1.0;                    // and the broader one inside it, turning the other
  if (inner > 0.0 && inner < 1.0) glow += script(mod(ang + t, 6.2831853), inner, floor(around / 0.95), 3.0) * 0.85;
  // spokes at the eight points, across the outer band
  float spoke = abs(mod(ang + 0.3926991, 0.7853982) - 0.3926991) * r / unit;
  glow += (1.0 - smoothstep(0.0, 0.05, spoke)) * smoothstep(0.1, 0.18, d) * (1.0 - smoothstep(0.9, 0.98, d)) * 1.2;
  float flicker = 0.9 + 0.1 * vnoise(vec2(uTime * 1.3, ang * 3.0));
  gl_FragColor = vec4(vec3(0.22, 0.62, 1.0) * glow * flicker * uPower, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}
