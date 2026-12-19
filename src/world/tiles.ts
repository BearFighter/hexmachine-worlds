import * as THREE from 'three'
import { asset } from '../campaign/assets'
import type { TerrainType } from '../campaign/types'

export interface TileVariant {
  name: string
  file: string
  vertices: number
  triangles: number
  footprint: [number, number]
  height: number
}

export interface TileSet {
  categories: Partial<Record<TerrainType, THREE.BufferGeometry[]>>
}

interface Manifest {
  version: number
  categories: Partial<Record<TerrainType, TileVariant[]>>
}

// Low/flat ground vs high/steep ground colors per terrain, blended by slope.
const PALETTE: Record<TerrainType, { low: string; high: string }> = {
  field: { low: '#7d6a3f', high: '#c3b071' },
  forest: { low: '#33402a', high: '#5d7345' },
  hillside: { low: '#6f5f4a', high: '#b3a184' },
  town: { low: '#655c51', high: '#a89a86' },
  keep: { low: '#57564f', high: '#a3a29c' },
}

export async function loadTileSet(): Promise<TileSet | null> {
  try {
    const res = await fetch(asset('tiles/manifest.json'))
    if (!res.ok) return null
    const manifest = (await res.json()) as Manifest
    const categories: Partial<Record<TerrainType, THREE.BufferGeometry[]>> = {}
    for (const [category, variants] of Object.entries(manifest.categories) as Array<
      [TerrainType, TileVariant[]]
    >) {
      const geometries: THREE.BufferGeometry[] = []
      for (const variant of variants) {
        const bin = await fetch(asset(`tiles/${variant.file}`))
        if (!bin.ok) continue
        const geometry = parseTile(await bin.arrayBuffer(), category)
        if (geometry) geometries.push(geometry)
      }
      if (geometries.length) categories[category] = geometries
    }
    return { categories }
  } catch {
    return null
  }
}

function parseTile(buffer: ArrayBuffer, terrain: TerrainType): THREE.BufferGeometry | null {
  const view = new DataView(buffer)
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  )
  if (magic !== 'HXMT' || view.getUint32(4, true) !== 1) return null
  const vertexCount = view.getUint32(8, true)
  const indexCount = view.getUint32(12, true)
  const positions = new Float32Array(buffer.slice(16, 16 + vertexCount * 12))
  const indices = new Uint32Array(
    buffer.slice(16 + vertexCount * 12, 16 + vertexCount * 12 + indexCount * 4),
  )
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  addVertexColors(geometry, terrain)
  return geometry
}

function addVertexColors(geometry: THREE.BufferGeometry, terrain: TerrainType): void {
  const normal = geometry.getAttribute('normal')
  const palette = PALETTE[terrain]
  const low = new THREE.Color(palette.low)
  const high = new THREE.Color(palette.high)
  const colors = new Float32Array(normal.count * 3)
  const color = new THREE.Color()
  for (let i = 0; i < normal.count; i++) {
    const t = THREE.MathUtils.smoothstep(normal.getY(i), 0.3, 0.9)
    color.copy(low).lerp(high, t)
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

export function disposeTileSet(tileSet: TileSet | null): void {
  if (!tileSet) return
  for (const geometries of Object.values(tileSet.categories)) {
    geometries?.forEach((g) => g.dispose())
  }
}
