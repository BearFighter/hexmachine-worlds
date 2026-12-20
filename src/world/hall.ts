import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { asset } from '../campaign/assets'

/**
 * The war room the table stands in (docs/CRITIQUE-2.md, problems 1 and 7: "there is no room"). Damon,
 * 2026-12-20: the camera "goes behind the pillars and gets cut off when doing the cinematic rotate", the
 * "hanging single dot lightbulbs" should be "sconces that have an actually nice fire texture in them", and
 * the room should be dressed from the Quaternius assets rather than procedural shapes.
 *
 * So the room is built from Quaternius kits (CC0, F:\Game Assets\Quaternius\Fantasy): a ring of the
 * Medieval Village MegaKit's stone walls, its floor flags, and the Fantasy Props MegaKit's iron torches,
 * bookcases, weapon racks, chests, banners and shields set against them. The ring stands outside the path
 * of the camera's turn (`reach`), so nothing comes between the camera and the table. Each torch burns with
 * Unity's SmallFlame01 flipbook (CC0, 64 rendered frames). The models keep the kits' own PBR materials,
 * set up as the kits' Godot shaders do (M_Trim_Base: albedo times vertex colour only where Vertex_Colors is
 * on; ORM is occlusion, roughness, metalness), but they are lit only by the torches and by the glow of the
 * illusion on the table, so the hall stays dark however bright the map is. The table's rim is oak, Poly
 * Haven's Dark Wood (CC0). Looks only.
 */

/** Metres of the kits in world units: the table is about 6.4 m across, a great war table in a hall, whatever size the map makes it. */
const TABLE_RADIUS_M = 3.2
const MAX_LIGHTS = 24
const FIRE = new THREE.Color(1.0, 0.52, 0.2)

/** Light shared by every material of the room: torch positions and strengths, and the illusion's glow. */
interface HallLight {
  lights: { value: THREE.Vector4[] }
  glowPos: { value: THREE.Vector3 }
  glowCol: { value: THREE.Color }
  metre: { value: number }
  fire: { value: THREE.Color }
  ambient: { value: THREE.Color }
  /** The daylight that comes in at the windows: the season's colour. */
  window: { value: THREE.Color }
}

