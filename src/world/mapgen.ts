/**
 * Lay out a campaign map with the Mighty Empires (1990) map-laying procedure, rulebook pp. 7-12
 * (docs/rules/mighty-empires-1990-p04-12-setup.md), using Hexton Hills tiles as the tile packs.
 *
 * Where the procedure needs something the Hexton tiles do not have, the choice is listed in
 * docs/rules/ADAPTATIONS.md and marked ADAPTATION here.
 */
import { mulberry32 } from '../campaign/rng'
import { edgeAt, edgeClass, TILES, type EdgeKind, type Pack, type TileDef } from './catalog'
import { distance, key, neighbor, neighbors, opposite, parseKey, type Axial } from './hexgrid'

export interface PlacedTile extends Axial {
  tile: string
  rot: number
}

export interface LaidMap {
  land: PlacedTile[]
  /** Open water around the coasts (sea tiles, not part of any pack). */
  sea: PlacedTile[]
  /** Capital tiles (p7): sites players choose their capitals from (p13). */
  capitalSites: string[]
}

export interface MapgenOptions {
  /**
   * How many copies of each pack to lay. The 1990 box holds 112 tiles in four packs; the per-pack split
   * is not printed anywhere we have found. OPEN QUESTION for Damon - see docs/rules/ADAPTATIONS.md.
   */
  packCopies: number
  /** Capital tiles in the set: "These are the 6 tiles marked with a circle" (p7). */
  capitalTiles: number
}

export const DEFAULT_MAPGEN: MapgenOptions = { packCopies: 1, capitalTiles: 6 }

type LandPack = Exclude<Pack, 'sea'>

/** One draw from a pack. Special tiles with several Hexton variants are one slot (one tile in the book). */
interface Slot {
  pack: LandPack
  variants: string[]
}

/** p6 Tile Edges: which packs may be laid against an edge of this terrain. */
const MATCHING_PACKS: Record<EdgeKind, LandPack[]> = {
  Mountain: ['highland'],
  Hill: ['highland', 'lowland'],
  Plain: ['lowland'],
  Forest: ['lowland'],
  River: ['riverValley'],
  'Coast:a': ['coastal'],
  'Coast:b': ['coastal'],
  Sea: [],
  Swamp: ['lowland', 'riverValley'],
}

