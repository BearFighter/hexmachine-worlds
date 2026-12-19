// The Oblivion campaign on the map, for two players. Damon, 2026-12-19: "cancel support for oblivion
// campaigns above 2 players then, it doesn't work the way we're building it"; the book has three and four
// players as teams (p87-88), and what is here for them (pairs, a second centre tile) is not reached.
// (Earlier the same day: "2-4 player is explicitly
// hardcore focused on making oblivion campaigns as good as possible").
//
// From the book (docs/rules/oblivion-campaign.md): Agendas and their split (p87-88), the tiers and the
// scenario tree (p88, p91), Protagonist and Antagonist (p88), each scenario's army size and Antagonist
// Bonus (p94-111), the finale and who wins (p89, p110-111).
// From Damon: realms of four tiles spread out from a neutral centre tile and do not touch; every other
// tile is neutral, a place for a narrative match. Nobody marches: on your turn you declare a claim on a
// tile beside your land, and a player of the other Agenda who also touches it may try to stop you. The
// first battle is over the centre tile. Mighty Empires' revenue, events and seasons run alongside, and
// the scenarios set the army sizes as printed.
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

/** Oblivion is written for 2 to 4 players (p87); on this table it is played by two (Damon, 2026-12-19). */
export const OBLIVION_MAX_PLAYERS = 2
/** Pairs of prologue opponents, and so neutral zones: one with two players, two with three or four. */
export function zoneCount(players: number): number {
  return players === 2 ? 1 : 2
}
/** A realm at the start (Damon, 2026-12-19): four tiles, a fifth only where it is needed to reach a centre tile. */
export const REALM_TILES = 4
/**
 * Tiles held by nobody at the start, the centre tiles and the Portal among them. Ten is what the
 * two-player map Damon approved leaves (18 tiles, less two realms of four); he asked for "at least 8
 * tiles that aren't inside the players home territory". A setting, not a rule from a book.
 */
export const NEUTRAL_TILES = 10
/**
 * Can a capital be claimed? NOT RULED BY DAMON. Off, because the tree waits for every player (p88) and a
 * player with no land can neither claim nor be claimed against: in 150 simulated three-player campaigns
 * with capitals open, 5 could not be finished. A setting, so his ruling is one word to change.
 */
export const CAPITALS_FALL = false
/** The land of an Oblivion map: a realm each and the neutral ground. */
export function oblivionLand(players: number): number {
  return REALM_TILES * players + NEUTRAL_TILES
}

/** A pair of prologue opponents and the neutral centre tile between their realms (hexes[0]), where Doomed Patrol is fought. */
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
  /** Scenario id to the hex it is fought on: only the finale has a tile of its own, the Portal. */
  sites: Record<string, string>
  /** Tier 1: each pair of prologue opponents and their centre tile. */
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
 * "Each player chooses an opponent": here the opponent is the player across the centre tile.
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

/**
 * The scenario this player must play next, and the hex it must be fought on: the centre tile for Doomed
 * Patrol, the Portal for the finale, and null for the rest, which are fought on whatever tile is claimed
 * and contested. Null when they have played this tier's.
 */
export function objectiveOf(c: Campaign, playerId: string): { scenario: Scenario; hexId: string | null } | null {
  const o = c.oblivion
  if (!o || o.winner) return null
  if (o.tier === 1) {
    // the pair furthest behind first
    const open = zonesOf(c, playerId)
      .filter((z) => zoneStep(c, z) < PROLOGUE.length)
      .sort((x, y) => zoneStep(c, x) - zoneStep(c, y))[0]
    if (!open) return null
    const step = zoneStep(c, open)
    return { scenario: SCENARIO[PROLOGUE[step]], hexId: step === 0 ? open.hexes[0] : null }
  }
  if (o.tier === 5) return { scenario: SCENARIO[FINALE], hexId: o.sites[FINALE] }
  const mine = o.players[playerId]
  return !mine.played && mine.active ? { scenario: SCENARIO[mine.active], hexId: null } : null
}

/** The scenario that must be fought on this hex: Doomed Patrol on a centre tile until it is played, the finale on the Portal. */
export function siteOf(c: Campaign, hexId: string): Scenario | null {
  const o = c.oblivion
  if (!o) return null
  if (o.sites[FINALE] === hexId) return SCENARIO[FINALE]
  if (o.zones.some((z) => z.hexes[0] === hexId && zoneStep(c, z) === 0)) return SCENARIO[PROLOGUE[0]]
  return null
}

