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
 * Where the islands go: a chain grown island by island. Each new island is set off from the last one laid,
 * in a direction that turns a little from the chain's heading, at the nearest place along that line where
 * it leaves at least `seaGap` cells of open sea between its coast and every other island's coast. The
 * chain shape follows island arcs (an island chain bends; it is not a grid of islands), and spacing by a
 * minimum clear distance is the rejection test of Poisson-disc sampling (Bridson 2007), applied to whole
 * island footprints instead of points.
 *
 * NOTHING here is a game rule. How many islands, how big, how far apart, how much sea is in play, and
 * whether a coast cell is also a sea hex are settings the caller must give (IslandChainSettings); every one
 * is an open question for Damon (ISLAND-CHAIN-MAPS.md, Open questions).
 */
import { mulberry32 } from '../campaign/rng'
import { boardShapeExists, evenCapitalSites, layIsland, type PlacedTile } from './mapgen'
import { distance, fromWorld, key, neighbors, toWorld, type Axial } from './hexgrid'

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
  /** How far out from the coasts the sea is in play, in cells. OPEN QUESTION. */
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
 * Lay an island chain. `copies` is how many of each board tile one island may take (as layIsland).
 * `capitals` sites are spread over all the land with the same even spacing as the contained map. Returns
 * null when no chain could be laid for this seed.
 */
export function layIslandChain(seed: number, s: IslandChainSettings, copies: number, capitals: number): IslandChainLayout | null {
  if (s.islands < 1 || !boardShapeExists(s.landPerIsland) || s.seaGap < 0 || s.seaReach < 0) return null
  if (s.neutralIslands < 0 || (s.neutralIslands > 0 && !boardShapeExists(s.neutralLandPerIsland, false))) return null
  const rand = mulberry32((seed ^ 0x1514d) >>> 0)
  // each island laid where it stands, then moved into place
  const footprints: Axial[][] = []
  const boards: PlacedTile[][] = []
  const rings: PlacedTile[][] = []
  const centres: { x: number; z: number }[] = []
  let heading = rand() * Math.PI * 2
  for (let i = 0; i < s.islands + s.neutralIslands; i++) {
    const neutral = i >= s.islands
    let island: ReturnType<typeof layIsland> = null
    for (let tries = 0; !island && tries < 12; tries++)
      island = layIsland((seed * 31 + i * 7919 + tries * 104729) >>> 0, neutral ? s.neutralLandPerIsland : s.landPerIsland, copies, !neutral)
    if (!island) return null
    const board = [...island.board.values()]
    const ring = island.coast
    const cells: Axial[] = [...board, ...ring]
    // the island's own middle, so it is set off from its centre and not from a corner
    const mid = cells.reduce((m, c) => ({ x: m.x + toWorld(c).x / cells.length, z: m.z + toWorld(c).z / cells.length }), { x: 0, z: 0 })
    const own = fromWorld(mid.x, mid.z)
    let offset: Axial | null = null
    if (i === 0) offset = { q: -own.q, r: -own.r }
    else {
      // The home islands make the chain: it turns by up to 60 degrees either way each step, and failing
      // that it may branch off any island. The neutral islands are scattered after it: each is set off
      // from any island already laid, in any direction, as near as the gap allows, so they fall among and
      // round the home islands.
      for (let attempt = 0; !offset && attempt < 48; attempt++) {
        const chained = !neutral && attempt < 24
        const from = chained ? centres[i - 1] : centres[Math.floor(rand() * centres.length)]
        const dir = chained ? heading + (rand() - 0.5) * ((Math.PI * 2) / 3) : rand() * Math.PI * 2
        // out along the line until the gap is clear: the nearest such place
        for (let t = 1; t < 80; t += 0.5) {
          const at = fromWorld(from.x + Math.cos(dir) * t, from.z + Math.sin(dir) * t)
          const d = { q: at.q - own.q, r: at.r - own.r }
          const placed = cells.map((c) => ({ q: c.q + d.q, r: c.r + d.r }))
          // seaGap cells of open sea between two coasts: their nearest cells are seaGap + 1 apart
          if (footprints.every((f) => gapBetween(placed, f) > s.seaGap)) {
            offset = d
            if (!neutral) heading = dir
            break
          }
        }
      }
    }
    if (!offset) return null
    const d = offset
    boards.push(board.map((t) => shift(t, d)))
    rings.push(ring.map((t) => shift(t, d)))
    footprints.push(cells.map((c) => ({ q: c.q + d.q, r: c.r + d.r })))
    centres.push({ x: mid.x + toWorld(d).x, z: mid.z + toWorld(d).z })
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
  const capitalSites = capitals > 0 ? evenCapitalSites(home, capitals, rand) : []
  return { land, coast: coastCells, waters: [...waters.values()], islandOf, firstNeutral: s.islands, capitalSites }
}