/** A kit material lit only by the room's own lights (the torches and the illusion), keeping its maps. */
function hallLit(src: THREE.MeshStandardMaterial, light: HallLight): THREE.MeshStandardMaterial {
  const m = src.clone()
  // M_Trim_Base: vertex colours tint the albedo only on the materials that turn them on
  m.vertexColors = /_Vertex$|Banner|Cloth/.test(src.name)
  m.envMapIntensity = 0
  m.fog = false
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uHallLight = light.lights
    shader.uniforms.uGlowPos = light.glowPos
    shader.uniforms.uGlowCol = light.glowCol
    shader.uniforms.uHallM = light.metre
    shader.uniforms.uFire = light.fire
    shader.uniforms.uHallAmbient = light.ambient
    shader.uniforms.uWindowCol = light.window
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHallW;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 hallW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
hallW = instanceMatrix * hallW;
#endif
vHallW = (modelMatrix * hallW).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define HALL_LIGHTS ${MAX_LIGHTS}
varying vec3 vHallW;
uniform vec4 uHallLight[HALL_LIGHTS];
uniform vec3 uGlowPos;
uniform vec3 uGlowCol;
uniform float uHallM;
uniform vec3 uFire;
uniform vec3 uHallAmbient;
uniform vec3 uWindowCol;
void hallLight(vec3 pos, vec3 col, float range, vec3 n, vec3 v, float shine, inout vec3 diff, inout vec3 spec) {
  vec3 l = pos - vHallW;
  float d = length(l);
  l /= d;
  float att = 1.0 / (1.0 + d * d / (range * range));
  float nl = max(dot(n, l), 0.0);
  diff += col * att * nl;
  spec += col * att * nl * pow(max(dot(n, normalize(l + v)), 0.0), shine) * (shine + 2.0) / 8.0;
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  vec3 nW = normalize(inverseTransformDirection(normal, viewMatrix));
  vec3 vW = normalize(cameraPosition - vHallW);
  float shine = exp2((1.0 - material.roughness) * 9.0 + 1.0);
  vec3 diff = vec3(0.0);
  vec3 spec = vec3(0.0);
  for (int i = 0; i < HALL_LIGHTS; i++) {
    // a positive strength is a torch; a negative one is the day coming in at a window
    if (uHallLight[i].w > 0.0) hallLight(uHallLight[i].xyz, uFire * uHallLight[i].w, uHallM * 1.1, nW, vW, shine, diff, spec);
    else if (uHallLight[i].w < 0.0) hallLight(uHallLight[i].xyz, uWindowCol * -uHallLight[i].w, uHallM * 1.5, nW, vW, shine, diff, spec);
  }
  hallLight(uGlowPos, uGlowCol, uHallM * 2.5, nW, vW, shine, diff, spec);
  reflectedLight.directDiffuse = diff * BRDF_Lambert(material.diffuseColor);
  reflectedLight.directSpecular = spec * material.specularColor;
  reflectedLight.indirectDiffuse = uHallAmbient * BRDF_Lambert(material.diffuseColor);
  reflectedLight.indirectSpecular = vec3(0.0);
}`,
      )
  }
  m.customProgramCacheKey = () => 'hall-lit-v3'
  return m
}

/** The flames: one quad per torch, turned to the camera, playing Unity's SmallFlame01 flipbook (16 x 4). */
function flameMaterial(): THREE.ShaderMaterial {
  const tex = new THREE.TextureLoader().load(asset('hall/flame_16x4.webp'))
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
attribute vec2 corner;
attribute float phase;
attribute float size;
varying vec2 vUv;
varying float vPhase;
void main() {
  vec4 c = modelViewMatrix * vec4(position, 1.0);
  c.xy += vec2(corner.x - 0.5, corner.y - 0.12) * vec2(size * 0.5, size);
  vUv = corner;
  vPhase = phase;
  gl_Position = projectionMatrix * c;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uTex;
uniform float uTime;
varying vec2 vUv;
varying float vPhase;
vec3 cell(float f) {
  float col = mod(f, 16.0);
  float row = floor(f / 16.0);
  return texture2D(uTex, vec2((col + vUv.x) / 16.0, 1.0 - (row + 1.0 - vUv.y) / 4.0)).rgb;
}
void main() {
  float f = mod(uTime * 24.0 + vPhase * 64.0, 64.0);
  float f0 = floor(f);
  vec3 c = mix(cell(f0), cell(mod(f0 + 1.0, 64.0)), f - f0);
  gl_FragColor = vec4(c * 2.4, 1.0);
}`,
  })
}

/** The season outside, shared by the sky and the falling snow or rain. */
function skyUniforms() {
  return {
    uTime: { value: 0 },
    /** spring, summer, autumn, winter weights (campaign/weather.ts seasonWeights) */
    uSeason: { value: new THREE.Vector4(1, 0, 0, 0) },
  }
}

const SKY_NOISE = /* glsl */ `
float n_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(n_hash(i), n_hash(i + vec2(1, 0)), f.x), mix(n_hash(i + vec2(0, 1)), n_hash(i + vec2(1, 1)), f.x), f.y);
}
float n_fbm(vec2 p) { return n_noise(p) * 0.55 + n_noise(p * 2.1 + 3.7) * 0.3 + n_noise(p * 4.3 + 9.1) * 0.15; }`

/**
 * The sky out of the windows (Damon, 2026-12-20: "use actual skyboxes", "treat it like the upper floor of a
 * keep"): photographed skies from Poly Haven, sky only, one a season, blended by the season in the
 * campaign: winter a cold blue dusk, spring blue with cloud, summer bright blue, autumn gold under cloud
 * (tools/hall/prep_skies.py grades them). Looked up by the direction from the eye, so the sky stands at
 * infinity like any skybox; it turns very slowly, so the clouds drift past.
 */
function skyMaterial(u: ReturnType<typeof skyUniforms>): THREE.ShaderMaterial {
  const tl = new THREE.TextureLoader()
  const sky = (season: string) => {
    const t = tl.load(asset(`hall/sky_${season}.webp`))
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = 4
    return { value: t }
  }
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uSpring: sky('spring'), uSummer: sky('summer'), uAutumn: sky('autumn'), uWinter: sky('winter') },
    side: THREE.BackSide,
    fog: false,
    vertexShader: /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec4 uSeason;
