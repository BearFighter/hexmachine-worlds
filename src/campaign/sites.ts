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
import { TILES } from '../world/catalog'
import { distance, type Axial } from '../world/hexgrid'

/** One reinforcement step (engine.ts REINFORCE_STEP; not imported, as engine.ts imports this file). */
const REINFORCE_STEP = 5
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
    // Built like the WD Siege Train ("too large to build in the field and must be made in advance"; built in a
    // city or fortress), paid out like the WD Meteoric Iron mine (a held working that equips the army once a
    // year): the holder's army gains one reinforcement step at each Winter, free.
    effect: `A city with a colossus foundry. Held at the Winter: the holder's army gains ${REINFORCE_STEP} points, free.`,
    source: 'Mighty Empires, White Dwarf: The Siege Train (built in a city) and Mines, Meteoric Iron (equips the army each year)',
    highlandOnly: false,
    winterCrowns: 0,
    winterPoints: REINFORCE_STEP,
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

/** The order kinds are dealt in: a foundry first (Damon's), then the mines in turn. */
const DEAL: SiteKind[] = ['colossusFoundry', 'ironMine', 'goldMine']

/**
 * Where the sites go, and how many (Claude's, from the data):
 * - One a player. A site is worth 2-3 crowns or 5 army points a year; a capital alone pays 4 crowns a round,
 *   so a site is worth fighting for without deciding the campaign, and one a player keeps the total in step
 *   with the size of the war.
 * - On neutral islands, one an island, so taking one means putting to sea.
 * - Each where its two nearest capitals are as nearly the same distance away as possible: no site is a
 *   player's by right of being next door. Capitals are spread evenly (islandgen.ts), so this shares them out.
 * - A mine needs mountainous ground (WD Mines rule 1: highland or hills); where none is left, the site is a
 *   foundry instead.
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
  for (let i = 0; i < count; i++) {
    const want = DEAL[i % DEAL.length]
    const fits = (h: Hex, kind: SiteKind) => !usedIslands.has(h.island!.index) && (!SITES[kind].highlandOnly || mountainous(h))
    const best = (kind: SiteKind) => pool.filter((h) => fits(h, kind)).sort((a, b) => fairness(a) - fairness(b) || a.id.localeCompare(b.id))[0]
    let kind = want
    let at = best(kind)
    if (!at) {
      kind = 'colossusFoundry'
      at = best(kind)
    }
    if (!at) break
    out.set(at.id, kind)
    usedIslands.add(at.island!.index)
  }
  return out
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
