import * as THREE from 'three'

/**
 * The table the tiles lie on: an old campaign chart pinned to a dark oak table under a lamp. Faint ink
 * hexes at the tile pitch (the grid the tiles are laid to), rhumb lines from two compass points and wave
 * hatching, so cells with no tile read as charted sea or unsurveyed ground (Mighty Empires p13 rule 5:
 * land beyond the tiles is unexplored). Looks only.
 */
export function createChartMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      /** centre of the map (world x, z) and the half-size of the chart sheet */
      uCentre: { value: new THREE.Vector2(0, 0) },
      uHalf: { value: new THREE.Vector2(20, 14) },
      /** radius of the lamp's pool of light */
      uLamp: { value: 40 },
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
uniform float uLamp;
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
// distance-to-centre measure inside the flat-top hex (circumradius 1) that holds p: 0.866 on its edges
float hexEdge(vec2 p) {
  vec2 s = vec2(3.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g);
  return max(g.y, dot(g, vec2(0.8660254, 0.5)));
}
// a set of straight lines through c, every 22.5 degrees
float rhumb(vec2 p, vec2 c, float width) {
  vec2 d = p - c;
  float ang = atan(d.y, d.x);
  float step = 0.3926991;
  float off = abs(mod(ang + step * 0.5, step) - step * 0.5);
  return 1.0 - smoothstep(0.0, width, off * length(d));
}

void main() {
  vec2 p = vWorld.xz;
  vec2 q = p - uCentre;

  // the chart sheet: a rounded rectangle about the map
  vec2 e = abs(q) - uHalf;
  float sd = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.6;
  float sheet = 1.0 - smoothstep(-0.03, 0.03, sd + (fbm(p * 1.3) - 0.5) * 0.12);

  // vellum: stained, foxed, darker toward the edges of the sheet
  float stain = fbm(p * 0.22 + 3.0);
  float fine = fbm(p * 2.6);
  vec3 vellum = mix(vec3(0.231, 0.196, 0.149), vec3(0.330, 0.280, 0.205), stain);
  vellum *= 0.86 + 0.22 * fine;
  vellum *= 1.0 - 0.35 * smoothstep(-5.0, 0.0, sd);
  vellum *= 1.0 - 0.10 * smoothstep(0.55, 0.80, fbm(p * 0.35 + 40.0));     // old water marks

  // ink
  vec3 ink = vec3(0.085, 0.062, 0.040);
  float grid = smoothstep(0.835, 0.858, hexEdge(p));
  float rh = max(rhumb(p, uCentre + uHalf * vec2(-0.62, 0.48), 0.018), rhumb(p, uCentre + uHalf * vec2(0.66, -0.52), 0.018));
  float wave = smoothstep(0.86, 0.97, sin(p.y * 7.0 + sin(p.x * 3.1) * 1.3)) * smoothstep(0.35, 0.65, vnoise(p * vec2(0.9, 2.4) + 9.0));
  float rule = smoothstep(0.05, 0.0, abs(sd + 0.55)) + 0.6 * smoothstep(0.03, 0.0, abs(sd + 0.75));
  float broken = 0.55 + 0.45 * fbm(p * 5.0);
  vec3 chart = vellum;
  chart = mix(chart, ink, grid * 0.26 * broken);
  chart = mix(chart, ink, rh * 0.26 * broken);
  chart = mix(chart, ink, wave * 0.20);
  chart = mix(chart, ink, clamp(rule, 0.0, 1.0) * 0.7 * broken);

  // the table under it: dark oiled oak, grain running across
  float grain = fbm(vec2(p.x * 0.35, p.y * 5.5) + fbm(p * 0.4) * 2.0);
  vec3 oak = mix(vec3(0.060, 0.042, 0.028), vec3(0.120, 0.080, 0.050), grain);
  oak *= 0.8 + 0.3 * vnoise(vec2(p.x * 0.2, p.y * 40.0));
  // the sheet's shadow on the wood
  oak *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.9, sd));

  vec3 c = mix(oak, chart, sheet);

  // the lamp over the table: the corners sink to near black
  float lamp = 1.0 - smoothstep(0.35, 1.25, length(q) / uLamp);
  c *= 0.10 + 0.90 * lamp;
  c = pow(c, vec3(2.2)) * 2.2;       // palette above is authored in sRGB; lit like the tiles around it

  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}
