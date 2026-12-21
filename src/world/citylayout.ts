/**
 * Walled cities drawn with the Hexton Hills Epic Cities sets, in the Fleets and Foundries campaign only
 * (Damon, 2026-12-20: Epic Cities "only makes sense on the combined islands/boats campaign").
 *
 * Damon, 2026-12-20: "the wall logic should operate similar to coastlines, in the tiles adjacent to full
 * tiles on land which are reserved for buildings that fit the aesthetic or description of the upgrade being
 * bought". A city is a set of full hexes; what stands round them is chosen like a coast tile, by the edges
 * it must meet:
 *
 *  - Full hexes. The capital's own hex is the keep (Hexton Forts, AF tiles). Every other city hex is a
 *    district: Middle Class Districts (EM) on dry land, a Canals tile (EV canals, EB bridges) where a river
 *    runs through the hex, picked so its river leaves by the same edges as the tile it stands for.
 *  - The ring, on land: Wall Set tiles (EW01-EW12, HH Tile Guide EPIC CITIES.pdf). Each wall runs between the
 *    midpoints of two hex edges, city on one side (catalogue field `wall`, measured on the meshes). A ring hex
 *    touching the city on m edges in one run takes a wall whose city side holds m edges: 1 EW01/02
 *    (gatehouses), EW04/05; 2 EW06/07; 3 EW08/09; 4 EW10/12.
 *  - The ring, on a river: the Canals set's water gates (EW13, EW14), where the river runs straight through
 *    the wall as theirs does.
 *  - The ring, on the coast: Docks tiles (ED) in place of the coast tile, where one has the same sea, coast and
 *    river edges and a shore that meets its neighbours' (a beach, not a cliff). The wall runs down to the
 *    docks.
 *
 * A wall is drawn whole or not at all: every end must meet the next piece, the docks or open sea. `wallsClose` says
 * whether a city could stand on a hex with every city's walls closed; the map (campaign/map.ts) founds
 * capitals only where they do, and a village is built up into a city (campaign/construction.ts, Mighty
 * Empires p46) only where they still do.
 *
 * Which hexes are a city comes from the rules: touching 'city' and 'capital' tiles. This file only
 * decides what is drawn on them and round them; every hex keeps its owner, pack and settlement.
 */
import { edgeAt, edgeClass, TILES, type TileDef } from './catalog'
import { key, neighbor, parseKey } from './hexgrid'

export interface CityHex {
  id: string
  q: number
  r: number
  /** the tile laid on the map */
  tile: string
  rot: number
  settlement: string
  owner: string | null
}

export interface Scenery {
  q: number
  r: number
  tile: string
  rot: number
}

/** Why a cell next to a city cannot carry its wall, or (`unclosed`, the city's id) that a city has none. */
export interface WallGap {
  hexId: string
  reason: 'water' | 'shore' | 'site' | 'split' | 'enclosed' | 'unclosed'
}

export interface CityLayout {
  /** tile and rotation to draw, by cell key "q,r" (a hex's id), for city hexes, wall cells and docks */
  shown: Map<string, { tile: string; rot: number }>
  gaps: WallGap[]
  /** how many cities there are, and the ids (capital, or first tile) of those whose walls are drawn */
  cities: number
  walled: Set<string>
  /** the city each full hex belongs to, by cell key */
  cityOf: Map<string, string>
  /** the city every drawn cell belongs to (full hexes, and the wall and docks cells of its ring), by cell key */
  cellOf: Map<string, string>
}

const mod6 = (n: number) => ((n % 6) + 6) % 6
const DIRS = [0, 1, 2, 3, 4, 5]

