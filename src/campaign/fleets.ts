/**
 * Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md; Damon asked for it to be built, 2026-12-20).
 *
 * One economy for Warmachine MK4 battlegroups and Dystopian Wars battlefleets, on an island-chain map:
 *  F1 one coin, the gold crown: 4 Warmachine points or 80 Dystopian Wars points a crown;
 *  F2 a fleet is a battlegroup (30-100 points) and a battlefleet (600-2000 points);
 *  F3 one fleet per city held, up to four; each past the first costs 1 crown a round;
 *  F4 what a fleet can buy depends on where it stands (the muster table);
 *  F5 Colossal Foundries, Naval Yards, Skyports and mines are built;
 *  F6 the sea binds the empire: an enemy fleet in a channel cuts the link, and blockades a harbour beside it;
 *  F7 Dystopian Wars at sea, Warmachine ashore, the water first in an attack from the sea;
 *  F8 every battle pays both sides 2 crowns;
 *  F9 a much weaker defender chooses: stand, flee, or slip away at sea;
 *  F10 mercenaries are hired in harbours until the Winter;
 *  F12 each faction's default navy.
 *
 * Every number here is from the approved document. Where the document leaves a detail open, the reading
 * taken is marked "Claude's reading" and listed in FLEETS-AND-FOUNDRIES.md, "As built".
 */
import type { Army, Campaign, Hex, Player, SeaHex, Works } from './types'
import { hexDistance, isMineSite, landNeighbors } from './map'
import { TILES } from '../world/catalog'
import { SETTLEMENTS } from './data'
import { neighbors, key } from '../world/hexgrid'

// ---- F1-F3, F5, F8: the numbers of the approved document

export const WM_PER_CROWN = 4
export const DW_PER_CROWN = 80
/** The two games' size ladders line up at 1 to 20 (30/600, 75/1500, 100/2000). */
export const DW_PER_WM = 20
export const START_WM = 30
export const START_DW = 600
export const MAX_WM = 100
/** Dystopian Wars' Standard Engagement on a 4'x4' table tops out at 2000 points. */
export const MAX_DW = 2000
export const MAX_FLEETS = 4
export const COMMISSION_COST = 15
export const UPKEEP_PER_EXTRA_FLEET = 1
export const BATTLE_PAY = 2
/** F9: "half as much again" (Warhammer Fantasy's Ambush ratio). */
export const UNDERDOG_RATIO = 1.5
/** The app's battle result, +5/-10 Warmachine points, kept at 1 to 20 for the battlefleet. */
export const WIN_WM = 5
export const LOSS_WM = 10
export const WIN_DW = 100
export const LOSS_DW = 200

export type Work = keyof Works
export const WORKS: Record<Work, { label: string; cost: number; text: string }> = {
  foundry: { label: 'Colossal Foundry', cost: 15, text: 'Colossals, gargantuans and battle engines, while a mine is held.' },
  yard: { label: 'Naval Yard', cost: 10, text: 'Units with the Flagship trait.' },
  skyport: { label: 'Skyport', cost: 10, text: 'Airborne units.' },
  mine: { label: 'Mine', cost: 5, text: '1 crown a round from the round after it is built, and feeds a Colossal Foundry.' },
}

// ---- F4: the muster table

export type Muster =
  | 'units'
  | 'attachments'
  | 'warjacks'
  | 'colossals'
  | 'escorts'
  | 'surface'
  | 'airborne'
  | 'flagships'
  | 'mercenaries'

export const MUSTER: Record<Muster, { label: string; game: 'wm' | 'dw'; where: string }> = {
  units: { label: 'Warrior units and solos', game: 'wm', where: 'a village, fortress or city' },
  attachments: { label: 'Command and weapon attachments', game: 'wm', where: 'a fortress or city' },
  warjacks: { label: 'Light and heavy warjacks and warbeasts', game: 'wm', where: 'a city' },
  colossals: { label: 'Colossals, gargantuans and battle engines', game: 'wm', where: 'a Colossal Foundry, while a mine is held' },
  escorts: { label: 'Escort tokens and upgrades', game: 'dw', where: 'a village, fortress or city' },
  surface: { label: 'Surface and Underwater units (not Flagships)', game: 'dw', where: 'a harbour city' },
  airborne: { label: 'Airborne units', game: 'dw', where: 'an inland capital or a Skyport' },
  flagships: { label: 'Units with the Flagship trait', game: 'dw', where: 'a Naval Yard' },
  mercenaries: { label: 'Mercenaries, until the Winter', game: 'wm', where: 'a harbour city' },
}

