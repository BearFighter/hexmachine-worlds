/**
 * The shadows the clouds cast on the land and the sea (Damon, 2026-12-20: "the clouds have no shadow").
 *
 * The clouds are a raymarched volume (weatherLayer.ts). The ground and the water do not march it: they read
 * the same weather map and the same shape noise where the sun's ray to them passes the cloud layer, so every
 * shadow lies under its own cloud, takes its shape and drifts with it on the wind. This is how games with
 * volumetric clouds shade the ground (Unreal's cloud shadow map, the Nubis cloud shadows of Horizon Zero
 * Dawn): one cheap read of cloud cover along the light, never a second march.
 *
 * The constants repeat weatherLayer.ts's (cloud base, shape noise frequency, wind): change them together.
 */
import * as THREE from 'three'

/** Shared by the terrain and water materials; filled in by WeatherLayer. */
export const cloudShadow = {
  uCsMap: { value: null as THREE.Texture | null },
  uCsNoise: { value: null as THREE.Data3DTexture | null },
  /** min x, min z, 1 / width, 1 / depth of the weather map */
  uCsBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** xyz: direction toward the sun; w: 0 when there are no clouds to cast a shadow */
  uCsSun: { value: new THREE.Vector4(0, 1, 0, 0) },
  uCsTime: { value: 0 },
}

export const CLOUD_SHADOW_GLSL = /* glsl */ `
uniform sampler2D uCsMap;
uniform highp sampler3D uCsNoise;
uniform vec4 uCsBox;
uniform vec4 uCsSun;
uniform float uCsTime;
/** How much of the sun the clouds take from this point, 0..0.6. */
float hxCloudShade(vec3 wp) {
  if (uCsSun.w < 0.5) return 0.0;
  // where the sun's ray to this point passes the middle of the cloud layer (a low sun is taken no lower
  // than 20 degrees, or the shadows would run off across the whole table)
  vec3 p = wp + uCsSun.xyz * ((1.2 + 0.35 - wp.y) / max(uCsSun.y, 0.34));
  vec2 uv = (p.xz - uCsBox.xy) * uCsBox.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  vec4 w = texture2D(uCsMap, uv);
  float cov = clamp(w.r * 1.1 + w.b * 0.45, 0.0, 1.0);
  if (cov < 0.02) return 0.0;
  vec3 q = (p - vec3(0.028, 0.0, 0.007) * uCsTime) * 0.30;
  vec4 n = textureLod(uCsNoise, q * vec3(1.0, 1.4, 1.0), 1.0);
  float shape = (n.r - (n.g - 1.0)) / (2.0 - n.g);
  float c = (shape * 0.9 - (1.0 - cov * 0.85)) / (cov * 0.85);
  // a thunderhead takes more of the light than fair-weather cloud
  return smoothstep(0.0, 0.35, c) * mix(0.38, 0.6, w.g);
}
`