function buildPacks(copies: number): Record<LandPack, Slot[]> {
  const packs: Record<LandPack, Slot[]> = { highland: [], lowland: [], riverValley: [], coastal: [] }
  const swamp: string[] = []
  const forks: string[] = []
  for (const t of Object.values(TILES)) {
    if (!t.pack || t.pack === 'sea' || !t.built) continue
    if (t.special === 'swamp') swamp.push(t.code)
    // p10 rule 5: "a special forked tile" - one tile; Hexton has several three-way rivers.
    else if (t.special === 'fork') forks.push(t.code)
    else packs[t.pack].push({ pack: t.pack, variants: [t.code] })
  }
  // p11 rule 7: "a special swamp tile" - one tile; Hexton marsh tiles are its variants.
  if (swamp.length) packs.riverValley.push({ pack: 'riverValley', variants: swamp })
  if (forks.length) packs.riverValley.push({ pack: 'riverValley', variants: forks })
  for (const p of Object.keys(packs) as LandPack[]) {
    const one = packs[p]
    packs[p] = []
    for (let i = 0; i < copies; i++) packs[p].push(...one.map((s) => ({ ...s })))
  }
  return packs
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/** Can edge `mine` (new tile) sit against `theirs` (placed neighbour)? */
const SEAWARD = new Set(['S', 'a', 'b'])

export function edgesFit(mine: EdgeKind, theirs: EdgeKind): boolean {
  const a = edgeClass(mine)
  const b = edgeClass(theirs)
  // p10 rule 4: never block an existing river; rule 3: a river must flow on into empty space or continue.
  if (b === 'R') return a === 'R' || a === 'W'
  if (a === 'R') return b === 'R' || b === 'W'
  // p11 rule 7: rivers run into the swamp at any edge; lowland may be laid against a free swamp edge.
  if (a === 'W' || b === 'W') return !SEAWARD.has(a) && !SEAWARD.has(b)
  // p11 rule 9 / p12 rule 10: coastlines follow a line from tile to tile (sea end meets sea end).
  if (a === 'a') return b === 'b'
  if (a === 'b') return b === 'a'
  if (b === 'a' || b === 'b') return false
  if (a === 'S' || b === 'S') return a === 'S' && b === 'S'
  return true
}

/** Largest height difference (mm) allowed anywhere along two joining coast edges. */
const COAST_TOLERANCE_MM = 1.0

/**
 * p12 rule 10, coastlines continue from tile to tile: two coast edges join only where their measured
 * ground profiles line up (cliff to cliff, beach to beach, waterline to waterline). Measured over all
 * Hexton coast edges, cliffs never come within 1 mm of beaches or river mouths, so without this the
 * coastline breaks into a cliff wall standing over a beach.
 */
function coastFits(t: TileDef, rot: number, dir: number, n: PlacedTile): boolean {
  const mine = t.coastProfile?.[(((dir - rot) % 6) + 6) % 6]
  const nt = TILES[n.tile]
  const theirs = nt.coastProfile?.[(((opposite(dir) - n.rot) % 6) + 6) % 6]
  if (!mine || !theirs) return true
  const last = theirs.length - 1
  return mine.every((h, k) => Math.abs(h - theirs[last - k]) <= COAST_TOLERANCE_MM)
}

export function layMap(seed: number, options: MapgenOptions = DEFAULT_MAPGEN): LaidMap {
  const rand = mulberry32(seed ^ 0x5eed)
  const packs = buildPacks(options.packCopies)
  for (const p of Object.keys(packs) as LandPack[]) shuffle(packs[p], rand)

  const placed = new Map<string, PlacedTile>()
  const def = (p: PlacedTile) => TILES[p.tile]

  /** Edge of the placed tile at `cell` that faces direction `dir`. */
  const facing = (cell: Axial, dir: number): EdgeKind | null => {
    const n = placed.get(key(neighbor(cell, dir).q, neighbor(cell, dir).r))
    return n ? edgeAt(def(n), n.rot, opposite(dir)) : null
  }

  // p7 "Place the first tile": from the highland pack, face up in the centre.
  const first = packs.highland.shift()
  if (!first) throw new Error('No highland tiles built yet')
  placed.set(key(0, 0), { q: 0, r: 0, tile: first.variants[0], rot: Math.floor(rand() * 6) })

  const tryPlace = (slot: Slot): PlacedTile | null => {
    const candidates: PlacedTile[] = []
    const frontier = new Set<string>()
    for (const p of placed.values())
      for (const n of neighbors(p)) if (!placed.has(key(n.q, n.r))) frontier.add(key(n.q, n.r))
    for (const fk of frontier) {
      const cell = parseKey(fk)
      const around = [0, 1, 2, 3, 4, 5].map((d) => facing(cell, d))
      const touching = around.filter((e) => e !== null).length
      // p8: tiles touch at least two others (the second tile can only touch one).
      if (touching < (placed.size === 1 ? 1 : 2)) continue
      for (const code of slot.variants) {
        const t = TILES[code]
        for (let rot = 0; rot < 6; rot++) {
          let fits = true
          let packMatch = false
          for (let d = 0; d < 6 && fits; d++) {
            const theirs = around[d]
            if (!theirs) continue
            const mine = edgeAt(t, rot, d)
            if (!edgesFit(mine, theirs)) fits = false
            else if (!coastFits(t, rot, d, placed.get(key(neighbor(cell, d).q, neighbor(cell, d).r))!)) fits = false
            // p8: the new tile only has to match its pack against one existing edge.
            if (MATCHING_PACKS[theirs].includes(slot.pack)) packMatch = true
            // ADAPTATION A2: Hexton has no highland tiles with river sources, so a single-exit river
            // tile (spring / lake) may be laid against a mountain or hill edge as a river's source.
            if (t.special === 'lake' && (theirs === 'Mountain' || theirs === 'Hill') && mine !== 'River')
              packMatch = true
          }
          if (!fits || !packMatch) continue
          // p10 rule 5: the forked tile is only used to join converging rivers.
          if (t.special === 'fork') {
            const joined = [0, 1, 2, 3, 4, 5].filter((d) => around[d] === 'River' && edgeAt(t, rot, d) === 'River')
            if (joined.length < 2) continue
          }
          // p11 rule 8: never leave a blank space inside the land.
          const self = key(cell.q, cell.r)
          let hole = false
          for (const n of neighbors(cell)) {
            const nk = key(n.q, n.r)
            if (placed.has(nk)) continue
            if (neighbors(n).every((m) => placed.has(key(m.q, m.r)) || key(m.q, m.r) === self)) hole = true
          }
          if (hole) continue
          candidates.push({ q: cell.q, r: cell.r, tile: code, rot })
        }
      }
    }
    if (!candidates.length) return null
    return candidates[Math.floor(rand() * candidates.length)]
  }

  // p8 "Third and subsequent tiles" and p12 rule 13: keep drawing until no tile can be placed.
  const failures: Record<LandPack, number> = { highland: 0, lowland: 0, riverValley: 0, coastal: 0 }
  for (let guard = 0; guard < 5000; guard++) {
    const exposed = new Set<LandPack>()
    for (const p of placed.values())
      for (let d = 0; d < 6; d++) {
        const n = neighbor(p, d)
        if (placed.has(key(n.q, n.r))) continue
        const e = edgeAt(def(p), p.rot, d)
        for (const pk of MATCHING_PACKS[e]) exposed.add(pk)
        // ADAPTATION A2: an exposed mountain or hill edge can take a river source (spring/lake tile)
        if (e === 'Mountain' || e === 'Hill') exposed.add('riverValley')
      }
    // "choose a pack which matches with the edge terrain of at least one of the exposed edges"
    const usable = (Object.keys(packs) as LandPack[]).filter(
      (p) => exposed.has(p) && packs[p].length > 0 && failures[p] < packs[p].length,
    )
    if (!usable.length) break
    const pack = usable[Math.floor(rand() * usable.length)]
    const slot = packs[pack].shift()!
    const at = tryPlace(slot)
    if (at) {
      placed.set(key(at.q, at.r), at)
      for (const p of Object.keys(failures) as LandPack[]) failures[p] = 0
    } else {
      // p9 rule 1, p10 rule 3, p11 rule 9: "put the tile at the bottom of its pack and take another".
      packs[pack].push(slot)
      failures[pack]++
    }
  }

  const land = [...placed.values()]
  return { land, sea: fillSea(placed, rand), capitalSites: pickCapitalSites(land, options.capitalTiles, rand) }
}

/**
 * Open water beyond the coastline. Mighty Empires has no sea tiles ("Sea - None", p6); these are only
 * drawn so coasts open onto water, placed only where every edge matches (see below).
 */
function fillSea(placed: Map<string, PlacedTile>, rand: () => number): PlacedTile[] {
  // Open sea is AO01 "Ocean 01"; the other ocean tiles (islands, shipwrecks, Monstrous Fish, Skull Island,
  // Whirlpool, temples) are feature tiles per the Hexton Expansions tile guide, not filler.
  const ocean = TILES.AO01?.built ? TILES.AO01 : null
  if (!ocean) return []
  // Coastal tiles without rivers, to close a coastline left open at the edge of the laid map.
  const shores = Object.values(TILES).filter((t) => t.built && t.pack === 'coastal' && !t.special)
  const fill = new Map<string, PlacedTile>()
  const at = (c: Axial) => placed.get(key(c.q, c.r)) ?? fill.get(key(c.q, c.r))

  // Only matching edges, by the same rules the map is laid by (edgesFit): sea meets sea, a coast edge
  // meets the opposite coast edge, land meets land, rivers never end in a wall. Every outward edge must
  // be open sea, so a filler never leaves a new coastline hanging. A cell nothing fits stays empty.
  const fits = (t: TileDef, rot: number, c: Axial) => {
    for (let d = 0; d < 6; d++) {
      const mine = edgeAt(t, rot, d)
      const n = at(neighbor(c, d))
      if (!n) {
        if (mine !== 'Sea') return false
        continue
      }
      if (!edgesFit(mine, edgeAt(TILES[n.tile], n.rot, opposite(d)))) return false
      if (!coastFits(t, rot, d, n)) return false
    }
    return true
  }
  const options = (c: Axial) => {
    const sea: PlacedTile[] = []
    const shore: PlacedTile[] = []
    for (let rot = 0; rot < 6; rot++) if (fits(ocean, rot, c)) sea.push({ q: c.q, r: c.r, tile: ocean.code, rot })
    if (sea.length) return sea
    for (const t of shores)
      for (let rot = 0; rot < 6; rot++) if (fits(t, rot, c)) shore.push({ q: c.q, r: c.r, tile: t.code, rot })
    return shore
  }

  // Two rings of open water beyond the coast; shore tiles placed on the way count as coast.
  let ring: Axial[] = []
  for (const p of placed.values()) for (const n of neighbors(p)) if (!at(n)) ring.push(n)
  for (let step = 0; step < 3; step++) {
    const next: Axial[] = []
    let progress = true
    let pending = ring
    while (progress) {
      progress = false
      const left: Axial[] = []
      for (const c of pending) {
        if (at(c)) continue
        const opts = options(c)
        if (!opts.length) {
          left.push(c)
          continue
        }
        const pick = opts[Math.floor(rand() * opts.length)]
        fill.set(key(c.q, c.r), pick)
        progress = true
        if (pick.tile !== ocean.code || step < 2) next.push(...neighbors(c))
      }
      pending = left
    }
    ring = next
  }
  return [...fill.values()]
}

/**
 * ADAPTATION A3: the 1990 set has six capital tiles inside its packs (p7). Hexton has none, so six land
 * tiles are marked as capital tiles after laying, spaced by p12 rule 12 ("at least two tiles between").
 */
function pickCapitalSites(land: PlacedTile[], count: number, rand: () => number): string[] {
  const pool = shuffle(
    land.filter((t) => TILES[t.tile].pack !== 'sea' && TILES[t.tile].special !== 'swamp'),
    rand,
  )
  const sites: PlacedTile[] = []
  for (const t of pool) {
    if (sites.length >= count) break
    if (sites.every((s) => distance(s, t) >= 3)) sites.push(t)
  }
  return sites.map((s) => key(s.q, s.r))
}
