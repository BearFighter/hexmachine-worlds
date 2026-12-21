/**
 * Island-chain world maps, for the planned combined campaign (Dystopian Wars at sea and in the air,
 * Warmachine MK4 on land). Design: docs/rules/ISLAND-CHAIN-MAPS.md.
 *
 * Every island is laid with the contained-map method already in use (mapgen.ts layIsland): a compact
 * board of inland tiles, closed all round by a ring of Hexton coast tiles that obey the laying rules
 * (edgesFit, coastFits), with headlands and no long flat coast. So each island keeps every ruling Damon has
 * made on the contained map. What is new is only where the islands go and which cells of open sea between
 * them are campaign hexes.
 *
 * Where the islands go: the home islands are spread evenly over a round map (farthest-point sampling and
 * Lloyd's relaxation, as the contained map spreads its capitals), and the neutral islands are scattered at
 * random places in it. Each island goes to the nearest place to its target that leaves at least `seaGap`
 * cells of open sea between its coast and every other island's coast: the acceptance test of Poisson-disc
 * sampling (Bridson 2007), applied to whole islands instead of points.
 *
 * NOTHING here is a game rule. How many islands, how big, how far apart, how much sea is in play, and
 * whether a coast cell is also a sea hex are settings the caller must give (IslandChainSettings); every one
 * is an open question for Damon (ISLAND-CHAIN-MAPS.md, Open questions).
 */
import { mulberry32 } from '../campaign/rng'
import { edgeAt, edgeClass, TILES } from './catalog'
import { boardShapeExists, evenCapitalSites, layIsland, type PlacedTile } from './mapgen'
import { DIRECTIONS, distance, fromWorld, key, neighbor, neighbors, SQRT3, toWorld, type Axial } from './hexgrid'

/**
 * The shape of an island-chain map. Every field is UNDECIDED (open questions for Damon); the setup screen
 * asks for each, and nothing here supplies a default.
 */
export interface IslandChainSettings {
  /** How many home islands: the islands the capitals stand on. OPEN QUESTION. */
  islands: number
  /**
   * Inland (board) hexes on each island; the coast ring is added round it. OPEN QUESTION. Only sizes with a
   * compact shape can be laid (boardShapeExists): 7, 10, 12, 13, 14, 16 and every size from 18 up.
   */
  landPerIsland: number
  /**
   * Damon, 2026-12-20: "more smaller neutral islands". How many neutral islands (no capital on them),
   * and how many land hexes each: both OPEN QUESTIONS. Neutral islands may be any size from 1 up: their
   * shape need not be compact (layIsland with compact false), so a cell may face the sea on more than
   * three sides.
   */
  neutralIslands: number
  neutralLandPerIsland: number
  /** The least number of open-sea cells between two islands' coasts. OPEN QUESTION. */
  seaGap: number
  /**
   * How far out from the coasts the sea is in play, in cells, beyond the map's round area (all of whose sea
   * is in play). OPEN QUESTION.
   */
  seaReach: number
  /**
   * Whether the coast ring cells (Hexton coast tiles: land and water on one tile) are sea hexes too.
   * Mighty Empires p33 puts ships "in the water portion of any coastal map tile". OPEN QUESTION.
   */
  coastIsSea: boolean
}

export interface IslandChainLayout {
  /** Inland hexes of every island (campaign land hexes). */
  land: PlacedTile[]
  /** The coast rings: scenery tiles, drawn and laid, not land hexes. */
  coast: PlacedTile[]
  /** Campaign sea hexes: open water (and the coast cells, with coastIsSea). Never drawn as tiles. */
  waters: Axial[]
  /** Which island each land hex and coast cell belongs to (index into the chain), by "q,r". */
  islandOf: Map<string, number>
  /** Islands from this index on are neutral (no capitals). */
  firstNeutral: number
  capitalSites: string[]
}

/**
 * Starting values for the setup screen, by player count (Damon, 2026-12-20: "add some defaults to the
 * island chain generator based on player count"). Claude's choice, from the maps tested
 * (scripts/dev/island-chain-test.ts and the browser checks); the players can change any of them.
 * - One home island a player: then every capital has an island of its own and the spread is even
 *   (nearest-rival evenness 0.88-1.00 in the test).
 * - 7 land hexes a home island: the smallest compact island, and nearest to the open war's 4 land hexes a
 *   player (LAND_HEXES_PER_PLAYER, from map-size-sim.ts).
 * - Five small neutral islands for every two players, of 2 land hexes: what Damon was shown and liked at 4
 *   players (10 neutral islands of 2).
 * - Sea gap 2 and reach 2: the values every test map used.
 * - Coast tiles are sea hexes: Mighty Empires p33 puts ships "in the water portion of any coastal map tile".
 */
