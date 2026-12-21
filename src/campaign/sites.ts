/**
 * Sites (island-chain maps, docs/rules/ISLAND-CHAIN-MAPS.md section 9): settlements and workings that come
 * with something already built in, worth sailing to and fighting over (Damon, 2026-12-20: "we need
 * settlements that have things like a colossus foundry built into them already that make them worth
 * traveling to and fighting over").
 *
 * CLAUDE'S CHOICES, made at Damon's direction (2026-12-20: "seed the list with what exists", "what the
 * thing does", "figure out a balanced amount for a campaign", "it's map information. it's just known").
 * Each kind does what its source rule says, in the app's own units (crowns are the war chest, WC; an army
 * grows in REINFORCE_STEP steps). Damon may strike or change any of them.
 *
 * Sites are known from the start: they are on the map, named and marked, for every player.
 */
import { MAX_POINTS } from './constants'
import { edgeAt, edgeClass, TILES } from '../world/catalog'
import { distance, type Axial } from '../world/hexgrid'

import type { Campaign, Hex, Player } from './types'

export type SiteKind = 'colossusFoundry' | 'ironMine' | 'goldMine'

export interface SiteDef {
  name: string
  /** What holding it does, in plain words (the hex panel and hover plate show this). */
  effect: string
  /** The rule it comes from. */
  source: string
  /**
   * Mighty Empires WD Mines rule 1: "Mines are only found in mountainous regions": a highland tile, or a
   * Hexton hills tile (ME p4: the highland pack is "hills and mountains"; the app lays Hexton's Hills
   * category as lowland, ADAPTATIONS.md).
   */
  highlandOnly: boolean
  /** Crowns (WC) to the holder at the Winter. */
  winterCrowns: number
  /** Army points to the holder's army at the Winter. */
  winterPoints: number
  /** A settlement already standing there when the map is laid. */
  settlement: Hex['settlement'] | null
}

export const SITES: Record<SiteKind, SiteDef> = {
  colossusFoundry: {
    name: 'Colossus Foundry',
    // Damon, 2026-12-20: "Colossus foundries enable the most powerful units in Warmachine, there can't be like 7
    // of them in a 4 player game". On an island-chain map, colossals and gargantuans are fielded only by a
    // realm that holds a foundry when the battle is called (BattleOrders shows who may).
    effect: 'A city with a colossus foundry. Only a realm that holds a Colossus Foundry may field colossals and gargantuans.',
    source: 'Damon, 2026-12-20 (foundries enable colossals); Warmachine MK4 encounter levels (Recon and Skirmish allow none)',
    highlandOnly: false,
    winterCrowns: 0,
    winterPoints: 0,
    settlement: 'city',
  },
  ironMine: {
    name: 'Iron Mine',
    effect: 'Held at the Winter: 2 crowns.',
    source: 'Mighty Empires, White Dwarf: Mines Chart 2-4, "a rich vein of base metals such as iron ... two gold crowns revenue each year"',
    highlandOnly: true,
    winterCrowns: 2,
    winterPoints: 0,
    settlement: null,
  },
  goldMine: {
    name: 'Gold Mine',
    effect: 'Held at the Winter: 3 crowns.',
    source: 'Mighty Empires, White Dwarf: Mines Chart 5, "precious metals ... a revenue of three gold crowns each year"',
    highlandOnly: true,
    winterCrowns: 3,
    winterPoints: 0,
    settlement: null,
  },
}

/**
 * How many Colossus Foundries a map has (Claude's, at Damon's direction: not "like 7 of them in a 4 player
 * game"): one for every four players, at least one. 2-7 players: 1; 8-11: 2; 20: 5. Scarce enough that a
 * realm with one has something the others must take from it.
 */
export function foundriesFor(players: number): number {
  return Math.max(1, Math.floor(players / 4))
}

/** The Hexton hills tiles (AH01-06): plain land on every edge, lowland pack, mountainous for a mine. */
const HILLS = Object.values(TILES).filter((t) => t.built && t.category === 'Hills' && t.edges.every((e) => edgeClass(e) === 'L'))