uniform sampler2D uSpring;
uniform sampler2D uSummer;
uniform sampler2D uAutumn;
uniform sampler2D uWinter;
varying vec3 vW;
void main() {
  vec3 d = normalize(vW - cameraPosition);
  // the images run from the zenith down to 6 degrees below the horizon; from the upper floor of a keep
  // the windows look out over the haze, into the sky about 20 degrees up
  float el = asin(clamp(d.y, -1.0, 1.0)) + 0.35;
  // No seam where the angle wraps (Tarini's method): of two readings of the angle, one wrapping behind the
  // eye and one in front, each pixel takes the one that does not jump, so the GPU picks the right mip level.
  float a = atan(d.z, d.x) / 6.2831853 + 0.5 + uTime * 0.0006;
  float a1 = fract(a);
  float a2 = fract(a + 0.5) - 0.5;
  vec2 uv = vec2(fwidth(a1) <= fwidth(a2) + 1e-5 ? a1 : a2, clamp((el + 0.10472) / 1.67552, 0.002, 0.998));
  vec3 c = texture2D(uSpring, uv).rgb * uSeason.x + texture2D(uSummer, uv).rgb * uSeason.y
         + texture2D(uAutumn, uv).rgb * uSeason.z + texture2D(uWinter, uv).rgb * uSeason.w;
  gl_FragColor = vec4(c, 1.0);
}`,
  })
}

/**
 * Just outside the glass: snow drifting past in winter, light rain falling past in spring. Measured in
 * metres on the ring (`radius` and `height` world units, `metre` world units a metre).
 */
function fallMaterial(u: ReturnType<typeof skyUniforms>, radius: number, height: number, metre: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uSize: { value: new THREE.Vector2((Math.PI * 2 * radius) / metre, height / metre) } },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
varying vec3 vL;
void main() {
  // the angle round the ring is taken per pixel (fragment), so the strip where it wraps is not squeezed
  vL = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec4 uSeason;
uniform vec2 uSize;
varying vec3 vL;
${SKY_NOISE}
// one layer of flakes: cells of a metre / density, a flake wandering in each
float flakes(vec2 m, float density, float speed, float r, float seed) {
  vec2 p = m * density;
  p.y += uTime * speed * density;
  p.x += sin(uTime * 0.7 + p.y * 0.6 + seed) * 0.35;
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  vec2 j = vec2(n_hash(cell + seed), n_hash(cell + seed + 4.1)) - 0.5;
  float on = step(0.45, n_hash(cell + seed + 9.3));
  return on * smoothstep(r, r * 0.3, length(f - j * 0.6));
}
// one layer of rain: thin streaks falling fast
float streaks(vec2 m, float density, float speed, float seed) {
  vec2 p = vec2(m.x * density, m.y * 0.9 + uTime * speed);
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float x = n_hash(vec2(cell.x, seed));
  float on = step(0.55, n_hash(cell + seed));
  return on * smoothstep(0.05, 0.0, abs(f.x - x)) * smoothstep(0.0, 0.25, f.y) * smoothstep(0.75, 0.45, f.y);
}
void main() {
  vec2 vM = vec2((atan(vL.z, vL.x) / 6.2831853 + 0.5) * uSize.x, (vL.y + 0.5) * uSize.y);
  // fine flakes a centimetre or so across, in three layers drifting at different speeds
  // rain and snow only once their season holds the sky (the skies blend as a season turns; the weather does not)
  float snow = smoothstep(0.5, 0.8, uSeason.w) * (flakes(vM, 9.0, 0.25, 0.11, 1.0) + flakes(vM, 14.0, 0.19, 0.1, 7.0) * 0.75 + flakes(vM, 22.0, 0.15, 0.09, 13.0) * 0.5);
  float rain = smoothstep(0.5, 0.8, uSeason.x) * (streaks(vM, 7.0, 7.5, 2.0) + streaks(vM, 11.0, 6.0, 5.0) * 0.6);
  vec3 c = vec3(0.92, 0.95, 1.0) * snow * 0.75 + vec3(0.62, 0.68, 0.78) * rain * 0.35;
  gl_FragColor = vec4(c, 1.0);
}`,
  })
}

