import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { GradeShader } from './gradePass'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Campaign, Heraldry, Hex } from '../campaign/types'
import { calendarOf, frontsAt, seasonalAnomaly, seasonWeights, weatherMap } from '../campaign/weather'
import { asset } from '../campaign/assets'
import { allSites, objectiveOf } from '../campaign/oblivion'
import { SITES } from '../campaign/sites'
import { TILES } from './catalog'
import { layCities } from './citylayout'
import { markWindowFaces } from './windows'
import { DIRECTIONS, fromWorld, key, toWorld } from './hexgrid'
import { createTableMaterial, createWorkingMaterial, TABLE_RIM, WATER_EDGE } from './tableMaterial'
import { buildHall, disposeHall, hallReach, tickHall, type TableEdge } from './hall'
import { climate, createCoastDepthMaterial, createTerrainMaterial, FAMILY, MM, political, season, stage } from './terrainMaterial'
import { flagTime, makeClothFlag } from './flags'
import { WeatherLayer } from './weatherLayer'
import { CELL_REACH, CELL_SEA, CELL_SELECTED, createWaterMaterial, hexSheet } from './waterMaterial'

/** Water levels in print mm (see waterMaterial.ts). */
/** Open ocean in the tile catalogue: kept in the campaign's data, never drawn. */
const OCEAN_TILE = 'AO01'
const RIVER_WATER_MM = 0.62
const SEA_WATER_MM = 1.15
const INDEPENDENT = '#d9822b' // Mighty Empires independent flags are orange (p13)

export interface WorldView {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  /** Hexes to pulse gold (capital tiles while capitals are being chosen). */
  highlight: ReadonlySet<string>
}

/** How the table is shown (the rail's switches). */
export interface WorldOptions {
  clouds: boolean
  labels: boolean
}

interface Instance {
  q: number
  r: number
  rot: number
  hexId: string | null
  /** the order the tile was laid in (land first, as the map was drawn; then the sea) */
  order: number
}

/** Paint family from the tile catalogue (docs/tiles/hexton-tiles.md). */
function familyOf(code: string): number {
  const t = TILES[code]
  if (!t) return FAMILY.land
  if (t.category === 'Agriculture') return FAMILY.farm
  if (t.settlement.includes('fortress')) return FAMILY.fortress
  if (t.settlement.length || t.wall || t.cityPart) return FAMILY.settlement
  if (t.pack === 'highland') return FAMILY.highland
  if (t.special === 'swamp') return FAMILY.marsh
  if (t.pack === 'coastal' || t.pack === 'sea' || t.special === 'riverEnd') return FAMILY.coast
  if (t.category === 'Woodlands') return FAMILY.forest
  return FAMILY.land
}

/** A tile with no river, coast, sea or marsh edge: towns, farms and forts on dry land. */
function isDry(code: string): boolean {
  const t = TILES[code]
  return !!t && t.edges.every((e) => e === 'Plain' || e === 'Forest' || e === 'Hill' || e === 'Mountain')
}

function waterMm(code: string): number {
  const t = TILES[code]
  if ((t?.settlement.length || t?.wall || t?.cityPart) && isDry(code)) return 0
  // a city's docks stand in the sea as a coast tile does: cut at the coast line, the ocean sheet over the rest
  if (t?.cityPart === 'docks') return SEA_WATER_MM
  return t && (t.pack === 'sea' || t.pack === 'coastal' || t.special === 'riverEnd') ? SEA_WATER_MM : RIVER_WATER_MM
}

/** How far the illusion of the world floats above the table (tile radii). */
const TABLE_DROP = 0.9
/** How far above the water ground must rise to stand as land at the coast, print mm (bakeShore). */
const LAND_LIFT_MM = 0.25

/** What the loading screen says is being done (LoadingScreen.tsx). */
export type LoadStage = 'map' | 'tiles' | 'shore' | 'light'
// the next frame, or a moment if the page is hidden (a hidden page draws no frames, and loading goes on)
const nextFrame = () =>
  new Promise<void>((r) => {
    requestAnimationFrame(() => r())
    window.setTimeout(r, 60)
  })
/** How long a tile takes to fall onto the table while the map is laid. */
const LAND_MS = 420
const RIM_BLUE = new THREE.Color(0.45, 0.72, 1.0)
/**
 * The resting view (docs/CRITIQUE-2.md, problem 2): low and oblique, looking across the world to the far
 * rim of the table and the dark hall behind it, not down on it like a surveyor. The plan view is something
 * the player pulls up to.
 */
const REST_VIEW = new THREE.Vector3(0, 0.43, 0.9).normalize()

/** Tiles nearer the camera than this (in tile radii) are drawn with their full-detail mesh. */
const HI_RANGE = 6

interface TileGroup {
  code: string
  items: Instance[]
  matrices: THREE.Matrix4[]
  centres: THREE.Vector3[]
  /** per item: owner colour (rgb) and state (owned, selected, highlighted, spare) */
  owner: Float32Array
  state: Float32Array
  /** per item: roof colour (sRGB) for held hexes; weather (fresh snow, cloud, wet) */
  roof: Float32Array
  weather: Float32Array
  /** per item: which of the tile's six edges are a realm's frontier (6-bit mask, in the tile's own edge order) */
  edges: Float32Array
  lo: THREE.InstancedMesh
  hi: THREE.InstancedMesh | null
  loSlots: number[]
  hiSlots: number[]
}