/**
 * Where the sites go, and how many (Claude's, from the data):
 * - One a player in all: `foundriesFor(players)` foundries, the rest mines, iron and gold in turn. A mine pays
 *   2-3 crowns a year against 4 a round from a capital alone: worth a voyage without deciding the war.
 * - On neutral islands, one an island, so taking one means putting to sea.
 * - Each where its two nearest capitals are as nearly the same distance away as possible: no site is a
 *   player's by right of being next door. The foundries take the fairest spots first.
 * - A mine stands on mountainous ground (WD Mines rule 1). Where the chosen hex is not, it is laid as a Hexton
 *   hills tile: only a hex with plain land on every edge (no river, coast or sea leaving it), so the hills
 *   join their neighbours as the old tile did. This changes `hexes` in place.
 * Returns hex id to kind.
 */
export function placeSites(hexes: Hex[], capitals: Axial[], count: number): Map<string, SiteKind> {
  const out = new Map<string, SiteKind>()
  if (!capitals.length || count < 1) return out
  const fairness = (h: Hex) => {
    const d = capitals.map((c) => distance(c, h)).sort((a, b) => a - b)
    return d.length > 1 ? d[1] - d[0] : 0
  }
  const pool = hexes.filter((h) => h.island?.neutral && !h.capitalSite && !TILE_TAKEN(h))
  const usedIslands = new Set<number>()
  const plainEdged = (h: Hex) => !h.special && [0, 1, 2, 3, 4, 5].every((d) => edgeClass(edgeAt(TILES[h.tile], h.rot, d)) === 'L')
  const deal: SiteKind[] = []
  const foundries = Math.min(count, foundriesFor(count))
  for (let i = 0; i < count; i++) deal.push(i < foundries ? 'colossusFoundry' : (i - foundries) % 2 === 0 ? 'ironMine' : 'goldMine')
  for (const kind of deal) {
    const mine = SITES[kind].highlandOnly
    const fits = (h: Hex) => !usedIslands.has(h.island!.index) && (!mine || mountainous(h) || (HILLS.length > 0 && plainEdged(h)))
    // fairest first; for a mine, ground that is already mountainous before ground that has to be laid as hills
    const at = pool
      .filter(fits)
      .sort((a, b) => fairness(a) - fairness(b) || (mine ? Number(mountainous(b)) - Number(mountainous(a)) : 0) || a.id.localeCompare(b.id))[0]
    if (!at) break
    if (mine && !mountainous(at)) {
      const hills = HILLS[(Math.abs(at.q * 7 + at.r * 13) >>> 0) % HILLS.length]
      at.tile = hills.code
      at.showTile = hills.code
      at.showRot = at.rot
      at.pack = hills.pack as Hex['pack']
      at.special = hills.special
    }
    out.set(at.id, kind)
    usedIslands.add(at.island!.index)
  }
  return out
}

/** On an island-chain map: whether this realm may field colossals and gargantuans (it holds a foundry). */
export function mayFieldColossals(c: Campaign, playerId: string): boolean {
  return c.hexes.some((h) => h.site === 'colossusFoundry' && h.owner === playerId && !h.razed)
}

/** Highland, or a Hexton hills tile (see SiteDef.highlandOnly). */
export function mountainous(h: Hex): boolean {
  return h.pack === 'highland' || TILES[h.tile]?.category === 'Hills'
}

/** A legendary site already stands there (map.ts placeLegendaries). */
function TILE_TAKEN(h: Hex): boolean {
  return h.tile.startsWith('AL')
}

export function builtSiteOf(hex: Hex): SiteDef | null {
  return hex.site ? SITES[hex.site] : null
}

/** The Winter: every site a player holds pays out (advanceWinter). Returns a line for the log, or null. */
export function paySites(c: Campaign, p: Player): string | null {
  const held = c.hexes.filter((h) => h.owner === p.id && h.site && !h.razed)
  if (!held.length) return null
  const crowns = held.reduce((n, h) => n + SITES[h.site!].winterCrowns, 0)
  const points = held.reduce((n, h) => n + SITES[h.site!].winterPoints, 0)
  p.warChest += crowns
  const army = c.armies.find((a) => a.playerId === p.id)
  const gained = army ? Math.min(points, MAX_POINTS - army.points) : 0
  if (army) army.points += gained
  const parts = [crowns ? `+${crowns} WC (now ${p.warChest})` : '', gained ? `army +${gained} pts (now ${army!.points})` : ''].filter(Boolean)
  if (!parts.length) return null
  return `${p.name} holds ${held.map((h) => SITES[h.site!].name).join(', ')} through the winter: ${parts.join(', ')}.`
}