// ---- F12: default navies

export const NAVIES = ['Alliance', 'Commonwealth', 'Crown', 'Empire', 'Enlightened', 'Imperium', 'Sultanate', 'Union'] as const

/** F12: each Iron Kingdoms faction's default Dystopian Wars navy; any player may swap it (ruling 1). */
export const DEFAULT_NAVY: Partial<Record<string, (typeof NAVIES)[number]>> = {
  'Protectorate of Menoth': 'Imperium',
  'Orgoth Sea Raiders': 'Imperium',
  Cygnar: 'Crown',
  Trollbloods: 'Crown',
  Khador: 'Commonwealth',
  'Convergence of Cyriss': 'Enlightened',
  Cryx: 'Enlightened',
  Grymkin: 'Enlightened',
  Skorne: 'Sultanate',
  Khymaera: 'Sultanate',
  'Legion of Everblight': 'Empire',
  Infernals: 'Empire',
  'Crucible Guard': 'Alliance',
  'Retribution of Scyrah': 'Alliance',
  Mercenaries: 'Union',
  'Circle Orboros': 'Union',
  // F12 gives Dusk House Kallyss and Minions no default: their players choose a navy at setup
}

// ---- the map: land, sea and harbours

const seaOf = (c: Campaign) => new Map((c.waters ?? []).map((w) => [w.id, w]))
const landOf = (c: Campaign) => new Map(c.hexes.map((h) => [h.id, h]))

export function fleetsOf(c: Campaign, playerId: string): Army[] {
  return c.armies.filter((a) => a.playerId === playerId)
}

export function findFleet(c: Campaign, id: string): Army | undefined {
  return c.armies.find((a) => a.id === id)
}

/** F1: a fleet's value, in Warmachine points (its battlefleet counted at 20 to 1), from 60 to 200. */
export function fleetValue(f: Army): number {
  return f.points + (f.dw ?? 0) / DW_PER_WM
}

/** A land or sea hex of the campaign, by id. */
export function cellAt(c: Campaign, id: string): Hex | SeaHex | undefined {
  return landOf(c).get(id) ?? seaOf(c).get(id)
}

export function isSea(c: Campaign, id: string): boolean {
  return seaOf(c).has(id)
}

/** The campaign sea hexes beside a hex. */
export function seaNeighbours(c: Campaign, h: { q: number; r: number }): SeaHex[] {
  const sea = seaOf(c)
  return neighbors(h)
    .map((n) => sea.get(key(n.q, n.r)))
    .filter((n): n is SeaHex => !!n)
}

/** Land and sea hexes a fleet can step to from here. */
export function stepsFrom(c: Campaign, id: string): string[] {
  const here = cellAt(c, id)
  if (!here) return []
  const land = landOf(c)
  const sea = seaOf(c)
  return neighbors(here)
    .map((n) => key(n.q, n.r))
    .filter((k) => land.has(k) || sea.has(k))
}

const isTown = (h: Hex) => h.settlement === 'city' || h.settlement === 'capital'

/** Mighty Empires p34: a city on the coast has a harbour. Here: a city or capital beside a campaign sea hex. */
export function isHarbour(c: Campaign, h: Hex): boolean {
  return isTown(h) && !h.razed && seaNeighbours(c, h).length > 0
}

/** Ruling 8: a capital with no sea beside it is inland, and builds Airborne units as a Skyport does. */
export function isInlandCapital(c: Campaign, h: Hex): boolean {
  return h.settlement === 'capital' && seaNeighbours(c, h).length === 0
}

/** F6: an enemy fleet in a sea hex beside this harbour closes it. */
export function blockadedBy(c: Campaign, h: Hex): Army | undefined {
  if (!isHarbour(c, h) || !h.owner) return undefined
  const around = new Set(seaNeighbours(c, h).map((s) => s.id))
  return c.armies.find((a) => around.has(a.hexId) && a.playerId !== h.owner)
}

