// The Oblivion campaign on the map, for 2 to 4 players (Damon, 2026-12-19: "2-4 player is explicitly
// hardcore focused on making oblivion campaigns as good as possible").
//
// From the book (docs/rules/oblivion-campaign.md): Agendas and their split (p87-88), the tiers and the
// scenario tree (p88, p91), Protagonist and Antagonist (p88), each scenario's army size and Antagonist
// Bonus (p94-111), the finale and who wins (p89, p110-111).
// From Damon: one tile for every scenario of the tree; the tree sets each player's objective and the
// armies march to it across the map, and may be met on the way; Mighty Empires' revenue, events and
// seasons run alongside, and the scenarios set the army sizes as printed.
// Everything else here is marked where it stands: see "Oblivion on the map" in docs/rules/ADAPTATIONS.md.
import type { Campaign, Hex } from './types'
import { mulberry32 } from './rng'
import { key, neighbors } from '../world/hexgrid'

export type Agenda = 'guardian' | 'corruptor'

export const AGENDAS: Record<Agenda, { label: string; plural: string }> = {
  guardian: { label: 'Guardian', plural: 'Guardians' },
  corruptor: { label: 'Corruptor', plural: 'Corruptors' },
}

export interface Scenario {
  id: string
  name: string
  page: string
  tier: 1 | 2 | 3 | 4 | 5
  /** The Protagonist's Agenda; null where there is no Protagonist (tier 1 and the finale). */
  agenda: Agenda | null
  /** Army Construction, as printed. */
  points: number
  army?: string
  /** Antagonist Bonus [n]: Omen draws for winning as the Antagonist. */
  bonus: number
  /** Where the Protagonist goes next after a Victory and after a Defeat. */
  victory?: string
  defeat?: string
}

const PROLOGUE_12 =
  'No warcaster, warlock or infernal master; only small- and medium-based warrior units and solos. A Theme Force gains no Requisition points.'

export const SCENARIOS: Scenario[] = [
  { id: 'doomed-patrol', name: 'Doomed Patrol', page: 'p94', tier: 1, agenda: null, points: 20, army: PROLOGUE_12, bonus: 0 },
  { id: 'rising-tensions', name: 'Rising Tensions', page: 'p95', tier: 1, agenda: null, points: 25, army: PROLOGUE_12, bonus: 0 },
  {
    id: 'border-war', name: 'Border War', page: 'p96', tier: 1, agenda: null, points: 35, bonus: 0,
    army: 'No warcaster, warlock or infernal master; only warrior units, solos, and small- and medium-based warjacks, warbeasts and horrors.',
  },
  { id: 'war-for-peace', name: 'A War for Peace', page: 'p97', tier: 2, agenda: 'guardian', points: 35, bonus: 1, victory: 'seeds-of-hope', defeat: 'sanguine-trail' },
  { id: 'fueling-the-fire', name: 'Fueling the Fire', page: 'p98', tier: 2, agenda: 'corruptor', points: 35, bonus: 1, victory: 'reckless-assault', defeat: 'burial-at-sea' },
  { id: 'seeds-of-hope', name: 'Seeds of Hope', page: 'p99', tier: 3, agenda: 'guardian', points: 50, bonus: 2, victory: 'toward-the-light', defeat: 'left-behind' },
  { id: 'sanguine-trail', name: 'The Sanguine Trail', page: 'p100', tier: 3, agenda: 'guardian', points: 50, bonus: 1, victory: 'left-behind', defeat: 'dark-days' },
  { id: 'reckless-assault', name: 'Reckless Assault', page: 'p101', tier: 3, agenda: 'corruptor', points: 50, bonus: 2, victory: 'end-is-nigh', defeat: 'clouded-visions' },
  { id: 'burial-at-sea', name: 'Burial at Sea', page: 'p102', tier: 3, agenda: 'corruptor', points: 50, bonus: 1, victory: 'clouded-visions', defeat: 'last-ride' },
  { id: 'toward-the-light', name: 'Toward the Light', page: 'p104', tier: 4, agenda: 'guardian', points: 75, bonus: 2 },
  { id: 'left-behind', name: 'Left Behind', page: 'p105', tier: 4, agenda: 'guardian', points: 75, bonus: 1 },
  {
    id: 'dark-days', name: 'Dark Days', page: 'p106', tier: 4, agenda: 'guardian', points: 75, bonus: 1,
    army: "The Antagonist's army must include at least one solo with a standard PC.",
  },
  { id: 'end-is-nigh', name: 'The End is Nigh', page: 'p107', tier: 4, agenda: 'corruptor', points: 75, bonus: 2 },
  { id: 'clouded-visions', name: 'Clouded Visions', page: 'p108', tier: 4, agenda: 'corruptor', points: 75, bonus: 1 },
  { id: 'last-ride', name: 'The Last Ride', page: 'p109', tier: 4, agenda: 'corruptor', points: 75, bonus: 1 },
  {
    id: 'gateway', name: 'Gateway to Oblivion', page: 'pp110-111', tier: 5, agenda: null, points: 100, bonus: 0,
    army: 'Each Agenda fields one 100-point army with two warcasters, warlocks or infernal masters; players who share an Agenda split it between them as they wish.',
  },
]

