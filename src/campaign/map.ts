import type { Hex, TerrainType } from './types'
import { mulberry32 } from './rng'

export interface Coord {
  col: number
  row: number
}

export function hexId(col: number, row: number): string {
  return `${col},${row}`
}

/** Odd-r offset (odd rows shifted right) to cube coordinates. */
export function offsetToCube(col: number, row: number): { x: number; y: number; z: number } {
  const x = col - (row - (row & 1)) / 2
  const z = row
  const y = -x - z
  return { x, y, z }
}

export function hexDistance(a: Coord, b: Coord): number {
  const ac = offsetToCube(a.col, a.row)
  const bc = offsetToCube(b.col, b.row)
  return Math.max(Math.abs(ac.x - bc.x), Math.abs(ac.y - bc.y), Math.abs(ac.z - bc.z))
}

const NEIGHBOR_DELTAS_EVEN: ReadonlyArray<Coord> = [
  { col: +1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: -1 },
  { col: -1, row: -1 },
  { col: 0, row: +1 },
  { col: -1, row: +1 },
]

const NEIGHBOR_DELTAS_ODD: ReadonlyArray<Coord> = [
  { col: +1, row: 0 },
  { col: -1, row: 0 },
  { col: +1, row: -1 },
  { col: 0, row: -1 },
  { col: +1, row: +1 },
  { col: 0, row: +1 },
]

export function neighborCoords(col: number, row: number, cols: number, rows: number): Coord[] {
  return neighborCoordsOrdered(col, row, cols, rows).filter((c): c is Coord => c !== null)
}

/**
 * The six neighbors in a fixed order (E, W, NE, NW, SE, SW), preserving
 * positions as null when off the map, so callers can map a direction to an
 * edge index.
 */
export function neighborCoordsOrdered(
  col: number,
  row: number,
  cols: number,
  rows: number,
): Array<Coord | null> {
  const deltas = row % 2 === 0 ? NEIGHBOR_DELTAS_EVEN : NEIGHBOR_DELTAS_ODD
  return deltas.map((d) => {
    const c = { col: col + d.col, row: row + d.row }
    return c.col >= 0 && c.col < cols && c.row >= 0 && c.row < rows ? c : null
  })
}

const TERRAIN_WEIGHTS: ReadonlyArray<[TerrainType, number]> = [
  ['field', 0.3],
  ['forest', 0.2],
  ['hillside', 0.2],
  ['town', 0.18],
  ['keep', 0.12],
]

function rollTerrain(rand: () => number): TerrainType {
  let roll = rand()
  for (const [terrain, weight] of TERRAIN_WEIGHTS) {
    if (roll < weight) return terrain
    roll -= weight
  }
  return 'field'
}

export interface GeneratedMap {
  hexes: Hex[]
  starts: [Coord, Coord]
}

/**
 * Pick the starting hex in a column that leaves the largest realm (a capital
 * plus its surrounding tiles), preferring the row closest to the vertical
 * center. Edge columns may lose tiles, as Mighty Empires notes for edge
 * capitals.
 */
function pickStart(col: number, cols: number, rows: number): Coord {
  let best: Coord = { col, row: Math.floor(rows / 2) }
  let bestScore = -Infinity
  for (let row = 0; row < rows; row++) {
    const neighbors = neighborCoords(col, row, cols, rows).length
    const centrality = -Math.abs(row - (rows - 1) / 2)
    const score = neighbors * 10 + centrality
    if (score > bestScore) {
      bestScore = score
      best = { col, row }
    }
  }
  return best
}

export function generateMap(cols: number, rows: number, seed: number): GeneratedMap {
  const rand = mulberry32(seed)
  const hexes: Hex[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      hexes.push({
        id: hexId(col, row),
        col,
        row,
        terrain: rollTerrain(rand),
        owner: null,
      })
    }
  }
  const starts: [Coord, Coord] = [pickStart(0, cols, rows), pickStart(cols - 1, cols, rows)]
  // Starting hexes are settlements (a capital worth holding).
  for (const start of starts) {
    const hex = hexes.find((h) => h.col === start.col && h.row === start.row)
    if (hex) hex.terrain = 'town'
  }
  return { hexes, starts }
}