function hash(...n: number[]): number {
  let h = 2166136261
  for (const x of n) {
    h = Math.imul(h ^ (x | 0), 16777619)
    h ^= h >>> 15
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}

const classesOf = (t: TileDef, rot: number) => DIRS.map((d) => edgeClass(edgeAt(t, rot, d)))
const isCoastClass = (c: string) => c === 'S' || c === 'a' || c === 'b'
const isCity = (h: CityHex) => h.settlement === 'city' || h.settlement === 'capital'

/** The streets of `t` (turned by `rot`) where it meets world direction `dir`, walked counter-clockwise. */
function streetsAt(t: TileDef, rot: number, dir: number): string | null {
  return t.streets?.[mod6(dir - rot)] ?? null
}

/** How well two street profiles meet across a shared edge: each walks it the other way. */
function meet(a: string, b: string): number {
  let s = 0
  for (let k = 0; k < a.length; k++) s += a[k] === b[a.length - 1 - k] ? 1 : 0
  return s
}

/**
 * How far (mm) a docks quay may stand above or below the shore of the coast tile it replaces, at any point
 * along a coast edge. Measured: the quays meet their edges at 1.9 mm with the waterline two points nearer the
 * land than Hexton's coast tiles; beaches meet theirs at 1.6-1.7 mm (a step of 1.4 mm at most, at the
 * waterline), cliffs at 2.5-5.2 mm (a sheer face of 3 mm and more along the hex edge). So docks stand where
 * the shore is a beach, never against a cliff.
 */
const SHORE_STEP_MM = 1.5
/** Above this (mm) a point on a docks edge is a warehouse standing at the edge, not the shore. */
const BUILDING_MM = 3.0

/**
 * Rotations at which `t` can stand in for a tile whose edges are `want`: every river, coast and sea edge in
 * the same place, and each coast edge leaving the tile near the height the old one did, or the shoreline
 * would step where the tiles meet.
 */
function fits(t: TileDef, want: string[], base: TileDef, baseRot: number, shoreStep: number): number[] {
  const out: number[] = []
  for (let rot = 0; rot < 6; rot++) {
    if (!DIRS.every((d) => edgeClass(edgeAt(t, rot, d)) === want[d])) continue
    const shore = DIRS.every((d) => {
      if (want[d] !== 'a' && want[d] !== 'b') return true
      const old = base.coastProfile?.[mod6(d - baseRot)]
      const now = t.coastProfile?.[mod6(d - rot)]
      return !!old && !!now && old.every((h, k) => (t.cityPart === 'docks' && now[k] > BUILDING_MM && h <= BUILDING_MM) || Math.abs(h - now[k]) <= shoreStep)
    })
    if (shore) out.push(rot)
  }
  return out
}

const BUILT = Object.values(TILES).filter((t) => t.built)
const WALLS = BUILT.filter((t) => t.wall)
const KEEPS = BUILT.filter((t) => t.settlement.includes('fortress'))
const DISTRICTS = BUILT.filter((t) => (t.settlement.includes('city') || t.cityPart === 'canal') && t.streets)
const DOCKS = BUILT.filter((t) => t.cityPart === 'docks')

/**
 * Lay every city on the map. `scenery` is the board's coast ring (Campaign.sea): land and coast cells that are
 * not campaign hexes but may carry wall or docks. `seed` keeps the choice of variants stable for a campaign.
 */
export function layCities(hexes: CityHex[], seed: number, scenery: Scenery[] = []): CityLayout {
  const byKey = new Map(hexes.map((h) => [key(h.q, h.r), h]))
  const sceneryAt = new Map(scenery.map((s) => [key(s.q, s.r), s]))
  const cellAt = (k: string): { tile: string; rot: number } | undefined => byKey.get(k) ?? sceneryAt.get(k)
  const shown = new Map<string, { tile: string; rot: number }>()
  const gaps: WallGap[] = []
  const walled = new Set<string>()

  // each city: touching city tiles, named by its capital if it has one, else its first tile. Tiles of two
  // realms that touch stand inside one wall (a tile stormed from a city is still inside its walls); the flags
  // and the realm's colour on each tile show who holds what.
  const cities = new Map<string, Set<string>>()
  const origin = new Map<string, CityHex>()
  const fullOf = new Map<string, string>()
  const seen = new Set<string>()
  for (const start of hexes) {
    if (!isCity(start) || seen.has(start.id)) continue
    const group: CityHex[] = []
    const stack = [start]
    seen.add(start.id)
    let root = start
    while (stack.length) {
      const h = stack.pop()!
      group.push(h)
      if (h.settlement === 'capital') root = h
      for (const d of DIRS) {
        const n = neighbor(h, d)
        const nh = byKey.get(key(n.q, n.r))
        if (!nh || seen.has(nh.id) || !isCity(nh)) continue
        seen.add(nh.id)
        stack.push(nh)
      }
    }
    cities.set(root.id, new Set(group.map((h) => key(h.q, h.r))))
    origin.set(root.id, root)
    for (const h of group) fullOf.set(key(h.q, h.r), root.id)
  }
  if (!cities.size) return { shown, gaps, cities: 0, walled, cityOf: fullOf, cellOf: new Map() }

  // each ring cell goes to the city it touches on most edges (a cell between two cities can carry only one
  // city's wall); ties to the city whose id sorts first
  const ringOf = new Map<string, { city: string; contact: number }>()
  for (const [city, full] of cities)
    for (const k of full) {
      const h = parseKey(k)
      for (const d of DIRS) {
        const n = neighbor(h, d)
        const nk = key(n.q, n.r)
        if (fullOf.has(nk) || !cellAt(nk)) continue
        const contact = DIRS.filter((e) => full.has(key(neighbor(n, e).q, neighbor(n, e).r))).length
        const was = ringOf.get(nk)
        if (!was || contact > was.contact || (contact === was.contact && city < was.city)) ringOf.set(nk, { city, contact })
      }
    }

  // the ring: wall on land, a water gate on a river, docks on the coast
  const wallsOf = new Map<string, string[]>()
  const blocked = new Map<string, WallGap[]>()
  const block = (city: string, hexId: string, reason: WallGap['reason']) => {
    if (!blocked.has(city)) blocked.set(city, [])
    blocked.get(city)!.push({ hexId, reason })
  }
  for (const [k, { city }] of ringOf) {
    const n = parseKey(k)
    const cell = cellAt(k)!
    const base = TILES[cell.tile]
    if (!base) continue
    const full = cities.get(city)!
    const want = classesOf(base, cell.rot)
    if (want.some(isCoastClass)) {
      // the shore: docks where a docks tile has this cell's sea, coast and river edges; else the coast stays
      // (open sea, all water, needs nothing: the city simply ends at the water)
      const options = DOCKS.flatMap((t) => fits(t, want, base, cell.rot, SHORE_STEP_MM).map((rot) => ({ tile: t.code, rot })))
      if (options.length) shown.set(k, options[hash(seed, n.q, n.r, 11) % options.length])
      else if (want.some((c) => c !== 'S')) block(city, k, 'shore')
      continue
    }
    const inside = DIRS.map((d) => full.has(key(neighbor(n, d).q, neighbor(n, d).r)))
    const m = inside.filter(Boolean).length
    const starts = DIRS.filter((d) => inside[d] && !inside[mod6(d - 1)])
    if (m > 4) block(city, k, 'enclosed')
    else if (starts.length !== 1) block(city, k, 'split')
    // a village or fortress found beside a city is its outlying countryside and outworks ("a city with outlying
    // villages", Mighty Empires p13 rule 13): the wall stands there, and the hex keeps its flag and its rules
    else if (base.legendary || base.mine) block(city, k, 'site')
    else {
      // a wall whose city side starts where this cell's does, with rivers (if any) where the cell has them
      const options = WALLS.filter((w) => w.wall!.len === m)
        .map((w) => ({ tile: w.code, rot: mod6(starts[0] - w.wall!.start) }))
        .filter((o) => classesOf(TILES[o.tile], o.rot).every((c, d) => c === want[d]))
      if (!options.length) block(city, k, 'water')
      else {
        shown.set(k, options[hash(seed, n.q, n.r, 7) % options.length])
        if (!wallsOf.has(city)) wallsOf.set(city, [])
        wallsOf.get(city)!.push(k)
      }
    }
  }

  // A wall is drawn whole or not at all: each end meets the next piece of the same wall, or the city's docks,
  // or open sea. A shore the docks do not fit (a cliff) would leave open ground between the wall's end and
  // the water, so a city beside one has no wall. A city whose wall cannot close has none.
  const crossings = (k: string) => {
    const s = shown.get(k)!
    const w = TILES[s.tile].wall!
    return [mod6(w.start - 1 + s.rot), mod6(w.start + w.len + s.rot)]
  }
  for (const city of cities.keys()) {
    const list = wallsOf.get(city) ?? []
    const mine = new Set(list)
    const closes =
      !blocked.get(city)?.length &&
      list.every((k) =>
        crossings(k).every((d) => {
          const n = neighbor(parseKey(k), d)
          const nk = key(n.q, n.r)
          if (mine.has(nk)) return crossings(nk).includes(mod6(d + 3))
          const cell = cellAt(nk)
          const nt = cell && TILES[cell.tile]
          if (!nt) return true
          const docked = shown.get(nk)
          return (!!docked && TILES[docked.tile].cityPart === 'docks') || classesOf(nt, cell.rot).every((c) => c === 'S')
        }),
      )
    if (closes) walled.add(city)
    else {
      for (const k of list) shown.delete(k)
      gaps.push(...(blocked.get(city) ?? []), { hexId: city, reason: 'unclosed' })
    }
  }

  // The full hexes: the keep on the capital, districts and canals elsewhere, each with its rivers where the
  // old tile's were and its streets turned to meet the wall's and its neighbours'. The city's first tile
  // first, then outwards.
  for (const [city, full] of cities) {
    const from = origin.get(city)!
    const far = (k: string) => {
      const h = parseKey(k)
      return Math.abs(h.q - from.q) + Math.abs(h.r - from.r) + Math.abs(h.q + h.r - from.q - from.r)
    }
    for (const k of [...full].sort((a, b) => far(a) - far(b) || a.localeCompare(b))) {
      const h = byKey.get(k)!
      const base = TILES[h.tile]
      if (!base || base.legendary || base.mine) continue // a site keeps its own tile whatever stands on it
      const want = classesOf(base, h.rot)
      for (const pool of h.settlement === 'capital' ? [KEEPS, DISTRICTS] : [DISTRICTS]) {
        let best: { tile: string; rot: number } | null = null
        let bestScore = -Infinity
        for (const t of pool)
          for (const rot of fits(t, want, base, h.rot, 0.3)) {
            let score = (hash(seed, h.q, h.r, rot, t.code.charCodeAt(1) * 100 + t.code.charCodeAt(2) * 10 + t.code.charCodeAt(3)) % 1000) / 1000
            for (const d of DIRS) {
              const n = neighbor(h, d)
              const ns = shown.get(key(n.q, n.r))
              if (!ns) continue
              const a = streetsAt(t, rot, d)
              const b = streetsAt(TILES[ns.tile], ns.rot, d + 3)
              if (a && b) score += meet(a, b)
              if (ns.tile === t.code) score -= 8 // no two neighbours the same district
            }
            if (score > bestScore) {
              bestScore = score
              best = { tile: t.code, rot }
            }
          }
        if (best) {
          shown.set(k, best)
          break
        }
      }
    }
  }
  const cellOf = new Map(fullOf)
  for (const [k, { city }] of ringOf) if (shown.has(k)) cellOf.set(k, city)
  return { shown, gaps, cities: cities.size, walled, cityOf: fullOf, cellOf }
}

/**
 * Whether a city could be founded or built up on `hexId` with its walls closed and no other city's walls
 * opened: the hex is taken as a city of `owner` (the capital if `capital`), and the cities are laid again.
 */
export function wallsClose(hexes: CityHex[], scenery: Scenery[], hexId: string, owner: string | null, capital = false): boolean {
  const before = layCities(hexes, 0, scenery)
  const trial = hexes.map((h) => (h.id === hexId ? { ...h, settlement: capital ? 'capital' : 'city', owner } : h))
  const after = layCities(trial, 0, scenery)
  const at = trial.find((h) => h.id === hexId)
  const mine = at && after.cityOf.get(key(at.q, at.r))
  if (!mine || !after.walled.has(mine)) return false
  // a city walled before must be walled still (as itself, or as part of the city it has joined)
  for (const [k, city] of before.cityOf) if (before.walled.has(city) && !after.walled.has(after.cityOf.get(k)!)) return false
  return true
}