export const SCENARIO: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]))
const PROLOGUE = ['doomed-patrol', 'rising-tensions', 'border-war']
const FINALE = 'gateway'
/** The Guardian scenario and the Corruptor scenario that stand at the same place on the tree. */
const MIRRORS: [string, string][] = [
  ['war-for-peace', 'fueling-the-fire'],
  ['seeds-of-hope', 'reckless-assault'],
  ['sanguine-trail', 'burial-at-sea'],
  ['toward-the-light', 'end-is-nigh'],
  ['left-behind', 'clouded-visions'],
  ['dark-days', 'last-ride'],
]

/** Oblivion is written for 2 to 4 players (p87). */
export const OBLIVION_MAX_PLAYERS = 4
/** Pairs of prologue opponents, and so neutral zones: one with two players, two with three or four. */
export function zoneCount(players: number): number {
  return players === 2 ? 1 : 2
}
/**
 * The land of an Oblivion map (Damon): a capital each, a tile for every scenario of tiers 2 to 5, and a
 * neutral zone of the three prologue tiles between each pair of prologue opponents.
 */
export function oblivionLand(players: number): number {
  return players + (SCENARIOS.length - PROLOGUE.length) + PROLOGUE.length * zoneCount(players)
}

/** A neutral zone: the two players who open the campaign across it, and its tiles in the order they are fought. */
export interface Zone {
  players: [string, string]
  hexes: string[]
}

export interface OblivionPlayer {
  agenda: Agenda
  /** Tier 1: prologue scenarios played against each opponent (player id to 0-3). */
  prologue: Record<string, number>
  /** Tiers 2-4: this tier's Active Scenario. */
  active: string | null
  /** Tiers 2-4: the Active Scenario has been played this tier. */
  played: boolean
  /** The last game as Protagonist, for The Journey in the finale (p110). */
  journey?: { scenario: string; won: boolean }
  /** Omen draws earned as Antagonist and not yet spent (p90). The cards themselves are not in the app. */
  omenDraws: number
}

export interface OblivionState {
  tier: 1 | 2 | 3 | 4 | 5
  /** Scenario id to the hex it is fought on, for tiers 2 to 5. */
  sites: Record<string, string>
  /** Tier 1: the neutral zones, each with its own Doomed Patrol, Rising Tensions and Border War tile. */
  zones: Zone[]
  players: Record<string, OblivionPlayer>
  winner?: Agenda
}

/** A battle that is one of the tree's scenarios. */
export interface Mission {
  scenario: string
  /** Unset in tier 1 and the finale, which have no Protagonist. */
  protagonistId?: string
  antagonistId?: string
}

/** p87-88: 2 players one of each; 3 players at least one of each; 4 players two of each. */
export function agendaSplitError(agendas: Agenda[]): string | null {
  const g = agendas.filter((a) => a === 'guardian').length
  const c = agendas.length - g
  if (agendas.length === 4 && (g !== 2 || c !== 2)) return 'With four players, two must be Guardians and two Corruptors (Oblivion p88).'
  if (g === 0 || c === 0) return 'At least one player must take each Agenda (Oblivion p88).'
  return null
}

/** The split the setup screen starts from: Guardians and Corruptors turn about. */
export function defaultAgenda(index: number): Agenda {
  return index % 2 === 0 ? 'guardian' : 'corruptor'
}

export function agendaOf(c: Campaign, playerId: string): Agenda | null {
  return c.oblivion?.players[playerId]?.agenda ?? null
}