// ---- the models, loaded once and shared by every hall built after
const MODELS = [
  'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Window_Wide_Round', 'Window_Wide_Round1', 'Wall_BottomCover', 'Floor_UnevenBrick',
  'Torch_Metal', 'Bookcase_2', 'WeaponStand', 'Barrel', 'Crate_Wooden', 'Chest_Wood', 'Banner_Vertical_1',
  'Banner_Vertical_2', 'Shield_Metal', 'Shield_Wooden', 'CandleStick_Stand', 'Desk', 'Book_Open', 'Scroll_1', 'Parchment',
  'Chair_1', 'BookGroup_Medium_1', 'BookGroup_Medium_2', 'BookGroup_Medium_3',
  'BookGroup_Small_1', 'BookGroup_Small_2', 'Book_Stack_1', 'Wall_UnevenBrick_Door_Round', 'DoorFrame_Round_Brick', 'Door_2_Round',
] as const
type Model = (typeof MODELS)[number]
let kit: Promise<Map<Model, THREE.Object3D>> | null = null
function loadKit(): Promise<Map<Model, THREE.Object3D>> {
  if (!kit) {
    const loader = new GLTFLoader()
    loader.setPath(asset('hall/models/'))
    kit = Promise.all(MODELS.map((n) => loader.loadAsync(`${n}.gltf`).then((g) => [n, g.scene] as const))).then((all) => new Map(all))
  }
  return kit
}

/** The tops of Bookcase_2's shelves, in metres. */
const BOOKCASE_SHELVES = [0.36, 0.77, 1.15, 1.53, 1.92]

/** Where the torch's cup is, in the model's own metres (Torch_Metal: the wall plate lies at z = 0). */
const TORCH_CUP = new THREE.Vector3(0, 0.33, 0.276)

/**
 * Build the hall about a table whose working is the ellipse with half-axes `a` and `b` (world x and z)
 * round `centre`; the table top lies at `tableY`. Nothing of the room stands nearer the centre than
 * `reach` (the camera's path round the table). The caller owns the group: call `tickHall` each frame and
 * `disposeHall` when done.
 */
/** The table's wooden edge: the ellipse it closes round (world x and z radii) and the height of its top. */
export interface TableEdge {
  a: number
  b: number
  top: number
}

