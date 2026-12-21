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
  /**
   * Damon, 2026-12-19: the playable map is "relatively contained", one solid block, not straggling
   * islands. With this set, tiles are only laid inside a round area about this many hexes big, centred on
   * the first tile, and laying stops when that many are down. The tile-matching rules are unchanged.
   */
  area?: number
  /**
   * Damon, 2026-12-19: capitals are evenly spaced and assigned, for an equal footing. With this set,
   * `capitalTiles` sites are placed evenly round the map, the same distance from the centre.
   */
  evenCapitals?: boolean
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

/**
 * Damon, 2026-12-19: tiles with a coast end that matches no other tile's coast end (cliff to cliff,
 * beach to beach within COAST_TOLERANCE_MM) are left out, since their coastline can never be carried on:
 * AC03, AC04, AC06, AC07, AC15, AC16 and AV33 with the present tiles. Worked out from the profiles, so a
 * new tile that gives one of them a partner brings it back.
 */
/**
 * Tiles that are never laid, because a wargame cannot be fought on them (Damon, 2026-12-19: "you shouldn't
 * be using marsh or wetland tiles because those are impossible to represent for a wargame", and "an island
 * keeps being used inland ... Don't forget this is a wargame map"):
 *  - every marsh tile (special 'swamp', Marshes Set 01 AG01-AG16);
 *  - river tiles whose water cuts an island off from the rest of the tile. Measured from the meshes at the
 *    river water level (land not joined to the tile's rim, as a share of the tile): AV09 19%, AV12 19%,
 *    AV01 11%, AV10 6%; every other river tile measured (AV02-08, AV11, AV13, AV14, AV39-42) 0%.
 *    The river crossings AB01-AB09 were not measured.
 */
const ISLAND_TILES = new Set(['AV01', 'AV09', 'AV10', 'AV12'])
export function unfitForBattle(t: TileDef): boolean {
  return t.special === 'swamp' || ISLAND_TILES.has(t.code)
}

let unmatched: Set<string> | null = null
export function unmatchedCoastTiles(): Set<string> {
  if (unmatched) return unmatched
  const ends: Array<{ code: string; kind: EdgeKind; profile: number[] }> = []
  for (const t of Object.values(TILES)) {
    if (!t.built || !t.pack || t.pack === 'sea') continue
    t.edges.forEach((e, i) => {
      const profile = t.coastProfile?.[i]
      if (profile && (e === 'Coast:a' || e === 'Coast:b')) ends.push({ code: t.code, kind: e, profile })
    })
  }
  const meet = (x: number[], y: number[]) =>
    x.every((h, k) => Math.abs(h - y[y.length - 1 - k]) <= COAST_TOLERANCE_MM)
  unmatched = new Set(
    ends.filter((e) => !ends.some((o) => o.kind !== e.kind && meet(e.profile, o.profile))).map((e) => e.code),
  )
  return unmatched
}