export class WorldRenderer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400)
  readonly controls: MapControls
  private readonly loader = new GLTFLoader()
  private readonly loGeo = new Map<string, THREE.BufferGeometry>()
  private readonly hiGeo = new Map<string, THREE.BufferGeometry>()
  private readonly terrain = new THREE.Group()
  private readonly markers = new THREE.Group()
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>()
  private readonly water = createWaterMaterial()
  private readonly groups = new Map<string, TileGroup>()
  private lodFrom = new THREE.Vector3(Infinity, 0, 0)
  private readonly sun = new THREE.DirectionalLight(0xffe2b8, 2.4)
  private readonly hemi = new THREE.HemisphereLight(0xc9b58f, 0x2a2018, 0.3)
  private readonly weatherLayer = new WeatherLayer()
  private readonly weatherSun = new THREE.Vector3()
  private readonly weatherSunCol = new THREE.Color()
  private readonly weatherFill = new THREE.Color()
  private readonly chart = createTableMaterial()
  /** The sea bed under every water sheet. */
  private readonly underglow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.02, 0.035) })
  private motes: THREE.Points | null = null
  /** Chimney smoke over held towns: the foundries of the Iron Kingdoms are on the map, not only round it. */
  private readonly smokeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 800 } },
    vertexShader: `uniform float uTime; uniform float uScale; attribute vec3 aInfo; varying float vA; varying float vDark;
void main() {
  float k = fract(aInfo.x + uTime * (0.07 + 0.05 * aInfo.y));
  vec3 p = position;
  p.y += k * aInfo.z;
  p.x += k * k * aInfo.z * 0.55 + sin(uTime * 0.6 + aInfo.x * 30.0) * 0.02 * k;      // the westerly carries it
  p.z += (aInfo.y - 0.5) * 0.12 * k;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min((0.05 + 0.16 * k) * uScale / -mv.z, 40.0);
  vA = smoothstep(0.0, 0.1, k) * (1.0 - k) * 0.5;
  vDark = aInfo.z;
}`,
    fragmentShader: `varying float vA; varying float vDark;
void main() {
  float a = (1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5))) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.16, 0.145, 0.13), vec3(0.05, 0.045, 0.04), smoothstep(0.5, 1.0, vDark)), a);
}`,
    transparent: true,
    depthWrite: false,
  })
  private readonly moteMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 800 } },
    vertexShader: `uniform float uTime; uniform float uScale; attribute float aSeed; varying float vA;
void main() {
  float k = fract(aSeed * 7.31 + uTime * (0.025 + 0.03 * aSeed));
  vec3 p = position;
  p.y = mix(${(-TABLE_DROP).toFixed(2)}, 0.9, k);
  p.x += sin(uTime * 0.4 + aSeed * 40.0) * 0.12;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min((0.018 + 0.02 * aSeed) * uScale / -mv.z, 6.0);
  vA = smoothstep(0.0, 0.15, k) * (1.0 - smoothstep(0.6, 1.0, k));
}`,
    fragmentShader: `varying float vA;
void main() {
  float a = (1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5))) * vA;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vec3(0.3, 0.8, 1.3) * a, a);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  private readonly composer: EffectComposer
  private readonly labelRenderer = new CSS2DRenderer()
  private readonly labels = new THREE.Group()
  /** Glowing rings (the army to move, a battle being fought): one pulse for all of them. */
  private readonly ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.5, 0.1), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  private readonly shaft = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.1, 1.5), transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  /** Where each army's piece stands, and the march it is making across the table. */
  private readonly marches = new Map<string, { obj: THREE.Object3D | null; hexId: string; from: THREE.Vector3; to: THREE.Vector3; start: number }>()
  private marchesFor = ''
  private fly: { start: number; ms: number; fromT: THREE.Vector3; toT: THREE.Vector3; fromP: THREE.Vector3; toP: THREE.Vector3 } | null = null
  private lastDist = 0
  private readonly bloom: UnrealBloomPass
  private readonly grade: ShaderPass
  /** The light the season asks for, and the light on the table now (it follows over a couple of seconds). */
  private readonly lightGoal = { sun: new THREE.Color(0xfff1d0), fill: new THREE.Color(0xc9b58f), elevation: 58, intensity: 2.6, fillIntensity: 0.3, season: new THREE.Vector4(0, 1, 0, 0) }
  private readonly lightNow = { sun: new THREE.Color(0xfff1d0), fill: new THREE.Color(0xc9b58f), elevation: 58, intensity: 2.6, fillIntensity: 0.3 }
  private lightSet = false
  private lastT = 0
  private fitDistance = 40
  private readonly mapCentre = new THREE.Vector3()
  private builtFor = ''
  /** Fleets and Foundries cities (citylayout.ts): the tile drawn on each city, wall and docks cell, by "q,r". */
  private cityShown = new Map<string, { tile: string; rot: number }>()
  /** Every cell drawn as part of a city (its hexes, walls and docks), to the city's id: painted as one town. */
  private cityCells = new Map<string, string>()
  private shownOf(h: Hex): { tile: string; rot: number } {
    return this.cityShown.get(h.id) ?? { tile: h.showTile, rot: h.showRot }
  }
  private view: WorldView | null = null
  private disposed = false
  private clock = new THREE.Clock()
  private raf = 0
  private framed = false
  private frameBox: THREE.Box3 | null = null
  private userMoved = false
  onReady: (() => void) | null = null
  /** How far the world is from ready, for the loading screen (LoadingScreen.tsx). */
  onProgress: ((stage: LoadStage, done: number, total: number) => void) | null = null
  /** Lightning has just struck somewhere on the map. */
  onLightning: (() => void) | null = null
  /** A tile has just been set down in the laying of the map. */
  onTileLaid: (() => void) | null = null
  /** The laying of the map (Mighty Empires' own ritual): tiles come down one after another. */
  private lay: { start: number; step: number; total: number; last: number } | null = null
  private layWanted = false
  private spinRate = 0.55
  private layCam: { target: THREE.Vector3; offset: THREE.Vector3 } | null = null
  private orbit = false
  private wasFlash = false

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.95
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(this.renderer.domElement)
    this.loader.setMeshoptDecoder(MeshoptDecoder)

    this.controls = new MapControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.screenSpacePanning = false
    this.controls.minDistance = 4
    this.controls.maxDistance = 60
    this.controls.maxPolarAngle = Math.PI * 0.455
    this.controls.minPolarAngle = 0.12
    // once the player pans, zooms or turns the map, stop refitting it on window resizes
    this.controls.addEventListener('start', () => {
      this.userMoved = true
      this.fly = null
    })
    this.ember.userData.shared = true
    this.shaft.userData.shared = true
    this.sigilGold.userData.shared = true
    this.sigilBlue.userData.shared = true
    this.smokeMat.userData.shared = true
    this.labelRenderer.domElement.className = 'world-labels'
    container.appendChild(this.labelRenderer.domElement)
    window.addEventListener('keydown', this.onKey)

    this.setupAtmosphere()

    // Post-processing (CRITIQUE 3.3): the scene is drawn to a multisampled half-float target, fires and
    // lamps bloom, then the grade pass, then OutputPass does the tone mapping and the sRGB conversion.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.6, 1.0)
    this.composer.addPass(this.bloom)
    this.grade = new ShaderPass(GradeShader)
    this.composer.addPass(this.grade)
    this.composer.addPass(new OutputPass())
    this.scene.add(this.terrain, this.markers, this.labels, this.weatherLayer.group)
    this.loop()
  }

  private setupAtmosphere(): void {
    // A dark room: the camera looks down at a table under a lamp, so there is no sky.
    this.scene.background = new THREE.Color(0x0e0c0a)

    // Image-based light from a small gradient room: warm on the key side, cool on the fill side, a dark
    // floor. Weak, so shadowed faces are allowed to go dark.
    const room = new THREE.Scene()
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float side = dot(normalize(d.xz + 1e-5), normalize(vec2(-0.57, 0.82))) * 0.5 + 0.5;   // toward the sun's side
  vec3 wall = mix(vec3(0.20, 0.27, 0.36), vec3(1.0, 0.78, 0.50), smoothstep(0.15, 0.9, side));
  vec3 c = mix(vec3(0.03, 0.025, 0.02), wall, smoothstep(-0.15, 0.35, d.y));
  c = mix(c, vec3(0.9, 0.82, 0.68), smoothstep(0.75, 1.0, d.y));                        // the lamp overhead
  gl_FragColor = vec4(c, 1.0);
}`,
      }),
    )
    room.add(shell)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(room, 0.04).texture
    this.scene.environmentIntensity = 0.3
    pmrem.dispose()
    shell.geometry.dispose()
    ;(shell.material as THREE.Material).dispose()

    // the dark of the room, so distance falls away (density is set to the size of the map in fitCamera)
    this.scene.fog = new THREE.FogExp2(0x10151b, 0.006)
    this.scene.add(this.hemi)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.sun, this.sun.target)
    this.placeSun()

    // The war table, and the working on it that conjures the world (tableMaterial.ts). The world is an
    // illusion standing in the air above it, so it throws light on the table, not a shadow.
    const table = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), this.chart)
    table.position.y = -TABLE_DROP
    this.scene.add(table)
    // the working itself stands just above the water, inside its edge
    this.working.renderOrder = 5
    this.scene.add(this.working)
  }

  /** Put the sun at the season's height over the map; it always shines from the same side. */
  private placeSun(): void {
    const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - this.lightNow.elevation), THREE.MathUtils.degToRad(215))
    this.sun.target.position.copy(this.mapCentre)
    this.sun.position.copy(this.mapCentre).addScaledVector(dir, this.sunReach)
  }

  resize(): void {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    const ratio = this.renderer.getPixelRatio()
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(w, h)
    this.labelRenderer.setSize(w, h)
    this.grade.uniforms.uTexel.value.set(1 / (w * ratio), 1 / (h * ratio))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (!this.userMoved) this.fitCamera()
  }

  private options: WorldOptions = { clouds: true, labels: true }

  setOptions(o: WorldOptions): void {
    this.options = { ...o }
    this.weatherLayer.setCloudsVisible(o.clouds)
  }

  /** Bring a hex to the middle of the view, keeping the height and angle of the camera. */
  flyToHex(hexId: string): void {
    const h = this.view?.campaign.hexes.find((x) => x.id === hexId)
    if (!h) return
    const w = toWorld(h)
    const target = new THREE.Vector3(w.x, 0, w.z)
    this.flyTo(target, this.camera.position.clone().add(target.clone().sub(this.controls.target)))
    this.userMoved = true
  }

  /**
   * Ease the camera to look at a point from `dist` away, keeping the side it looks from; `polar` sets how
   * low it looks (otherwise the present angle is kept).
   */
  private easeTo(at: THREE.Vector3, dist: number, ms: number, polar?: number): void {
    const off = this.camera.position.clone().sub(this.controls.target)
    const sph = new THREE.Spherical().setFromVector3(off)
    sph.radius = dist
    if (polar !== undefined) sph.phi = polar
    this.flyTo(at.clone(), at.clone().add(new THREE.Vector3().setFromSpherical(sph)), ms)
  }

  /** Where a realm lies: the middle of its land and how far it reaches. */
  private realmOf(c: Campaign, playerId: string): { at: THREE.Vector3; radius: number } | null {
    const land = c.hexes.filter((h) => h.owner === playerId).map((h) => toWorld(h))
    if (!land.length) return null
    const at = new THREE.Vector3()
    for (const w of land) at.add(new THREE.Vector3(w.x, 0, w.z))
    at.divideScalar(land.length)
    let radius = 1
    for (const w of land) radius = Math.max(radius, Math.hypot(w.x - at.x, w.z - at.z) + 1)
    return { at, radius }
  }

  private lightOn(at: THREE.Vector3, radius: number, strength: number, rest: number, holdMs: number, tint: [number, number, number]): void {
    stage.focus.value.x = at.x
    stage.focus.value.y = at.z
    stage.focus.value.z = radius
    stage.tint.value.set(...tint)
    this.focusGoal = strength
    this.focusRest = rest
    this.focusRelaxAt = performance.now() + holdMs
  }

  /**
   * Every change of state gets a beat in the scene (docs/CRITIQUE-2.md, problem 4 and section c 3-7):
   * the light and the camera go to the player whose turn begins, the camera eases to a chosen tile, drops
   * low on a battle under storm-light, the victor's colour floods out from the tile when the result is
   * recorded, and a band of light crosses the world when the month turns. Looks only.
   */
  private beats(was: WorldView | null, now: WorldView): void {
    const c = now.campaign
    const p = was?.campaign
    if (!p || p.id !== c.id || this.lay || !this.framed) return
    const hexAt = (id: string) => {
      const h = c.hexes.find((x) => x.id === id)
      if (!h) return null
      const w = toWorld(h)
      return new THREE.Vector3(w.x, 0, w.z)
    }
    const active = c.players[c.activePlayerIndex]
    const toRealm = (move: boolean) => {
      const realm = active && this.realmOf(c, active.id)
      if (!realm) return
      this.storm = false
      this.lightOn(realm.at, realm.radius, 1, 0.3, 3200, [1, 0.8, 0.5])
      if (move) this.easeTo(realm.at, Math.max(this.fitDistance * 0.62, realm.radius * 4), 1400)
    }
    const fight = c.pendingBattle?.hexId ?? null
    const fought = p.pendingBattle?.hexId ?? null
    if (fight && fight !== fought) {
      // battle joined: tickBeats sees it (also a battle already waiting when the table is opened)
    } else if (!fight && fought) {
      // the result: a held breath, the holder's colour floods out from the tile, then back up to the theatre
      const at = hexAt(fought)
      const holder = c.hexes.find((x) => x.id === fought)?.owner
      const arms = c.players.find((x) => x.id === holder)?.heraldry
      this.storm = false
      if (at) {
        const colour = new THREE.Color(arms ? arms.primary : '#e8c880').convertSRGBToLinear().multiplyScalar(2.2)
        const mat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        const mesh = new THREE.Mesh(new THREE.RingGeometry(0.80, 0.90, 6).rotateX(-Math.PI / 2), mat)
        mesh.position.set(at.x, 0.16, at.z)
        mesh.renderOrder = 7
        this.endFlood()
        this.scene.add(mesh)
        this.flood = { mesh, start: performance.now() + 500 }
        this.lightOn(at, 1.5, 1, 1, 1e12, arms ? [colour.r, colour.g, colour.b] : [1, 0.8, 0.5])
      }
      this.later.push({
        at: performance.now() + 2400,
        run: () => {
          this.showWholeMap()
          toRealm(false)
        },
      })
    } else if (!fight && (c.activePlayerIndex !== p.activePlayerIndex || c.round !== p.round)) {
      toRealm(true)
    } else if (!fight && now.selectedHexId && now.selectedHexId !== was?.selectedHexId) {
      // a tile is chosen: the camera eases to it
      // (after the moment a second press would make it an order: the tile must not slide from under it)
      const id = now.selectedHexId
      const at = hexAt(id)
      if (at)
        this.later.push({
          at: performance.now() + 430,
          run: () => {
            if (this.view?.selectedHexId !== id || this.view.campaign.pendingBattle) return
            const dist = this.camera.position.distanceTo(this.controls.target)
            this.easeTo(at, Math.min(dist, this.fitDistance * 0.6), 800)
          },
        })
    }
    if (c.round !== p.round && this.frameBox) {
      // the month turns: light crosses the whole illusion from one edge
      this.sweep = { start: performance.now(), from: this.frameBox.min.x - 5, to: this.frameBox.max.x + 5 }
    }
  }

  private endFlood(): void {
    if (!this.flood) return
    this.scene.remove(this.flood.mesh)
    this.flood.mesh.geometry.dispose()
    ;(this.flood.mesh.material as THREE.Material).dispose()
    this.flood = null
  }

  /** Each frame: the beats' lights ease to their goals and the timed parts run. */
  private tickBeats(dt: number, t: number): void {
    const nowMs = performance.now()
    // battle joined: down to the low view of the tile, under storm-light
    const c = this.view?.campaign
    const fight = c?.pendingBattle?.hexId ?? null
    if (this.framed && !this.lay && fight !== this.battleAt) {
      this.battleAt = fight
      const h = fight ? c!.hexes.find((x) => x.id === fight) : null
      if (h) {
        const w = toWorld(h)
        const at = new THREE.Vector3(w.x, 0, w.z)
        this.storm = true
        this.lightOn(at, 1.5, 1, 1, 1e12, [0.75, 0.85, 1.0])
        this.easeTo(at, 9, 1500, Math.PI * 0.42)
      }
    }
    if (this.later.length) {
      const due = this.later.filter((x) => x.at <= nowMs)
      this.later = this.later.filter((x) => x.at > nowMs)
      for (const x of due) x.run()
    }
    if (nowMs > this.focusRelaxAt) this.focusGoal = this.focusRest
    const f = stage.focus.value
    f.w += (this.focusGoal - f.w) * (1 - Math.exp(-dt / 0.45))
    if (this.storm) {
      // storm-light over the field: cold, restless
      const flick = 0.75 + 0.25 * Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1.3)
      stage.tint.value.set(0.75 * flick, 0.85 * flick, 1.0 * flick).multiplyScalar(1.6)
    }
    if (this.sweep) {
      const u = (nowMs - this.sweep.start) / 2800
      stage.sweep.value.set(THREE.MathUtils.lerp(this.sweep.from, this.sweep.to, u), Math.sin(Math.PI * THREE.MathUtils.clamp(u, 0, 1)))
      if (u >= 1) {
        stage.sweep.value.y = 0
        this.sweep = null
      }
    }
    if (this.flood) {
      const u = (nowMs - this.flood.start) / 1700
      if (u >= 1) this.endFlood()
      else if (u >= 0) {
        const e = 1 - (1 - u) * (1 - u)
        this.flood.mesh.scale.setScalar(1 + e * 3.4)
        ;(this.flood.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.9
        this.flood.mesh.visible = true
      } else this.flood.mesh.visible = false
    }
  }

  /** Move the camera to a new target and position over `ms`; any touch of the map cancels it. */
  flyTo(target: THREE.Vector3, position: THREE.Vector3, ms = 900): void {
    this.fly = { start: performance.now(), ms, fromT: this.controls.target.clone(), toT: target, fromP: this.camera.position.clone(), toP: position }
  }

  /** Back to the whole world on the table. */
  showWholeMap(): void {
    const t = this.controls.target.clone()
    const p = this.camera.position.clone()
    this.fitCamera()
    const toT = this.controls.target.clone()
    const toP = this.camera.position.clone()
    this.controls.target.copy(t)
    this.camera.position.copy(p)
    this.controls.update()
    this.flyTo(toT, toP)
  }

  /** Ask for the next map built to be laid tile by tile (a new campaign only). */
  layOnBuild(): void {
    this.layWanted = true
  }

  private beginLaying(total: number): void {
    this.layWanted = false
    // the conjuring (docs/CRITIQUE-2.md, section c 2): given time, since it happens once a campaign
    const step = Math.min(220, 11500 / Math.max(total, 1))
    this.lay = { start: performance.now() + 900, step, total, last: -1 }
    this.updateLod(true)
    // the camera starts close and low to one side, and comes round to the resting view as the last tile seats
    this.fitCamera()
    this.layCam = { target: this.controls.target.clone(), offset: this.camera.position.clone().sub(this.controls.target) }
    this.markers.visible = false
    this.labels.visible = false
    // the sea is there already; rivers and lakes come with the finished map
    for (const o of this.terrain.children) {
      if (o.userData.inland) o.visible = false
      if (o.userData.cover) o.visible = true
    }
    // the camera comes down over the table as the map is laid
    const toT = this.controls.target.clone()
    const toP = this.camera.position.clone()
    this.camera.position.copy(toT).add(toP.clone().sub(toT).multiplyScalar(1.3))
    this.controls.update()
    this.flyTo(toT, toP, total * step + 1200)
    const skip = () => this.finishLaying()
    window.addEventListener('keydown', skip, { once: true })
    this.renderer.domElement.addEventListener('pointerdown', skip, { once: true })
  }

  /** The campaign whose shore field is baked (null: to be baked once the tiles stand). */
  private shoreFor: string | null = null
  /** The scene's answers to the players (beats): what is waiting to happen, and the lights' goals. */
  private later: { at: number; run: () => void }[] = []
  private focusGoal = 0
  private focusRest = 0
  private focusRelaxAt = 0
  private storm = false
  private sweep: { start: number; from: number; to: number } | null = null
  private flood: { mesh: THREE.Mesh; start: number } | null = null
  private battleAt: string | null = null
  private bare = false
  private flashNow = 0
  /** How far from the map's centre the sun stands (fitShadow). */
  private sunReach = 50
  private hoverHex: string | null = null
  private readonly sigilGold = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.0, 0.25), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  private readonly sigilBlue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.1, 1.6), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  private readonly labelAt = new THREE.Vector3()
  private dockGoal = 0
  private dockNow = 0
  private dockSig = ''
  /** The hall round the table (hall.ts). */
  private hall: THREE.Group | null = null
  /** What the hall is built round; it is (re)built once the camera's path is known (fitCamera). */
  private hallArgs: { centre: THREE.Vector2; a: number; b: number; tableY: number; edge: TableEdge } | null = null
  private readonly hallGlow = new THREE.Color()
  /** The rings and script of the working, above the water inside its edge (tableMaterial.ts). */
  private readonly working = new THREE.Mesh(new THREE.RingGeometry(0.72, WATER_EDGE + 0.005, 256, 1).rotateX(-Math.PI / 2), createWorkingMaterial(this.chart))
  /** The season out of the hall's windows: spring, summer, autumn, winter weights. Spring until a campaign says. */
  private readonly hallSeason = new THREE.Vector4(1, 0, 0, 0)
  private shoreTex: THREE.DataTexture | null = null

  /**
   * The shore field: for every point of the sea, how far it is from dry land. The tiles are drawn once
   * from straight above into a height map (the depth cache of the Crest ocean system: the terrain "from a
   * top-down orthographic view"), the height is cut at the water level into land and sea, and a distance
   * transform gives the way to the nearest land (and, on land, the way to the sea, below zero). The water shader reads it so the swell dies as it comes
   * in, rollers run along the real coast and the sea thins out on the beach.
   */
  private bakeShore(c: Campaign): void {
    const box = new THREE.Box3()
    for (const h of [...c.hexes, ...c.sea.filter((t) => t.tile !== OCEAN_TILE)]) {
      const w = toWorld(h)
      box.expandByPoint(new THREE.Vector3(w.x - 3.5, 0, w.z - 3.5))
      box.expandByPoint(new THREE.Vector3(w.x + 3.5, 0, w.z + 3.5))
    }
    const mid = box.getCenter(new THREE.Vector3())
    const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
    const N = 1024
    const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, 30)
    cam.position.set(mid.x, 15, mid.z)
    cam.up.set(0, 0, -1)
    cam.lookAt(mid.x, 0, mid.z)
    cam.layers.set(3)
    const height = new THREE.ShaderMaterial({
      vertexShader: `varying float vY;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  vec4 w = modelMatrix * p;
  vY = w.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `varying float vY;\nvoid main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
      side: THREE.DoubleSide,
    })
    const tiles = this.tileMeshes()
    tiles.forEach((m) => m.layers.enable(3))
    const target = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true })
    const r = this.renderer
    const before = { target: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), background: this.scene.background, override: this.scene.overrideMaterial }
    this.scene.background = null
    this.scene.overrideMaterial = height
    r.setRenderTarget(target)
    r.setClearColor(new THREE.Color(-1, 0, 0), 1)
    r.clear()
    r.render(this.scene, cam)
    const px = new Float32Array(N * N * 4)
    r.readRenderTargetPixels(target, 0, 0, N, N, px)
    // the same height map ends the rain on the ground (weatherLayer.ts)
    this.weatherLayer.setGround(px, N, mid.x - size / 2, mid.z - size / 2, size)
    r.setRenderTarget(before.target)
    r.setClearColor(before.color, before.alpha)
    this.scene.background = before.background
    this.scene.overrideMaterial = before.override
    tiles.forEach((m) => m.layers.disable(3))
    target.dispose()
    height.dispose()
    // Land is the ground joined to the board's dry-land tiles (Damon, 2026-12-20: "HARD CUT the tiles at
    // their coast lines"; "all of the bits you're leaving behind ... are wave texture"). Coast tiles model
    // their sea with waves and surf in relief whose crests stand above the water, so a cut by height alone
    // leaves them in the sea as broken strips. Ground stands as land only where it rises a little above
    // the water and is joined, pixel to pixel, to a board tile that is not a coast tile (those carry no
    // modelled sea); everything else on a coast tile is sea, and is not drawn (terrainMaterial.ts).
    const seaY = SEA_WATER_MM * MM
    const landY = seaY + LAND_LIFT_MM * MM
    const FAR = 1e6
    const d = new Float32Array(N * N)
    {
      const dry = new Set(c.hexes.filter((h) => familyOf(this.shownOf(h).tile) !== FAMILY.coast).map((h) => key(h.q, h.r)))
      const x0 = mid.x - size / 2
      const z0 = mid.z + size / 2
      const unitPx = size / N
      const joined = new Uint8Array(N * N)
      const stack: number[] = []
      for (let i = 0; i < N * N; i++) {
        if (px[i * 4] <= landY) continue
        const a = fromWorld(x0 + ((i % N) + 0.5) * unitPx, z0 - (Math.floor(i / N) + 0.5) * unitPx)
        if (dry.has(key(a.q, a.r))) {
          joined[i] = 1
          stack.push(i)
        }
      }
      while (stack.length) {
        const i = stack.pop()!
        const x = i % N
        const y = (i - x) / N
        for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, y > 0 ? i - N : -1, y < N - 1 ? i + N : -1]) {
          if (j < 0 || joined[j] || px[j * 4] <= landY) continue
          joined[j] = 1
          stack.push(j)
        }
      }
      for (let i = 0; i < N * N; i++) d[i] = joined[i] ? 0 : FAR
    }
    // the way from each sea pixel to the nearest land, by a two-pass chamfer distance transform (weights 1
    // and root 2)
    const D = Math.SQRT2
    const spread = (d: Float32Array) => {
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = y * N + x
          let v = d[i]
          if (x > 0) v = Math.min(v, d[i - 1] + 1)
          if (y > 0) {
            v = Math.min(v, d[i - N] + 1)
            if (x > 0) v = Math.min(v, d[i - N - 1] + D)
            if (x < N - 1) v = Math.min(v, d[i - N + 1] + D)
          }
          d[i] = v
        }
      for (let y = N - 1; y >= 0; y--)
        for (let x = N - 1; x >= 0; x--) {
          const i = y * N + x
          let v = d[i]
          if (x < N - 1) v = Math.min(v, d[i + 1] + 1)
          if (y < N - 1) {
            v = Math.min(v, d[i + N] + 1)
            if (x < N - 1) v = Math.min(v, d[i + N + 1] + D)
            if (x > 0) v = Math.min(v, d[i + N - 1] + D)
          }
          d[i] = v
        }
    }
    spread(d)
    const unit = size / N
    // and on land, the way to the sea, as a negative number: the sea proper, not the low seam between two
    // tiles of land, which is under the waterline but a hair wide
    const inland = new Float32Array(N * N)
    for (let i = 0; i < N * N; i++) inland[i] = d[i] * unit > 0.09 ? 0 : FAR
    spread(inland)
    for (let i = 0; i < N * N; i++) d[i] = d[i] > 0 ? d[i] : -inland[i]
    // in tile radii, smoothed a little so the rollers do not show the pixels of the coast
    const out = new Uint16Array(N * N)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let sum = 0
        let n = 0
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx
            const yy = y + dy
            if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue
            sum += Math.max(-4, Math.min(d[yy * N + xx] * unit, 4))
            n++
          }
        out[y * N + x] = THREE.DataUtils.toHalfFloat(sum / n)
      }
    this.shoreTex?.dispose()
    const tex = new THREE.DataTexture(out, N, N, THREE.RedFormat, THREE.HalfFloatType)
    tex.minFilter = tex.magFilter = THREE.LinearFilter
    tex.needsUpdate = true
    this.shoreTex = tex
    const u = this.water.userData.uniforms
    u.uShore.value = tex
    // the picture's left edge is the west, and its bottom row the south (the camera's up is north)
    u.uShoreBox.value.set(mid.x - size / 2, mid.z + size / 2, 1 / size, 1 / size)
    for (const m of this.materials.values()) {
      const tu = m.userData.uniforms
      if (tu.uShore) {
        tu.uShore.value = tex
        tu.uShoreBox.value.copy(u.uShoreBox.value)
        tu.uShoreOn.value = 1
      }
    }
  }

  private readonly layTmp = new THREE.Matrix4()
  private layMatrix(g: TileGroup, item: number): THREE.Matrix4 {
    const lay = this.lay!
    const u = (performance.now() - lay.start - g.items[item].order * lay.step) / LAND_MS
    if (u >= 1.35) return g.matrices[item]
    if (u <= 0) return this.layTmp.makeScale(0, 0, 0)
    // it falls faster as it comes, strikes, and settles with one small rebound
    const y = u < 1 ? (1 - u * u) * 2.4 : Math.sin(((u - 1) / 0.35) * Math.PI) * 0.045
    return this.layTmp.copy(g.matrices[item]).setPosition(g.centres[item].x, y, g.centres[item].z)
  }

  private finishLaying(): void {
    if (!this.lay) return
    this.lay = null
    this.layCam = null
    // the realm names write themselves on
    const names = this.labelRenderer.domElement
    names.classList.add('writing')
    window.setTimeout(() => names.classList.remove('writing'), 3200)
    this.markers.visible = true
    this.labels.visible = true
    for (const o of this.terrain.children) if (o.userData.water) o.visible = !o.userData.cover
    this.fly = null
    this.fitCamera()
    this.updateLod(true)
    // the markers were built behind the loading screen and only hidden while the tiles fell: shown, not
    // built again (rebuilt here, the flags' new textures stalled the frame the drop ended on)
    void this.loadHi(this.builtFor)
  }

  /**
   * A sheet lies on the rim at the right of the table, `px` wide (0: none): the picture slides left so
   * what the camera looks at sits in the middle of the table still in view (docs/CRITIQUE-2.md, problem 3).
   */
  setDock(px: number): void {
    this.dockGoal = px
  }

  private applyDock(dt: number): void {
    this.dockNow += (this.dockGoal - this.dockNow) * (1 - Math.exp(-dt / 0.3))
    if (Math.abs(this.dockGoal - this.dockNow) < 0.5) this.dockNow = this.dockGoal
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    const sig = `${Math.round(this.dockNow)}|${w}|${h}`
    if (sig === this.dockSig || !w || !h) return
    this.dockSig = sig
    if (this.dockNow < 0.5) this.camera.clearViewOffset()
    else this.camera.setViewOffset(w, h, this.dockNow / 2, 0, w, h)
  }

  /**
   * The light the illusion throws on the table's near rim (railScene.ts): fills `out` with its colour for
   * the season, a little of the working's blue in it; returns the lightning flash, 0..1.
   */
  illusionLight(out: THREE.Color): number {
    out.copy(this.lightNow.sun).lerp(RIM_BLUE, 0.08).multiplyScalar((this.lightNow.intensity / 2.4) * (this.bare ? 0.5 : 1))
    return 0
  }

  /**
   * The bare table in the dark hall, before there is a world on it (docs/CRITIQUE-2.md, section c 1): the
   * working on the oak barely lit, the lamps low. The setup screen stands at it.
   */
  bareTable(): void {
    this.bare = true
    const half = new THREE.Vector2(9, 8)
    this.mapCentre.set(0, 0, 0)
    this.placeSun()
    this.chart.uniforms.uCentre.value.set(0, 0)
    this.chart.uniforms.uHalf.value.copy(half)
    this.setHall(new THREE.Vector2(0, 0), half.x, half.y, -TABLE_DROP)
    this.frameBox = new THREE.Box3(new THREE.Vector3(-half.x, 0, -half.y), new THREE.Vector3(half.x, 0.8, half.y))
    this.framed = true
    this.fitCamera()
    this.orbit = true
  }

  /** The tile under the pointer: its names show (HexWorld). */
  setHover(hexId: string | null): void {
    this.hoverHex = hexId
  }

  /**
   * Which names show (docs/CRITIQUE-2.md, problem 5): the scenarios to be played now, always; realm names
   * from afar; every other name only on the tile under the pointer or close to where the camera looks.
   * Nothing is lettered under the strip along the top of the table.
   */
  private cullLabels(): void {
    const farView = this.camera.position.distanceTo(this.controls.target) / this.fitDistance
    const h = this.container.clientHeight || 1
    for (const l of this.labels.children) {
      const band = l.userData.band
      let on = band === 'all'
      if (!on && this.options.labels) {
        if (band === 'far') on = farView > 0.3
        else on = l.userData.hexId === this.hoverHex || (farView < 0.62 && Math.hypot(l.position.x - this.controls.target.x, l.position.z - this.controls.target.z) < 2.6)
      }
      if (on) {
        this.labelAt.copy(l.position).project(this.camera)
        if ((1 - this.labelAt.y) * 0.5 * h < 70) on = false
      }
      l.visible = on
    }
  }

  /** War Room display: the table turns slowly by itself. */
  setOrbit(on: boolean): void {
    this.orbit = on
  }

  /**
   * A picture of the table as a JPEG data URL: one hex close up, or the whole map. The frame is drawn and
   * read in the same tick, then the camera is put back, so nothing on screen moves.
   */
  snapshot(hexId?: string): string | null {
    if (this.lay || !this.groups.size) return null
    const t = this.controls.target.clone()
    const p = this.camera.position.clone()
    const fly = this.fly
    const moved = this.userMoved
    // the picture is of the place itself, whatever lies on the rim
    this.camera.clearViewOffset()
    this.dockSig = ''
    if (hexId) {
      const h = this.view?.campaign.hexes.find((x) => x.id === hexId)
      if (!h) return null
      const w = toWorld(h)
      this.controls.target.set(w.x, 0.1, w.z)
      this.camera.position.set(w.x + 0.6, 3.3, w.z + 4.6)
    } else {
      this.fitCamera()
    }
    this.camera.lookAt(this.controls.target)
    this.camera.updateMatrixWorld()
    this.lodFrom.set(Infinity, 0, 0)
    this.updateLod(true)
    const tilt = this.grade.uniforms.uTilt.value
    this.grade.uniforms.uTilt.value = hexId ? 0.6 : 0
    this.composer.render(0)
    let url: string | null = null
    try {
      url = this.renderer.domElement.toDataURL('image/jpeg', 0.82)
    } catch {
      url = null
    }
    this.grade.uniforms.uTilt.value = tilt
    this.controls.target.copy(t)
    this.camera.position.copy(p)
    this.camera.lookAt(t)
    this.fly = fly
    this.userMoved = moved
    this.lodFrom.set(Infinity, 0, 0)
    this.updateLod(true)
    return url
  }

  /** Keys (CRITIQUE 3.9): Space the whole map, Home the army to move, WASD pan, Q and E turn the table. */
  private onKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement | null
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName))) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const k = e.key.toLowerCase()
    if (k === ' ') {
      this.showWholeMap()
    } else if (k === 'home') {
      const c = this.view?.campaign
      const me = c?.players[c.activePlayerIndex]
      const army = c?.armies.find((a) => a.playerId === me?.id)
      if (c?.oblivion && me?.capitalHexId) this.flyToHex(me.capitalHexId)
      else if (army) this.flyToHex(army.hexId)
    } else if ('wasd'.includes(k) && k.length === 1) {
      const fwd = this.controls.target.clone().sub(this.camera.position).setY(0).normalize()
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x)
      const step = this.camera.position.distanceTo(this.controls.target) * 0.12
      const move = (k === 'w' ? fwd : k === 's' ? fwd.negate() : k === 'd' ? right : right.negate()).multiplyScalar(step)
      this.flyTo(this.controls.target.clone().add(move), this.camera.position.clone().add(move), 220)
      this.userMoved = true
    } else if (k === 'q' || k === 'e') {
      const off = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), (k === 'q' ? 1 : -1) * (Math.PI / 12))
      this.flyTo(this.controls.target.clone(), this.controls.target.clone().add(off), 260)
      this.userMoved = true
    } else return
    e.preventDefault()
  }

  /** The hex under a pointer position (client coordinates), or null. */
  pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hit = ray.intersectObjects(this.tileMeshes(), false)[0]
    let point = hit?.point
    if (!point) {
      point = new THREE.Vector3()
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), point)) return null
    }
    const c = this.view?.campaign
    const idAt = (p: THREE.Vector3) => {
      const a = fromWorld(p.x, p.z)
      return key(a.q, a.r)
    }
    // Island chains: where the ray meets no land hex (open water, or the sea bed of a coast tile), it meets
    // the sea surface, and the sea hex is the cell there
    if (c?.waters && (!hit || !c.hexes.some((h) => h.id === idAt(point!)))) {
      const sea = new THREE.Vector3()
      if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_WATER_MM * MM), sea) && (!hit || sea.distanceTo(ray.ray.origin) < hit.distance))
        point = sea
    }
    const id = idAt(point)
    return c?.hexes.some((h) => h.id === id) || c?.waters?.some((w) => w.id === id) ? id : null
  }

  /**
   * Island-chain maps (docs/rules/ISLAND-CHAIN-MAPS.md): the campaign sea hexes are cells of the one ocean
   * sheet, not tiles. Their holder, selection and reach go to the water shader through a cell data texture
   * (waterMaterial.ts, CELLS); land hexes are written too, holder only, so frontiers stop at a realm's own
   * coast. Rebuilt whenever the view changes; a few hundred texels.
   */
  private seaCells: { tex: THREE.DataTexture; q0: number; r0: number; w: number; h: number } | null = null
  private updateSeaCells(): void {
    const v = this.view
    const u = this.water.userData.uniforms
    const waters = v?.campaign.waters
    if (!v || !waters?.length) {
      u.uCellsOn.value = 0
      return
    }
    const c = v.campaign
    const cells = [...c.hexes, ...waters]
    // one texel of margin all round, so a sea hex at the edge reads its empty neighbour
    const q0 = Math.min(...cells.map((h) => h.q)) - 1
    const r0 = Math.min(...cells.map((h) => h.r)) - 1
    const w = Math.max(...cells.map((h) => h.q)) - q0 + 2
    const h = Math.max(...cells.map((h) => h.r)) - r0 + 2
    if (!this.seaCells || this.seaCells.w !== w || this.seaCells.h !== h || this.seaCells.q0 !== q0 || this.seaCells.r0 !== r0) {
      this.seaCells?.tex.dispose()
      const tex = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType)
      tex.minFilter = tex.magFilter = THREE.NearestFilter
      tex.generateMipmaps = false
      this.seaCells = { tex, q0, r0, w, h }
    }
    const data = this.seaCells.tex.image.data as Float32Array
    data.fill(0)
    const index = new Map(c.players.map((p, i) => [p.id, i]))
    const color = new THREE.Color()
    const put = (hx: { id: string; q: number; r: number; owner: string | null }, flags: number) => {
      const o = (hx.r - r0) * w + (hx.q - q0)
      const p = hx.owner ? c.players[index.get(hx.owner)!] : undefined
      if (p) color.set(p.heraldry.primary).offsetHSL(0, 0.15, 0.1).convertSRGBToLinear()
      else color.setRGB(0, 0, 0)
      data.set([color.r, color.g, color.b, flags + 16 * (p ? index.get(hx.owner!)! + 1 : 0)], o * 4)
    }
    for (const hx of c.hexes) put(hx, 0)
    for (const hx of waters)
      put(hx, CELL_SEA | (hx.id === v.selectedHexId ? CELL_SELECTED : 0) | (v.reachable.has(hx.id) || v.highlight.has(hx.id) ? CELL_REACH : 0))
    this.seaCells.tex.needsUpdate = true
    u.uCells.value = this.seaCells.tex
    u.uCellBox.value.set(q0, r0, w, h)
    u.uCellsOn.value = 1
  }

  setView(view: WorldView): void {
    this.beats(this.view, view)
    this.view = view
    // walled cities, keeps, canals and docks: the Fleets and Foundries campaign only (citylayout.ts)
    const cities = view.campaign.economy === 'fleets' ? layCities(view.campaign.hexes, view.campaign.seed, view.campaign.sea) : null
    this.cityShown = cities?.shown ?? new Map()
    this.cityCells = cities?.cellOf ?? new Map()
    const sig = `${view.campaign.id}|${view.campaign.hexes.map((h) => { const s = this.shownOf(h); return s.tile + s.rot }).join('')}|${[...this.cityShown].map(([k, s]) => k + s.tile + s.rot).join('')}`
    if (sig !== this.builtFor) {
      this.builtFor = sig
      void this.buildTerrain(view.campaign)
    } else {
      this.updateStates()
    }
    this.buildMarkers()
  }

  /** Tile loads under way or done, by level and code: two builds of the map share one load. */
  private readonly tileLoads = new Map<string, Promise<THREE.BufferGeometry | null>>()
  /** Each tile's filtered height field, made once from whichever level loads first. */
  private readonly surfGrids = new Map<string, SurfaceGrids>()
  private loadTile(code: string, level: 'lo' | 'hi'): Promise<THREE.BufferGeometry | null> {
    const k = `${level}/${code}`
    let p = this.tileLoads.get(k)
    if (!p) {
      p = this.readTile(code, level)
      this.tileLoads.set(k, p)
    }
    return p
  }

  private async readTile(code: string, level: 'lo' | 'hi'): Promise<THREE.BufferGeometry | null> {
    try {
      const gltf = await this.loader.loadAsync(asset(`tiles/${level}/${code}.glb`))
      let geo: THREE.BufferGeometry | null = null
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || o.name.endsWith('_col')) return
        // gltfpack quantizes positions to integers and moves the scale onto the node
        // (KHR_mesh_quantization); bake the node transform back into float positions.
        const g = mesh.geometry
        const src = g.getAttribute('position')
        let out: Float32Array = new Float32Array(src.count * 3)
        const v = new THREE.Vector3()
        for (let i = 0; i < src.count; i++) {
          v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld)
          out[i * 3] = v.x
          out[i * 3 + 1] = v.y
          out[i * 3 + 2] = v.z
        }
        g.setAttribute('position', new THREE.BufferAttribute(out, 3))
        // flat house fronts that can show a lit window (windows.ts); copies their vertices
        markWindowFaces(g)
        out = g.getAttribute('position').array as Float32Array
        // the height field is the tile's, whatever its level of detail: filtered once (about 0.13 s a tile)
        let grids = this.surfGrids.get(code)
        if (!grids) {
          grids = surfaceGrids(out)
          this.surfGrids.set(code, grids)
        }
        const surf = surfaceMasks(out, grids)
        g.setAttribute('aProt', new THREE.BufferAttribute(surf.prot, 1))
        g.setAttribute('aCanopy', new THREE.BufferAttribute(surf.canopy, 2))
        // the built-up mask and the window faces share one attribute (WebGL's 16 are all in use)
        const win = g.getAttribute('aWin').array as Float32Array
        const built4 = new Float32Array(surf.built.length * 4)
        for (let i = 0; i < surf.built.length; i++) {
          built4[i * 4] = surf.built[i]
          built4[i * 4 + 1] = win[i * 3]
          built4[i * 4 + 2] = win[i * 3 + 1]
          built4[i * 4 + 3] = win[i * 3 + 2]
        }
        g.deleteAttribute('aWin')
        g.setAttribute('aBuilt', new THREE.BufferAttribute(built4, 4))
        g.computeBoundingBox()
        g.computeBoundingSphere()
        geo = g
      })
      return geo
    } catch {
      return null
    }
  }

  private async buildTerrain(c: Campaign): Promise<void> {
    const sig = this.builtFor
    // the table and the hall stand, and the working on the oak spins up, while the tiles are fetched
    this.fitShadow(c)
    if (!this.framed) this.frame(c)
    const groups = new Map<string, Instance[]>()
    const add = (code: string, item: Instance) => {
      if (!groups.has(code)) groups.set(code, [])
      groups.get(code)!.push(item)
    }
    c.hexes.forEach((h, i) => add(this.shownOf(h).tile, { q: h.q, r: h.r, rot: this.shownOf(h).rot, hexId: h.id, order: i }))
    // The open ocean is one sheet of water, not tiles (Damon, 2026-12-19: "the ocean tiles are breaking the
    // texture of the actual water ... have it plonk down into an existing ocean and skip placing water
    // tiles"). Only the coast tiles round the board are drawn and laid.
    c.sea.filter((s) => s.tile !== OCEAN_TILE).forEach((s, i) => {
      // a city's wall may stand on the land beyond the campaign hexes (citylayout.ts)
      const o = this.cityShown.get(key(s.q, s.r))
      add(o?.tile ?? s.tile, { q: s.q, r: s.r, rot: o?.rot ?? s.rot, hexId: null, order: c.hexes.length + i })
    })

    // Biome climate (looks only): runs from the map's south edge to its north edge; seeded per campaign.
    const northness = c.hexes.map((h) => -toWorld(h).z)
    const rnd = (k: number) => ((Math.imul(c.seed ^ k, 2654435761) >>> 0) % 10000) / 10000
    climate.value.set(rnd(17) * 500, rnd(91) * 500, Math.min(...northness) - 1, Math.max(...northness) + 1)

    const codes = [...groups.keys()]
    // both levels of detail, behind the loading screen: read after the map is laid, the full-detail tiles
    // stalled the frames that followed the drop (each is parsed on the main thread)
    const fetch = [
      ...codes.filter((code) => !this.loGeo.has(code)).map((code) => [code, 'lo'] as const),
      ...codes.filter((code) => !this.hiGeo.has(code)).map((code) => [code, 'hi'] as const),
    ]
    let got = 0
    this.onProgress?.('tiles', 0, fetch.length)
    await Promise.all(
      fetch.map(async ([code, level]) => {
        const geo = await this.loadTile(code, level)
        if (geo) (level === 'lo' ? this.loGeo : this.hiGeo).set(code, geo)
        this.onProgress?.('tiles', ++got, fetch.length)
      }),
    )
    if (this.disposed || sig !== this.builtFor) return

    for (const g of this.groups.values()) {
      this.terrain.remove(g.lo)
      if (g.hi) this.terrain.remove(g.hi)
    }
    this.groups.clear()
    const dummy = new THREE.Object3D()
    for (const [code, items] of groups) {
      const geo = this.loGeo.get(code)
      if (!geo) continue
      const matrices = items.map((it) => {
        const w = toWorld(it)
        dummy.position.set(w.x, 0, w.z)
        dummy.rotation.set(0, (Math.PI / 3) * it.rot, 0)
        dummy.updateMatrix()
        return dummy.matrix.clone()
      })
      const centres = items.map((it) => {
        const w = toWorld(it)
        return new THREE.Vector3(w.x, 0.15, w.z)
      })
      const group: TileGroup = {
        code,
        items,
        matrices,
        centres,
        owner: new Float32Array(items.length * 3),
        state: new Float32Array(items.length * 4),
        roof: new Float32Array(items.length * 3),
        weather: new Float32Array(items.length * 3),
        edges: new Float32Array(items.length),
        lo: this.makeTileMesh(code, geo, items.length),
        hi: null,
        loSlots: [],
        hiSlots: [],
      }
      this.terrain.add(group.lo)
      this.groups.set(code, group)
    }
    // Water. Rivers and lakes are a still sheet on their own hexes; the sea is one sheet over everything
    // that is not board, out to the edge of the illusion (no void spaces: a continent in its sea).
    this.terrain.children.filter((o) => o.userData.water).forEach((o) => this.terrain.remove(o))
    const SEA_Y = SEA_WATER_MM * MM
    // towns, farms and forts are carved below river level in places: no water sheet on them unless the
    // tile itself carries a river or coast
    // The coast ring is not all coast: its headlands hold land tiles, springs and streams that never touch the
    // sea. Those are inland like the board (Damon, 2026-12-20: "a river tile that registers as a coastline by
    // accident"): the ocean sheet, with its swell and surf, is not laid over them, and a stream there gets the
    // still river sheet.
    const inlandScenery = c.sea
      .filter((s) => s.tile !== OCEAN_TILE)
      .map((s) => ({ s, tile: this.cityShown.get(key(s.q, s.r))?.tile ?? s.tile }))
      .filter(({ tile }) => !!TILES[tile] && !TILES[tile].edges.some((e) => e === 'Sea' || e.startsWith('Coast')))
    const inlandCells = [
      ...c.hexes.map((h) => ({ at: toWorld(h), tile: this.shownOf(h).tile })),
      ...inlandScenery.map(({ s, tile }) => ({ at: toWorld(s), tile })),
    ]
      .filter((x) => waterMm(x.tile) > 0)
      .map((x) => ({ ...x.at, y: waterMm(x.tile) * MM }))
    const box = this.bounds(c)
    const mid = box.getCenter(new THREE.Vector3())
    const th = this.tableHalf(c, box)
    const half = new THREE.Vector3(th.x, 0, th.y).multiplyScalar(1.4142 * WATER_EDGE)
    // the ocean's shore against the table is a clean curve, not a saw of hex corners
    const rounded = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const ex = (p.getX(i) - mid.x) / half.x
        const ez = (p.getZ(i) - mid.z) / half.z
        const l = Math.hypot(ex, ez)
        if (l > 1) p.setXYZ(i, mid.x + (ex / l) * half.x, p.getY(i), mid.z + (ez / l) * half.z)
      }
      return g
    }
    const board = new Set([...c.hexes.map((h) => key(h.q, h.r)), ...inlandScenery.map(({ s }) => key(s.q, s.r))])
    const seaCells: Array<{ x: number; z: number; y: number }> = []
    {
      const a0 = fromWorld(mid.x, mid.z)
      const reach = Math.ceil(Math.max(half.x, half.z) / 1.5) + 2
      for (let dq = -reach; dq <= reach; dq++)
        for (let dr = -reach; dr <= reach; dr++) {
          const q = a0.q + dq
          const r = a0.r + dr
          if (board.has(key(q, r))) continue
          const w = toWorld({ q, r })
          if (((w.x - mid.x) / (half.x + 1.2)) ** 2 + ((w.z - mid.z) / (half.z + 1.2)) ** 2 > 1) continue
          seaCells.push({ ...w, y: SEA_Y })
        }
    }
    // every point of this sheet is sea; how near the shore it is comes from the baked shore field
    const seaAt = (): [number, number] => [1, 0]
    this.shoreFor = null
    for (const m of this.materials.values()) if (m.userData.uniforms.uShoreOn) m.userData.uniforms.uShoreOn.value = 0
    const ocean = new THREE.Mesh(rounded(hexSheet(seaCells, 1.0, 4, seaAt)), this.water)
    ocean.userData.water = true
    ocean.receiveShadow = true
    this.terrain.add(ocean)
    const inland = new THREE.Mesh(hexSheet(inlandCells, 1.0), this.water)
    inland.userData.water = true
    inland.userData.inland = true
    inland.receiveShadow = true
    this.terrain.add(inland)
    // while the map is laid, the sea also lies where the board will stand: each tile comes down into it
    // (the same moving sea as round it: 288 vertices a hex at this detail)
    const cover = new THREE.Mesh(hexSheet(c.hexes.map((h) => ({ ...toWorld(h), y: SEA_Y })), 1.0, 4, seaAt), this.water)
    cover.userData.water = true
    cover.userData.cover = true
    cover.visible = false
    this.terrain.add(cover)
    // the deep under the ocean: an unlit dark sheet, so the table does not show through the water
    const deepCells = [...seaCells, ...c.hexes.map((h) => toWorld(h)), ...inlandScenery.map(({ s }) => toWorld(s))].map((k) => ({ x: k.x, z: k.z, y: -0.12 }))
    const deep = new THREE.Mesh(rounded(hexSheet(deepCells, 1.0)), this.underglow)
    deep.userData.water = true
    this.terrain.add(deep)
    // motes of light rising from the table through the illusion
    if (this.motes) {
      this.scene.remove(this.motes)
      this.motes.geometry.dispose()
    }
    const n = 700
    const pos = new Float32Array(n * 3)
    const seed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      pos[i * 3] = THREE.MathUtils.lerp(box.min.x - 2, box.max.x + 2, rnd(1000 + i * 3))
      pos[i * 3 + 2] = THREE.MathUtils.lerp(box.min.z - 2, box.max.z + 2, rnd(2000 + i * 7))
      seed[i] = rnd(3000 + i * 11)
    }
    const mg = new THREE.BufferGeometry()
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    mg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    this.motes = new THREE.Points(mg, this.moteMat)
    this.motes.frustumCulled = false
    this.scene.add(this.motes)

    this.fitShadow(c)
    if (!this.framed) this.frame(c)
    this.lodFrom.set(Infinity, 0, 0)
    this.updateStates()
    this.updateLod(true)
    this.buildMarkers()
    await this.prepare(c)
    if (this.disposed || sig !== this.builtFor) return
    this.onReady?.()
    if (this.layWanted) this.beginLaying(c.hexes.length + c.sea.filter((t) => t.tile !== OCEAN_TILE).length)
    else void this.loadHi(sig)
  }

  /**
   * Everything the first frames of the map need, done behind the loading screen so the tiles can fall
   * without a stall: the shore read from the tiles as they will stand, the hall furnished, every shader
   * compiled (three.js WebGLRenderer.compileAsync: "resolves when the given scene can be rendered without
   * unnecessary stalling due to shader compilation") and every texture sent to the GPU (initTexture).
   */
  private async prepare(c: Campaign): Promise<void> {
    this.onProgress?.('shore', 0, 1)
    await nextFrame()
    if (this.tileMeshes().length) {
      this.bakeShore(c)
      this.shoreFor = c.id
    }
    this.onProgress?.('light', 0, 1)
    await nextFrame()
    // the full-detail meshes, made now (their geometry is loaded) and sent to the GPU in the frames below
    await this.loadHi(this.builtFor)
    // the tiles stay out of the frames drawn meanwhile, so nothing compiles them the slow way
    this.terrain.visible = false
    await (this.hall?.userData.ready as Promise<void> | undefined)
    await this.renderer.compileAsync(this.scene, this.camera)
    const sent = new Set<THREE.Texture>()
    const send = (v: unknown) => {
      if (v instanceof THREE.Texture && !sent.has(v)) {
        sent.add(v)
        if (v.image) this.renderer.initTexture(v)
      }
    }
    this.scene.traverse((o) => {
      const mats = (o as THREE.Mesh).material
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        Object.values(m).forEach(send)
        const u = (m as THREE.ShaderMaterial).uniforms
        if (u) Object.values(u).forEach((x) => send(x?.value))
      }
    })
    this.terrain.visible = true
    // two frames drawn behind the screen: the shadow pass and the glow have met everything too
    await nextFrame()
    await nextFrame()
  }

  private makeTileMesh(code: string, geo: THREE.BufferGeometry, n: number): THREE.InstancedMesh {
    const fam = familyOf(code)
    const wm = waterMm(code)
    const mk = `${fam}|${wm}`
    if (!this.materials.has(mk)) this.materials.set(mk, createTerrainMaterial(fam, wm))
    const mat = this.materials.get(mk)!
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    // a coast tile's shadow is cut at the coast line as the tile is
    if (wm > 0.9) mesh.customDepthMaterial = (mat.userData.depth ??= createCoastDepthMaterial(mat))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    geo.setAttribute('aOwner', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4))
    geo.setAttribute('aRoof', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aWeather', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aEdges', new THREE.InstancedBufferAttribute(new Float32Array(n), 1))
    return mesh
  }

  private tileMeshes(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = []
    for (const g of this.groups.values()) {
      if (g.lo.count) out.push(g.lo)
      if (g.hi?.count) out.push(g.hi)
    }
    return out
  }

  /**
   * Load the full-detail mesh of every tile type in the background, nearest first. Tiles use it only
   * within HI_RANGE of the camera (updateLod); further away the light mesh is drawn, as in any terrain LOD.
   */
  private async loadHi(sig: string): Promise<void> {
    const cam = this.camera.position
    const order = [...this.groups.values()].sort(
      (a, b) => Math.min(...a.centres.map((c) => c.distanceTo(cam))) - Math.min(...b.centres.map((c) => c.distanceTo(cam))),
    )
    for (const g of order) {
      if (this.disposed || sig !== this.builtFor) return
      let geo = this.hiGeo.get(g.code)
      if (!geo) {
        geo = (await this.loadTile(g.code, 'hi')) ?? undefined
        if (!geo || this.disposed || sig !== this.builtFor) continue
        this.hiGeo.set(g.code, geo)
      }
      if (g.hi) continue
      g.hi = this.makeTileMesh(g.code, geo, g.items.length)
      this.terrain.add(g.hi)
      this.updateLod(true, g)
    }
  }

  /** Put each tile in its light or full-detail mesh by its distance from the camera. */
  private updateLod(force = false, only?: TileGroup): void {
    const cam = this.camera.position
    if (!force && cam.distanceToSquared(this.lodFrom) < 0.25 * 0.25) return
    this.lodFrom.copy(cam)
    for (const g of only ? [only] : this.groups.values()) {
      const lo: number[] = []
      const hi: number[] = []
      // while the map is laid every tile falls as its light mesh (the drop moves those)
      g.centres.forEach((c, i) => (g.hi && !this.lay && c.distanceTo(cam) < HI_RANGE ? hi : lo).push(i))
      g.loSlots = lo
      g.hiSlots = hi
      this.fillMesh(g, g.lo, lo)
      if (g.hi) this.fillMesh(g, g.hi, hi)
    }
  }

  private fillMesh(g: TileGroup, mesh: THREE.InstancedMesh, slots: number[]): void {
    const owner = mesh.geometry.getAttribute('aOwner') as THREE.InstancedBufferAttribute
    const state = mesh.geometry.getAttribute('aState') as THREE.InstancedBufferAttribute
    const roof = mesh.geometry.getAttribute('aRoof') as THREE.InstancedBufferAttribute
    const weather = mesh.geometry.getAttribute('aWeather') as THREE.InstancedBufferAttribute
    const edges = mesh.geometry.getAttribute('aEdges') as THREE.InstancedBufferAttribute
    slots.forEach((item, slot) => {
      mesh.setMatrixAt(slot, this.lay ? this.layMatrix(g, item) : g.matrices[item])
      owner.setXYZ(slot, g.owner[item * 3], g.owner[item * 3 + 1], g.owner[item * 3 + 2])
      state.setXYZW(slot, g.state[item * 4], g.state[item * 4 + 1], g.state[item * 4 + 2], g.state[item * 4 + 3])
      roof.setXYZ(slot, g.roof[item * 3], g.roof[item * 3 + 1], g.roof[item * 3 + 2])
      weather.setXYZ(slot, g.weather[item * 3], g.weather[item * 3 + 1], g.weather[item * 3 + 2])
      edges.setX(slot, g.edges[item])
    })
    mesh.count = slots.length
    mesh.instanceMatrix.needsUpdate = true
    owner.needsUpdate = true
    state.needsUpdate = true
    roof.needsUpdate = true
    weather.needsUpdate = true
    edges.needsUpdate = true
  }

  private bounds(c: Campaign): THREE.Box3 {
    const box = new THREE.Box3()
    for (const h of [...c.hexes, ...c.sea, ...(c.waters ?? [])]) {
      const w = toWorld(h)
      box.expandByPoint(new THREE.Vector3(w.x - 1, 0, w.z - 1))
      box.expandByPoint(new THREE.Vector3(w.x + 1, 1, w.z + 1))
    }
    return box
  }

  /**
   * Half the size the table is drawn for: the water's edge is an ellipse 1.4142 x WATER_EDGE times this
   * about the map's centre. For a board that fills its bounding box that is half the box. An island chain's
   * sea is round, and an ellipse round its box would leave a wide rim of empty ocean (Damon, 2026-12-20:
   * "a large amount of deadspace empty ocean"), so there the ellipse is drawn in to the outermost cell.
   */
  private tableHalf(c: Campaign, box: THREE.Box3): THREE.Vector2 {
    const size = box.getSize(new THREE.Vector3())
    const half = new THREE.Vector2(size.x * 0.5, size.z * 0.5)
    if (!c.waters?.length) return half
    const mid = box.getCenter(new THREE.Vector3())
    let k = 0
    for (const h of [...c.hexes, ...c.sea, ...c.waters]) {
      const w = toWorld(h)
      k = Math.max(k, Math.hypot((w.x - mid.x) / half.x, (w.z - mid.z) / half.y))
    }
    // the outermost cell's far corner, and a little water beyond it, inside the water's edge
    k = (k + 1.6 / Math.min(half.x, half.y)) / (1.4142 * WATER_EDGE)
    return half.multiplyScalar(Math.min(1, k))
  }

  private fitShadow(c: Campaign): void {
    const box = this.bounds(c)
    const centre = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const r = Math.max(size.x, size.z) * 0.6
    const cam = this.sun.shadow.camera
    cam.left = -r
    cam.right = r
    cam.top = r
    cam.bottom = -r
    cam.near = 1
    // the sun stands far enough off, and its shadows reach far enough, for the whole of a large map
    this.sunReach = Math.max(50, r * 1.6)
    cam.far = this.sunReach + Math.max(70, r * 1.6)
    cam.updateProjectionMatrix()
    this.mapCentre.copy(centre).setY(0)
    this.placeSun()
    // the working on the table is drawn about the map
    this.chart.uniforms.uCentre.value.set(centre.x, centre.z)
    const th = this.tableHalf(c, box)
    this.chart.uniforms.uHalf.value.set(th.x, th.y)
    // the sea darkens toward the edge of the illusion, about the same centre
    const wu = this.water.userData.uniforms
    wu.uCentre.value.set(centre.x, centre.z)
    wu.uHalf.value.set(th.x, th.y)
    // the hall stands round the table, whatever size the map makes it
    this.setHall(new THREE.Vector2(centre.x, centre.z), th.x, th.y, -TABLE_DROP)
  }

  private frame(c: Campaign): void {
    this.framed = true
    this.frameBox = new THREE.Box3()
    for (const h of c.hexes) {
      const w = toWorld(h)
      // the whole tile (circumradius 1) plus its tallest peaks
      this.frameBox.expandByPoint(new THREE.Vector3(w.x - 1, 0, w.z - 1))
      this.frameBox.expandByPoint(new THREE.Vector3(w.x + 1, 0.8, w.z + 1))
    }
    // ...and its shore: the coast tiles round the board are part of the picture, the open ocean is not,
    // except the sea hexes of an island chain, which are in play
    for (const t of [...c.sea.filter((s) => s.tile !== OCEAN_TILE), ...(c.waters ?? [])]) {
      const w = toWorld(t)
      this.frameBox.expandByPoint(new THREE.Vector3(w.x - 1, 0, w.z - 1))
      this.frameBox.expandByPoint(new THREE.Vector3(w.x + 1, 0.8, w.z + 1))
    }
    this.fitCamera()
  }

  /**
   * The hall round a table of these half-axes. Its walls stand outside the camera's path, so they wait for
   * fitCamera to say how far out that is; until then a first guess stands (three table-widths out).
   */
  private setHall(centre: THREE.Vector2, hx: number, hz: number, tableY: number): void {
    const a = hx * Math.SQRT2 * TABLE_RIM
    const b = hz * Math.SQRT2 * TABLE_RIM
    // the table's wooden edge closes round the water's edge, its top just above the water
    const edge = { a: hx * Math.SQRT2 * WATER_EDGE, b: hz * Math.SQRT2 * WATER_EDGE, top: SEA_WATER_MM * MM + 0.1 }
    // the same table again (framing is done more than once): keep the hall standing
    const was = this.hallArgs
    if (!(was && was.centre.equals(centre) && was.a === a && was.b === b && was.tableY === tableY)) this.hallArgs = { centre, a, b, tableY, edge }
    this.weatherLayer.setTable(centre.x, centre.y, edge.a, edge.b)
    this.working.position.set(centre.x, SEA_WATER_MM * MM + 0.06, centre.y)
    this.working.scale.set(hx * Math.SQRT2, 1, hz * Math.SQRT2)
    // once the map has been framed the camera's path is known; before, a first guess
    this.placeHall(this.framed ? this.controls.maxDistance : Math.max(a, b) * 3)
  }

  /**
   * (Re)build the hall so nothing of it comes between the camera and the table (Damon, 2026-12-20: the turn
   * "goes behind the pillars and gets cut off"): the room's inner face stands beyond `reach`. Rebuilt only
   * when the path needs more room, or far less.
   */
  private placeHall(reach: number): void {
    const h = this.hallArgs
    if (!h) return
    if (this.hall && this.hall.userData.args === h) {
      const r = hallReach(this.hall)
      if (reach <= r && reach > r * 0.8) return
    }
    if (this.hall) {
      this.scene.remove(this.hall)
      disposeHall(this.hall)
    }
    this.hall = buildHall(h.centre, h.a, h.b, h.tableY, reach, h.edge)
    this.hall.userData.args = h
    this.scene.add(this.hall)
  }

  /** Put the whole map on screen: binary-search the camera distance along a fixed view direction. */
  private fitCamera(): void {
    const box = this.frameBox
    if (!box) return
    const centre = box.getCenter(new THREE.Vector3())
    centre.y = 0
    const dir = REST_VIEW
    // fitted to the whole table, whatever lies on the rim
    this.camera.clearViewOffset()
    this.dockSig = ''
    const corners: THREE.Vector3[] = []
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z))
    const fits = (d: number) => {
      this.camera.position.copy(centre).addScaledVector(dir, d)
      this.camera.lookAt(centre)
      this.camera.updateMatrixWorld()
      return corners.every((p) => {
        const v = p.clone().project(this.camera)
        // the map sits in the lower part of the frame: the far rim and the hall stand above it
        return Math.abs(v.x) <= 0.8 && v.y <= 0.42 && v.y >= -0.86 && v.z < 1
      })
    }
    let lo = 1
    let hi = 400
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (fits(mid)) hi = mid
      else lo = mid
    }
    fits(hi)
    this.controls.target.copy(centre)
    // the camera may draw back a little past the resting view, never into the walls: the hall is built
    // with its inner face beyond the farthest the camera can stand from the centre of the table
    const far = Math.max(30, hi * 1.2)
    this.controls.maxDistance = far
    // The hall's far wall and the sky past its windows stand up to three times that from the camera: the
    // camera must draw that far, or a large map's hall is cut off in a flat grey (Damon, 2026-12-20: "a grey
    // cut off which cuts off the skybox and intrudes on the interior of the room").
    this.camera.far = Math.max(400, far * 4)
    this.camera.updateProjectionMatrix()
    this.placeHall(far)
    this.fitDistance = hi
    ;(this.scene.fog as THREE.FogExp2).density = 0.42 / hi
    this.controls.update()
    this.userMoved = false
  }

  private updateStates(): void {
    const v = this.view
    if (!v) return
    const c = v.campaign
    const byId = new Map(c.hexes.map((h) => [h.id, h]))
    const heraldry = new Map(c.players.map((p) => [p.id, p.heraldry]))
    // who holds each cell: a realm's frontier is every edge whose neighbour is not that realm
    const holder = new Map(c.hexes.map((h) => [key(h.q, h.r), h.owner]))
    const color = new THREE.Color()
    const roof = new THREE.Color()
    this.updateSky(c)
    const sky = weatherMap(c)
    // a Fleets and Foundries city (citylayout.ts) is painted as one town: every cell of it carries the city's
    // key and the roofs of the realm that holds its first tile (terrainMaterial.ts, inCity)
    const townOf = (cell: string) => {
      const id = this.cityCells.get(cell)
      if (!id) return null
      const first = byId.get(id)
      const [q, r] = id.split(',').map(Number)
      const k = ((Math.imul(q * 73856093 ^ r * 19349663, 2654435761) >>> 0) % 1000) / 1000
      return { key: k, arms: first?.owner ? heraldry.get(first.owner) : undefined, razed: !!first?.razed }
    }
    for (const g of this.groups.values()) {
      g.items.forEach((it, i) => {
        const hex = it.hexId ? byId.get(it.hexId) : undefined
        let has = 0
        let roofs = 0
        const town = townOf(key(it.q, it.r))
        const arms = hex?.owner ? heraldry.get(hex.owner) : undefined
        // razed (p32): charred roofs and soot (state.w = 2)
        if (hex?.razed) roofs = 2
        if (arms) {
          // lift the colour a little so the border reads on painted terrain
          color.set(arms.primary).offsetHSL(0, 0.15, 0.1).convertSRGBToLinear()
          // the realm's roofs: its primary colour, a touch darker, as painted tiles (sRGB, the shader's palette)
          roof.set(arms.primary).multiplyScalar(0.85)
          has = 1
          roofs = Math.max(roofs, 1.4)
        } else if (hex && hex.settlement === 'city' && !hex.owner && !hex.razed) {
          color.set(INDEPENDENT).convertSRGBToLinear()
          has = 0.7
        }
        let mask = 0
        if (hex?.owner) {
          for (let w = 0; w < 6; w++) {
            const d = DIRECTIONS[w]
            // world edge w is the tile's own edge w - rot (hexgrid.ts)
            if (holder.get(key(it.q + d.q, it.r + d.r)) !== hex.owner) mask |= 1 << ((((w - it.rot) % 6) + 6) % 6)
          }
        } else if (has > 0) mask = 63
        if (town && roofs < 2) {
          if (town.arms) roof.set(town.arms.primary).multiplyScalar(0.85)
          roofs = (town.arms ? 1 : -1) * (0.2 + town.key)
        }
        g.edges[i] = mask
        g.owner.set([color.r, color.g, color.b], i * 3)
        g.roof.set([roof.r, roof.g, roof.b], i * 3)
        g.state.set(
          // (-1: scenery beyond the campaign map, the coast tiles that close it round)
          [it.hexId === null ? -1 : has, hex && hex.id === v.selectedHexId ? 1 : 0, hex && (v.reachable.has(hex.id) || v.highlight.has(hex.id)) ? 1 : 0, roofs],
          i * 4,
        )
        const w = sky.get(key(it.q, it.r))
        const wet = w && (w.kind === 'rain' || w.kind === 'storm') ? 0.5 + 0.5 * w.intensity : 0
        g.weather.set([w?.snowCover ?? 0, w?.cloud ?? 0, wet], i * 3)
      })
      this.fillMesh(g, g.lo, g.loSlots)
      if (g.hi) this.fillMesh(g, g.hi, g.hiSlots)
    }
    this.updateSeaCells()
  }

  /** The time of year and this turn's weather: shader uniforms, light, rain, snow and clouds. */
  private updateSky(c: Campaign): void {
    const cal = calendarOf(c)
    const w = seasonWeights(cal.phase)
    // Season keys (CRITIQUE 3.2): sun colour, height, strength and fill, blended by the season's weights.
    // The light on the table follows these over a couple of seconds (loop), so a season turns, not snaps.
    const keys = [
      { w: w.spring, sun: 0xffe9c4, elevation: 40, intensity: 2.3, fill: 0x9fb4c4, fillIntensity: 0.3 },
      { w: w.summer, sun: 0xfff1d0, elevation: 58, intensity: 2.6, fill: 0xc9b58f, fillIntensity: 0.3 },
      { w: w.autumn, sun: 0xffb466, elevation: 24, intensity: 2.1, fill: 0x6f7fa0, fillIntensity: 0.28 },
      { w: w.winter, sun: 0xcfe0f5, elevation: 18, intensity: 1.5, fill: 0x5f7396, fillIntensity: 0.38 },
    ]
    const total = keys.reduce((s, k) => s + k.w, 0) || 1
    const goal = this.lightGoal
    goal.sun.setRGB(0, 0, 0)
    goal.fill.setRGB(0, 0, 0)
    goal.elevation = goal.intensity = goal.fillIntensity = 0
    const tmp = new THREE.Color()
    for (const k of keys) {
      const f = k.w / total
      goal.sun.add(tmp.set(k.sun).multiplyScalar(f))
      goal.fill.add(tmp.set(k.fill).multiplyScalar(f))
      goal.elevation += k.elevation * f
      goal.intensity += k.intensity * f
      goal.fillIntensity += k.fillIntensity * f
    }
    goal.season.set(seasonalAnomaly(cal.phase), w.spring, w.autumn, w.winter)
    this.hallSeason.set(w.spring, w.summer, w.autumn, w.winter)
    if (!this.lightSet) {
      this.lightSet = true
      this.lightNow.sun.copy(goal.sun)
      this.lightNow.fill.copy(goal.fill)
      this.lightNow.elevation = goal.elevation
      this.lightNow.intensity = goal.intensity
      this.lightNow.fillIntensity = goal.fillIntensity
      season.value.copy(goal.season)
      this.placeSun()
    }
    const fronts = frontsAt(c, cal)
    const stormy = new Set(fronts.map((f, i) => (f.intensity >= 0.72 ? i : -1)).filter((i) => i >= 0))
    this.weatherLayer.update(weatherMap(c), fronts, stormy, `${c.id}|${cal.step}|${c.hexes.length}`)
  }

  /** The highest point of the tile surface within radius r of (x, z): where a settlement's flag flies. */
  private highestNear(x: number, z: number, r: number): THREE.Vector3 {
    let best = new THREE.Vector3(x, this.groundAt(x, z), z)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      for (const f of [0.45, 1]) {
        const px = x + Math.cos(a) * r * f
        const pz = z + Math.sin(a) * r * f
        const y = this.groundAt(px, pz)
        if (y > best.y) best = new THREE.Vector3(px, y, pz)
      }
    }
    return best
  }

  /** Ground height under a world point, from the tiles. */
  private groundAt(x: number, z: number): number {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0), 0, 10)
    const hit = ray.intersectObjects(this.tileMeshes(), false)[0]
    return hit ? hit.point.y : 0.06
  }

  private buildMarkers(): void {
    const v = this.view
    if (!v) return
    for (const child of [...this.markers.children]) {
      child.traverse((o) => {
        const m = o as THREE.Mesh | THREE.Sprite
        if ('material' in m && m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          mats.forEach((mat) => {
            const map = (mat as THREE.SpriteMaterial).map
            if (map && !map.userData.shared) map.dispose()
            if (!mat.userData.shared) mat.dispose()
          })
        }
        if ((m as THREE.Mesh).geometry) (m as THREE.Mesh).geometry.dispose()
      })
      this.markers.remove(child)
    }
    for (const m of this.marches.values()) m.obj = null
    if (!this.groups.size) return
    const c = v.campaign
    const heraldryOf = (owner: string | null) => (owner ? c.players.find((p) => p.id === owner)?.heraldry : undefined)
    // Settlement flags (p4: coloured flags show who controls a settlement; p59: the conqueror's flag goes
    // up when a settlement is stormed). A held settlement flies its realm's banner over the town, taller
    // for a city and tallest for a capital; an independent one the orange pennant (p13).
    for (const h of c.hexes) {
      const s = h.settlement
      if (s !== 'village' && s !== 'fortress' && s !== 'city' && s !== 'capital') continue
      const w = toWorld(h)
      if (h.razed) {
        // ruins (p32): a tattered grey pennant at half height
        const spot = this.highestNear(w.x, w.z, 0.28)
        const ruin = makeFlag('#4c4640', 0.24)
        ruin.position.copy(spot)
        ruin.rotation.z = 0.16
        this.markers.add(ruin)
        continue
      }
      const arms = heraldryOf(h.owner)
      const height = s === 'capital' ? 0.74 : s === 'city' ? 0.54 : 0.42
      if (arms) {
        // above the settlement: on its highest ground near the centre of the tile
        const spot = this.highestNear(w.x, w.z, 0.28)
        const flag = makeClothFlag(arms, height, (h.q * 1.7 + h.r * 2.9) % 6.28)
        flag.position.set(spot.x, spot.y, spot.z)
        if (s === 'capital') {
          // a capital flies a second pennant in the realm's other colour
          const second = pennant(arms.secondary, 0.2, 0.07)
          second.position.set(0.008, height * 0.38, 0)
          flag.add(second)
        }
        this.markers.add(flag)
      } else {
        const x = w.x + 0.42
        const z = w.z - 0.18
        const flag = makeFlag(INDEPENDENT, height * 0.9)
        flag.position.set(x, this.groundAt(x, z), z)
        this.markers.add(flag)
      }
    }
    // Smoke: held cities and fortresses, a taller and darker column over a capital, thin black over ruins.
    {
      const pos: number[] = []
      const info: number[] = []
      let k = 0
      for (const h of c.hexes) {
        const s = h.settlement
        const tall = h.razed ? 0.5 : !h.owner ? 0 : s === 'capital' ? 1.0 : s === 'city' ? 0.7 : s === 'fortress' ? 0.45 : 0
        if (!tall || (s !== 'capital' && s !== 'city' && s !== 'fortress' && s !== 'village')) continue
        const w = toWorld(h)
        const stacks = s === 'capital' ? 3 : s === 'city' ? 2 : 1
        for (let j = 0; j < stacks; j++) {
          const a = (h.q * 1.3 + h.r * 2.1 + j * 2.4) % 6.28
          const x = w.x + Math.cos(a) * 0.22 * (j ? 1 : 0.3)
          const z = w.z + Math.sin(a) * 0.22 * (j ? 1 : 0.3)
          const y = this.groundAt(x, z) + 0.05
          for (let i = 0; i < 16; i++) {
            pos.push(x, y, z)
            info.push(((k++ * 0.618034) % 1), (i * 0.37 + j * 0.21) % 1, h.razed ? 0.95 : tall)
          }
        }
      }
      if (pos.length) {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3))
        const smoke = new THREE.Points(g, this.smokeMat)
        smoke.frustumCulled = false
        smoke.renderOrder = 4
        this.markers.add(smoke)
      }
    }
    // Legendary sites (PROPOSALS.md P1): a shaft of galvanic light over the tile, seen from across the table.
    // ...and over the tile of every scenario an Oblivion player has to play next
    const objectives = new Set(c.players.map((p) => objectiveOf(c, p.id)?.hexId))
    for (const h of c.hexes) {
      if (!TILES[h.tile]?.legendary && !h.site && !objectives.has(h.id)) continue
      const w = toWorld(h)
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.2, 2.4, 20, 1, true).translate(0, 1.2, 0), this.shaft)
      shaft.position.set(w.x, this.highestNear(w.x, w.z, 0.3).y - 0.1, w.z)
      shaft.renderOrder = 5
      this.markers.add(shaft)
      // a sigil of light standing on the tile at the shaft's foot: two rings turning against each other
      // (gold where a scenario is to be played, galvanic blue over a legendary site)
      const mat = objectives.has(h.id) ? this.sigilGold : this.sigilBlue
      const foot = this.highestNear(w.x, w.z, 0.3).y + 0.04
      for (const [inner, outer, sides, turn] of [[0.50, 0.535, 6, 1], [0.36, 0.385, 3, -1.6], [0.36, 0.385, 3, 1.6]] as const) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, sides).rotateX(-Math.PI / 2), mat)
        ring.position.set(w.x, foot, w.z)
        ring.userData.base = turn < 0 ? Math.PI / 3 : 0
        ring.userData.turn = turn
        ring.renderOrder = 6
        this.markers.add(ring)
      }
    }
    // Armies: a playing piece on a round base, the realm's banner over it, its points on a brass plaque.
    if (this.marchesFor !== c.id) {
      this.marchesFor = c.id
      this.marches.clear()
    }
    const now = performance.now()
    const active = c.phase === 'capitals' || c.winter ? null : c.players[c.activePlayerIndex]?.id
    // an Oblivion campaign has no armies on the map: nobody marches, claims are declared
    for (const army of c.oblivion ? [] : c.armies) {
      // a Fleets and Foundries fleet may stand at sea, where it floats at the water's surface
      const sea = c.hexes.some((x) => x.id === army.hexId) ? null : c.waters?.find((x) => x.id === army.hexId)
      const h = sea ?? c.hexes.find((x) => x.id === army.hexId)
      const arms = heraldryOf(army.playerId)
      if (!h || !arms) continue
      const w = toWorld(h)
      const x = sea ? w.x : w.x - 0.35
      const z = sea ? w.z : w.z + 0.3
      const to = new THREE.Vector3(x, sea ? SEA_WATER_MM * MM : this.groundAt(x, z), z)
      // a fleet's plaque reads its battlegroup and battlefleet points (FLEETS-AND-FOUNDRIES.md F2)
      const piece = makeArmyPiece(arms, army.dw !== undefined ? `${army.points}·${army.dw}` : army.points, (h.q * 2.3 + h.r) % 6.28)
      if (army.playerId === active && !c.pendingBattle && !army.movedThisTurn) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.34, 40).rotateX(-Math.PI / 2), this.ember)
        ring.position.y = 0.02
        ring.renderOrder = 6
        piece.add(ring)
      }
      // a piece that has changed hex is carried across the table, not teleported
      const mk = army.id ?? army.playerId
      const m = this.marches.get(mk)
      if (!m) this.marches.set(mk, { obj: piece, hexId: h.id, from: to.clone(), to, start: -1e9 })
      else if (m.hexId !== h.id) {
        const from = m.obj ? m.obj.position.clone() : m.to.clone()
        this.marches.set(mk, { obj: piece, hexId: h.id, from, to, start: now })
      } else {
        m.obj = piece
        m.to.copy(to)
      }
      piece.position.copy(to)
      this.markers.add(piece)
    }
    // A battle being fought: the hex burns at its edge until the result is recorded.
    if (c.pendingBattle) {
      const h = c.hexes.find((x) => x.id === c.pendingBattle!.hexId)
      if (h) {
        const w = toWorld(h)
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.86, 6).rotateX(-Math.PI / 2), this.ember)
        ring.position.set(w.x, 0.14, w.z)
        ring.renderOrder = 6
        this.markers.add(ring)
      }
    }
    this.buildLabels()
  }

  /** Names lettered over the map: each realm across its land, and the legendary sites (CRITIQUE 3.6). */
  private buildLabels(): void {
    for (const child of [...this.labels.children]) this.labels.remove(child)
    const c = this.view?.campaign
    if (!c) return
    const tint = new THREE.Color()
    for (const p of c.players) {
      const held = c.hexes.filter((h) => h.owner === p.id)
      if (!held.length) continue
      const mid = held.reduce((a, h) => a.add(new THREE.Vector3(toWorld(h).x, 0, toWorld(h).z)), new THREE.Vector3()).multiplyScalar(1 / held.length)
      // on the realm's own hex nearest the middle of its land
      let best = held[0]
      let bestD = Infinity
      for (const h of held) {
        const w = toWorld(h)
        const d = (w.x - mid.x) ** 2 + (w.z - mid.z) ** 2
        if (d < bestD) {
          bestD = d
          best = h
        }
      }
      const el = document.createElement('div')
      el.className = 'realm-label'
      el.textContent = p.name
      el.style.color = `#${tint.set(p.heraldry.primary).lerp(new THREE.Color(0xfff4dc), 0.55).getHexString()}`
      el.style.fontSize = `${Math.round(12 + 5 * Math.sqrt(held.length))}px`
      const label = new CSS2DObject(el)
      const w = toWorld(best)
      label.position.set(w.x, 0.75, w.z)
      label.userData.band = 'far'
      this.labels.add(label)
    }
    // every battle fought leaves its name on the field (the last one there, where there were several)
    const fields = new Map<string, string>()
    // (the log is kept newest first)
    for (const e of c.log) if (e.battle?.winnerId && e.hexId && !fields.has(e.hexId)) fields.set(e.hexId, e.battle.name)
    for (const [hexId, name] of fields) {
      const h = c.hexes.find((x) => x.id === hexId)
      if (!h) continue
      const el = document.createElement('div')
      el.className = 'battle-label'
      el.textContent = `\u2694 ${name}`
      const label = new CSS2DObject(el)
      const w = toWorld(h)
      label.position.set(w.x, 0.45, w.z + 0.45)
      label.userData.band = 'near'
      label.userData.hexId = hexId
      this.labels.add(label)
    }
    for (const h of c.hexes) {
      const tile = TILES[h.tile]
      // legendary sites, and the sites of an island chain (campaign/sites.ts)
      const name = tile?.legendary ? tile.name : h.site ? SITES[h.site].name : null
      if (!name || c.oblivion) continue
      const el = document.createElement('div')
      el.className = 'site-label'
      el.textContent = name
      const label = new CSS2DObject(el)
      const w = toWorld(h)
      label.position.set(w.x, 0.9, w.z)
      label.userData.band = 'near'
      label.userData.hexId = h.id
      this.labels.add(label)
    }
    // An Oblivion campaign: every scenario's tile carries its name. The ones to be played next are shown
    // from any distance, with who has to play them; the rest only close in.
    if (c.oblivion) {
      const due = new Map<string, string[]>()
      for (const p of c.players) {
        const o = objectiveOf(c, p.id)
        if (o?.hexId) due.set(o.hexId, [...(due.get(o.hexId) ?? []), p.name])
      }
      for (const { scenario, hexId } of allSites(c)) {
        const h = c.hexes.find((x) => x.id === hexId)
        if (!h) continue
        const el = document.createElement('div')
        el.className = `site-label${due.has(hexId) ? ' objective' : ''}`
        const name = document.createElement('b')
        name.textContent = scenario.name
        el.append(name)
        if (due.has(hexId)) {
          const who = document.createElement('span')
          who.textContent = due.get(hexId)!.join(' · ')
          el.append(who)
        }
        const label = new CSS2DObject(el)
        const w = toWorld(h)
        // the name is cut in light at the foot of the site's shaft
        label.position.set(w.x, 0.12, w.z + 0.62)
        label.userData.hexId = hexId
        label.userData.band = due.has(hexId) ? 'all' : 'near'
        this.labels.add(label)
      }
    }
  }

  /**
   * Zoom-coupled pitch (CRITIQUE 3.9): far out the camera looks down on a readable map, close in it drops
   * toward the diorama view. Only while the distance is changing, so turning the table by hand still works.
   */
  private couplePitch(): void {
    const dist = this.camera.position.distanceTo(this.controls.target)
    const moved = this.lastDist > 0 && Math.abs(dist - this.lastDist) > dist * 0.002
    this.lastDist = dist
    if (!moved || this.fly || !this.framed) return
    const near = this.controls.minDistance
    const f = THREE.MathUtils.clamp(Math.log(dist / near) / Math.log(Math.max(this.fitDistance / near, 1.01)), 0, 1)
    const want = THREE.MathUtils.lerp(Math.PI * 0.42, Math.atan2(REST_VIEW.z, REST_VIEW.y), f * f * (3 - 2 * f))
    const at = this.controls.getPolarAngle()
    const lo = this.controls.minPolarAngle
    const hi = this.controls.maxPolarAngle
    this.controls.minPolarAngle = this.controls.maxPolarAngle = at + (want - at) * 0.25
    this.controls.update()
    this.controls.minPolarAngle = lo
    this.controls.maxPolarAngle = hi
    this.lastDist = this.camera.position.distanceTo(this.controls.target)
  }

  private loop = () => {
    if (this.disposed) return
    const t = this.clock.getElapsedTime()
    for (const m of this.materials.values()) m.userData.uniforms.uTime.value = t
    this.water.userData.uniforms.uTime.value = t
    // the shore is read from the tiles once they stand; the surf then comes up over a moment
    {
      const c = this.view?.campaign
      const su = this.water.userData.uniforms.uShoreOn
      if (c && !this.lay && this.shoreFor !== c.id && this.tileMeshes().length) {
        this.bakeShore(c)
        this.shoreFor = c.id
      }
      const want = c && this.shoreFor === c.id && !this.lay ? 1 : 0
      su.value = want ? Math.min(1, su.value + 0.02) : 0
    }
    this.chart.uniforms.uTime.value = t
    {
      // the working on the oak: it turns fast and flares while the world is being conjured
      const working = !this.bare && (!this.groups.size || !!this.lay)
      const cu = this.chart.uniforms
      const lag = Math.min(0.1, Math.max(0, t - this.lastT))
      this.spinRate += ((working ? 0.55 : 0.02) - this.spinRate) * (1 - Math.exp(-lag / 1.2))
      cu.uSpin.value += this.spinRate * lag
      const want = this.bare ? 0.3 + 0.06 * Math.sin(t * 0.9) : !this.groups.size ? 0.55 + 0.35 * Math.sin(t * 2.2) : this.lay ? 1.9 : 1
      cu.uPower.value += (want - cu.uPower.value) * (1 - Math.exp(-lag / 0.6))
    }
    this.moteMat.uniforms.uTime.value = t
    this.smokeMat.uniforms.uTime.value = t
    this.smokeMat.uniforms.uScale.value = this.renderer.domElement.height
    this.moteMat.uniforms.uScale.value = this.renderer.domElement.height
    flagTime.value = t
    if (this.fly) {
      const f = this.fly
      const u = Math.min(1, (performance.now() - f.start) / f.ms)
      const e = u * u * (3 - 2 * u)
      this.controls.target.lerpVectors(f.fromT, f.toT, e)
      this.camera.position.lerpVectors(f.fromP, f.toP, e)
      if (u >= 1) this.fly = null
    }
    if (this.lay) {
      const lay = this.lay
      const n = Math.floor((performance.now() - lay.start) / lay.step)
      for (const g of this.groups.values()) this.fillMesh(g, g.lo, g.loSlots)
      // the sea draws back from under each board tile as it lands (18 vertices a hexagon, in board order)
      const landed = Math.max(0, Math.floor((performance.now() - lay.start - LAND_MS) / lay.step))
      for (const o of this.terrain.children)
        if (o.userData.cover) (o as THREE.Mesh).geometry.setDrawRange(Math.min(landed, 1e6) * 288, Infinity)
      if (n > lay.last && n < lay.total && n % Math.max(1, Math.round(90 / lay.step)) === 0) this.onTileLaid?.()
      lay.last = Math.max(lay.last, n)
      if (n > lay.total + (LAND_MS * 1.35) / lay.step + 4) this.finishLaying()
      else if (this.layCam && !this.userMoved) {
        const u = THREE.MathUtils.clamp((performance.now() - lay.start + 900) / (lay.total * lay.step + 900 + LAND_MS * 1.35 + 4 * lay.step), 0, 1)
        const e = u * u * (3 - 2 * u)
        const off = this.layCam.offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (1 - e) * -0.95)
        const sph = new THREE.Spherical().setFromVector3(off)
        sph.radius *= THREE.MathUtils.lerp(0.66, 1, e)
        sph.phi = THREE.MathUtils.lerp(Math.PI * 0.44, sph.phi, e)
        this.controls.target.copy(this.layCam.target)
        this.camera.position.copy(this.layCam.target).add(new THREE.Vector3().setFromSpherical(sph))
      }
    }
    if (this.orbit && !this.fly && !this.lay) {
      const off = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.00035)
      this.camera.position.copy(this.controls.target).add(off)
    }
    this.controls.update()
    this.couplePitch()
    // pieces on the march: a straight path with a small hop
    const nowMs = performance.now()
    for (const m of this.marches.values()) {
      if (!m.obj) continue
      const u = (nowMs - m.start) / 900
      if (u >= 1) continue
      const e = u * u * (3 - 2 * u)
      m.obj.position.lerpVectors(m.from, m.to, e)
      m.obj.position.y += Math.sin(Math.PI * e) * 0.35
    }
    this.ember.opacity = 0.55 + 0.35 * Math.sin(t * 3.0)
    for (const m of this.markers.children) if (m.userData.turn) m.rotation.y = m.userData.base + m.userData.turn * t * 0.12
    const flash = this.weatherLayer.tick(t, this.camera, this.renderer.domElement.height, this.controls.target)
    if (flash > 0 && !this.wasFlash) this.onLightning?.()
    this.wasFlash = flash > 0
    this.flashNow = flash
    // the light follows the season's key
    const dt = Math.min(0.1, Math.max(0, t - this.lastT))
    this.lastT = t
    this.tickBeats(dt, t)
    this.applyDock(dt)
    const k = 1 - Math.exp(-dt / 0.8)
    const now = this.lightNow
    const goal = this.lightGoal
    now.sun.lerp(goal.sun, k)
    now.fill.lerp(goal.fill, k)
    now.intensity += (goal.intensity - now.intensity) * k
    now.fillIntensity += (goal.fillIntensity - now.fillIntensity) * k
    season.value.lerp(goal.season, k)
    if (Math.abs(goal.elevation - now.elevation) > 0.01) {
      now.elevation += (goal.elevation - now.elevation) * k
      this.placeSun()
    }
    this.sun.color.copy(now.sun)
    this.sun.intensity = now.intensity
    this.hemi.color.copy(now.fill)
    // lightning glows inside its own cloud (weatherLayer.ts LIGHTNING): the scene's lights never flash
    this.hemi.intensity = now.fillIntensity
    this.weatherLayer.setLight(
      this.weatherSun.copy(this.sun.position).sub(this.sun.target.position),
      this.weatherSunCol.copy(now.sun).multiplyScalar(now.intensity),
      this.weatherFill.copy(now.fill).multiplyScalar(now.fillIntensity * 3),
    )
    // far out the realms read as coloured territories; close in, the painting shows
    const far = this.camera.position.distanceTo(this.controls.target) / this.fitDistance
    political.value = THREE.MathUtils.smoothstep(far, 0.3, 0.85)
    // a shallow band of focus at the resting view too: it is what makes the table read as miniature
    this.grade.uniforms.uTilt.value = Math.max(0.32, 1 - THREE.MathUtils.smoothstep(far, 0.15, 0.7))
    this.grade.uniforms.uTime.value = t
    this.updateLod()
    if (this.hall) {
      this.illusionLight(this.hallGlow)
      tickHall(this.hall, t, this.hallGlow, this.hallSeason)
    }
    this.composer.render(dt)
    this.cullLabels()
    this.labelRenderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKey)
    this.labelRenderer.domElement.remove()
    this.sigilGold.dispose()
    this.sigilBlue.dispose()
    this.endFlood()
    stage.focus.value.w = 0
    stage.sweep.value.y = 0
    this.ember.dispose()
    this.shaft.dispose()
    this.controls.dispose()
    for (const g of this.loGeo.values()) g.dispose()
    for (const g of this.hiGeo.values()) g.dispose()
    for (const m of this.materials.values()) {
      m.dispose()
      ;(m.userData.depth as THREE.Material | undefined)?.dispose()
    }
    this.water.dispose()
    this.chart.dispose()
    this.working.geometry.dispose()
    ;(this.working.material as THREE.Material).dispose()
    this.underglow.dispose()
    this.moteMat.dispose()
    this.smokeMat.dispose()
    this.motes?.geometry.dispose()
    this.composer.dispose()
    this.weatherLayer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a2c, roughness: 0.55, metalness: 0.7 })