/** Every tile on the map that a scenario is tied to. */
export function allSites(c: Campaign): { scenario: Scenario; hexId: string }[] {
  const o = c.oblivion
  if (!o) return []
  return [
    ...o.zones.filter((z) => zoneStep(c, z) === 0).map((z) => ({ scenario: SCENARIO[PROLOGUE[0]], hexId: z.hexes[0] })),
    { scenario: SCENARIO[FINALE], hexId: o.sites[FINALE] },
  ]
}

/**
 * Is a battle between these two on this hex one of the tree's scenarios? In tier 1 it is the next
 * prologue scenario of the pair (Doomed Patrol only on their centre tile); in tiers 2 to 4 the Active
 * Scenario of whichever of them has still to play theirs, the claimant's first; in tier 5 the finale, on
 * the Portal. Any other battle is an ordinary Mighty Empires battle.
 */
export function missionAt(c: Campaign, hexId: string, a: string, b: string): Mission | null {
  const o = c.oblivion
  if (!o || o.winner || sameSide(c, a, b)) return null
  if (o.tier === 1) {
    const zone = o.zones.find((z) => z.players.includes(a) && z.players.includes(b))
    if (!zone) return null
    const step = zoneStep(c, zone)
    if (step >= PROLOGUE.length || (step === 0 && zone.hexes[0] !== hexId)) return null
    return { scenario: PROLOGUE[step] }
  }
  if (o.tier === 5) return o.sites[FINALE] === hexId ? { scenario: FINALE } : null
  for (const [p, foe] of [[a, b], [b, a]]) {
    const mine = o.players[p]
    if (!mine.played && mine.active) return { scenario: mine.active, protagonistId: p, antagonistId: foe }
  }
  return null
}

function touching(c: Campaign, hexId: string, playerId: string): boolean {
  const hex = c.hexes.find((h) => h.id === hexId)
  if (!hex) return false
  const beside = new Set(neighbors(hex).map((n) => key(n.q, n.r)))
  return c.hexes.some((h) => h.owner === playerId && beside.has(h.id))
}

/**
 * The tiles this player may declare a claim on (Damon, 2026-12-19: "you just declare you're going to try
 * and claim an empty tile, and someone who is also touching it can try to stop you"; nobody marches).
 *  - Until their Doomed Patrol is played, only the centre tile: "the first battle is fought over the
 *    central neutral tile".
 *  - After that, any tile beside their land that is not theirs or an ally's. A tile another realm holds
 *    can be claimed too, as land is taken in Mighty Empires; its holder defends it.
 *  - Not a capital (see CAPITALS_FALL).
 *  - The Portal only in tier 5, by anyone: every player fights in the finale (p110).
 * A centre tile whose Doomed Patrol is still to be played is left to its pair.
 */
export function claimTargets(c: Campaign, playerId: string): string[] {
  const o = c.oblivion
  if (!o || o.winner) return []
  const portal = o.sites[FINALE]
  const unopened = o.zones.filter((z) => zoneStep(c, z) === 0)
  const mine = unopened.filter((z) => z.players.includes(playerId))
  if (o.tier === 1 && mine.length) return mine.map((z) => z.hexes[0])
  const kept = new Set([portal, ...unopened.map((z) => z.hexes[0]), ...(CAPITALS_FALL ? [] : c.players.map((p) => p.capitalHexId))])
  const open = c.hexes
    .filter((h) => !kept.has(h.id) && h.owner !== playerId && !(h.owner && sameSide(c, h.owner, playerId)) && touching(c, h.id, playerId))
    .map((h) => h.id)
  return o.tier === 5 ? [portal, ...open] : open
}

/**
 * Who may stop a claim on this tile: players of the other Agenda. `forced` when the battle is not theirs
 * to decline: the tile is their own land, or it is the centre tile or the Portal, where the scenario is
 * fought. Otherwise each of them whose land touches the tile may contest it or let it go.
 */
