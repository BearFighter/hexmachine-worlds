import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import type { Campaign, Hex } from '../campaign/types'
import { calendarOf, frontsAt, seasonalAnomaly, seasonWeights, weatherMap } from '../campaign/weather'
import { asset } from '../campaign/assets'
import { TILES } from './catalog'
import { fromWorld, key, toWorld } from './hexgrid'
import { climate, createTerrainMaterial, FAMILY, MM, season } from './terrainMaterial'
import { flagTime, makeClothFlag } from './flags'
import { WeatherLayer } from './weatherLayer'
import { createWaterMaterial, hexSheet } from './waterMaterial'

/** Water levels in print mm (see waterMaterial.ts). */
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
}

/** Paint family from the tile catalogue (docs/tiles/hexton-tiles.md). */
function familyOf(code: string): number {
  const t = TILES[code]
  if (!t) return FAMILY.land
  if (t.category === 'Agriculture') return FAMILY.farm
  if (t.settlement.includes('fortress')) return FAMILY.fortress
  if (t.settlement.length) return FAMILY.settlement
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
  if (t?.settlement.length && isDry(code)) return 0
  return t && (t.pack === 'sea' || t.pack === 'coastal' || t.special === 'riverEnd') ? SEA_WATER_MM : RIVER_WATER_MM
}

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
  private readonly hemi = new THREE.HemisphereLight(0xe6e2d8, 0x4a3d2c, 0.35)
  private readonly weatherLayer = new WeatherLayer()
  private seasonLight = { sun: 2.4, hemi: 0.35 }
  private builtFor = ''
  private view: WorldView | null = null
  private disposed = false
  private clock = new THREE.Clock()
  private raf = 0
  private framed = false
  private frameBox: THREE.Box3 | null = null
  private userMoved = false
  onReady: (() => void) | null = null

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
    this.controls.minDistance = 1.6
    this.controls.maxDistance = 60
    this.controls.maxPolarAngle = Math.PI * 0.43
    this.controls.minPolarAngle = 0.12
    // once the player pans, zooms or turns the map, stop refitting it on window resizes
    this.controls.addEventListener('start', () => {
      this.userMoved = true
    })

    this.setupAtmosphere()
    this.scene.add(this.terrain, this.markers, this.weatherLayer.group)
    this.loop()
  }

  private setupAtmosphere(): void {
    const sky = new Sky()
    sky.scale.setScalar(300)
    const u = sky.material.uniforms
    u.turbidity.value = 6
    u.rayleigh.value = 1.4
    u.mieCoefficient.value = 0.006
    u.mieDirectionalG.value = 0.82
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(215))
    u.sunPosition.value.copy(sunDir)
    this.scene.add(sky)

    // Image-based light: three's neutral RoomEnvironment, like a painted model under studio lights. The
    // blue sky stays as the backdrop only; as ambient light it turned every shadowed face blue.
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.45
    pmrem.dispose()

    this.scene.fog = new THREE.FogExp2(0xb9c3c6, 0.012)
    this.scene.add(this.hemi)
    this.sun.position.copy(sunDir).multiplyScalar(40)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.scene.add(this.sun, this.sun.target)

    // The table the map lies on: unexplored land beyond the edge of the tiles (p13 rule 5).
    const table = new THREE.Mesh(
      new THREE.CircleGeometry(200, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 1 }),
    )
    table.position.y = -0.002
    table.receiveShadow = true
    this.scene.add(table)
  }

  resize(): void {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (!this.userMoved) this.fitCamera()
  }

  private options: WorldOptions = { clouds: true, labels: true }

  setOptions(o: WorldOptions): void {
    this.options = { ...o }
    this.weatherLayer.setCloudsVisible(o.clouds)
  }

  /** Bring a hex to the middle of the view. */
  flyToHex(hexId: string): void {
    const h = this.view?.campaign.hexes.find((x) => x.id === hexId)
    if (!h) return
    const w = toWorld(h)
    const move = new THREE.Vector3(w.x, 0, w.z).sub(this.controls.target)
    this.controls.target.add(move)
    this.camera.position.add(move)
    this.userMoved = true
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
    const a = fromWorld(point.x, point.z)
    const id = key(a.q, a.r)
    return this.view?.campaign.hexes.some((h) => h.id === id) ? id : null
  }

  setView(view: WorldView): void {
    this.view = view
    const sig = `${view.campaign.id}|${view.campaign.hexes.map((h) => h.showTile + h.showRot).join('')}`
    if (sig !== this.builtFor) {
      this.builtFor = sig
      void this.buildTerrain(view.campaign)
    } else {
      this.updateStates()
    }
    this.buildMarkers()
  }

  private async loadTile(code: string, level: 'lo' | 'hi'): Promise<THREE.BufferGeometry | null> {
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
        const out = new Float32Array(src.count * 3)
        const v = new THREE.Vector3()
        for (let i = 0; i < src.count; i++) {
          v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld)
          out[i * 3] = v.x
          out[i * 3 + 1] = v.y
          out[i * 3 + 2] = v.z
        }
        g.setAttribute('position', new THREE.BufferAttribute(out, 3))
        const surf = surfaceMasks(out)
        g.setAttribute('aProt', new THREE.BufferAttribute(surf.prot, 1))
        g.setAttribute('aCanopy', new THREE.BufferAttribute(surf.canopy, 2))
        g.setAttribute('aBuilt', new THREE.BufferAttribute(surf.built, 1))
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
    const groups = new Map<string, Instance[]>()
    const add = (code: string, item: Instance) => {
      if (!groups.has(code)) groups.set(code, [])
      groups.get(code)!.push(item)
    }
    for (const h of c.hexes) add(h.showTile, { q: h.q, r: h.r, rot: h.showRot, hexId: h.id })
    for (const s of c.sea) add(s.tile, { q: s.q, r: s.r, rot: s.rot, hexId: null })

    // Biome climate (looks only): runs from the map's south edge to its north edge; seeded per campaign.
    const northness = c.hexes.map((h) => -toWorld(h).z)
    const rnd = (k: number) => ((Math.imul(c.seed ^ k, 2654435761) >>> 0) % 10000) / 10000
    climate.value.set(rnd(17) * 500, rnd(91) * 500, Math.min(...northness) - 1, Math.max(...northness) + 1)

    const codes = [...groups.keys()]
    await Promise.all(
      codes.map(async (code) => {
        if (this.loGeo.has(code)) return
        const geo = await this.loadTile(code, 'lo')
        if (geo) this.loGeo.set(code, geo)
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
        lo: this.makeTileMesh(code, geo, items.length),
        hi: null,
        loSlots: [],
        hiSlots: [],
      }
      this.terrain.add(group.lo)
      this.groups.set(code, group)
    }
    // Water sheets: river/marsh level on inland hexes, sea level on coasts and open sea.
    this.terrain.children.filter((o) => o.userData.water).forEach((o) => this.terrain.remove(o))
    const cells = [
      // towns, farms and forts are carved below river level in places: no water sheet on them unless
      // the tile itself carries a river or coast
      ...c.hexes
        .filter((h) => waterMm(h.showTile) > 0)
        .map((h) => ({ ...toWorld(h), y: waterMm(h.showTile) * MM })),
      ...c.sea.map((s) => ({ ...toWorld(s), y: SEA_WATER_MM * MM })),
    ]
    const water = new THREE.Mesh(hexSheet(cells, 1.0), this.water)
    water.userData.water = true
    water.receiveShadow = true
    this.terrain.add(water)

    this.fitShadow(c)
    if (!this.framed) this.frame(c)
    this.lodFrom.set(Infinity, 0, 0)
    this.updateStates()
    this.updateLod(true)
    this.buildMarkers()
    this.onReady?.()
    void this.loadHi(sig)
  }

  private makeTileMesh(code: string, geo: THREE.BufferGeometry, n: number): THREE.InstancedMesh {
    const fam = familyOf(code)
    const wm = waterMm(code)
    const mk = `${fam}|${wm}`
    if (!this.materials.has(mk)) this.materials.set(mk, createTerrainMaterial(fam, wm))
    const mesh = new THREE.InstancedMesh(geo, this.materials.get(mk)!, n)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    geo.setAttribute('aOwner', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4))
    geo.setAttribute('aRoof', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aWeather', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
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
      g.centres.forEach((c, i) => (g.hi && c.distanceTo(cam) < HI_RANGE ? hi : lo).push(i))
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
    slots.forEach((item, slot) => {
      mesh.setMatrixAt(slot, g.matrices[item])
      owner.setXYZ(slot, g.owner[item * 3], g.owner[item * 3 + 1], g.owner[item * 3 + 2])
      state.setXYZW(slot, g.state[item * 4], g.state[item * 4 + 1], g.state[item * 4 + 2], g.state[item * 4 + 3])
      roof.setXYZ(slot, g.roof[item * 3], g.roof[item * 3 + 1], g.roof[item * 3 + 2])
      weather.setXYZ(slot, g.weather[item * 3], g.weather[item * 3 + 1], g.weather[item * 3 + 2])
    })
    mesh.count = slots.length
    mesh.instanceMatrix.needsUpdate = true
    owner.needsUpdate = true
    state.needsUpdate = true
    roof.needsUpdate = true
    weather.needsUpdate = true
  }

  private bounds(c: Campaign): THREE.Box3 {
    const box = new THREE.Box3()
    for (const h of [...c.hexes, ...c.sea]) {
      const w = toWorld(h)
      box.expandByPoint(new THREE.Vector3(w.x - 1, 0, w.z - 1))
      box.expandByPoint(new THREE.Vector3(w.x + 1, 1, w.z + 1))
    }
    return box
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
    cam.far = 120
    cam.updateProjectionMatrix()
    this.sun.target.position.copy(centre)
    this.sun.position.copy(centre).add(this.sun.position.clone().sub(this.sun.target.position).normalize().multiplyScalar(50))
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
    this.fitCamera()
  }

  /** Put the whole map on screen: binary-search the camera distance along a fixed view direction. */
  private fitCamera(): void {
    const box = this.frameBox
    if (!box) return
    const centre = box.getCenter(new THREE.Vector3())
    centre.y = 0
    const dir = new THREE.Vector3(0, 0.82, 0.62).normalize()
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
        return Math.abs(v.x) <= 0.94 && Math.abs(v.y) <= 0.94 && v.z < 1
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
    this.controls.maxDistance = Math.max(30, hi * 1.8)
    this.controls.update()
    this.userMoved = false
  }

  private updateStates(): void {
    const v = this.view
    if (!v) return
    const c = v.campaign
    const byId = new Map(c.hexes.map((h) => [h.id, h]))
    const heraldry = new Map(c.players.map((p) => [p.id, p.heraldry]))
    const color = new THREE.Color()
    const roof = new THREE.Color()
    this.updateSky(c)
    const sky = weatherMap(c)
    for (const g of this.groups.values()) {
      g.items.forEach((it, i) => {
        const hex = it.hexId ? byId.get(it.hexId) : undefined
        let has = 0
        let roofs = 0
        const arms = hex?.owner ? heraldry.get(hex.owner) : undefined
        // razed (p32): charred roofs and soot (state.w = 2)
        if (hex?.razed) roofs = 2
        if (arms) {
          // lift the colour a little so the border reads on painted terrain
          color.set(arms.primary).offsetHSL(0, 0.15, 0.1).convertSRGBToLinear()
          // the realm's roofs: its primary colour, a touch darker, as painted tiles (sRGB, the shader's palette)
          roof.set(arms.primary).multiplyScalar(0.85)
          has = 1
          roofs = Math.max(roofs, 1)
        } else if (hex && hex.settlement === 'city' && !hex.owner && !hex.razed) {
          color.set(INDEPENDENT).convertSRGBToLinear()
          has = 0.7
        }
        g.owner.set([color.r, color.g, color.b], i * 3)
        g.roof.set([roof.r, roof.g, roof.b], i * 3)
        g.state.set(
          [has, hex && hex.id === v.selectedHexId ? 1 : 0, hex && (v.reachable.has(hex.id) || v.highlight.has(hex.id)) ? 1 : 0, roofs],
          i * 4,
        )
        const w = sky.get(key(it.q, it.r))
        const wet = w && (w.kind === 'rain' || w.kind === 'storm') ? 0.5 + 0.5 * w.intensity : 0
        g.weather.set([w?.snowCover ?? 0, w?.cloud ?? 0, wet], i * 3)
      })
      this.fillMesh(g, g.lo, g.loSlots)
      if (g.hi) this.fillMesh(g, g.hi, g.hiSlots)
    }
  }

  /** The time of year and this turn's weather: shader uniforms, light, rain, snow and clouds. */
  private updateSky(c: Campaign): void {
    const cal = calendarOf(c)
    const w = seasonWeights(cal.phase)
    season.value.set(seasonalAnomaly(cal.phase), w.spring, w.autumn, w.winter)
    // low winter sun, high summer sun: less light in the dark half of the year
    this.seasonLight = { sun: 2.4 * (0.78 + 0.22 * (w.summer + w.spring * 0.7)), hemi: 0.35 + 0.08 * w.winter }
    this.sun.color.set(0xffe2b8).lerp(new THREE.Color(0xdfe6f2), w.winter)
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
    if (!this.groups.size) return
    const c = v.campaign
    const heraldryOf = (owner: string | null) => (owner ? c.players.find((p) => p.id === owner)?.heraldry : undefined)
    // Settlement flags (p4: coloured flags show who controls a settlement; p59: the conqueror's flag goes
    // up when a settlement is stormed). A held settlement flies its realm's banner over the town, an
    // independent one the orange pennant (p13).
    for (const h of c.hexes) {
      const s = h.settlement
      if (s !== 'village' && s !== 'fortress' && s !== 'city' && s !== 'capital') continue
      const w = toWorld(h)
      if (h.razed) {
        // ruins (p32): a charred marker instead of a flag
        const ruin = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('✕', '#3a2a20', 70) }))
        ruin.scale.set(0.18, 0.18, 1)
        ruin.position.set(w.x, this.highestNear(w.x, w.z, 0.28).y + 0.22, w.z)
        this.markers.add(ruin)
        continue
      }
      const arms = heraldryOf(h.owner)
      const height = s === 'capital' ? 0.62 : s === 'city' ? 0.52 : 0.42
      if (arms) {
        // above the settlement: on its highest ground near the centre of the tile
        const spot = this.highestNear(w.x, w.z, 0.28)
        const flag = makeClothFlag(arms, height, (h.q * 1.7 + h.r * 2.9) % 6.28)
        flag.position.set(spot.x, spot.y, spot.z)
        flag.add(glyph(s, arms.primary, height))
        this.markers.add(flag)
      } else {
        const x = w.x + 0.42
        const z = w.z - 0.18
        const flag = makeFlag(INDEPENDENT, height * 0.9, s)
        flag.position.set(x, this.groundAt(x, z), z)
        this.markers.add(flag)
      }
    }
    // Legendary sites (PROPOSALS.md P1): a star over the tile.
    for (const h of c.hexes) {
      if (!TILES[h.tile]?.legendary) continue
      const w = toWorld(h)
      const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('✦', '#b08a3e', 70) }))
      star.scale.set(0.2, 0.2, 1)
      star.position.set(w.x, this.highestNear(w.x, w.z, 0.3).y + 0.3, w.z)
      this.markers.add(star)
    }
    // Army banners with their point totals.
    for (const army of c.armies) {
      const h = c.hexes.find((x) => x.id === army.hexId)
      const arms = heraldryOf(army.playerId)
      if (!h || !arms) continue
      const w = toWorld(h)
      const x = w.x - 0.35
      const z = w.z + 0.3
      const banner = makeClothFlag(arms, 0.95, (h.q * 2.3 + h.r) % 6.28)
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(String(army.points), arms.primary, 56) }))
      label.scale.set(0.34, 0.34, 1)
      label.position.y = 1.12
      banner.add(label)
      banner.position.set(x, this.groundAt(x, z), z)
      this.markers.add(banner)
    }
  }

  private loop = () => {
    if (this.disposed) return
    const t = this.clock.getElapsedTime()
    for (const m of this.materials.values()) m.userData.uniforms.uTime.value = t
    this.water.userData.uniforms.uTime.value = t
    flagTime.value = t
    this.controls.update()
    const flash = this.weatherLayer.tick(t, this.camera, this.renderer.domElement.height, this.controls.target)
    this.sun.intensity = this.seasonLight.sun
    this.hemi.intensity = this.seasonLight.hemi + flash * 1.6
    this.updateLod()
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.loop)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.controls.dispose()
    for (const g of this.loGeo.values()) g.dispose()
    for (const g of this.hiGeo.values()) g.dispose()
    for (const m of this.materials.values()) m.dispose()
    this.water.dispose()
    this.weatherLayer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

