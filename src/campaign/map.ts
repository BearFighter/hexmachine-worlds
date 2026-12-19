import type { Hex, SeaCell, Settlement } from './types'
import { edgeAt, edgeClass, TILES, type SettlementKind } from '../world/catalog'
import { distance, key, neighbors, type Axial } from '../world/hexgrid'
import { layMap, DEFAULT_MAPGEN } from '../world/mapgen'

export function hexId(q: number, r: number): string {
  return key(q, r)
}

export function hexDistance(a: Axial, b: Axial): number {
  return distance(a, b)
}

/** Land hexes next to this one. */
export function landNeighbors(hexes: Map<string, Hex>, h: Axial): Hex[] {
  return neighbors(h)
    .map((n) => hexes.get(key(n.q, n.r)))
    .filter((n): n is Hex => !!n)
}

export interface GeneratedMap {
  hexes: Hex[]
  sea: SeaCell[]
}

/**
 * Mighty Empires sets needed for a player count: one set serves two or three players, and "with the
 * addition of further sets more players can be accommodated" (p13 rule 1). Each set adds a full copy of
 * the four packs and its 6 capital tiles.
 */
export function setsForPlayers(players: number): number {
  return Math.max(1, Math.ceil(players / 3))
}

export function generateMap(seed: number, sets = 1): GeneratedMap {
  const laid = layMap(seed, { ...DEFAULT_MAPGEN, packCopies: sets, capitalTiles: DEFAULT_MAPGEN.capitalTiles * sets })
  const sites = new Set(laid.capitalSites)
  const hexes: Hex[] = laid.land.map((t) => {
    const def = TILES[t.tile]
    return {
      id: key(t.q, t.r),
      q: t.q,
      r: t.r,
      tile: t.tile,
      rot: t.rot,
      pack: def.pack as Hex['pack'],
      special: def.special,
      settlement: 'none',
      showTile: t.tile,
      showRot: t.rot,
      owner: null,
      capitalSite: sites.has(key(t.q, t.r)),
    }
  })
  return { hexes, sea: laid.sea.map((s) => ({ q: s.q, r: s.r, tile: s.tile, rot: s.rot })) }
}

const SETTLEMENT_TILE_KIND: Partial<Record<Settlement, SettlementKind>> = {
  village: 'village',
  fortress: 'fortress',
  city: 'city',
  capital: 'city',
}

/**
 * Choose a Hexton settlement tile to show where a settlement stands. Mighty Empires puts a model on the
 * tile (p13); Hexton models whole settlement tiles instead, so one is swapped in only when its water
 * edges (rivers, coast, sea) line up exactly with the tile it replaces and it belongs to the same pack,
 * or to no pack for plain land settlements on lowland. Otherwise the terrain tile stays and the
 * settlement is shown as a marker. Presentation only: the hex keeps its pack for every rule.
 */
export function pickSettlementTile(hex: Hex, settlement: Settlement, salt: number): { tile: string; rot: number } {
  const kind = SETTLEMENT_TILE_KIND[settlement]
  const base = TILES[hex.tile]
  if (!kind || !base) return { tile: hex.tile, rot: hex.rot }
  const want = [0, 1, 2, 3, 4, 5].map((d) => edgeClass(edgeAt(base, hex.rot, d)))
  const options: Array<{ tile: string; rot: number }> = []
  for (const t of Object.values(TILES)) {
    if (!t.built || !t.settlement.includes(kind)) continue
    // Settlement tiles have no pack of their own; one may stand in for a lowland, river valley or coastal
    // tile when its rivers, coast and sea line up exactly (below). Mountains and marsh keep their own tile.
    const samePack = t.pack === base.pack || (t.pack === null && base.pack !== 'highland' && base.special !== 'swamp')
    if (!samePack) continue
    for (let rot = 0; rot < 6; rot++) {
      if ([0, 1, 2, 3, 4, 5].every((d) => edgeClass(edgeAt(t, rot, d)) === want[d])) options.push({ tile: t.code, rot })
    }
  }
  if (!options.length) return { tile: hex.tile, rot: hex.rot }
  let h = Math.imul(hex.q * 73856093 ^ hex.r * 19349663 ^ salt, 2654435761) >>> 0
  h ^= h >>> 15
  return options[(h >>> 0) % options.length]
}