export function buildHall(centre: THREE.Vector2, a: number, b: number, tableY: number, reach: number, edge: TableEdge): THREE.Group {
  const hall = new THREE.Group()
  hall.name = 'hall'
  const M = Math.max(a, b) / TABLE_RADIUS_M

  // The table's edge: a raised rim, its skirt, and a brass binding, in oiled oak (Poly Haven, Dark Wood).
  // It closes round the water's edge and stands just above the water (Damon, 2026-12-20: "make the wooden
  // edge of the table match the edge of the water"), so the sea lies in the table like a basin.
  const H = edge.top - tableY
  const rimProfile = [
    [1.0, 0.0], [1.0, H - 0.045], [1.01, H], [1.05, H], [1.062, H - 0.045], [1.062, -1.0], [1.045, -1.25], [0.9, -1.25],
  ]
    .map(([r, y]) => new THREE.Vector2(r, y))
    // the lathe turns its faces and normals by the order of the points: from the skirt's foot round to the
    // inner face, they look out of the wood (the other way the top faced down and went black from above)
    .reverse()
  const tl = new THREE.TextureLoader()
  const wood = (f: string, srgb: boolean) => {
    const t = tl.load(asset(`hall/wood_${f}.jpg`))
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(10, 0.25)
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const oak = new THREE.MeshStandardMaterial({
    color: 0xe0c8b4,
    map: wood('diff', true),
    normalMap: wood('nor_gl', false),
    roughnessMap: wood('rough', false),
    roughness: 0.85,
    metalness: 0,
  })
  const rim = new THREE.Mesh(new THREE.LatheGeometry(rimProfile, 128), oak)
  rim.scale.set(edge.a, 1, edge.b)
  rim.position.set(centre.x, tableY, centre.y)
  rim.receiveShadow = true
  hall.add(rim)
  const brass = new THREE.MeshStandardMaterial({ color: 0x9a7430, roughness: 0.32, metalness: 1.0 })
  for (const [y0, y1] of [[H - 0.12, H - 0.02], [-0.98, -0.88]]) {
    const band = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(1.0655, y0), new THREE.Vector2(1.0655, y1)], 128), brass)
    band.scale.copy(rim.scale)
    band.position.copy(rim.position)
    hall.add(band)
  }
  const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), brass, 48)
  const m4 = new THREE.Matrix4()
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2
    m4.makeTranslation(centre.x + Math.cos(t) * edge.a * 1.068, tableY + H - 0.07, centre.y + Math.sin(t) * edge.b * 1.068)
    studs.setMatrixAt(i, m4)
  }
  hall.add(studs)

  // The room: a ring of wall pieces 2 m wide, its inner face beyond the camera's path.
  const floorY = tableY - 0.95 * M
  // a hall, not a closet: at least 2.8 table-widths out, and always beyond the camera's path
  const minR = Math.max(reach + 1.4 * M, 2.8 * TABLE_RADIUS_M * M)
  const N = Math.max(12, Math.ceil((Math.PI * 2 * minR) / (2 * M)))
  const apothem = M / Math.tan(Math.PI / N)
  const light: HallLight = {
    lights: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
    glowPos: { value: new THREE.Vector3(centre.x, tableY + 0.6 * M, centre.y) },
    glowCol: { value: new THREE.Color() },
    metre: { value: M },
    fire: { value: FIRE.clone() },
    ambient: { value: new THREE.Color(0.02, 0.022, 0.03) },
    window: { value: new THREE.Color(0.6, 0.7, 0.85) },
  }
  const torches: { pos: THREE.Vector3; phase: number }[] = []
  const flames = new THREE.Mesh(new THREE.BufferGeometry(), flameMaterial())
  flames.frustumCulled = false
  flames.renderOrder = 5
  hall.add(flames)
  hall.userData = { light, torches, flames, M, centre: centre.clone(), tableY, reach }

  const room = new THREE.Group()
  room.name = 'room'
  hall.add(room)
  // Outside the windows (Damon, 2026-12-20): the season's sky, a ring round the hall beyond its walls, and
  // just outside the glass the snow or rain falling past. Both follow the season in the campaign.
  const outside = skyUniforms()
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), skyMaterial(outside))
  sky.scale.set(apothem + 2.5 * M, 9 * M, apothem + 2.5 * M)
  sky.position.set(centre.x, floorY + 4.5 * M, centre.y)
  hall.add(sky)
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), fallMaterial(outside, apothem + 0.6 * M, 7 * M, M))
  fall.scale.set(apothem + 0.6 * M, 7 * M, apothem + 0.6 * M)
  fall.position.set(centre.x, floorY + 3.5 * M, centre.y)
  fall.renderOrder = 4
  hall.add(fall)
  hall.userData.outside = outside
  // furnished once the kit has loaded; the loading screen waits on this (renderer.ts, prepare)
  hall.userData.ready = loadKit().then((models) => {
    if (hall.userData.disposed) return
    const shared = new Map<string, THREE.MeshStandardMaterial>()
    const place = (name: Model, x: number, y: number, z: number, rotY: number, scale = 1): THREE.Object3D => {
      // SkeletonUtils.clone: a rigged model (the chest) must be bound to its own bones, not the original's
      const o = cloneSkinned(models.get(name)!)
      o.traverse((c) => {
        const mesh = c as THREE.Mesh
        if (!mesh.isMesh) return
        const src = mesh.material as THREE.MeshStandardMaterial
        if (!shared.has(src.name)) shared.set(src.name, hallLit(src, light))
        mesh.material = shared.get(src.name)!
      })
      o.position.set(x, y, z)
      o.rotation.y = rotY
      o.scale.setScalar(M * scale)
      room.add(o)
      return o
    }
    // a point on the ring: `along` metres along the wall from its centre, `out` metres in from its face
    const onWall = (i: number, along: number, up: number, out: number) => {
      const t = (i / N) * Math.PI * 2
      const inward = new THREE.Vector2(-Math.cos(t), -Math.sin(t))
      const side = new THREE.Vector2(-Math.sin(t), Math.cos(t))
      const r = apothem - out * M
      return {
        x: centre.x + Math.cos(t) * r + side.x * along * M,
        y: floorY + up * M,
        z: centre.y + Math.sin(t) * r + side.y * along * M,
        rot: Math.atan2(inward.x, inward.y),
      }
    }

    // the floor: stone flags under the whole room
    const flag = models.get('Floor_UnevenBrick')!.children[0] as THREE.Mesh
    const flagMat = hallLit(flag.material as THREE.MeshStandardMaterial, light)
    const span = Math.ceil(apothem / (2 * M)) + 1
    const floor = new THREE.InstancedMesh(flag.geometry, flagMat, (2 * span) ** 2)
    let k = 0
    for (let ix = -span; ix < span; ix++)
      for (let iz = -span; iz < span; iz++) {
        m4.compose(
          new THREE.Vector3(centre.x + (ix + 0.5) * 2 * M, floorY, centre.y + (iz + 0.5) * 2 * M),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((ix * 7 + iz * 3) % 4) * (Math.PI / 2)),
          new THREE.Vector3(M, M, M),
        )
        floor.setMatrixAt(k++, m4)
      }
    room.add(floor)

    // The way in: an arched door in the far wall, the one the resting camera looks at over the table
    // (REST_VIEW looks from +z, so the far wall lies toward -z), on a bookcase bay between two torches.
    let door = Math.round(0.75 * N) % N
    if (door % 2 === 0) door = (door + 1) % N
    // windows on the lower storey too, so the night outside is seen from the table: every third bookcase bay
    const lowWindow = (i: number) => i % 2 === 1 && i !== door && ((i - 1) / 2) % 3 === 1
    const highWindow = (i: number) => i % 3 === 1
    const windows: THREE.Vector3[] = []

    // the walls, two storeys, with tall windows here and there and the door
    for (let i = 0; i < N; i++) {
      const w = onWall(i, 0, 0, 0)
      if (i === door) {
        place('Wall_UnevenBrick_Door_Round', w.x, w.y, w.z, w.rot)
        place('DoorFrame_Round_Brick', w.x, w.y, w.z, w.rot)
        // the leaf is hung at its left edge (Door_2_Round: x from 0 to 1.07 m); the opening is 1.3 m wide
        const leaf = onWall(i, -0.62, 0, 0)
        const d = place('Door_2_Round', leaf.x, leaf.y, leaf.z, leaf.rot)
        d.scale.x *= 1.17
      } else if (lowWindow(i)) {
        place('Wall_UnevenBrick_Window_Wide_Round', w.x, w.y, w.z, w.rot)
        place('Window_Wide_Round1', w.x, w.y, w.z, w.rot)
        const m = onWall(i, 0, 1.9, 0.6)
        windows.push(new THREE.Vector3(m.x, m.y, m.z))
      } else {
        place('Wall_UnevenBrick_Straight', w.x, w.y, w.z, w.rot)
      }
      place('Wall_BottomCover', w.x, w.y, w.z, w.rot)
      if (highWindow(i)) {
        place('Wall_UnevenBrick_Window_Wide_Round', w.x, w.y + 3.12 * M, w.z, w.rot)
        place('Window_Wide_Round1', w.x, w.y + 3.12 * M, w.z, w.rot)
      } else place('Wall_UnevenBrick_Straight', w.x, w.y + 3.12 * M, w.z, w.rot)
    }
    hall.userData.windows = windows

    // the bays, in turn: a torch over arms or stores, then a bookcase under a banner
    const stores: Model[][] = [['WeaponStand'], ['Barrel', 'Crate_Wooden'], ['Chest_Wood'], ['Desk'], ['CandleStick_Stand', 'Barrel']]
    for (let i = 0; i < N; i++) {
      if (i % 2 === 0) {
        const t = onWall(i, 0, 2.05, 0.31)
        const torch = place('Torch_Metal', t.x, t.y, t.z, t.rot)
        torch.updateMatrixWorld(true)
        const cup = TORCH_CUP.clone().applyMatrix4(torch.matrixWorld)
        torches.push({ pos: cup, phase: (i * 0.618) % 1 })
        const set = stores[(i / 2) % stores.length]
        if (set[0] === 'WeaponStand') {
          const s = onWall(i, 0, 0, 0.31 + 0.5)
          place('WeaponStand', s.x, s.y, s.z, s.rot)
        } else if (set[0] === 'Desk') {
          const d = onWall(i, 0, 0, 0.31 + 0.4)
          place('Desk', d.x, d.y, d.z, d.rot)
          const top = onWall(i, -0.35, 0.84, 0.31 + 0.42)
          place('Book_Open', top.x, top.y, top.z, top.rot + 0.2)
          const sc = onWall(i, 0.4, 0.84, 0.31 + 0.35)
          place('Scroll_1', sc.x, sc.y, sc.z, sc.rot + 1.2)
          const pa = onWall(i, 0.1, 0.84, 0.31 + 0.55)
          place('Parchment', pa.x, pa.y, pa.z, pa.rot - 0.3)
          const ch = onWall(i, 0.1, 0, 0.31 + 1.05)
          place('Chair_1', ch.x, ch.y, ch.z, ch.rot + Math.PI + 0.25)
        } else if (set[0] === 'Chest_Wood') {
          const c = onWall(i, 0, 0, 0.31 + 0.4)
          place('Chest_Wood', c.x, c.y, c.z, c.rot)
          const s1 = onWall(i, -0.75, 1.45, 0.31)
          place('Shield_Metal', s1.x, s1.y, s1.z, s1.rot)
          const s2 = onWall(i, 0.75, 1.45, 0.31)
          place('Shield_Wooden', s2.x, s2.y, s2.z, s2.rot)
        } else {
          set.forEach((n, j) => {
            const p = onWall(i, j ? 0.55 : -0.45, 0, 0.31 + 0.42)
            place(n, p.x, p.y, p.z, p.rot + j * 0.5)
          })
        }
      } else if (i === door || lowWindow(i)) {
        // the door and the windows stand clear; a banner hangs over them where the wall above is blank
        if (!highWindow(i)) {
          const bn = onWall(i, 0, 3.4, 0.31 + 0.06)
          place('Banner_Vertical_1', bn.x, bn.y, bn.z, bn.rot)
        }
      } else {
        const bc = onWall(i, 0, 0, 0.31 + 0.22)
        place('Bookcase_2', bc.x, bc.y, bc.z, bc.rot)
        // its shelves (Bookcase_2's boards stand at these heights), each with books, some left half empty
        const groups: Model[] = ['BookGroup_Medium_1', 'BookGroup_Medium_2', 'BookGroup_Medium_3']
        BOOKCASE_SHELVES.forEach((h, j) => {
          const pick = (i * 3 + j * 5) % 7
          if (pick === 6) {
            const st = onWall(i, -0.35, h, 0.31 + 0.22)
            place('Book_Stack_1', st.x, st.y, st.z, st.rot + 0.4)
            const sm = onWall(i, 0.4, h, 0.31 + 0.22)
            place('BookGroup_Small_1', sm.x, sm.y, sm.z, sm.rot)
          } else {
            const along = pick % 2 ? 0.08 : -0.06
            const g = onWall(i, along, h, 0.31 + 0.24)
            place(groups[pick % 3], g.x, g.y, g.z, g.rot, pick === 4 ? 0.9 : 1)
            if (pick === 2) {
              const sm = onWall(i, -0.55, h, 0.31 + 0.22)
              place('BookGroup_Small_2', sm.x, sm.y, sm.z, sm.rot)
            }
          }
        })
        if (!highWindow(i)) {
          const bn = onWall(i, 0, 3.4, 0.31 + 0.06)
          place(i % 4 === 1 ? 'Banner_Vertical_1' : 'Banner_Vertical_2', bn.x, bn.y, bn.z, bn.rot)
        }
      }
    }

    // the flames, one quad each, in the torches' cups
    const n = torches.length
    const pos = new Float32Array(n * 4 * 3)
    const corner = new Float32Array(n * 4 * 2)
    const phase = new Float32Array(n * 4)
    const size = new Float32Array(n * 4)
    const index: number[] = []
    torches.forEach((t, i) => {
      ;[[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], j) => {
        pos.set([t.pos.x, t.pos.y, t.pos.z], (i * 4 + j) * 3)
        corner.set([u, v], (i * 4 + j) * 2)
        phase[i * 4 + j] = t.phase
        size[i * 4 + j] = 0.62 * M
      })
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
    })
    const g = flames.geometry
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('corner', new THREE.BufferAttribute(corner, 2))
    g.setAttribute('phase', new THREE.BufferAttribute(phase, 1))
    g.setAttribute('size', new THREE.BufferAttribute(size, 1))
    g.setIndex(index)
  })
  return hall
}

