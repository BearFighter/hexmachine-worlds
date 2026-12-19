import * as THREE from 'three'

/**
 * The last look at the table before it goes to the screen: a tilt-shift blur (these are miniatures; a
 * shallow band of focus is what makes a photograph of a wargame table read as one), a warm grade, a
 * vignette and a little grain. Works on the linear picture, before tone mapping (OutputPass).
 */
export const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    /** blur strength away from the focus band: 0 with the whole world in view, up to 1 close in */
    uTilt: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float uTilt;
uniform float uTime;
varying vec2 vUv;

float g_hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  // tilt-shift: sharp in a band across the middle, softer toward the top and bottom of the frame
  float off = abs(vUv.y - 0.47);
  float blur = uTilt * smoothstep(0.16, 0.5, off) * 5.0;
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  if (blur > 0.05) {
    vec3 sum = c;
    float n = 1.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.3999632;                   // golden angle: an even disc of taps
      float r = sqrt((float(i) + 0.5) / 12.0) * blur;
      sum += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * uTexel).rgb;
      n += 1.0;
    }
    c = sum / n;
  }

  // grade: greens a little less saturated, shadows lifted toward warm brown, highlights warmed
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float green = clamp((c.g - max(c.r, c.b)) * 4.0, 0.0, 1.0);
  c = mix(c, vec3(luma), 0.15 * green);
  c += vec3(0.0100, 0.0065, 0.0035) * (1.0 - smoothstep(0.0, 0.25, luma));
  c *= mix(vec3(1.0), vec3(1.04, 1.0, 0.94), smoothstep(0.3, 1.2, luma));

  // vignette
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.35 * smoothstep(0.35, 0.85, length(v * vec2(1.0, 1.15)));

  // grain
  c *= 1.0 + (g_hash(vUv * 937.0 + fract(uTime) * 31.0) - 0.5) * 0.04;

  gl_FragColor = vec4(max(c, 0.0), 1.0);
}`,
}