const SETTLEMENT_GLYPH: Record<string, string> = { village: '⌂', fortress: '♜', city: '♛', capital: '♚' }

function labelTexture(text: string, ring: string, font: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(64, 64, 52, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(28, 23, 17, 0.92)'
  ctx.fill()
  ctx.lineWidth = 9
  ctx.strokeStyle = ring
  ctx.stroke()
  ctx.fillStyle = '#f4ead2'
  ctx.font = `bold ${font}px Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 68)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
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

function makeFlag(color: string, height: number, settlement: string): THREE.Group {
  const g = new THREE.Group()
  g.add(pole(height))
  const p = pennant(color, height * 0.42, height * 0.3)
  p.position.set(0.008, height * 0.66, 0)
  g.add(p)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(SETTLEMENT_GLYPH[settlement], color, 66), depthTest: true }))
  sprite.scale.set(0.2, 0.2, 1)
  sprite.position.y = height + 0.12
  g.add(sprite)
  return g
}

/** The settlement-type disc above a realm's flag. */
function glyph(settlement: string, ring: string, height: number): THREE.Sprite {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(SETTLEMENT_GLYPH[settlement], ring, 66) }))
  sprite.scale.set(0.18, 0.18, 1)
  sprite.position.y = height + 0.14
  return sprite
}

/**
 * Height of each vertex above the tile's "ground" in print mm: the heightmap after a morphological
 * opening (erode then dilate) with a ~3 mm window, which keeps hills and mountains but removes anything
 * narrower: trees, boulders, houses. Used by the terrain material to paint canopy, walls and roofs.
 */
function surfaceMasks(pos: Float32Array): { prot: Float32Array; canopy: Float32Array; built: Float32Array } {
  const cell = 0.5 * MM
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
  const filter = (src: Float32Array, pick: (a: number, b: number) => number, r = 3) => {
    const tmp = new Float32Array(src.length)
    const dst = new Float32Array(src.length)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let m = src[j * n + i]
        for (let d = -r; d <= r; d++) {
          const ii = i + d
          if (ii >= 0 && ii < n && src[j * n + ii] >= 0) m = pick(m, src[j * n + ii])
        }
        tmp[j * n + i] = m
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let m = tmp[j * n + i]
        for (let d = -r; d <= r; d++) {
          const jj = j + d
          if (jj >= 0 && jj < n && tmp[jj * n + i] >= 0) m = pick(m, tmp[jj * n + i])
        }
        dst[j * n + i] = m
      }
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
  const out = new Float32Array(count)
  const canopy = new Float32Array(count * 2)
  const built = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    built[v] = (pos[v * 3 + 1] - openedBroad[idx(pos[v * 3], pos[v * 3 + 2])]) / MM
    const k = idx(pos[v * 3], pos[v * 3 + 2])
    out[v] = (pos[v * 3 + 1] - opened[k]) / MM
    canopy[v * 2] = (pos[v * 3 + 1] - openedWide[k]) / MM
    canopy[v * 2 + 1] = roughMax[k]
  }
  return { prot: out, canopy, built }
}