brass.userData.shared = true

/** The points on an army's base: engraved numerals on a brass plaque. */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 64)
  g.addColorStop(0, '#e2c377')
  g.addColorStop(1, '#8a6a2c')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 64)
  ctx.strokeStyle = '#3a2a12'
  ctx.lineWidth = 5
  ctx.strokeRect(4, 4, 120, 56)
  ctx.fillStyle = '#1b1612'
  // longer readings (a fleet's "75·1500") are set smaller to stay on the plaque
  let size = 44
  do ctx.font = `600 ${size}px Oswald, "Arial Narrow", sans-serif`
  while (ctx.measureText(text).width > 110 && --size > 18)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 35)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** An army as a playing piece (CRITIQUE 3.8): a round base rimmed in the realm's colour, its banner, its points. */
function makeArmyPiece(arms: Heraldry, points: number | string, phase: number): THREE.Group {
  const g = new THREE.Group()
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.225, 0.045, 36).translate(0, 0.0225, 0),
    new THREE.MeshStandardMaterial({ color: arms.primary, roughness: 0.55, metalness: 0.1 }),
  )
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.012, 36).translate(0, 0.051, 0), brass)
  top.receiveShadow = true
  g.add(top)
  const banner = makeClothFlag(arms, 0.95, phase)
  banner.position.y = 0.05
  g.add(banner)
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.085), new THREE.MeshStandardMaterial({ map: plaqueTexture(String(points)), roughness: 0.45, metalness: 0.5 }))
  plaque.position.set(0, 0.075, 0.2)
  plaque.rotation.x = -0.95
  g.add(plaque)
  return g
}