/** Ruling 12: a Colossal Foundry works only while its player holds a built mine linked to it. */
export function foundryWorks(c: Campaign, h: Hex): boolean {
  if (!h.works?.foundry || !h.owner) return false
  const player = c.players.find((p) => p.id === h.owner)
  if (!player) return false
  const linked = linkedTo(c, player)
  return linked.has(h.id) && c.hexes.some((m) => m.owner === player.id && m.works?.mine && linked.has(m.id) && !m.razed)
}

/**
 * F6 and Mighty Empires p42: the hexes linked to a player's capital through their own land, and through any
 * sea hex no enemy fleet stands in (sea hexes are never held, ruling 5). Empty when the capital is lost.
 */
export function linkedTo(c: Campaign, player: Player): Set<string> {
  const capital = landOf(c).get(player.capitalHexId)
  const linked = new Set<string>()
  if (!capital || capital.owner !== player.id || capital.razed) return linked
  const land = landOf(c)
  const sea = seaOf(c)
  const enemyAt = new Set(c.armies.filter((a) => a.playerId !== player.id).map((a) => a.hexId))
  linked.add(capital.id)
  const queue: { q: number; r: number; id: string }[] = [capital]
  while (queue.length) {
    const h = queue.pop()!
    for (const n of neighbors(h)) {
      const k = key(n.q, n.r)
      if (linked.has(k)) continue
      const l = land.get(k)
      if (l) {
        if (l.owner !== player.id || l.razed) continue
        linked.add(k)
        queue.push(l)
        continue
      }
      const s = sea.get(k)
      if (s && !enemyAt.has(k)) {
        linked.add(k)
        queue.push(s)
      }
    }
  }
  return linked
}

/**
 * Mighty Empires p42 revenue, with F6 (links by sea, blockades) and F5 (mines). A mine pays 1 crown a round
 * from the first round after the Winter it was built in (ruling 14).
 */
export function fleetRevenue(c: Campaign, player: Player): number {
  const linked = linkedTo(c, player)
  if (!linked.size) return 0
  let sum = 0
  for (const h of c.hexes) {
    if (h.owner !== player.id || !linked.has(h.id) || h.razed || h.noRevenue) continue
    if (blockadedBy(c, h)) continue
    sum += SETTLEMENTS[h.settlement].revenue
    if (h.works?.mine && h.works.mine.paysFrom <= c.round) sum += 1
  }
  const mods = (player.revenueMods ?? []).reduce((s, m) => s + m.perRound, 0)
  return Math.max(0, sum + mods)
}

/** F3: one fleet for each city held, the capital included, up to four. */
export function fleetLimit(c: Campaign, playerId: string): number {
  return Math.min(MAX_FLEETS, c.hexes.filter((h) => h.owner === playerId && isTown(h) && !h.razed).length)
}

/**
 * F4: what a fleet standing on this hex may buy. A settlement offers its own row and every row above it; a
 * blockaded harbour offers nothing (F6). Claude's reading: "every row above it" is read down the settlement
 * rows (village, fortress, city, harbour city); a Skyport, a Colossal Foundry and a Naval Yard add their own
 * row, and a Skyport also its printed "as a city". Mercenaries are hired in a harbour city (F10).
 */
export function musterAt(c: Campaign, h: Hex, playerId: string): Muster[] {
  if (h.owner !== playerId || h.razed) return []
  if (blockadedBy(c, h)) return []
  const out: Muster[] = []
  const s = h.settlement
  const settled = s === 'village' || s === 'fortress' || s === 'city' || s === 'capital'
  if (settled) out.push('units', 'escorts')
  if (s === 'fortress' || isTown(h)) out.push('attachments')
  if (isTown(h)) out.push('warjacks')
  if (isHarbour(c, h)) out.push('surface', 'mercenaries')
  // the Inland capital / Skyport row: "as a city" for Warmachine, and Airborne units
  if (isInlandCapital(c, h) || h.works?.skyport) {
    for (const m of ['units', 'attachments', 'warjacks'] as const) if (!out.includes(m)) out.push(m)
    out.push('airborne')
  }
  if (foundryWorks(c, h)) out.push('colossals')
  if (h.works?.yard) out.push('flagships')
  return out
}