/** p88: "Two players with the same Agenda can never face each other; they are on the same team." */
export function sameSide(c: Campaign, a: string, b: string): boolean {
  const o = c.oblivion
  return !!o && o.players[a]?.agenda === o.players[b]?.agenda
}

/**
 * Tier 1 (p88): each player plays the three prologue scenarios in order against one opponent of the
 * other Agenda; with three players the one alone on their Agenda plays them twice, once against each.
 * "Each player chooses an opponent": here the opponent is the player across the neutral zone.
 */
function zonesOf(c: Campaign, playerId: string): Zone[] {
  return c.oblivion!.zones.filter((z) => z.players.includes(playerId))
}

function zoneStep(c: Campaign, z: Zone): number {
  return c.oblivion!.players[z.players[0]].prologue[z.players[1]] ?? 0
}

function prologueDone(c: Campaign, playerId: string): boolean {
  return zonesOf(c, playerId).every((z) => zoneStep(c, z) >= PROLOGUE.length)
}

/** Has this player played what this tier asks of them? */
export function tierDone(c: Campaign, playerId: string): boolean {
  const o = c.oblivion
  if (!o) return true
  if (o.tier === 1) return prologueDone(c, playerId)
  if (o.tier === 5) return !!o.winner
  return o.players[playerId].played
}

/** The scenario this player must play next, and the hex it is fought on. Null when they have played this tier's. */
export function objectiveOf(c: Campaign, playerId: string): { scenario: Scenario; hexId: string } | null {
  const o = c.oblivion
  if (!o || o.winner) return null
  let id: string | null = null
  if (o.tier === 1) {
    // the zone furthest behind first
    const open = zonesOf(c, playerId)
      .filter((z) => zoneStep(c, z) < PROLOGUE.length)
      .sort((x, y) => zoneStep(c, x) - zoneStep(c, y))[0]
    if (!open) return null
    const step = zoneStep(c, open)
    return { scenario: SCENARIO[PROLOGUE[step]], hexId: open.hexes[step] }
  } else if (o.tier === 5) id = FINALE
  else if (!o.players[playerId].played) id = o.players[playerId].active
  return id ? { scenario: SCENARIO[id], hexId: o.sites[id] } : null
}

/** The scenario whose site this hex is. */
export function siteOf(c: Campaign, hexId: string): Scenario | null {
  const o = c.oblivion
  if (!o) return null
  const id = Object.keys(o.sites).find((s) => o.sites[s] === hexId)
  if (id) return SCENARIO[id]
  for (const z of o.zones) if (z.hexes.includes(hexId)) return SCENARIO[PROLOGUE[z.hexes.indexOf(hexId)]]
  return null
}

/** Every scenario tile on the map. */
export function allSites(c: Campaign): { scenario: Scenario; hexId: string }[] {
  const o = c.oblivion
  if (!o) return []
  return [
    ...o.zones.flatMap((z) => z.hexes.map((hexId, i) => ({ scenario: SCENARIO[PROLOGUE[i]], hexId }))),
    ...Object.entries(o.sites).map(([id, hexId]) => ({ scenario: SCENARIO[id], hexId })),
  ]
}

/**
 * Is a battle between these two on this hex one of the tree's scenarios? It is when the hex is the site
 * of a scenario one of them still has to play and the other is of the other Agenda. Any other battle is
 * a meeting on the way and is fought as an ordinary Mighty Empires battle.
 */
export function missionAt(c: Campaign, hexId: string, a: string, b: string): Mission | null {
  const o = c.oblivion
  if (!o || o.winner || sameSide(c, a, b)) return null
  if (o.tier === 1) {
    const zone = o.zones.find((z) => z.players.includes(a) && z.players.includes(b))
    if (!zone) return null
    const step = zoneStep(c, zone)
    if (step >= PROLOGUE.length || zone.hexes[step] !== hexId) return null
    return { scenario: PROLOGUE[step] }
  }
  if (o.tier === 5) return o.sites[FINALE] === hexId ? { scenario: FINALE } : null
  for (const [p, foe] of [[a, b], [b, a]]) {
    const mine = o.players[p]
    if (!mine.played && mine.active && o.sites[mine.active] === hexId) return { scenario: mine.active, protagonistId: p, antagonistId: foe }
  }
  return null
}

/**
 * Record a scenario's result and move the tree on. Returns what happened, in plain sentences for the log.
 * `sides` are the two players whose armies met; in the finale every player of the winner's Agenda wins.
 */