function pole(height: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.01, height, 6).translate(0, height / 2, 0),
    new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.7, metalness: 0.2 }),
  )
  m.castShadow = true
  return m
}

function pennant(color: string, w: number, h: number): THREE.Mesh {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(w, h * 0.22)
  shape.lineTo(w * 0.72, h * 0.5)
  shape.lineTo(w, h * 0.78)
  shape.lineTo(0, h)
  const m = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide }),
  )
  m.castShadow = true
  return m
}

function makeFlag(color: string, height: number): THREE.Group {
  const g = new THREE.Group()
  g.add(pole(height))
  const p = pennant(color, height * 0.42, height * 0.3)
  p.position.set(0.008, height * 0.66, 0)
  g.add(p)
  return g
}

/**
 * Height of each vertex above the tile's "ground" in print mm: the heightmap after a morphological
 * opening (erode then dilate) with a ~3 mm window, which keeps hills and mountains but removes anything
 * narrower: trees, boulders, houses. Used by the terrain material to paint canopy, walls and roofs.
 */
/** A tile's height field, filtered (surfaceGrids); the same for both levels of detail of a tile. */
interface SurfaceGrids {
  n: number
  opened: Float32Array
  openedWide: Float32Array
  openedBroad: Float32Array
  roughMax: Float32Array
}
const SURF_CELL = 0.5 * MM
const SURF_N = Math.ceil(2.1 / SURF_CELL)
function surfIdx(x: number, z: number): number {
  const half = SURF_N / 2
  const i = Math.min(SURF_N - 1, Math.max(0, Math.floor(x / SURF_CELL + half)))
  const j = Math.min(SURF_N - 1, Math.max(0, Math.floor(z / SURF_CELL + half)))
  return j * SURF_N + i
}