function buildPacks(copies: number): Record<LandPack, Slot[]> {
  const packs: Record<LandPack, Slot[]> = { highland: [], lowland: [], riverValley: [], coastal: [] }
  const swamp: string[] = []
  const forks: string[] = []
  for (const t of Object.values(TILES)) {
    if (!t.pack || t.pack === 'sea' || !t.built || unmatchedCoastTiles().has(t.code) || unfitForBattle(t)) continue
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
export function coastFits(t: TileDef, rot: number, dir: number, n: PlacedTile): boolean {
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

  // The contained map is laid whole, board and coast together (layIsland).
  if (options.area) {
    const island = layIsland(seed, options.area, options.packCopies)
    if (island) {
      const land = [...island.board.values()]
      const whole = new Map(island.board)
      for (const t of island.coast) whole.set(key(t.q, t.r), t)
      return {
        land,
        sea: [...island.coast, ...fillSea(whole, rand)],
        capitalSites: options.evenCapitals ? evenCapitalSites(land, options.capitalTiles, rand) : pickCapitalSites(land, options.capitalTiles, rand),
      }
    }
  }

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
  // the contained map: the smallest round area that holds `area` hexes with a little room to spare
  let reach = Infinity
  if (options.area) for (reach = 1; 3 * reach * (reach + 1) + 1 < options.area * 1.12; reach++);
  const centre: Axial = { q: 0, r: 0 }

  const tryPlace = (slot: Slot): PlacedTile | null => {
    const candidates: PlacedTile[] = []
    const frontier = new Set<string>()
    for (const p of placed.values())
      for (const n of neighbors(p)) if (!placed.has(key(n.q, n.r))) frontier.add(key(n.q, n.r))
    for (const fk of frontier) {
      const cell = parseKey(fk)
      if (distance(cell, centre) > reach) continue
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

  // each pack's share of the whole set, and how many of each are down (the first tile is highland)
  const whole = (Object.keys(packs) as LandPack[]).reduce((n, p) => n + packs[p].length, 1)
  const share = {} as Record<LandPack, number>
  for (const p of Object.keys(packs) as LandPack[]) share[p] = (packs[p].length + (p === 'highland' ? 1 : 0)) / whole
  const laid: Record<LandPack, number> = { highland: 1, lowland: 0, riverValley: 0, coastal: 0 }
  // p8 "Third and subsequent tiles" and p12 rule 13: keep drawing until no tile can be placed.
  const failures: Record<LandPack, number> = { highland: 0, lowland: 0, riverValley: 0, coastal: 0 }
  for (let guard = 0; guard < 5000; guard++) {
    if (options.area && placed.size >= options.area) break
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
    // p8 rule 4: "choose a pack matching the terrain of at least one exposed edge". The choice is the
    // players'. On the full map every pack is used up, so it does not matter; on a contained map it does,
    // since laying starts in the highlands and would stop there. So the pack furthest behind its share
    // of the whole set is chosen, and a small map has the same mix of country as a large one.
    let pack = usable[Math.floor(rand() * usable.length)]
    if (options.area) {
      const behind = (p: LandPack) => share[p] * (placed.size + 1) - laid[p] + rand() * 0.2
      pack = usable.reduce((a, b) => (behind(b) > behind(a) ? b : a))
    }
    const slot = packs[pack].shift()!
    const at = tryPlace(slot)
    if (at) {
      placed.set(key(at.q, at.r), at)
      laid[pack]++
      for (const p of Object.keys(failures) as LandPack[]) failures[p] = 0
    } else {
      // p9 rule 1, p10 rule 3, p11 rule 9: "put the tile at the bottom of its pack and take another".
      packs[pack].push(slot)
      failures[pack]++
    }
  }

  const land = [...placed.values()]
  return { land, sea: fillSea(placed, rand), capitalSites: options.evenCapitals
      ? evenCapitalSites(land, options.capitalTiles, rand)
      : pickCapitalSites(land, options.capitalTiles, rand),
  }
}

/**
 * The shapes an island of `area` hexes may take: convex hexagons of the grid (every cell between a least
 * and greatest q, r and q+r), in which no cell has more than three sides to the sea. That keeps the
 * board compact (Damon: "Random tiles, compact shape"), keeps every hex of it mostly land, and needs
 * only six headland tiles however large it is. The most compact dozen for the area are kept.
 */
/** The cells beside a shape and not in it: where its coast is laid. */
function shoreOf(cells: Axial[]): Axial[] {
  const inside = new Set(cells.map((c) => key(c.q, c.r)))
  const shore = new Map<string, Axial>()
  for (const c of cells)
    for (let d = 0; d < 6; d++) {
      const n = neighbor(c, d)
      if (!inside.has(key(n.q, n.r))) shore.set(key(n.q, n.r), n)
    }
  return [...shore.values()]
}

const shapeCache = new Map<string, Axial[][]>()
/**
 * `compact` false (island chains' small islands, docs/rules/ISLAND-CHAIN-MAPS.md): a cell of the board may
 * have more than three sides to the sea, so boards of 1 to 6 hexes can be laid. The shore cells round it
 * must still have three sides to the sea at most, the most the coast tiles can close.
 */
function islandShapes(area: number, compact = true): Axial[][] {
  const known = shapeCache.get(`${area}|${compact}`)
  if (known) return known
  const span = Math.ceil(Math.sqrt(area / 3)) + 2
  const found: { cells: Axial[]; rim: number }[] = []
  const seen = new Set<string>()
  for (let q0 = -span; q0 <= 0; q0++)
    for (let q1 = 0; q1 <= span; q1++)
      for (let r0 = -span; r0 <= 0; r0++)
        for (let r1 = 0; r1 <= span; r1++)
          for (let s0 = -span; s0 <= 0; s0++)
            for (let s1 = 0; s1 <= span; s1++) {
              const cells: Axial[] = []
              for (let q = q0; q <= q1 && cells.length <= area; q++)
                for (let r = Math.max(r0, s0 - q); r <= Math.min(r1, s1 - q); r++) cells.push({ q, r })
              if (cells.length !== area) continue
              const sig = cells.map((c) => key(c.q, c.r)).join(';')
              if (seen.has(sig)) continue
              seen.add(sig)
              const inside = new Set(cells.map((c) => key(c.q, c.r)))
              const out = cells.map((c) => [0, 1, 2, 3, 4, 5].filter((d) => !inside.has(key(neighbor(c, d).q, neighbor(c, d).r))).length)
              // no arm one hex wide, and no shore cell beyond it left with more than three sides to the sea
              if (compact && out.some((n) => n > 3)) continue
              const all = new Set([...inside, ...shoreOf(cells).map((c) => key(c.q, c.r))])
              if (shoreOf(cells).some((c) => [0, 1, 2, 3, 4, 5].filter((d) => !all.has(key(neighbor(c, d).q, neighbor(c, d).r))).length > 3)) continue
              found.push({ cells, rim: out.reduce((a, b) => a + b, 0) })
            }
  // the same shape shifted on the grid is found more than once; the shortest coastlines are the most compact
  const shapes = found.sort((a, b) => a.rim - b.rim).slice(0, 12).map((f) => f.cells)
  shapeCache.set(`${area}|${compact}`, shapes)
  return shapes
}

/**
 * A contained map laid whole: a compact board of `area` inland hexes, and round it one closed ring of
 * coast tiles that are scenery, not campaign hexes. Damon, 2026-12-19: "coast tiles should be built
 * around the playable map area, not as a part of it". Board and ring are found together, so every join
 * obeys the laying rules (edgesFit, coastFits): the coastline runs on from tile to tile all the way
 * round, rivers reach the sea through river-mouth tiles, and every edge beyond the ring is open sea.
 * Closing an already laid shape from outside cannot always be done with the tiles there are.
 *
 * The board takes tiles with no sea or coast edge, `copies` of each; the ring is scenery and takes as
 * many of each coast tile as it needs. The tiles and the rules they join by are Mighty Empires'; the
 * order of laying is not (the book lays outward from the centre and takes the coast as it comes).
 * Returns null when no layout is found for this seed.
 */
export function layIsland(seed: number, area: number, copies: number, compact = true): { board: Map<string, PlacedTile>; coast: PlacedTile[] } | null {
  const rand = mulberry32(seed ^ 0x15a1d)
  const tiles = Object.values(TILES).filter((t) => t.pack && t.pack !== 'sea' && t.built && !unmatchedCoastTiles().has(t.code) && !unfitForBattle(t))
  // one book tile for all the swamp variants, one for all the forks (buildPacks)
  const slotOf = (t: TileDef) => (t.special === 'swamp' ? 'swamp' : t.special === 'fork' ? 'fork' : t.code)
  // each pack's share of the tiles the board can take (one slot for all swamps, one for all forks)
  const share = new Map<string, number>()
  for (const slot of new Set(tiles.filter((t) => !t.edges.some((e) => SEAWARD.has(edgeClass(e)))).map((t) => `${t.pack}|${slotOf(t)}`)))
    share.set(slot.split('|')[0], (share.get(slot.split('|')[0]) ?? 0) + 1)
  // how many shapes the tiles could not fill: each one asks a little less of the next
  let failed = 0
  for (let attempt = 0; attempt < 400; attempt++) {
    // a compact shape with no spurs (islandShapes), a different one each attempt
    const shapes = islandShapes(area, compact)
    if (!shapes.length) return null
    const boardCells = shapes[Math.floor(rand() * shapes.length)]
    const onBoard = new Set(boardCells.map((c) => key(c.q, c.r)))
    // The shore: one ring of cells round the board, then headlands grown out from it here and there, so
    // the coastline is not the board's own outline a tile further out (Damon, 2026-12-19: "make the coast
    // a bit more irregular, it looks a lot like a chicken nugget"). All of it is scenery. Fewer headlands
    // are tried on later attempts, so a layout is always found.
    const shore = shoreOf(boardCells)
    const cells = [...boardCells, ...shore]
    const inside = new Set(cells.map((c) => key(c.q, c.r)))
    const seaRun = (c: Axial, set: Set<string>) => {
      // the sides of a cell that face the sea must be next to each other, four at most: the only coast tiles there are
      const out = [0, 1, 2, 3, 4, 5].map((d) => !set.has(key(neighbor(c, d).q, neighbor(c, d).r)))
      const n = out.filter(Boolean).length
      const starts = out.filter((o, d) => o && !out[(d + 5) % 6]).length
      return n === 0 || (n <= 4 && starts === 1)
    }
    const sound = (set: Set<string>, list: Axial[]) => list.every((c) => seaRun(c, set))
    /** Add a cell of shore if the coast tiles can still make the shape; says whether it was added. */
    const grow = (n: Axial): boolean => {
      const nk = key(n.q, n.r)
      if (inside.has(nk)) return false
      inside.add(nk)
      const near = [n, ...[0, 1, 2, 3, 4, 5].map((d) => neighbor(n, d)).filter((c) => inside.has(key(c.q, c.r)) && !onBoard.has(key(c.q, c.r)))]
      // no pond shut inside the land either: every sea cell beside the new one still touches more sea
      const ponds = [0, 1, 2, 3, 4, 5]
        .map((d) => neighbor(n, d))
        .some((c) => !inside.has(key(c.q, c.r)) && [0, 1, 2, 3, 4, 5].every((d) => inside.has(key(neighbor(c, d).q, neighbor(c, d).r))))
      if (!sound(inside, near) || ponds) {
        inside.delete(nk)
        return false
      }
      cells.push(n)
      return true
    }
    const headlands = Math.max(0, Math.round(shore.length * (0.4 - failed * 0.02)))
    for (let grown = 0, tries = 0; grown < headlands && tries < headlands * 12; tries++) {
      const from = shore[Math.floor(rand() * shore.length)]
      if (grow(neighbor(from, Math.floor(rand() * 6)))) grown++
    }
    // No long flat coast (Damon, 2026-12-19: "3 coast lines in this map are long flat edges ... make this
    // impossible and add extra tiles if needed to make it not look like a geometric shape"). A flat run is
    // a row of shore cells with open sea all along one side. Wherever one is longer than two cells, a
    // cell is added out to sea from the middle of it, again and again, and a shape that still has one is
    // thrown away.
    const flatRun = (): { run: Axial[]; dir: number } | null => {
      const open = (c: Axial, d: number) => !inside.has(key(neighbor(c, d).q, neighbor(c, d).r))
      const flat = (c: Axial, dir: number) => inside.has(key(c.q, c.r)) && open(c, dir + 1) && open(c, dir + 2)
      for (const c of cells)
        for (let dir = 0; dir < 6; dir++) {
          if (!flat(c, dir) || flat(neighbor(c, dir + 3), dir)) continue
          const run: Axial[] = []
          for (let x = c; flat(x, dir); x = neighbor(x, dir)) run.push(x)
          if (run.length > 2) return { run, dir }
        }
      return null
    }
    let flatLeft = flatRun()
    for (let fixes = 0; flatLeft && fixes < 60; fixes++) {
      const { run, dir } = flatLeft
      // out from the middle first, then from the cells either side of it, to either seaward corner
      const order = run.map((c, i) => ({ c, k: Math.abs(i - (run.length - 1) / 2) + rand() * 0.4 })).sort((x, y) => x.k - y.k)
      let mended = false
      for (const { c } of order) {
        for (const side of rand() < 0.5 ? [1, 2] : [2, 1])
          if (grow(neighbor(c, dir + side))) {
            // two cells wide where it can be: a cape one cell wide can only be flanked by river mouths
            // (measured coast profiles), and each mouth sends a river into the board
            if (!grow(neighbor(neighbor(c, dir + side), dir))) grow(neighbor(neighbor(c, dir + side), dir + 3))
            mended = true
            break
          }
        if (mended) break
      }
      if (!mended) break
      flatLeft = flatRun()
    }
    if (flatLeft) continue
    // in one piece
    const seen = new Set([key(cells[0].q, cells[0].r)])
    const queue = [cells[0]]
    while (queue.length) {
      const c = queue.pop()!
      for (let d = 0; d < 6; d++) {
        const n = neighbor(c, d)
        const k = key(n.q, n.r)
        if (inside.has(k) && !seen.has(k)) {
          seen.add(k)
          queue.push(n)
        }
      }
    }
    if (seen.size !== cells.length) continue
    type Option = { t: TileDef; rot: number }
    const domain = new Map<string, Option[]>()
    for (const c of cells) {
      const out = [0, 1, 2, 3, 4, 5].filter((d) => !inside.has(key(neighbor(c, d).q, neighbor(c, d).r)))
      const opts: Option[] = []
      for (const t of tiles)
        for (let rot = 0; rot < 6; rot++) {
          if (onBoard.has(key(c.q, c.r))) {
            // the board is inland: no sea, no coastline
            if (t.edges.some((e) => SEAWARD.has(edgeClass(e)))) break
          } else {
            // the ring: open sea on every outward edge and nowhere else
            if (![0, 1, 2, 3, 4, 5].every((d) => (edgeAt(t, rot, d) === 'Sea') === out.includes(d))) continue
          }
          opts.push({ t, rot })
        }
      shuffle(opts, rand)
      // On the shore, plain coast is tried before a river mouth, and a mouth whose river stays in the shore
      // before one that sends it into the board: the board's rivers are to come from its own share of
      // river tiles. (The inside corner of a bay has one side to the sea, and all but one of the tiles
      // for that are river mouths.)
      const mouth = (o: Option) =>
        [0, 1, 2, 3, 4, 5].reduce((n, d) => n + (edgeAt(o.t, o.rot, d) !== 'River' ? 0 : onBoard.has(key(neighbor(c, d).q, neighbor(c, d).r)) ? 10 : 1), 0)
      if (!onBoard.has(key(c.q, c.r))) opts.sort((x, y) => mouth(x) - mouth(y))
      // on the board a lake (a river's source, one river edge) before a longer reach of river
      else opts.sort((x, y) => Number(x.t.pack === 'riverValley' && x.t.special !== 'lake') - Number(y.t.pack === 'riverValley' && y.t.special !== 'lake'))
      domain.set(key(c.q, c.r), opts)
    }
    // A range of mountains is set down first, inland, at about the highland pack's share of the board
    // (fewer on later attempts). Laid in the solver's own order the mountains never come: by the time the
    // middle of the board is reached its neighbours are plain and river, which a mountain may not touch.
    const range = new Set<string>()
    const inland = boardCells.filter((c) => [0, 1, 2, 3, 4, 5].every((d) => onBoard.has(key(neighbor(c, d).q, neighbor(c, d).r))))
    const peaks = Math.max(0, Math.round((area * (share.get('highland') ?? 0)) / [...share.values()].reduce((a, b) => a + b, 0)) - Math.floor(failed / 4))
    for (let i = 0; i < peaks && inland.length; i++) {
      const beside = inland.filter((c) => !range.has(key(c.q, c.r)) && [0, 1, 2, 3, 4, 5].some((d) => range.has(key(neighbor(c, d).q, neighbor(c, d).r))))
      const free = inland.filter((c) => !range.has(key(c.q, c.r)))
      const pool = beside.length ? beside : free
      if (!pool.length) break
      const c = pool[Math.floor(rand() * pool.length)]
      range.add(key(c.q, c.r))
      domain.set(key(c.q, c.r), domain.get(key(c.q, c.r))!.filter((o) => o.t.pack === 'highland'))
    }
    const placed = new Map<string, PlacedTile>()
    const used = new Map<string, number>()
    const laid = new Map<string, number>()
    // Country changes by degrees (Damon, 2026-12-19: "the biomes don't blend visibly causing ugly
    // barriers"). p6 Tile Edges: a Mountain edge matches the highland pack only, a Hill edge highland or
    // lowland. The book asks that of one edge of a new tile; here it is kept on every join, so mountains
    // stand against mountains or hills and never straight against plain, river or shore. Forest is let
    // stand against mountains too (Damon, 2026-12-19: "Forest is fine"): with hills alone, the six hill
    // tiles of a set allow one mountain on a small board and no range at all.
    const rises = (x: EdgeKind, y: EdgeKind) => x !== 'Mountain' || y === 'Mountain' || y === 'Hill' || y === 'Forest'
    const joins = (a: Option, c: Axial, d: number, b: Option) =>
      rises(edgeAt(a.t, a.rot, d), edgeAt(b.t, b.rot, opposite(d))) &&
      rises(edgeAt(b.t, b.rot, opposite(d)), edgeAt(a.t, a.rot, d)) &&
      edgesFit(edgeAt(a.t, a.rot, d), edgeAt(b.t, b.rot, opposite(d))) &&
      coastFits(a.t, a.rot, d, { ...neighbor(c, d), tile: b.t.code, rot: b.rot })
    let nodes = 0
    const solve = (): boolean => {
      if (placed.size === cells.length) return true
      if (++nodes > 300) return false
      // the cell with the fewest tiles left
      let pick: Axial | null = null
      let least = Infinity
      for (const c of cells) {
        const k = key(c.q, c.r)
        if (placed.has(k)) continue
        const n = domain.get(k)!.length - (range.has(k) ? 100000 : 0)
        if (n < least) {
          least = n
          pick = c
        }
      }
      if (!pick || domain.get(key(pick.q, pick.r))!.length === 0) return false
      const k = key(pick.q, pick.r)
      // On the board the pack furthest behind its share of the set is tried first, so a small map has
      // the same mix of country as the whole set (p8 rule 4 leaves the choice of pack to the players).
      let here = domain.get(k)!
      if (onBoard.has(k)) {
        // (a river laid has to be carried on by more river tiles, so river valley is held well
        // under its share here; with no marsh to end in, a river runs from a lake to the sea)
        const behind = (o: Option) => (laid.get(o.t.pack!) ?? 0) / (share.get(o.t.pack!)! * (o.t.pack === 'riverValley' ? 0.3 : 1))
        here = here.map((o, i) => ({ o, i, b: behind(o) })).sort((x, y) => x.b - y.b || x.i - y.i).map((x) => x.o)
      }
      for (const o of here) {
        const slot = slotOf(o.t)
        // the ring is scenery, not tiles drawn from the set
        const counted = onBoard.has(k)
        if (counted && (used.get(slot) ?? 0) >= copies) continue
        // narrow the neighbours to what still joins this tile
        const saved: [string, Option[]][] = []
        let dead = false
        for (let d = 0; d < 6 && !dead; d++) {
          const n = neighbor(pick, d)
          const nk = key(n.q, n.r)
          if (!inside.has(nk) || placed.has(nk)) continue
          const before = domain.get(nk)!
          const after = before.filter((b) => joins(o, pick!, d, b))
          saved.push([nk, before])
          domain.set(nk, after)
          if (!after.length) dead = true
        }
        if (!dead) {
          placed.set(k, { q: pick.q, r: pick.r, tile: o.t.code, rot: o.rot })
          if (counted) used.set(slot, (used.get(slot) ?? 0) + 1)
          if (counted) laid.set(o.t.pack!, (laid.get(o.t.pack!) ?? 0) + 1)
          if (solve()) return true
          placed.delete(k)
          if (counted) used.set(slot, used.get(slot)! - 1)
          if (counted) laid.set(o.t.pack!, laid.get(o.t.pack!)! - 1)
        }
        for (const [nk, before] of saved) domain.set(nk, before)
        if (nodes > 300) return false
      }
      return false
    }
    if (!solve()) failed++
    else {
      const board = new Map<string, PlacedTile>()
      const coast: PlacedTile[] = []
      for (const [k, t] of placed) onBoard.has(k) ? board.set(k, t) : coast.push(t)
      return { board, coast }
    }
  }
  return null
}

/**
 * The coast beyond the laid map. Mighty Empires has no sea tiles ("Sea - None", p6); these are not
 * campaign hexes and only make the world whole (Damon, 2026-12-19: no void spaces, and open water must
 * never butt against a raw tile edge, "we specifically made a rule for coastline tiles").
 *
 * So the continent is closed all the way round with coast tiles, by the same rules the map is laid by
 * (edgesFit, coastFits): land meets land, a coastline runs on from tile to tile with matching cliff and
 * beach profiles, a river reaches the sea through a river-mouth tile, and every edge left facing an empty
 * cell is open sea. Then open ocean (AO01) is laid beyond.
 */
function fillSea(placed: Map<string, PlacedTile>, rand: () => number): PlacedTile[] {
  // Open sea is AO01 "Ocean 01"; the other ocean tiles (islands, shipwrecks, Monstrous Fish, Skull Island,
  // Whirlpool, temples) are feature tiles per the Hexton Expansions tile guide, not filler.
  const ocean = TILES.AO01?.built ? TILES.AO01 : null
  if (!ocean) return []
  // What may close a coast: the coastal pack and the river mouths (tiles with a sea or coast edge).
  const shores = Object.values(TILES).filter(
    (t) =>
      t.built &&
      !unmatchedCoastTiles().has(t.code) &&
      (t.pack === 'coastal' || (t.pack === 'riverValley' && t.special === 'riverEnd')),
  )
  const fill = new Map<string, PlacedTile>()
  const at = (c: Axial) => placed.get(key(c.q, c.r)) ?? fill.get(key(c.q, c.r))
  const facing = (c: Axial, d: number): EdgeKind | null => {
    const n = at(neighbor(c, d))
    return n ? edgeAt(TILES[n.tile], n.rot, opposite(d)) : null
  }
  /** An empty cell that a tile edge other than sea looks onto: it must take a tile. */
  const wanted = (c: Axial) => {
    if (at(c)) return false
    for (let d = 0; d < 6; d++) {
      const e = facing(c, d)
      if (e && e !== 'Sea') return true
    }
    return false
  }
  const joins = (t: TileDef, rot: number, c: Axial) => {
    for (let d = 0; d < 6; d++) {
      const n = at(neighbor(c, d))
      if (!n) continue
      if (!edgesFit(edgeAt(t, rot, d), edgeAt(TILES[n.tile], n.rot, opposite(d)))) return false
      if (!coastFits(t, rot, d, n)) return false
    }
    return true
  }
  // How far a cell is from the laid map: the closing coast may be a few tiles deep, never a new continent.
  const depth = new Map<string, number>()
  const depthOf = (c: Axial) => {
    const k = key(c.q, c.r)
    let v = depth.get(k)
    if (v === undefined) {
      // empty cells are reached outward from the laid map, so a neighbour's depth is always known
      v = 99
      for (const n of neighbors(c)) {
        const nk = key(n.q, n.r)
        const nv = placed.has(nk) ? 0 : depth.get(nk)
        if (nv !== undefined) v = Math.min(v, nv + 1)
      }
      depth.set(k, v)
    }
    return v
  }
  let heat = 0
  const given = new Set<string>()
  /** Cost of what a tile would leave facing empty cells: sea is free, a hanging coast or land is not. */
  const cost = (t: TileDef, rot: number, c: Axial): number => {
    let sum = 0
    const deep = depthOf(c)
    for (let d = 0; d < 6; d++) {
      const nc = neighbor(c, d)
      if (at(nc)) continue
      const e = edgeClass(edgeAt(t, rot, d))
      if (e === 'S') {
        if (wanted(nc)) sum += 3 // that cell needs land or coast here, and would get sea
        continue
      }
      if (deep >= 2) return Infinity // the closing coast is a rim one or two tiles deep, not more land
      const already = wanted(nc)
      if (e === 'a' || e === 'b') sum += already ? 0 : 1.5 + deep
      else if (e === 'R' || e === 'W') sum += 8 + deep * 2
      else sum += already ? 1 : 4 + deep * 2
    }
    return sum
  }
  const choices = (c: Axial) => {
    const out: Array<{ tile: string; rot: number; cost: number }> = []
    for (const t of shores)
      for (let rot = 0; rot < 6; rot++) {
        if (!joins(t, rot, c)) continue
        const w = cost(t, rot, c)
        if (w < Infinity) out.push({ tile: t.code, rot, cost: w + rand() * (0.5 + heat) })
      }
    return out.sort((x, y) => x.cost - y.cost)
  }
  const tries = new Map<string, number>()
  // every empty cell beside the land so far that a non-sea edge looks onto, with what could go there
  const open = new Map<string, Axial>()
  const cache = new Map<string, ReturnType<typeof choices>>()
  /** A tile came or went at `c`: its cell and everything within two cells of it must be looked at again. */
  const touch = (c: Axial) => {
    const near = [c, ...neighbors(c)]
    for (const n of neighbors(c)) near.push(...neighbors(n))
    for (const n of near) {
      const k = key(n.q, n.r)
      cache.delete(k)
      if (!given.has(k) && wanted(n)) open.set(k, n)
      else open.delete(k)
    }
  }
  for (const p of placed.values()) for (const n of neighbors(p)) depthOf(n)
  for (const p of placed.values())
    for (const n of neighbors(p)) if (wanted(n)) open.set(key(n.q, n.r), n)
  for (let guard = 0; guard < 20000; guard++) {
    if (!open.size) break
    // the most constrained cell first
    let best: { c: Axial; opts: ReturnType<typeof choices> } | null = null
    for (const [ok, c] of open) {
      let opts = cache.get(ok)
      if (!opts) cache.set(ok, (opts = choices(c)))
      if (!best || opts.length < best.opts.length) best = { c, opts }
      if (!opts.length) break
    }
    if (!best) break
    const k = key(best.c.q, best.c.r)
    if (best.opts.length) {
      const pick = best.opts[0]
      fill.set(k, { q: best.c.q, r: best.c.r, tile: pick.tile, rot: pick.rot })
      touch(best.c)
      heat = Math.max(0, heat - 0.25)
      continue
    }
    // Nothing fits here. Lift the coast tiles laid around it and lay that stretch again another way,
    // wider each time; a place still closed to every tile after that has no coast tile that fits it.
    const n = (tries.get(k) ?? 0) + 1
    tries.set(k, n)
    const reach = n <= 3 ? 1 : 2
    const lifted: Axial[] = []
    for (const f of fill.values()) if (distance(f, best.c) <= reach) lifted.push(f)
    if (n > 6 || !lifted.length) {
      given.add(k)
      open.delete(k)
      continue
    }
    for (const f of lifted) fill.delete(key(f.q, f.r))
    for (const f of lifted) touch(f)
    touch(best.c)
    heat = 1 + n
  }

  // Open ocean beyond: only where every edge it meets is sea.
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
    if (given.has(key(c.q, c.r))) return sea
    for (let rot = 0; rot < 6; rot++) if (fits(ocean, rot, c)) sea.push({ q: c.q, r: c.r, tile: ocean.code, rot })
    return sea
  }

  // Two rings of open water beyond the coast; shore tiles placed on the way count as coast.
  let ring: Axial[] = []
  for (const p of [...placed.values(), ...fill.values()]) for (const n of neighbors(p)) if (!at(n)) ring.push(n)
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
/**
 * Capitals for an equal footing (Damon, 2026-12-19: "evenly spaced, assigned", spread "evenly through the
 * map"): `count` sites that share the land out as evenly as it can be shared. Sites start as far from each
 * other as possible, then each is moved to the middle of the land nearest to it, over and over, until
 * every site sits in the centre of an equal patch. On a map this small capitals can be two tiles apart,
 * so p12 rule 12 (capital tiles at least two tiles apart) is not kept.
 */
export function evenCapitalSites(land: PlacedTile[], count: number, rand: () => number, allowed?: ReadonlySet<string>): string[] {
  // Several tries from different starts. No two capitals may touch if that can be had; after that the
  // most equal footing wins: every player the same distance from the nearest rival, and the same amount
  // of land beside the capital to grow into.
  const at = new Set(land.map((t) => key(t.q, t.r)))
  const tries = count <= 8 ? 80 : 12
  let best: { sites: string[]; score: number } | null = null
  for (let attempt = 0; attempt < tries; attempt++) {
    const sites = spreadCapitalSites(land, count, rand, allowed)
    if (sites.length < count) continue
    const caps = sites.map(parseKey)
    const rival = caps.map((c) => Math.min(...caps.filter((o) => o !== c).map((o) => distance(o, c))))
    const room = caps.map((c) => neighbors(c).filter((n) => at.has(key(n.q, n.r))).length)
    const gap = count > 1 ? Math.min(...rival) : 9
    const score =
      (gap < 2 ? 1000 : 0) +
      (count > 1 ? (Math.max(...rival) - Math.min(...rival)) * 3 : 0) +
      (Math.max(...room) - Math.min(...room)) -
      Math.min(...room) * 0.5
    if (!best || score < best.score) best = { sites, score }
  }
  return best?.sites ?? []
}

function spreadCapitalSites(land: PlacedTile[], count: number, rand: () => number, allowed?: ReadonlySet<string>): string[] {
  // `allowed`: the only tiles a capital may stand on (a Fleets and Foundries map: where a walled city fits)
  const pool = land.filter((t) => TILES[t.tile].pack !== 'sea' && TILES[t.tile].special !== 'swamp' && (!allowed || allowed.has(key(t.q, t.r))))
  if (pool.length < count || count < 1) return []
  const flat = (t: Axial) => ({ x: 1.5 * t.q, y: Math.sqrt(3) * (t.r + t.q / 2) })
  const all = land.map((t) => ({ t, ...flat(t) }))
  const pts = pool.map((t) => ({ t, ...flat(t) }))
  type P = (typeof pts)[number]
  let sites: P[] = [pts[Math.floor(rand() * pts.length)]]
  while (sites.length < count) {
    let far: P | null = null
    let gap = -1
    for (const p of pts) {
      if (sites.includes(p)) continue
      const d = Math.min(...sites.map((s) => Math.hypot(s.x - p.x, s.y - p.y))) + rand() * 0.01
      if (d > gap) {
        gap = d
        far = p
      }
    }
    sites.push(far!)
  }
  for (let pass = 0; pass < 16; pass++) {
    const sum = sites.map(() => ({ x: 0, y: 0, n: 0 }))
    for (const h of all) {
      let k = 0
      let near = Infinity
      sites.forEach((s, i) => {
        const d = (s.x - h.x) ** 2 + (s.y - h.y) ** 2
        if (d < near) {
          near = d
          k = i
        }
      })
      sum[k].x += h.x
      sum[k].y += h.y
      sum[k].n++
    }
    const next: P[] = []
    sites.forEach((s, i) => {
      const cx = sum[i].n ? sum[i].x / sum[i].n : s.x
      const cy = sum[i].n ? sum[i].y / sum[i].n : s.y
      let pick = s
      let near = Infinity
      for (const p of pts) {
        if (next.includes(p)) continue
        const d = (p.x - cx) ** 2 + (p.y - cy) ** 2
        if (d < near) {
          near = d
          pick = p
        }
      }
      next.push(pick)
    })
    if (next.every((p, i) => p === sites[i])) break
    sites = next
  }
  // No capital crowded by another: while a site can step to a tile beside it that is further from its
  // nearest neighbour, it does.
  const gapOf = (p: P, i: number) => Math.min(...sites.filter((_, k) => k !== i).map((o) => distance(o.t, p.t)))
  for (let pass = 0; pass < 40 && count > 1; pass++) {
    let moved = false
    sites.forEach((s, i) => {
      const now = gapOf(s, i)
      let pick = s
      let best = now
      for (const p of pts) {
        if (sites.includes(p) || distance(p.t, s.t) > 1) continue
        const g = gapOf(p, i)
        if (g > best) {
          best = g
          pick = p
        }
      }
      if (pick !== s) {
        sites[i] = pick
        moved = true
      }
    })
    if (!moved) break
  }
  return sites.map((s) => key(s.t.q, s.t.r))
}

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

/**
 * Whether a contained board of `area` hexes has a shape at all (islandShapes: a convex hexagon of the grid
 * with no cell more than three sides to the sea). Not every size does: 8, 9 and 11 have none, for one.
 */
export function boardShapeExists(area: number, compact = true): boolean {
  return area >= 1 && islandShapes(area, compact).length > 0
}