export function recordMission(c: Campaign, mission: Mission, winnerId: string, sides: [string, string]): string[] {
  const o = c.oblivion!
  const s = SCENARIO[mission.scenario]
  const name = (id: string) => c.players.find((p) => p.id === id)!.name
  const out: string[] = []
  if (o.tier === 1) {
    const [a, b] = sides
    o.players[a].prologue[b] = (o.players[a].prologue[b] ?? 0) + 1
    o.players[b].prologue[a] = (o.players[b].prologue[a] ?? 0) + 1
    out.push(`${s.name} (${s.page}) is played: ${name(winnerId)} wins it.`)
  } else if (o.tier === 5) {
    o.winner = o.players[winnerId].agenda
    out.push(`${s.name} (${s.page}) is played. The ${AGENDAS[o.winner].plural} win the campaign.`)
    return out
  } else {
    const p = o.players[mission.protagonistId!]
    const won = winnerId === mission.protagonistId
    p.played = true
    p.journey = { scenario: s.id, won }
    out.push(`${name(mission.protagonistId!)} ${won ? 'wins' : 'loses'} ${s.name} (${s.page}) as Protagonist.`)
    if (!won && s.bonus) {
      o.players[mission.antagonistId!].omenDraws += s.bonus
      out.push(`${name(mission.antagonistId!)} wins as Antagonist: Antagonist Bonus [${s.bonus}], ${s.bonus === 1 ? 'one Omen draw' : `${s.bonus} Omen draws`} (p90).`)
    }
  }
  if (c.players.every((p) => tierDone(c, p.id))) out.push(...nextTier(c))
  return out
}

/** p88: when every player has played this tier, all move on to the next together. */
function nextTier(c: Campaign): string[] {
  const o = c.oblivion!
  const out: string[] = []
  o.tier = (o.tier + 1) as OblivionState['tier']
  for (const p of c.players) {
    const mine = o.players[p.id]
    if (o.tier === 2) mine.active = mine.agenda === 'guardian' ? 'war-for-peace' : 'fueling-the-fire'
    else if (o.tier === 5) mine.active = null
    else {
      const last = SCENARIO[mine.active!]
      mine.active = (mine.journey?.won ? last.victory : last.defeat) ?? null
    }
    mine.played = false
    if (mine.active) out.push(`${p.name} (${AGENDAS[mine.agenda].label}): ${SCENARIO[mine.active].name}, ${SCENARIO[mine.active].page}.`)
  }
  if (o.tier === 5) out.unshift(`Tier 5, the finale: ${SCENARIO[FINALE].name} (${SCENARIO[FINALE].page}). Every player fights in it.`)
  else out.unshift(`Tier ${o.tier} opens.`)
  return out
}

export function startOblivion(agendas: Record<string, Agenda>, sites: Record<string, string>, zones: Zone[]): OblivionState {
  return {
    tier: 1,
    sites,
    zones,
    players: Object.fromEntries(
      Object.entries(agendas).map(([id, agenda]) => [id, { agenda, prologue: {}, active: null, played: false, omenDraws: 0 }]),
    ),
  }
}

/** Marching distance over land from one hex to every other. */
export function marchDistances(hexes: Hex[], fromId: string): Map<string, number> {
  const byId = new Map(hexes.map((h) => [h.id, h]))
  const dist = new Map<string, number>([[fromId, 0]])
  const queue = [fromId]
  while (queue.length) {
    const id = queue.shift()!
    const h = byId.get(id)!
    for (const n of neighbors(h)) {
      const k = key(n.q, n.r)
      if (byId.has(k) && !dist.has(k)) {
        dist.set(k, dist.get(id)! + 1)
        queue.push(k)
      }
    }
  }
  return dist
}

/** How an Oblivion campaign is set out on a laid map. Players are numbered as on the setup screen. */
export interface OblivionLayout {
  /** Each player's capital. */
  capitals: string[]
  /** Scenario id to hex, tiers 2 to 5. */
  sites: Record<string, string>
  zones: { players: [number, number]; hexes: string[] }[]
  /** Hex id to the player who holds it at the start. */
  territory: Record<string, number>
  /** Where each army starts: on its own land beside the Doomed Patrol tile. */
  armies: string[]
  /** How unequal the layout is (0 is perfectly equal marches for both sides). */
  cost: number
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]))
}