export function challengers(c: Campaign, hexId: string, claimantId: string): { forced: boolean; players: string[] } {
  const o = c.oblivion
  if (!o) return { forced: false, players: [] }
  const foes = c.players.map((p) => p.id).filter((id) => id !== claimantId && !sameSide(c, id, claimantId))
  if (o.sites[FINALE] === hexId) return { forced: true, players: foes }
  const zone = o.zones.find((z) => z.hexes[0] === hexId && zoneStep(c, z) === 0 && z.players.includes(claimantId))
  if (zone) return { forced: true, players: zone.players.filter((id) => id !== claimantId) }
  const owner = c.hexes.find((h) => h.id === hexId)?.owner
  if (owner && foes.includes(owner)) return { forced: true, players: [owner] }
  return { forced: false, players: foes.filter((id) => touching(c, hexId, id)) }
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
  /** The Portal, where the finale is fought. */
  sites: Record<string, string>
  /** Each pair of prologue opponents and the centre tile between them. */
  zones: { players: [number, number]; hexes: string[] }[]
  /** Hex id to the player who holds it at the start, capitals aside. */
  territory: Record<string, number>
  /** How unequal the layout is (0 is the same footing for everyone). */
  cost: number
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
 * Set an Oblivion campaign out on a laid map (Damon, 2026-12-19).
 *  - Between each pair of prologue opponents lies a neutral centre tile. "The first battle is fought over
 *    the central neutral tile"; with three or four players there are two pairs and so two centre tiles.
 *  - Each realm is four tiles in one piece, spreading out from its centre tile. A fifth tile is added only
 *    where a realm needs it to reach a centre tile ("in case you need an extra tile to stretch to a neutral
 *    central tile while safely placing all players in range of others").
 *  - No realm touches another at the start ("the players territories shouldn't be touching at the start").
 *  - Every other tile is neutral, the Portal among them.
 *  - The realms lie on opposite sides of the island: one tile of each reaches in to its centre tile, and
 *    the rest of the middle is neutral ground between them.
 * The capital is the realm's tile furthest back from the centre. Of the layouts tried, the most equal is
 * kept: the same open ground beside each realm, the same hold on the centre tile, the capitals as far
 * back, the Portal as far from each side, and every pair of enemies with neutral ground they both touch.
 * Null when the land cannot be set out this way.
 */
export function layOutOblivion(hexes: Hex[], portalOk: Set<string>, agendas: Agenda[], seed: number): OblivionLayout | null {
  const n = agendas.length
  const rand = mulberry32((seed ^ 0x0b11f10) >>> 0)
  const byId = new Map(hexes.map((h) => [h.id, h]))
  const beside = new Map(hexes.map((h) => [h.id, neighbors(h).map((x) => key(x.q, x.r)).filter((k) => byId.has(k))]))
  const gap = (a: string, b: string) => {
    const x = byId.get(a)!
    const y = byId.get(b)!
    return (Math.abs(x.q - y.q) + Math.abs(x.r - y.r) + Math.abs(x.q + x.r - y.q - y.r)) / 2
  }
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  let best: OblivionLayout | null = null

  for (const pairs of pairings(agendas)) {
    for (let trial = 0; trial < 400; trial++) {
      // the centre tiles: inland enough to have a realm on either side
      const centres: string[] = []
      for (let z = 0; z < pairs.length; z++) {
        const open = hexes.filter((h) => !centres.includes(h.id) && beside.get(h.id)!.length >= 4 && centres.every((c) => gap(c, h.id) >= 2)).map((h) => h.id)
        if (open.length) centres.push(pick(open))
      }
      if (centres.length < pairs.length) continue
      const taken = new Set(centres)
      const realms: string[][] = agendas.map(() => [])
      const clear = (h: string, p: number) =>
        !taken.has(h) && beside.get(h)!.every((x) => realms.every((r, q) => q === p || !r.includes(x)))
      let ok = true
      for (const p of agendas.map((_, i) => ({ i, k: rand() })).sort((x, y) => x.k - y.k).map((x) => x.i)) {
        const mine = pairs.map((pr, z) => (pr.includes(p) ? centres[z] : '')).filter(Boolean)
        const realm = realms[p]
        const reaches = (c: string) => realm.some((h) => beside.get(h)!.includes(c))
        while (realm.length < REALM_TILES || (realm.length < REALM_TILES + 1 && !mine.every(reaches))) {
          const from = realm.length ? [...new Set(realm.flatMap((h) => beside.get(h)!))] : beside.get(mine[0])!
          const open = from.filter((h) => !realm.includes(h) && clear(h, p))
          if (!open.length) break
          // toward a centre tile it has still to reach; after that away from the middle, so that only one
          // arm of the realm reaches in and the rest of it lies on its own side of the island
          const want = mine.find((c) => !reaches(c))
          const away = (h: string) => Math.min(...centres.map((c) => gap(c, h))) + rand() * 0.9
          const next = !realm.length ? pick(open) : want ? open.reduce((x, y) => (gap(y, want) < gap(x, want) ? y : x)) : open.reduce((x, y) => (away(y) > away(x) ? y : x))
          realm.push(next)
          taken.add(next)
        }
        if (realm.length < REALM_TILES || !mine.every(reaches)) {
          ok = false
          break
        }
      }
      if (!ok) continue
      const near = (p: number, h: string) => Math.min(...realms[p].map((x) => gap(x, h)))
      const side = (a: Agenda) => agendas.map((x, p) => (x === a ? p : -1)).filter((p) => p >= 0)
      // the Portal: neutral, where its tile fits, as far from one side as from the other
      const portals = hexes.filter((h) => portalOk.has(h.id) && !taken.has(h.id)).map((h) => h.id)
      if (!portals.length) continue
      const lean = (h: string) => {
        const g = Math.min(...side('guardian').map((p) => near(p, h)))
        const k = Math.min(...side('corruptor').map((p) => near(p, h)))
        const all = agendas.map((_, p) => near(p, h))
        return Math.abs(g - k) * 2 + (Math.max(...all) - Math.min(...all)) * 0.5
      }
      const portal = portals.reduce((x, y) => (lean(y) < lean(x) ? y : x))
      // the capital: furthest back from the realm's own centre tile
      const capitals = realms.map((realm, p) => {
        const c = centres[pairs.findIndex((pr) => pr.includes(p))]
        return realm.reduce((x, y) => (gap(y, c) > gap(x, c) ? y : x))
      })
      const openBeside = (p: number) => new Set(realms[p].flatMap((h) => beside.get(h)!).filter((h) => !taken.has(h) && h !== portal)).size
      const hold = (p: number, c: string) => realms[p].filter((h) => beside.get(h)!.includes(c)).length
      let cost = lean(portal)
      pairs.forEach(([a, b], z) => {
        cost += Math.abs(openBeside(a) - openBeside(b))
        cost += Math.abs(hold(a, centres[z]) - hold(b, centres[z])) * 0.5
        cost += Math.abs(gap(capitals[a], centres[z]) - gap(capitals[b], centres[z]))
      })
      cost += realms.reduce((sum, r) => sum + (r.length - REALM_TILES) * 0.5, 0)
      // Damon, 2026-12-19: "effectively opposite sides of the island, with a single zone reaching out
      // towards the middle neutral hex, and the remaining central tiles should separate the two kingdoms".
      // One tile of a realm on its centre tile, no more; and the realms as far from each other as the
      // board allows.
      pairs.forEach(([a, b], z) => {
        cost += (hold(a, centres[z]) - 1 + hold(b, centres[z]) - 1) * 3
        // opposite sides: the two realms balance across their centre tile
        const mean = (p: number, f: (h: Hex) => number) => realms[p].reduce((x, h) => x + f(byId.get(h)!), 0) / realms[p].length
        const c = byId.get(centres[z])!
        const dq = mean(a, (h) => h.q) + mean(b, (h) => h.q) - 2 * c.q
        const dr = mean(a, (h) => h.r) + mean(b, (h) => h.r) - 2 * c.r
        cost += (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) * 1.5
      })
      let apart = 0
      let count = 0
      realms.forEach((realm, p) =>
        realms.forEach((_, q) => {
          if (p === q) return
          for (const h of realm) {
            apart += near(q, h)
            count++
          }
        }),
      )
      cost += 30 - (apart / count) * 5
      // the centre tiles in the middle of the board, so there is neutral ground on every side to push into
      const mid = { q: hexes.reduce((x, h) => x + h.q, 0) / hexes.length, r: hexes.reduce((x, h) => x + h.r, 0) / hexes.length }
      const cq = centres.reduce((x, c) => x + byId.get(c)!.q, 0) / centres.length - mid.q
      const cr = centres.reduce((x, c) => x + byId.get(c)!.r, 0) / centres.length - mid.r
      cost += Math.abs(cq) + Math.abs(cr) + Math.abs(cq + cr)
      // "in range of others": every pair of enemies has neutral ground they both touch
      for (const g of side('guardian'))
        for (const k of side('corruptor')) cost += Math.max(0, Math.min(...realms[g].map((h) => near(k, h))) - 2) * 2
      if (best && cost >= best.cost) continue
      const territory: Record<string, number> = {}
      realms.forEach((realm, p) => realm.forEach((h) => h !== capitals[p] && (territory[h] = p)))
      best = { capitals, sites: { [FINALE]: portal }, zones: pairs.map((players, z) => ({ players, hexes: [centres[z]] })), territory, cost }
    }
  }
  return best
}
