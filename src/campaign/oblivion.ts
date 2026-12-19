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
/** One tile for every scenario of the tree (Damon), and a capital each. */
export function oblivionLand(players: number): number {
  return SCENARIOS.length + players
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
  /** Scenario id to the hex it is fought on. */
  sites: Record<string, string>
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

function opponents(c: Campaign, playerId: string): string[] {
  return c.players.filter((p) => !sameSide(c, p.id, playerId)).map((p) => p.id)
}

/**
 * Tier 1 (p88): each player plays the three prologue scenarios in order against one opponent of the
 * other Agenda; with three players the one alone on their Agenda plays them twice, once against each.
 * "Each player chooses an opponent": here the choice is made by whom they first meet at Doomed Patrol.
 */
function prologueFoes(c: Campaign, playerId: string): string[] {
  const o = c.oblivion!
  const foes = opponents(c, playerId)
  const mine = o.players[playerId]
  // alone on the Agenda: plays every opponent
  if (c.players.filter((p) => sameSide(c, p.id, playerId)).length === 1) return foes
  const chosen = Object.keys(mine.prologue)
  if (chosen.length) return chosen
  // not yet paired: anyone of the other Agenda who is free, or who plays everyone
  return foes.filter((f) => {
    const alone = c.players.filter((p) => sameSide(c, p.id, f)).length === 1
    return alone || Object.keys(o.players[f].prologue).length === 0
  })
}

function prologueDone(c: Campaign, playerId: string): boolean {
  const mine = c.oblivion!.players[playerId]
  const alone = c.players.filter((p) => sameSide(c, p.id, playerId)).length === 1
  const need = alone ? opponents(c, playerId) : Object.keys(mine.prologue)
  return need.length > 0 && need.every((f) => (mine.prologue[f] ?? 0) >= PROLOGUE.length)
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
    if (prologueDone(c, playerId)) return null
    const mine = o.players[playerId]
    const progress = prologueFoes(c, playerId).map((f) => mine.prologue[f] ?? 0)
    id = PROLOGUE[Math.min(...progress, PROLOGUE.length - 1)]
  } else if (o.tier === 5) id = FINALE
  else if (!o.players[playerId].played) id = o.players[playerId].active
  return id ? { scenario: SCENARIO[id], hexId: o.sites[id] } : null
}

/** The scenario whose site this hex is. */
export function siteOf(c: Campaign, hexId: string): Scenario | null {
  const o = c.oblivion
  if (!o) return null
  const id = Object.keys(o.sites).find((s) => o.sites[s] === hexId)
  return id ? SCENARIO[id] : null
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
    if (!prologueFoes(c, a).includes(b) || !prologueFoes(c, b).includes(a)) return null
    const step = o.players[a].prologue[b] ?? 0
    if (step >= PROLOGUE.length || o.sites[PROLOGUE[step]] !== hexId) return null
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

export function startOblivion(agendas: Record<string, Agenda>, sites: Record<string, string>): OblivionState {
  return {
    tier: 1,
    sites,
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

/**
 * Which scenario is fought on which tile. Damon: the map is "a tactical wargame fighting over territory
 * starting on equal footing", so the sites are set out for equal marches:
 *  - the three prologue sites and the finale as near the same march from every capital as the land allows;
 *  - each Guardian scenario and the Corruptor scenario at the same place on the tree (A War for Peace and
 *    Fueling the Fire, and so on) the same march from their own side's capitals, and the same march from
 *    the other side's, who must come to it as Antagonist.
 * `finale` is fixed first by the caller (the Portal tile needs land all round it).
 * Returns the sites and how unequal the best layout found is (0 is perfectly equal).
 */
export function placeSites(
  hexes: Hex[],
  capitals: { hexId: string; agenda: Agenda }[],
  finaleHexId: string,
  seed: number,
): { sites: Record<string, string>; cost: number } {
  const rand = mulberry32((seed ^ 0x0b11f10) >>> 0)
  const dist = new Map(capitals.map((c) => [c.hexId, marchDistances(hexes, c.hexId)]))
  const mean = (hexId: string, agenda: Agenda) => {
    const from = capitals.filter((c) => c.agenda === agenda)
    return from.reduce((sum, c) => sum + (dist.get(c.hexId)!.get(hexId) ?? 99), 0) / from.length
  }
  const spread = (hexId: string) => {
    const d = capitals.map((c) => dist.get(c.hexId)!.get(hexId) ?? 99)
    return Math.max(...d) - Math.min(...d)
  }
  const taken = new Set([...capitals.map((c) => c.hexId), finaleHexId])
  const free = hexes.filter((h) => !taken.has(h.id)).map((h) => h.id)
  const ids = SCENARIOS.filter((s) => s.id !== FINALE).map((s) => s.id)
  const coastal = new Set(hexes.filter((h) => h.pack === 'coastal').map((h) => h.id))
  const cost = (at: Record<string, string>) => {
    let total = 0
    for (const p of PROLOGUE) total += spread(at[p]) * 2
    for (const [g, k] of MIRRORS)
      total += Math.abs(mean(at[g], 'guardian') - mean(at[k], 'corruptor')) + Math.abs(mean(at[g], 'corruptor') - mean(at[k], 'guardian'))
    // Burial at Sea is a raid on a fishing village (p102): on the coast where that costs no fairness
    if (!coastal.has(at['burial-at-sea'])) total += 0.25
    return total
  }
  let best: Record<string, string> | null = null
  let bestCost = Infinity
  for (let start = 0; start < 4; start++) {
    const order = free.map((id) => ({ id, k: rand() })).sort((a, b) => a.k - b.k).map((x) => x.id)
    // every free tile has a slot; the first fifteen slots are the scenarios
    const slots = [...order]
    const at = () => Object.fromEntries(ids.map((id, i) => [id, slots[i]]))
    let now = cost(at())
    for (let step = 0; step < 1200 && now > 0; step++) {
      const i = Math.floor(rand() * ids.length)
      const j = Math.floor(rand() * slots.length)
      if (i === j) continue
      ;[slots[i], slots[j]] = [slots[j], slots[i]]
      const next = cost(at())
      if (next <= now) now = next
      else [slots[i], slots[j]] = [slots[j], slots[i]]
    }
    if (now < bestCost) {
      bestCost = now
      best = at()
    }
    if (bestCost === 0) break
  }
  return { sites: { ...best!, [FINALE]: finaleHexId }, cost: bestCost + spread(finaleHexId) * 2 }
}
