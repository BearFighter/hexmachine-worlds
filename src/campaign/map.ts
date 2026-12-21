import type { Hex, SeaCell, SeaHex, Settlement } from './types'
import { layIslandChain, OPEN_SEA_TILE, type IslandChainSettings } from '../world/islandgen'
import { layCities, type CityHex } from '../world/citylayout'
import { placeSites, SITES } from './sites'
import { edgeAt, edgeClass, TILES, type SettlementKind } from '../world/catalog'
import { distance, key, neighbor, neighbors, opposite, type Axial } from '../world/hexgrid'
import { edgesFit, layMap, DEFAULT_MAPGEN, type PlacedTile } from '../world/mapgen'
import { mulberry32 } from './rng'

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

/**
 * Land hexes per player. Damon, 2026-12-19: "3-4. In a 10 player campaign you need to have each player
 * fight each other once", and work out which from research and simulation. Whole campaigns played through
 * the rules at every size (scripts/dev/map-size-sim.ts, results in docs/rules/ADAPTATIONS.md): the smaller
 * the map the more pairs of players meet. 4 and not 3, because at 3 the land is too tight to keep
 * capitals apart: about a third of them start directly beside another capital, which is no equal
 * footing. At 4 no capital touches another, for a few points fewer meetings.
 */
export const LAND_HEXES_PER_PLAYER: number | null = 4
const LAND_HEXES_PER_SET = 59

/**
 * `players` given: the contained map with evenly spaced capitals, one per player (Damon, 2026-12-19).
 * Without it: the plain Mighty Empires laying with 6 capital tiles a set.
 */
export function generateMap(
  seed: number,
  sets = 1,
  players?: number,
  perPlayer = LAND_HEXES_PER_PLAYER,
  legendaries = true,
): GeneratedMap {
  const laid = players
    ? layMap(seed, {
        ...DEFAULT_MAPGEN,
        // a spare copy of the packs, so the area can be filled when tiles are put back unplaced
        packCopies: sets + 1,
        capitalTiles: players,
        area: perPlayer ? Math.round(perPlayer * players) : LAND_HEXES_PER_SET * sets,
        evenCapitals: true,
      })
    : layMap(seed, { ...DEFAULT_MAPGEN, packCopies: sets, capitalTiles: DEFAULT_MAPGEN.capitalTiles * sets })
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
  const sea = laid.sea.map((s) => ({ q: s.q, r: s.r, tile: s.tile, rot: s.rot }))
  if (legendaries) placeLegendaries(hexes, sea, sets, seed)
  return { hexes, sea }
}

/**
 * A Fleets and Foundries map: where on a laid home island a capital may stand as a walled city
 * (src/world/citylayout.ts). The hex is dry land on every edge, for the keep, and the walls close round it,
 * which on the coast means docks stand all along its shore.
 */
function capitalFits(board: PlacedTile[], ring: PlacedTile[]): Axial[] {
  const hexes: CityHex[] = board.map((t) => ({ id: key(t.q, t.r), q: t.q, r: t.r, tile: t.tile, rot: t.rot, settlement: 'none', owner: null }))
  return hexes.filter((h) => {
    const base = TILES[h.tile]
    if (base.special || !base.edges.every((e) => edgeClass(e) === 'L')) return false
    const laid = layCities(hexes.map((x) => (x === h ? { ...x, settlement: 'capital', owner: 'capital' } : x)), 0, ring)
    return laid.walled.has(h.id)
  })
}

/**
 * PROTOTYPE: an island-chain map (docs/rules/ISLAND-CHAIN-MAPS.md). The islands' inland tiles are the
 * campaign's land hexes, exactly as on the contained map; their coast rings are scenery in `sea`; the open
 * water between and round them is `waters`, campaign sea hexes. Every shape number comes from `settings`;
 * none is decided. Returns null when no chain can be laid for this seed.
 */