export function islandChainDefaults(players: number): IslandChainSettings {
  return { islands: players, landPerIsland: 7, neutralIslands: Math.round(players * 2.5), neutralLandPerIsland: 2, seaGap: 2, seaReach: 2, coastIsSea: true }
}

/** A laid hex a mine could stand on: mountainous already, or plain land on every edge (then laid as hills). */
function canHoldMine(t: PlacedTile): boolean {
  const def = TILES[t.tile]
  if (!def || def.special || def.legendary) return false
  if (def.pack === 'highland' || def.category === 'Hills') return true
  return [0, 1, 2, 3, 4, 5].every((d) => edgeClass(edgeAt(def, t.rot, d)) === 'L')
}

/** Open sea in the tile catalogue (AO01): what a sea hex is in the data. It is never drawn (renderer.ts). */
export const OPEN_SEA_TILE = 'AO01'

function shift(t: PlacedTile, d: Axial): PlacedTile {
  return { ...t, q: t.q + d.q, r: t.r + d.r }
}

/** Least hex distance between two sets of cells. */
function gapBetween(a: Axial[], b: Axial[]): number {
  let best = Infinity
  for (const x of a) for (const y of b) best = Math.min(best, distance(x, y))
  return best
}

/**
 * How much of the map's area the islands and their bands of sea fill. Damon, 2026-12-20, on 0.5 (4 players
 * 24 hexes apart): "Tighter". At 1.2, 4 players are 14 hexes apart.
 */
const MAP_FILL = 1.2

/** The cells `d` steps from `c`, in order round the ring. */
function ring(c: Axial, d: number): Axial[] {
  if (d === 0) return [c]
  const out: Axial[] = []
  let at = { q: c.q + DIRECTIONS[4].q * d, r: c.r + DIRECTIONS[4].r * d }
  for (let side = 0; side < 6; side++)
    for (let k = 0; k < d; k++) {
      out.push(at)
      at = neighbor(at, side)
    }
  return out
}

/**
 * The offset that puts an island (its cells, centred on `own`) nearest to `target` with at least `gap`
 * cells of open sea between its coast and every island already placed: rings round the target are tried
 * outward, each in a random order. This is the acceptance test of Poisson-disc sampling (Bridson 2007),
 * applied to whole islands instead of points.
 */
function nearestClear(target: Axial, cells: Axial[], own: Axial, placed: Axial[][], gap: number, rand: () => number): Axial | null {
  for (let d = 0; d < 80; d++) {
    const around = ring(target, d)
    for (let i = around.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[around[i], around[j]] = [around[j], around[i]]
    }
    for (const at of around) {
      const off = { q: at.q - own.q, r: at.r - own.r }
      const moved = cells.map((c) => ({ q: c.q + off.q, r: c.r + off.r }))
      // gap cells of open sea between two coasts: their nearest cells are gap + 1 apart
      if (placed.every((f) => gapBetween(moved, f) > gap)) return off
    }
  }
  return null
}

/**
 * `n` points spread evenly over `area`: farthest-point sampling, then Lloyd's relaxation (each point moves
 * to the centroid of the cells nearest it), as mapgen.ts spreads capitals over the contained map.
 */
function evenSpread(area: Axial[], n: number, rand: () => number): Axial[] {
  const pts = area.map((c) => ({ c, ...toWorld(c) }))
  type P = (typeof pts)[number]
  const sites: P[] = [pts[Math.floor(rand() * pts.length)]]
  while (sites.length < n) {
    let far = pts[0]
    let gap = -1
    for (const p of pts) {
      const d = Math.min(...sites.map((s) => Math.hypot(s.x - p.x, s.z - p.z))) + rand() * 0.01
      if (d > gap) (gap = d), (far = p)
    }
    sites.push(far)
  }
  let at = sites.map((p) => ({ x: p.x, z: p.z }))
  for (let pass = 0; pass < 30; pass++) {
    const sum = at.map(() => ({ x: 0, z: 0, n: 0 }))
    for (const p of pts) {
      let k = 0
      let best = Infinity
      at.forEach((s, i) => {
        const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2
        if (d < best) (best = d), (k = i)
      })
      sum[k].x += p.x
      sum[k].z += p.z
      sum[k].n++
    }
    at = at.map((s, i) => (sum[i].n ? { x: sum[i].x / sum[i].n, z: sum[i].z / sum[i].n } : s))
  }
  return at.map((s) => fromWorld(s.x, s.z))
}