/**
 * Each frame: the torches flicker, and the illusion's light on the room follows the map's (`glow`, the
 * colour renderer.illusionLight gives).
 */
export function tickHall(hall: THREE.Group, t: number, glow: THREE.Color, season: THREE.Vector4): void {
  const { light, torches, flames } = hall.userData as {
    light: HallLight
    torches: { pos: THREE.Vector3; phase: number }[]
    flames: THREE.Mesh
  }
  ;(flames.material as THREE.ShaderMaterial).uniforms.uTime.value = t
  const windows = (hall.userData.windows ?? []) as THREE.Vector3[]
  for (let i = 0; i < MAX_LIGHTS; i++) {
    const tor = torches[i]
    const v = light.lights.value[i]
    if (!tor) {
      const w = windows[i - torches.length]
      if (w) v.set(w.x, w.y, w.z, -2.2)
      else v.w = 0
      continue
    }
    const p = tor.phase * 40
    const flicker = 0.82 + 0.1 * Math.sin(t * 9.1 + p) + 0.06 * Math.sin(t * 23.7 + p * 2.3) + 0.04 * Math.sin(t * 3.3 + p)
    // the light stands a little above and out from the cup, where the flame is
    v.set(tor.pos.x, tor.pos.y + 0.25 * light.metre.value, tor.pos.z, 4.5 * flicker)
  }
  light.glowCol.value.copy(glow).multiplyScalar(0.3)
  // the season outside turns over a few seconds, as the light on the table does
  const out = hall.userData.outside as ReturnType<typeof skyUniforms> | undefined
  if (out) {
    out.uTime.value = t
    out.uSeason.value.lerp(season, 0.02)
    const s = out.uSeason.value
    light.window.value
      .setRGB(0, 0, 0)
      .add(DAY.spring.clone().multiplyScalar(s.x))
      .add(DAY.summer.clone().multiplyScalar(s.y))
      .add(DAY.autumn.clone().multiplyScalar(s.z))
      .add(DAY.winter.clone().multiplyScalar(s.w))
  }
}