export function generateIslandChainMap(seed: number, sets: number, players: number, settings: IslandChainSettings, mines = false): (GeneratedMap & { waters: SeaHex[] }) | null {
  // as the contained map: a spare copy of the packs for each island to draw on
  const laid = layIslandChain(seed, settings, sets + 1, players, mines ? capitalFits : undefined)
  if (!laid) return null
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
      island: { index: laid.islandOf.get(key(t.q, t.r))!, neutral: laid.islandOf.get(key(t.q, t.r))! >= laid.firstNeutral },
    }
  })
  const sea = laid.coast.map((s) => ({ q: s.q, r: s.r, tile: s.tile, rot: s.rot }))
  const waters: SeaHex[] = laid.waters.map((w) => ({ id: key(w.q, w.r), q: w.q, r: w.r, tile: OPEN_SEA_TILE, rot: 0, owner: null }))
  // P1 (approved): one legendary site per set, on land, as on every open-war map
  placeLegendaries(hexes, sea, sets, seed)
  if (mines) {
    // Fleets and Foundries (F5): mine sites, placed as the legendary sites are; foundries are built (ruling 12)
    placeTileSites(hexes, sea, sets, seed ^ 0x51ae, (t) => !!t.mine)
  } else {
    // sites with something built in (campaign/sites.ts): one a player, on the neutral islands
    for (const [id, kind] of placeSites(hexes, hexes.filter((h) => h.capitalSite), players)) {
      const h = hexes.find((x) => x.id === id)!
      h.site = kind
      const settlement = SITES[kind].settlement
      if (settlement) {
        h.settlement = settlement
        const show = pickSettlementTile(h, settlement, settlement.length)
        h.showTile = show.tile
        h.showRot = show.rot
      }
    }
  }
  return { hexes, sea, waters }
}

/**
 * PROPOSALS.md P1 (approved by Damon, 2026-12-19): one legendary site per Mighty Empires set replaces a
 * random land tile at least two tiles from any capital tile (p12 rule 12 spacing). The hex keeps the pack
 * it had for every rule. Only plain river-less, coast-less tiles are replaced, and only where every
 * neighbour meets it with a land edge, because the legendary tiles have land on all six sides.
 */
function placeLegendaries(hexes: Hex[], sea: SeaCell[], sets: number, seed: number): void {
  placeTileSites(hexes, sea, sets, seed, (t) => t.legendary)
}

/**
 * One site tile per set on a random land tile, as P1 places the legendary sites. Also lays the mine sites of
 * a Fleets and Foundries map (FLEETS-AND-FOUNDRIES.md F5; P3's tiles have land on all six sides too).
 * Claude's reading (FLEETS-AND-FOUNDRIES.md, "As built"): one mine site per set, as one legendary site per set.
 */