/**
 * Lay an island chain. `copies` is how many of each board tile one island may take (as layIsland).
 * `capitals` sites are spread over all the land with the same even spacing as the contained map. Returns
 * null when no chain could be laid for this seed.
 */
export function layIslandChain(
  seed: number,
  s: IslandChainSettings,
  copies: number,
  capitals: number,
  /**
   * A Fleets and Foundries map: the cells of a laid home island where a capital may stand (its keep on dry
   * land, its walls closed, docks on its shore: campaign/map.ts). A home island with none is laid again, and
   * capitals are set only on these cells.
   */
  capitalFits?: (board: PlacedTile[], ring: PlacedTile[]) => Axial[],
): IslandChainLayout | null {
  if (s.islands < 1 || !boardShapeExists(s.landPerIsland) || s.seaGap < 0 || s.seaReach < 0) return null
  if (s.neutralIslands < 0 || (s.neutralIslands > 0 && !boardShapeExists(s.neutralLandPerIsland, false))) return null
  const rand = mulberry32((seed ^ 0x1514d) >>> 0)
  // Every island is laid first where it stands; then each is moved into place.
  const laid: { board: PlacedTile[]; ring: PlacedTile[]; cells: Axial[]; own: Axial; fits: Axial[] }[] = []
  for (let i = 0; i < s.islands + s.neutralIslands; i++) {
    const neutral = i >= s.islands
    let island: ReturnType<typeof layIsland> = null
    // a neutral island may be given a mine (campaign/sites.ts), which needs hills or mountains: lay it again
    // (up to 24 times) until one of its hexes is mountainous or has plain land on every edge, so it can be
    // laid as hills; failing that, the first island that laid stands
    let fits: Axial[] = []
    for (let tries = 0; tries < (neutral ? 24 : capitalFits ? 60 : 12); tries++) {
      const next = layIsland((seed * 31 + i * 7919 + tries * 104729) >>> 0, neutral ? s.neutralLandPerIsland : s.landPerIsland, copies, !neutral)
      if (!next) continue
      if (!island) island = next
      if (!neutral && capitalFits) {
        fits = capitalFits([...next.board.values()], next.coast)
        if (!fits.length) continue
        island = next
        break
      }
      if (!neutral || [...next.board.values()].some(canHoldMine)) {
        island = next
        break
      }
    }
    if (!island) return null
    // every home island of a Fleets and Foundries map must have room for a walled capital
    if (!neutral && capitalFits && !fits.length) return null
    const board = [...island.board.values()]
    const cells: Axial[] = [...board, ...island.coast]
    // the island's own middle, so it is placed by its centre and not by a corner
    const mid = cells.reduce((m, c) => ({ x: m.x + toWorld(c).x / cells.length, z: m.z + toWorld(c).z / cells.length }), { x: 0, z: 0 })
    laid.push({ board, ring: island.coast, cells, own: fromWorld(mid.x, mid.z), fits })
  }
  // How big the map is: a round area with room for every island and the sea round it. Each island counts
  // with a band of sea half the gap wide round its coast, and the islands are taken to fill MAP_FILL of the
  // area (how crowded the sea is; above 1 the islands crowd in closer than their bands, never closer than
  // the gap).
  const band = Math.ceil((s.seaGap + 1) / 2)
  let room = 0
  for (const l of laid) {
    const seen = new Set(l.cells.map((c) => key(c.q, c.r)))
    let front = l.cells
    for (let k = 0; k < band; k++) {
      const next: Axial[] = []
      for (const c of front) for (const n of neighbors(c)) if (!seen.has(key(n.q, n.r))) (seen.add(key(n.q, n.r)), next.push(n))
      front = next
    }
    room += seen.size
  }
  let radius = 1
  while (3 * radius * (radius + 1) + 1 < room / MAP_FILL) radius++
  const area: Axial[] = []
  for (let q = -radius; q <= radius; q++) for (let r = -radius; r <= radius; r++) if (distance({ q, r }, { q: 0, r: 0 }) <= radius) area.push({ q, r })
  // Where the home islands go: spread evenly over the whole map, as the contained map spreads its capitals
  // (Damon, 2026-12-20: "player capitals have to be spread out evenly too"). Sites start as far apart as
  // they can (farthest-point sampling), then each moves to the middle of the part of the map nearest to it,
  // over and over (Lloyd's relaxation), so every home island stands in the middle of an equal share.
  const targets = evenSpread(area, s.islands, rand)
  const footprints: Axial[][] = []
  const boards: PlacedTile[][] = []
  const rings: PlacedTile[][] = []
  const fitting = new Set<string>()
  for (let i = 0; i < laid.length; i++) {
    const l = laid[i]
    // a home island at its site; a neutral island at a random place in the map, so they fall among and
    // round the home islands
    const target = i < s.islands ? targets[i] : area[Math.floor(rand() * area.length)]
    const d = nearestClear(target, l.cells, l.own, footprints, s.seaGap, rand)
    if (!d) return null
    boards.push(l.board.map((t) => shift(t, d)))
    for (const c of l.fits) fitting.add(key(c.q + d.q, c.r + d.r))
    rings.push(l.ring.map((t) => shift(t, d)))
    footprints.push(l.cells.map((c) => ({ q: c.q + d.q, r: c.r + d.r })))
  }
  const islandOf = new Map<string, number>()
  footprints.forEach((f, i) => f.forEach((c) => islandOf.set(key(c.q, c.r), i)))
  // the sea in play: every cell within seaReach of a coast that no island stands on
  const waters = new Map<string, Axial>()
  const coastCells = rings.flat()
  let front: Axial[] = coastCells
  const seen = new Set(coastCells.map((c) => key(c.q, c.r)))
  for (let step = 0; step < s.seaReach; step++) {
    const next: Axial[] = []
    for (const c of front)
      for (const n of neighbors(c)) {
        const k = key(n.q, n.r)
        if (seen.has(k) || islandOf.has(k)) continue
        seen.add(k)
        waters.set(k, n)
        next.push(n)
      }
    front = next
  }
  // all the sea of the map's round area is in play too, so the sea between islands spread far apart is one
  // body of water and not pockets round each coast
  // ...out to the smallest circle that holds every island and the sea in play past its coast, not the whole
  // area the islands were spread over: the rim beyond the outermost islands was empty water nobody sails
  // (Damon, 2026-12-20: "a large amount of deadspace empty ocean around the collection of islands").
  const mid = coastCells.reduce((m, c) => ({ x: m.x + toWorld(c).x / coastCells.length, z: m.z + toWorld(c).z / coastCells.length }), { x: 0, z: 0 })
  const heart = fromWorld(mid.x, mid.z)
  const at = toWorld(heart)
  const far = (c: Axial) => Math.hypot(toWorld(c).x - at.x, toWorld(c).z - at.z)
  // (true distance, a circle: the grid's own distance would make it a hexagon, wider at its corners)
  const reach = Math.max(...coastCells.map(far)) + s.seaReach * SQRT3
  const span = Math.ceil(reach / 1.5) + 1
  for (let q = heart.q - span; q <= heart.q + span; q++)
    for (let r = heart.r - span; r <= heart.r + span; r++) {
      const c = { q, r }
      const k = key(q, r)
      if (far(c) <= reach && !islandOf.has(k)) waters.set(k, c)
    }
  // a lagoon or strait shut in by islands is in play too, however far it is from the coast
  const all = [...footprints.flat(), ...waters.values()]
  let qMin = Infinity, qMax = -Infinity, rMin = Infinity, rMax = -Infinity
  for (const c of all) {
    qMin = Math.min(qMin, c.q); qMax = Math.max(qMax, c.q); rMin = Math.min(rMin, c.r); rMax = Math.max(rMax, c.r)
  }
  const outside = new Set<string>()
  const taken = (k: string) => islandOf.has(k) || waters.has(k)
  const flood: Axial[] = []
  for (let q = qMin - 1; q <= qMax + 1; q++) for (const r of [rMin - 1, rMax + 1]) flood.push({ q, r })
  for (let r = rMin - 1; r <= rMax + 1; r++) for (const q of [qMin - 1, qMax + 1]) flood.push({ q, r })
  for (const c of flood) outside.add(key(c.q, c.r))
  while (flood.length) {
    const c = flood.pop()!
    for (const n of neighbors(c)) {
      const k = key(n.q, n.r)
      if (outside.has(k) || taken(k) || n.q < qMin - 1 || n.q > qMax + 1 || n.r < rMin - 1 || n.r > rMax + 1) continue
      outside.add(k)
      flood.push(n)
    }
  }
  for (let q = qMin; q <= qMax; q++)
    for (let r = rMin; r <= rMax; r++) {
      const k = key(q, r)
      if (!taken(k) && !outside.has(k)) waters.set(k, { q, r })
    }
  if (s.coastIsSea) for (const c of coastCells) waters.set(key(c.q, c.r), { q: c.q, r: c.r })
  const land = boards.flat()
  // capitals on the home islands only
  const home = boards.slice(0, s.islands).flat()
  const capitalSites = capitals > 0 ? evenCapitalSites(home, capitals, rand, capitalFits ? fitting : undefined) : []
  return { land, coast: coastCells, waters: [...waters.values()], islandOf, firstNeutral: s.islands, capitalSites }
}