/** The colour of the day at the windows, by season. */
const DAY = {
  spring: new THREE.Color(0.55, 0.65, 0.8),
  summer: new THREE.Color(1.0, 0.95, 0.84),
  autumn: new THREE.Color(1.0, 0.72, 0.42),
  winter: new THREE.Color(0.62, 0.74, 0.96),
}

/** How far out the hall's walls stand: rebuild when the camera's path needs more room, or far less. */
export function hallReach(hall: THREE.Group): number {
  return hall.userData.reach as number
}

/** Free everything `buildHall` made (the shared kit models stay loaded). */
export function disposeHall(hall: THREE.Group): void {
  hall.userData.disposed = true
  const seen = new Set<THREE.Material>()
  hall.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mat = mesh.material as THREE.Material
    // the kit's geometry is shared with the loaded models: only what the hall made itself is freed
    if (o.parent?.name === 'hall') mesh.geometry.dispose()
    if (mat && !seen.has(mat)) {
      seen.add(mat)
      // the rim's wood and the flame sheet were loaded by this hall; the kit's own maps stay with the kit
      if (o.parent?.name === 'hall') for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose()
      // the flame sheet and the skies
      for (const u of Object.values((mat as THREE.ShaderMaterial).uniforms ?? {})) if (u.value instanceof THREE.Texture) u.value.dispose()
      mat.dispose()
    }
  })
}