function placeTileSites(hexes: Hex[], sea: SeaCell[], sets: number, seed: number, wanted: (t: (typeof TILES)[string]) => boolean): void {
  const codes = Object.values(TILES)
    .filter((t) => wanted(t) && t.built)
    .map((t) => t.code)
    .sort()
  if (!codes.length) return
  const rand = mulberry32((seed ^ 0x1e9e7d) >>> 0)
  const cells = new Map<string, { tile: string; rot: number }>([
    ...hexes.map((h) => [h.id, h] as const),
    ...sea.map((s) => [key(s.q, s.r), s] as const),
  ])
  const capitals = hexes.filter((h) => h.capitalSite)
  const placed: Hex[] = []
  const pool = hexes
    .map((h) => ({ h, k: rand() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.h)
  const order = [...codes].sort(() => rand() - 0.5)
  for (const h of pool) {
    if (placed.length >= sets) break
    const base = TILES[h.tile]
    if (h.capitalSite || base.special || base.pack === 'coastal' || base.legendary || base.mine) continue
    if (capitals.some((c) => distance(c, h) < 3)) continue
    const landAround = [0, 1, 2, 3, 4, 5].every((d) => {
      const n = neighbor(h, d)
      const cell = cells.get(key(n.q, n.r))
      return !cell || edgesFit('Plain', edgeAt(TILES[cell.tile], cell.rot, opposite(d)))
    })
    if (!landAround) continue
    const code = order[placed.length % order.length]
    h.tile = code
    h.showTile = code
    h.rot = Math.floor(rand() * 6)
    h.showRot = h.rot
    placed.push(h)
  }
}

/** Can a legendary tile stand here? They have land on all six sides, so every neighbour must meet it with land. */
function legendaryFits(h: Hex, cells: Map<string, { tile: string; rot: number }>): boolean {
  const base = TILES[h.tile]
  if (h.capitalSite || h.settlement === 'capital' || base.special || base.pack === 'coastal') return false
  return [0, 1, 2, 3, 4, 5].every((d) => {
    const n = neighbor(h, d)
    const cell = cells.get(key(n.q, n.r))
    return !cell || edgesFit('Plain', edgeAt(TILES[cell.tile], cell.rot, opposite(d)))
  })
}

/** The Portal (AL01), the site of Oblivion's finale, Gateway to Oblivion (p110; PROPOSALS.md P1). */
export const PORTAL_TILE = 'AL01'

/** The hexes where the Portal tile can stand. */
export function portalSites(hexes: Hex[], sea: SeaCell[]): Hex[] {
  const cells = new Map<string, { tile: string; rot: number }>([
    ...hexes.map((h) => [h.id, h] as const),
    ...sea.map((s) => [key(s.q, s.r), s] as const),
  ])
  return hexes.filter((h) => legendaryFits(h, cells))
}

export function placePortal(hex: Hex): void {
  hex.tile = PORTAL_TILE
  hex.showTile = PORTAL_TILE
}

/** A mine site (PROPOSALS.md P3; FLEETS-AND-FOUNDRIES.md F5): the hex where a mine can be built. */
export function isMineSite(hex: Hex): boolean {
  return !!TILES[hex.tile]?.mine
}

/** The legendary site on a hex, if any (PROPOSALS.md P1). */
export function legendaryOf(hex: Hex): string | null {
  const t = TILES[hex.tile]
  return t?.legendary ? t.name : null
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
  // a legendary site keeps its own tile whatever stands on it
  if (!kind || !base || base.legendary || base.mine) return { tile: hex.tile, rot: hex.rot }
  const want = [0, 1, 2, 3, 4, 5].map((d) => edgeClass(edgeAt(base, hex.rot, d)))
  const options: Array<{ tile: string; rot: number }> = []
  for (const t of Object.values(TILES)) {
    if (!t.built || !t.settlement.includes(kind)) continue
    // Settlement tiles have no pack of their own; one may stand in for a lowland, river valley or coastal
    // tile when its rivers, coast and sea line up exactly (below). Mountains and marsh keep their own tile.
    const samePack = t.pack === base.pack || (t.pack === null && base.pack !== 'highland' && base.special !== 'swamp')
    if (!samePack) continue
    for (let rot = 0; rot < 6; rot++) {
      if (![0, 1, 2, 3, 4, 5].every((d) => edgeClass(edgeAt(t, rot, d)) === want[d])) continue
      // ...and its coastline must leave the tile where the old one did (cliff for cliff, beach for beach),
      // or the settlement breaks the coast it stands on
      const sameCoast = [0, 1, 2, 3, 4, 5].every((d) => {
        if (want[d] !== 'a' && want[d] !== 'b') return true
        const old = base.coastProfile?.[(((d - hex.rot) % 6) + 6) % 6]
        const now = t.coastProfile?.[(((d - rot) % 6) + 6) % 6]
        return !!old && !!now && old.every((h, k) => Math.abs(h - now[k]) <= 0.3)
      })
      if (sameCoast) options.push({ tile: t.code, rot })
    }
  }
  if (!options.length) return { tile: hex.tile, rot: hex.rot }
  let h = Math.imul(hex.q * 73856093 ^ hex.r * 19349663 ^ salt, 2654435761) >>> 0
  h ^= h >>> 15
  return options[(h >>> 0) % options.length]
}
