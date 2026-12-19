import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Campaign, TerrainType } from '../campaign/types'
import { PLAYER_COLORS } from '../campaign/data'
import { loadTileSet, type TileSet } from '../world/tiles'

const R = 1
const SPACING_X = Math.sqrt(3) * R
const SPACING_Z = 1.5 * R

const FALLBACK_HEIGHT: Record<TerrainType, number> = {
  field: 0.1,
  forest: 0.18,
  hillside: 0.32,
  town: 0.16,
  keep: 0.24,
}

const FALLBACK_COLOR: Record<TerrainType, string> = {
  field: '#a89457',
  forest: '#52683c',
  hillside: '#8f7a5c',
  town: '#93805f',
  keep: '#7d7c76',
}

function hexToWorld(col: number, row: number): { x: number; z: number } {
  return { x: col * SPACING_X + (row % 2) * (SPACING_X / 2), z: row * SPACING_Z }
}

/** Stable per-campaign variant pick so settlements look unique but consistent. */
function variantHash(campaign: Campaign, col: number, row: number): number {
  let h = (campaign.seed ^ Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

interface WorldState {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  terrainGroup: THREE.Group
  markerGroup: THREE.Group
  tileSet: TileSet | null
  builtCampaignId: string
  pickables: THREE.Object3D[]
  terrainDisposables: Array<{ dispose: () => void }>
  markerDisposables: Array<{ dispose: () => void }>
  mapCenter: THREE.Vector3
}

interface Props {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  onSelectHex: (id: string) => void
}

function makeLabelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(64, 64, 50, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(24, 20, 15, 0.92)'
  ctx.fill()
  ctx.lineWidth = 9
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = '#f6efe0'
  ctx.font = 'bold 58px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 68)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({ map: texture })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(0.6, 0.6, 1)
  return sprite
}

function clearGroup(group: THREE.Group, disposables: Array<{ dispose: () => void }>): void {
  for (const child of [...group.children]) {
    child.traverse((o) => {
      if (o instanceof THREE.Sprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    group.remove(child)
  }
  for (const d of disposables) d.dispose()
  disposables.length = 0
}

function buildTerrain(state: WorldState, campaign: Campaign): void {
  clearGroup(state.terrainGroup, state.terrainDisposables)
  state.pickables = []
  state.builtCampaignId = campaign.id

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
  })
  state.terrainDisposables.push(material)

  for (const hex of campaign.hexes) {
    const { x, z } = hexToWorld(hex.col, hex.row)
    const variants = state.tileSet?.categories[hex.terrain]
    let mesh: THREE.Mesh
    if (variants && variants.length) {
      const geometry = variants[Math.floor(variantHash(campaign, hex.col, hex.row) * variants.length)]
      mesh = new THREE.Mesh(geometry, material)
    } else {
      const height = FALLBACK_HEIGHT[hex.terrain]
      const geometry = new THREE.CylinderGeometry(R * 0.98, R * 0.98, height, 6)
      geometry.rotateY(Math.PI / 6)
      geometry.translate(0, height / 2, 0)
      const fallbackMaterial = new THREE.MeshStandardMaterial({
        color: FALLBACK_COLOR[hex.terrain],
        roughness: 0.95,
        flatShading: true,
      })
      mesh = new THREE.Mesh(geometry, fallbackMaterial)
    }
    mesh.position.set(x, 0, z)
    mesh.userData.hexId = hex.id
    state.terrainGroup.add(mesh)
    state.pickables.push(mesh)
  }

  // Keep the map centered on the origin.
  const mid = new THREE.Vector3(
    ((campaign.cols - 1) * SPACING_X) / 2 + SPACING_X / 4,
    0,
    ((campaign.rows - 1) * SPACING_Z) / 2,
  )
  state.terrainGroup.position.set(-mid.x, 0, -mid.z)
  state.markerGroup.position.set(-mid.x, 0, -mid.z)
  state.mapCenter.set(0, 0, 0)
}

function buildMarkers(
  state: WorldState,
  campaign: Campaign,
  selectedHexId: string | null,
  reachable: ReadonlySet<string>,
): void {
  clearGroup(state.markerGroup, state.markerDisposables)

  const ringGeometry = new THREE.RingGeometry(0.9, 1.0, 6, 1, Math.PI / 6)
  ringGeometry.rotateX(-Math.PI / 2)
  const thinRing = new THREE.RingGeometry(0.94, 1.0, 6, 1, Math.PI / 6)
  thinRing.rotateX(-Math.PI / 2)
  state.markerDisposables.push(ringGeometry, thinRing)

  const playerMaterials = campaign.players.map(
    (_, i) =>
      new THREE.MeshBasicMaterial({
        color: PLAYER_COLORS[i % PLAYER_COLORS.length],
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
  )
  state.markerDisposables.push(...playerMaterials)

  const reachMaterial = new THREE.MeshBasicMaterial({
    color: '#e8c547',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const selectMaterial = new THREE.MeshBasicMaterial({
    color: '#f5efe2',
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  state.markerDisposables.push(reachMaterial, selectMaterial)

  for (const hex of campaign.hexes) {
    const { x, z } = hexToWorld(hex.col, hex.row)
    const ownerIndex = hex.owner ? campaign.players.findIndex((p) => p.id === hex.owner) : -1
    if (ownerIndex >= 0) {
      const ring = new THREE.Mesh(ringGeometry, playerMaterials[ownerIndex])
      ring.position.set(x, 0.03, z)
      state.markerGroup.add(ring)
    }
    if (reachable.has(hex.id)) {
      const ring = new THREE.Mesh(thinRing, reachMaterial)
      ring.position.set(x, 0.045, z)
      state.markerGroup.add(ring)
    }
    if (hex.id === selectedHexId) {
      const ring = new THREE.Mesh(ringGeometry, selectMaterial)
      ring.position.set(x, 0.055, z)
      state.markerGroup.add(ring)
    }
  }

  // Army banners.
  for (const army of campaign.armies) {
    const playerIndex = campaign.players.findIndex((p) => p.id === army.playerId)
    const color = PLAYER_COLORS[playerIndex % PLAYER_COLORS.length]
    const armyHex = campaign.hexes.find((h) => h.id === army.hexId)
    if (!armyHex) continue
    const { x, z } = hexToWorld(armyHex.col, armyHex.row)
    const banner = new THREE.Group()
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#33291f', roughness: 0.8 })
    const poleGeometry = new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6)
    const flagMaterial = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.8,
      side: THREE.DoubleSide,
    })
    state.markerDisposables.push(poleMaterial, poleGeometry, flagMaterial)
    const pole = new THREE.Mesh(poleGeometry, poleMaterial)
    pole.position.y = 0.6
    banner.add(pole)
    const flagShape = new THREE.Shape()
    flagShape.moveTo(0, 0)
    flagShape.lineTo(0.52, 0.09)
    flagShape.lineTo(0.36, 0.21)
    flagShape.lineTo(0.52, 0.33)
    flagShape.lineTo(0, 0.4)
    const flagGeometry = new THREE.ShapeGeometry(flagShape)
    state.markerDisposables.push(flagGeometry)
    const flag = new THREE.Mesh(flagGeometry, flagMaterial)
    flag.position.set(0.02, 0.78, 0)
    banner.add(flag)
    const token = makeLabelSprite(String(army.points), color)
    token.position.set(0, 1.5, 0)
    banner.add(token)
    banner.position.set(x + 0.3, 0, z + 0.45)
    state.markerGroup.add(banner)
  }

  // Capital markers.
  for (const player of campaign.players) {
    const hex = campaign.hexes.find((h) => h.id === player.capitalHexId)
    if (!hex) continue
    const { x, z } = hexToWorld(hex.col, hex.row)
    const geometry = new THREE.OctahedronGeometry(0.14)
    const material = new THREE.MeshStandardMaterial({
      color: '#c9a227',
      metalness: 0.6,
      roughness: 0.35,
      emissive: '#4a3a08',
      emissiveIntensity: 0.5,
    })
    state.markerDisposables.push(geometry, material)
    const gem = new THREE.Mesh(geometry, material)
    gem.position.set(x, 1.65, z)
    state.markerGroup.add(gem)
  }
}

export default function HexWorld({ campaign, selectedHexId, reachable, onSelectHex }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<WorldState | null>(null)
  const campaignRef = useRef(campaign)
  campaignRef.current = campaign
  const selectRef = useRef(onSelectHex)
  selectRef.current = onSelectHex
  const selectionRef = useRef(selectedHexId)
  selectionRef.current = selectedHexId
  const reachableRef = useRef(reachable)
  reachableRef.current = reachable

  useEffect(() => {
    const container = containerRef.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
    camera.position.set(0, 10, 10)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enablePan = false
    controls.minDistance = 4
    controls.maxDistance = 24
    controls.minPolarAngle = 0.15
    controls.maxPolarAngle = Math.PI * 0.42

    scene.add(new THREE.HemisphereLight(0xfff6e8, 0x40382c, 1.15))
    const key = new THREE.DirectionalLight(0xfff0d8, 1.7)
    key.position.set(6, 12, 6)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xcfd8e8, 0.5)
    fill.position.set(-8, 6, -4)
    scene.add(fill)

    const terrainGroup = new THREE.Group()
    const markerGroup = new THREE.Group()
    scene.add(terrainGroup)
    scene.add(markerGroup)

    const state: WorldState = {
      renderer,
      scene,
      camera,
      controls,
      terrainGroup,
      markerGroup,
      tileSet: null,
      builtCampaignId: '',
      pickables: [],
      terrainDisposables: [],
      markerDisposables: [],
      mapCenter: new THREE.Vector3(),
    }
    worldRef.current = state

    // Frame the map once per campaign.
    const c = campaignRef.current
    const width = (c.cols - 1) * SPACING_X + SPACING_X
    const depth = (c.rows - 1) * SPACING_Z + 2 * R
    const radius = Math.max(width, depth) * 0.62
    const fov = (camera.fov * Math.PI) / 180
    const distance = radius / Math.tan(fov / 2)
    camera.position.set(0, distance * 0.72, distance * 0.72)
    controls.target.set(0, 0, 0)
    controls.update()

    const resize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()

    let raf = 0
    const loop = () => {
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX
      downY = e.clientY
    }
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(state.pickables, false)
      if (hits.length) {
        const id = hits[0].object.userData.hexId as string | undefined
        if (id) selectRef.current(id)
      }
    }
    let hoverRaf = 0
    const onPointerMove = (e: PointerEvent) => {
      if (hoverRaf) return
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0
        const rect = renderer.domElement.getBoundingClientRect()
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hits = raycaster.intersectObjects(state.pickables, false)
        renderer.domElement.style.cursor = hits.length ? 'pointer' : 'grab'
      })
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointermove', onPointerMove)

    loadTileSet().then((tileSet) => {
      state.tileSet = tileSet
      state.builtCampaignId = ''
      worldRef.current = state
      // Terrain rebuilds on the next campaign effect pass; force one now.
      buildTerrain(state, campaignRef.current)
      buildMarkers(
        state,
        campaignRef.current,
        selectionRef.current,
        reachableRef.current,
      )
    })

    return () => {
      cancelAnimationFrame(raf)
      if (hoverRaf) cancelAnimationFrame(hoverRaf)
      observer.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      controls.dispose()
      clearGroup(terrainGroup, state.terrainDisposables)
      clearGroup(markerGroup, state.markerDisposables)
      state.tileSet?.categories &&
        Object.values(state.tileSet.categories).forEach((geoms) =>
          geoms?.forEach((g) => g.dispose()),
        )
      renderer.dispose()
      renderer.domElement.remove()
      worldRef.current = null
    }
    // The scene is created once; campaign changes are applied by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const state = worldRef.current
    if (!state) return
    if (state.builtCampaignId !== campaign.id) {
      buildTerrain(state, campaign)
    }
    buildMarkers(state, campaign, selectedHexId, reachable)
  }, [campaign, selectedHexId, reachable])

  return <div className="hex-world" ref={containerRef} />
}