function surfaceMasks(pos: Float32Array, g: SurfaceGrids): { prot: Float32Array; canopy: Float32Array; built: Float32Array } {
  const count = pos.length / 3
  const out = new Float32Array(count)
  const canopy = new Float32Array(count * 2)
  const built = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    const k = surfIdx(pos[v * 3], pos[v * 3 + 2])
    built[v] = (pos[v * 3 + 1] - g.openedBroad[k]) / MM
    out[v] = (pos[v * 3 + 1] - g.opened[k]) / MM
    canopy[v * 2] = (pos[v * 3 + 1] - g.openedWide[k]) / MM
    canopy[v * 2 + 1] = g.roughMax[k]
  }
  return { prot: out, canopy, built }
}

function surfaceGrids(pos: Float32Array): SurfaceGrids {
  const cell = SURF_CELL
  const n = Math.ceil(2.1 / cell)
  const half = n / 2
  const grid = new Float32Array(n * n).fill(-1)
  const idx = (x: number, z: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(x / cell + half)))
    const j = Math.min(n - 1, Math.max(0, Math.floor(z / cell + half)))
    return j * n + i
  }
  const count = pos.length / 3
  for (let v = 0; v < count; v++) {
    const k = idx(pos[v * 3], pos[v * 3 + 2])
    if (pos[v * 3 + 1] > grid[k]) grid[k] = pos[v * 3 + 1]
  }
  // fill empty cells from neighbours so the filters see a continuous surface
  for (let pass = 0; pass < 4; pass++) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i
        if (grid[k] >= 0) continue
        let best = -1
        if (i > 0) best = Math.max(best, grid[k - 1])
        if (i < n - 1) best = Math.max(best, grid[k + 1])
        if (j > 0) best = Math.max(best, grid[k - n])
        if (j < n - 1) best = Math.max(best, grid[k + n])
        if (best >= 0) grid[k] = best
      }
  }
  // Running min or max over a square window, one axis at a time, by van Herk / Gil-Werman (a fixed three
  // comparisons a cell, whatever the window). Empty cells (below zero) are passed over, as before: a
  // window's max ignores them, and a min is taken only where the cell itself holds a height.
  const filter = (src: Float32Array, pick: (a: number, b: number) => number, r = 3) => {
    const isMax = pick === Math.max
    const id = isMax ? -Infinity : Infinity
    const w = 2 * r + 1
    const L = Math.ceil((n + 2 * r) / w) * w
    const p = new Float32Array(L)
    const g = new Float32Array(L)
    const h = new Float32Array(L)
    const line = new Float32Array(n)
    const pass = (from: Float32Array, to: Float32Array, rows: boolean) => {
      for (let o = 0; o < n; o++) {
        p.fill(id)
        for (let t = 0; t < n; t++) {
          const v = from[rows ? o * n + t : t * n + o]
          p[t + r] = !isMax && v < 0 ? Infinity : v
        }
        for (let i = 0; i < L; i++) g[i] = i % w === 0 ? p[i] : isMax ? (p[i] > g[i - 1] ? p[i] : g[i - 1]) : p[i] < g[i - 1] ? p[i] : g[i - 1]
        for (let i = L - 1; i >= 0; i--) h[i] = i % w === w - 1 ? p[i] : isMax ? (p[i] > h[i + 1] ? p[i] : h[i + 1]) : p[i] < h[i + 1] ? p[i] : h[i + 1]
        for (let t = 0; t < n; t++) {
          const a = h[t]
          const b = g[t + 2 * r]
          line[t] = isMax ? (a > b ? a : b) : a < b ? a : b
        }
        for (let t = 0; t < n; t++) {
          const k = rows ? o * n + t : t * n + o
          to[k] = !isMax && from[k] < 0 ? -1 : line[t]
        }
      }
    }
    const tmp = new Float32Array(src.length)
    const dst = new Float32Array(src.length)
    pass(src, tmp, true)
    pass(tmp, dst, false)
    return dst
  }
  // small window (3.5 mm): single trees, boulders, houses
  const opened = filter(filter(grid, Math.min), Math.max)
  // wide window (8.5 mm): whole woods and copses stand out too; broad hills and mountains do not
  const openedWide = filter(filter(grid, Math.min, 8), Math.max, 8)
  // broad window (20.5 mm): whole keeps and curtain walls stand out; the hill a castle sits on does not
  const openedBroad = filter(filter(grid, Math.min, 20), Math.max, 20)
  // ruggedness: tree crowns are bumpy at millimetre scale, grass, hills and fields are smooth
  const blur = new Float32Array(grid.length)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let sum = 0
      let cnt = 0
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
          sum += grid[jj * n + ii]
          cnt++
        }
      blur[j * n + i] = sum / cnt
    }
  const rough = new Float32Array(grid.length)
  for (let k = 0; k < grid.length; k++) rough[k] = Math.abs(grid[k] - blur[k]) / MM
  const roughMax = filter(rough, Math.max, 2)
  return { n, opened, openedWide, openedBroad, roughMax }
}