/** The ways of pairing prologue opponents (p88): one opponent each, or every opponent for a player alone on their Agenda. */
function pairings(agendas: Agenda[]): [number, number][][] {
  const g = agendas.map((a, i) => (a === 'guardian' ? i : -1)).filter((i) => i >= 0)
  const k = agendas.map((a, i) => (a === 'corruptor' ? i : -1)).filter((i) => i >= 0)
  if (g.length === 1) return [k.map((c) => [g[0], c] as [number, number])]
  if (k.length === 1) return [g.map((x) => [x, k[0]] as [number, number])]
  return [
    [[g[0], k[0]], [g[1], k[1]]],
    [[g[0], k[1]], [g[1], k[0]]],
  ]
}

/**
 * Set an Oblivion campaign out on a laid map (Damon, 2026-12-19: like the opening of a Planetside 2
 * continent, "all factions have territory leading up to neutral territory that separates them", so the
 * first battles can be fought on turn 1 and territory is pushed back and forth from there).
 *  - Each side holds the tiles of its own scenarios: the six Guardian scenarios are Guardian land, the six
 *    Corruptor scenarios Corruptor land, shared out between the players of a side, round their capitals.
 *  - Between each pair of prologue opponents lies a neutral zone: their Doomed Patrol, Rising Tensions
 *    and Border War tiles, as near the same march from both capitals as the land allows.
 *  - The Portal is neutral, as near the same march from every capital as the land allows.
 * Within a side's land the scenarios are placed for equal footing: each Guardian scenario and the
 * Corruptor scenario at the same place on the tree the same march from their own capitals and from the
 * other side's. Null when the land cannot be set out this way.
 */