/** Crowns for so many points of one game (F1), rounded up to whole crowns. */
export function priceOf(game: 'wm' | 'dw', points: number): number {
  return Math.ceil(points / (game === 'wm' ? WM_PER_CROWN : DW_PER_CROWN))
}

/** Mighty Empires p46: the forest tiles of an empire cap its building. A tile with a forest edge, or a woodland tile. */
export function isForest(h: Hex): boolean {
  const t = TILES[h.tile]
  return !!t && (t.category === 'Woodlands' || t.edges.includes('Forest'))
}

export function buildLimit(c: Campaign, playerId: string): number {
  return c.hexes.filter((h) => h.owner === playerId && isForest(h) && !h.razed).length
}

/** F5: where a work may be built by this player, or why not. */
export function canBuild(c: Campaign, playerId: string, h: Hex, work: Work): string | null {
  const player = c.players.find((p) => p.id === playerId)!
  if ((player.buildsThisYear ?? 0) >= buildLimit(c, playerId))
    return `The empire's forests allow ${buildLimit(c, playerId)} build${buildLimit(c, playerId) === 1 ? '' : 's'} a year (p46), and they are used.`
  if (player.warChest < WORKS[work].cost) return `${WORKS[work].label} costs ${WORKS[work].cost} gc.`
  if (h.razed) return 'Nothing is built on razed ground.'
  if (work === 'skyport') {
    if (h.works?.skyport) return 'A Skyport already stands here.'
    if (h.owner === playerId) return seaNeighbours(c, h).length ? 'A Skyport is built inland: this tile is on the sea.' : null
    // ruling 10: or on an empty land tile touching land the player holds, which it claims
    if (h.owner) return 'Another realm holds this tile.'
    return landNeighbors(landOf(c), h).some((n) => n.owner === playerId) ? null : 'An empty tile must touch land you hold.'
  }
  if (h.owner !== playerId) return 'You must hold the tile.'
  if (work === 'mine') return !isMineSite(h) ? 'A mine is built on a mine site.' : h.works?.mine ? 'The mine is built.' : null
  // a capital counts as a city, as F3 counts it ("one fleet for each city ..., the capital included")
  if (!isTown(h)) return 'Built in a city.'
  if (work === 'foundry') return h.works?.foundry ? 'A Colossal Foundry already stands here.' : null
  if (work === 'yard') return !isHarbour(c, h) ? 'A Naval Yard needs a harbour.' : h.works?.yard ? 'A Naval Yard already stands here.' : null
  return null
}

/** F9: the weaker side, when one fleet is half as strong again as the other or more. */
export function underdogOf(a: Army, d: Army): string | null {
  const va = fleetValue(a)
  const vd = fleetValue(d)
  if (va >= vd * UNDERDOG_RATIO) return d.playerId
  if (vd >= va * UNDERDOG_RATIO) return a.playerId
  return null
}

/** F9 (land): where a fleeing defender can go: an adjacent tile of its own with no fleet on it (p27). */
export function fleeHex(c: Campaign, f: Army): string | null {
  const here = landOf(c).get(f.hexId)
  if (!here) return null
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const own = landNeighbors(landOf(c), here).filter((h) => h.owner === f.playerId && !occupied.has(h.id) && !h.razed)
  return own[0]?.id ?? null
}

/** A beaten fleet's way out: at sea, a free sea hex beside it; on land, a free tile of its own (p27). */
export function retreatFrom(c: Campaign, f: Army, fromId: string): string | null {
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const here = cellAt(c, fromId)
  if (!here) return null
  if (isSea(c, fromId)) return seaNeighbours(c, here).find((s) => !occupied.has(s.id))?.id ?? null
  const own = landNeighbors(landOf(c), here).filter((h) => h.owner === f.playerId && !occupied.has(h.id) && !h.razed)
  return own[0]?.id ?? null
}

/** Is this step a landing from the sea onto a coastal tile? (F7) */
export function isLanding(c: Campaign, fromId: string, toId: string): boolean {
  return isSea(c, fromId) && !isSea(c, toId)
}

export function distanceOk(c: Campaign, fromId: string, toId: string): boolean {
  const a = cellAt(c, fromId)
  const b = cellAt(c, toId)
  return !!a && !!b && hexDistance(a, b) === 1
}