export function layOutOblivion(hexes: Hex[], capitalSites: string[], portalOk: Set<string>, agendas: Agenda[], seed: number): OblivionLayout | null {
  const n = agendas.length
  if (capitalSites.length < n) return null
  const rand = mulberry32((seed ^ 0x0b11f10) >>> 0)
  const byId = new Map(hexes.map((h) => [h.id, h]))
  const beside = (a: string, b: string) => neighbors(byId.get(a)!).some((x) => key(x.q, x.r) === b)
  const from = new Map(capitalSites.map((id) => [id, marchDistances(hexes, id)]))
  if ([...from.values()].some((m) => m.size < hexes.length)) return null // land in pieces
  const free = hexes.filter((h) => !capitalSites.slice(0, n).includes(h.id)).map((h) => h.id)
  const sideSize = (a: Agenda) => agendas.filter((x) => x === a).length
  // on the coast: a hex at the rim of the board, with the shore beside it (the board itself is inland)
  const cellsAt = new Set(hexes.map((h) => `${h.q},${h.r}`))
  const around = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]
  const coastal = new Set(hexes.filter((h) => around.some(([dq, dr]) => !cellsAt.has(`${h.q + dq},${h.r + dr}`))).map((h) => h.id))
  let best: OblivionLayout | null = null

  for (const capitals of permutations(capitalSites.slice(0, n))) {
    const d = (p: number, h: string) => from.get(capitals[p])!.get(h)!
    for (const pairs of pairings(agendas)) {
      // one slot for every free tile: land of a player, a tile of a zone, or the Portal
      type Slot = { land: number } | { zone: number } | { portal: true }
      const slots: Slot[] = []
      agendas.forEach((a, p) => {
        for (let i = 0; i < 6 / sideSize(a); i++) slots.push({ land: p })
      })
      pairs.forEach((_, z) => {
        for (let i = 0; i < PROLOGUE.length; i++) slots.push({ zone: z })
      })
      slots.push({ portal: true })
      if (slots.length !== free.length) return null
      const fit = (h: string, s: Slot): number => {
        if ('land' in s) return d(s.land, h)
        if ('zone' in s) {
          const [a, b] = pairs[s.zone]
          return Math.abs(d(a, h) - d(b, h)) * 3 + (d(a, h) + d(b, h)) * 0.5
        }
        const all = agendas.map((_, p) => d(p, h))
        return (portalOk.has(h) ? 0 : 1000) + (Math.max(...all) - Math.min(...all)) * 3 + all.reduce((x, y) => x + y, 0) / n * 0.5
      }
      let at: string[] | null = null
      let atCost = Infinity
      for (let start = 0; start < 3; start++) {
        const order = free.map((id) => ({ id, k: rand() })).sort((x, y) => x.k - y.k).map((x) => x.id)
        for (let improved = true; improved; ) {
          improved = false
          for (let i = 0; i < order.length; i++)
            for (let j = i + 1; j < order.length; j++) {
              const now = fit(order[i], slots[i]) + fit(order[j], slots[j])
              const swapped = fit(order[j], slots[i]) + fit(order[i], slots[j])
              if (swapped < now - 1e-9) {
                ;[order[i], order[j]] = [order[j], order[i]]
                improved = true
              }
            }
        }
        const total = order.reduce((sum, h, i) => sum + fit(h, slots[i]), 0)
        if (total < atCost) {
          atCost = total
          at = order
        }
      }
      if (!at || atCost >= 1000) continue
      const land: string[][] = agendas.map(() => [])
      const zoneTiles: string[][] = pairs.map(() => [])
      let portal = ''
      at.forEach((h, i) => {
        const s = slots[i]
        if ('land' in s) land[s.land].push(h)
        else if ('zone' in s) zoneTiles[s.zone].push(h)
        else portal = h
      })
      // each realm in one piece with its capital
      const whole = land.every((tiles, p) => {
        const mine = hexes.filter((h) => h.id === capitals[p] || tiles.includes(h.id))
        return marchDistances(mine, capitals[p]).size === mine.length
      })
      if (!whole) continue
      // Doomed Patrol on a zone tile that touches both realms, so both armies can reach it on turn 1
      const realm = (p: number) => [capitals[p], ...land[p]]
      const zones: OblivionLayout['zones'] = []
      const armies: string[] = agendas.map(() => '')
      let ok = true
      pairs.forEach(([a, b], z) => {
        const first = zoneTiles[z].find((t) => realm(a).some((h) => beside(h, t)) && realm(b).some((h) => beside(h, t)))
        if (!first) {
          ok = false
          return
        }
        const rest = zoneTiles[z].filter((t) => t !== first).sort((x, y) => Number(beside(y, first)) - Number(beside(x, first)))
        zones.push({ players: [a, b], hexes: [first, ...rest] })
        for (const p of [a, b]) if (!armies[p]) armies[p] = [...land[p], capitals[p]].find((h) => beside(h, first))!
      })
      if (!ok) continue
      // the scenarios within each side's land, for equal marches
      const sideLand = (a: Agenda) => agendas.flatMap((x, p) => (x === a ? land[p] : []))
      const mean = (h: string, a: Agenda) => {
        const ps = agendas.map((x, p) => (x === a ? p : -1)).filter((p) => p >= 0)
        return ps.reduce((sum, p) => sum + d(p, h), 0) / ps.length
      }
      const gs = sideLand('guardian')
      const ks = sideLand('corruptor')
      const unequal = () => {
        let total = 0
        MIRRORS.forEach((_, i) => {
          total += Math.abs(mean(gs[i], 'guardian') - mean(ks[i], 'corruptor')) + Math.abs(mean(gs[i], 'corruptor') - mean(ks[i], 'guardian'))
        })
        // Burial at Sea is a raid on a fishing village (p102): on the coast where that costs no fairness
        if (!coastal.has(ks[2])) total += 0.25
        return total
      }
      let now = unequal()
      for (let step = 0; step < 600 && now > 0; step++) {
        const side = rand() < 0.5 ? gs : ks
        const i = Math.floor(rand() * 6)
        const j = Math.floor(rand() * 6)
        if (i === j) continue
        ;[side[i], side[j]] = [side[j], side[i]]
        const next = unequal()
        if (next <= now) now = next
        else [side[i], side[j]] = [side[j], side[i]]
      }
      const everyone = agendas.map((_, p) => d(p, portal))
      const cost =
        now +
        (Math.max(...everyone) - Math.min(...everyone)) * 2 +
        zones.reduce((sum, z) => sum + z.hexes.reduce((s2, h) => s2 + Math.abs(d(z.players[0], h) - d(z.players[1], h)), 0), 0)
      if (best && cost >= best.cost) continue
      const sites: Record<string, string> = { [FINALE]: portal }
      MIRRORS.forEach(([g, k], i) => {
        sites[g] = gs[i]
        sites[k] = ks[i]
      })
      const territory: Record<string, number> = {}
      land.forEach((tiles, p) => tiles.forEach((h) => (territory[h] = p)))
      best = { capitals, sites, zones, territory, armies, cost }
    }
  }
  return best
}
