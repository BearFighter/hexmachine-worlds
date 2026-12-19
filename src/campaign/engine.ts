import type { Army, BattleRecord, Campaign, Heraldry, Hex, LogEntry, LogKind, Player, SetupConfig } from './types'
import { generateMap, hexDistance, landNeighbors, legendaryOf, pickSettlementTile, setsForPlayers } from './map'
import { encounterForPoints, OBLIVION_SCENARIOS, PACKS, SETTLEMENTS, TILE_TYPE_CHART } from './data'
import {
  autumnStory,
  battleCalledStory,
  battleName,
  battleWonStory,
  campaignOverStory,
  conquestStory,
  foundingStory,
  monthStory,
  placeName,
  springStory,
  winterStory,
} from './gazette'
import { calendarOf, MONTHS_PER_SEASON, weatherOnHex } from './weather'
import { endYear, recover, rollEvents } from './events'

export type Action =
  | { type: 'START'; config: SetupConfig }
  | { type: 'RESET' }
  | { type: 'MOVE'; hexId: string }
  | { type: 'RESOLVE_BATTLE'; winner: 'attacker' | 'defender'; record?: BattleNotes }
  | { type: 'END_TURN' }
  | { type: 'REINFORCE'; playerId: string }
  | { type: 'CHOOSE_CAPITAL'; hexId: string }
  | { type: 'SET_HERALDRY'; playerId: string; heraldry: Heraldry }
  | { type: 'ADVANCE_WINTER' }

/** What the players may write down about a battle. Record keeping only. */
export interface BattleNotes {
  name?: string
  attackerCaster?: string
  defenderCaster?: string
  notes?: string
}

export { MIN_POINTS, MAX_POINTS } from './constants'
import { MIN_POINTS, MAX_POINTS } from './constants'
export const REINFORCE_STEP = 5
export const REINFORCE_COST = 5
export const WIN_BONUS = 5
export const LOSS_PENALTY = 10

/** What a hex is called in the log and panels: its settlement, else its Mighty Empires tile type. */
export function hexLabel(hex: Hex): string {
  const site = legendaryOf(hex)
  if (site) return site
  if (hex.razed && hex.settlement !== 'none' && hex.settlement !== 'barren')
    return `ruins of the ${SETTLEMENTS[hex.settlement].label.toLowerCase()}`
  if (hex.settlement !== 'none' && hex.settlement !== 'barren') return SETTLEMENTS[hex.settlement].label.toLowerCase()
  return PACKS[hex.pack].label.toLowerCase()
}

function d6(): number {
  return 1 + Math.floor(Math.random() * 6)
}

export function findHex(c: Campaign, id: string): Hex | undefined {
  return c.hexes.find((h) => h.id === id)
}

export function findArmy(c: Campaign, playerId: string): Army {
  return c.armies.find((a) => a.playerId === playerId)!
}

type LogExtra = Pick<LogEntry, 'hexId' | 'players' | 'story' | 'battle' | 'from'>

function addLog(c: Campaign, kind: LogKind, text: string, extra: LogExtra = {}): void {
  c.log.unshift({ id: c.nextLogId++, round: c.round, turn: c.turnIndex, kind, text, date: calendarOf(c).label, ...extra })
  if (c.log.length > 4000) c.log.length = 4000
}

/** Record who holds every hex now (the replay reads these in order). */
function snapshot(c: Campaign): void {
  const index = new Map(c.players.map((p, i) => [p.id, i]))
  c.timeline.push({
    round: c.round,
    winter: c.winter,
    date: calendarOf(c).label,
    owners: c.hexes.map((h) => (h.owner ? (index.get(h.owner) ?? -1) : -1)),
  })
}

function clone(c: Campaign): Campaign {
  return {
    ...c,
    players: c.players.map((p) => ({ ...p, heraldry: { ...p.heraldry }, revenueMods: p.revenueMods?.map((m) => ({ ...m })) })),
    armies: c.armies.map((a) => ({ ...a })),
    hexes: c.hexes.map((h) => ({ ...h, razed: h.razed ? { ...h.razed } : undefined })),
    log: [...c.log],
    timeline: [...c.timeline],
    pendingBattle: c.pendingBattle ? { ...c.pendingBattle } : null,
  }
}

/**
 * Mighty Empires turn order: every campaign round opens with a dice-off.
 * Each player rolls a D6, the highest roll takes the first turn; ties reroll.
 */
function rollFirstPlayer(c: Campaign): number {
  let candidates = c.players.map((_, i) => i)
  const lines: string[] = []
  while (candidates.length > 1) {
    const rolls = candidates.map(() => 1 + Math.floor(Math.random() * 6))
    lines.push(candidates.map((idx, k) => `${c.players[idx].name} ${rolls[k]}`).join(', '))
    const best = Math.max(...rolls)
    candidates = candidates.filter((_, k) => rolls[k] === best)
    if (candidates.length > 1) lines.push('tie, reroll')
  }
  c.firstPlayerIndex = candidates[0]
  addLog(
    c,
    'system',
    `Roll-off for first turn: ${lines.join('; ')}. ${c.players[candidates[0]].name} takes the first turn.`,
  )
  return candidates[0]
}

export function createCampaign(config: SetupConfig, perPlayer?: number): Campaign {
  const count = config.players.length
  const sets = setsForPlayers(count)
  let seed = config.seed ?? Math.floor(Math.random() * 0x7fffffff)
  let { hexes, sea } = generateMap(seed, sets, count, perPlayer)
  // Every player needs a capital tile (p12 rule 14); with too few, lay the map again.
  for (let tries = 0; hexes.filter((h) => h.capitalSite).length < count && tries < 20; tries++) {
    seed = (seed + 1) % 0x7fffffff
    ;({ hexes, sea } = generateMap(seed, sets, count, perPlayer))
  }
  const players: Player[] = config.players.map((p, i) => ({
    id: `p${i + 1}`,
    name: p.name.trim() || `Player ${i + 1}`,
    faction: p.faction,
    heraldry: { ...p.heraldry },
    warChest: 0,
    battlesWon: 0,
    capitalHexId: '',
  }))
  const campaign: Campaign = {
    version: 4,
    id: `c${Date.now().toString(36)}`,
    createdAt: Date.now(),
    seed,
    rounds: config.rounds,
    round: 1,
    turnIndex: 0,
    firstPlayerIndex: 0,
    activePlayerIndex: 0,
    phase: 'capitals',
    capitalOrder: [],
    unusedCapitals: config.unusedCapitals,
    players,
    hexes,
    sea,
    armies: [],
    log: [],
    nextLogId: 1,
    timeline: [],
    pendingBattle: null,
    winter: null,
    status: 'active',
  }
  const land = hexes.length
  addLog(
    campaign,
    'system',
    `The map is laid for ${count} players: ${land} tiles from the highland, lowland, river valley and coastal packs, with ${hexes.filter((h) => h.capitalSite).length} capital tiles set evenly round it.`,
  )
  // Damon, 2026-12-19: capitals are evenly spaced and assigned, not chosen, so everyone starts on an
  // equal footing (this replaces p13 rule 4, the dice roll for first choice). Who gets which site is
  // drawn at random.
  const sites = hexes.filter((h) => h.capitalSite).map((h) => h.id)
  const first = Math.floor(Math.random() * sites.length)
  campaign.capitalOrder = players.map((_, i) => i)
  campaign.activePlayerIndex = 0
  addLog(campaign, 'system', 'Capitals are assigned evenly round the map.')
  let founded = campaign
  for (let i = 0; i < count && founded.phase === 'capitals'; i++)
    founded = chooseCapital(founded, sites[(first + i) % sites.length])
  return founded
}

/**
 * What lies in a tile nobody has held yet, settled the first time it is taken: 2D6 on the Tile Type
 * chart (p13), the same roll a founding realm made for its tiles. Mighty Empires finds this by scouting
 * (p18-19, the Scouting Charts, with events and settlements that resist); scouting is not run, so this is
 * the nearest rule the app has. INTERIM, see docs/rules/ADAPTATIONS.md.
 */
function discover(hex: Hex): string | null {
  if (hex.settlement !== 'none') return null
  const roll = d6() + d6()
  const result = TILE_TYPE_CHART[hex.pack][roll - 2]
  hex.settlement = result
  Object.assign(hex, toShow(hex, result))
  return `${PACKS[hex.pack].label} ${roll}: ${SETTLEMENTS[result].label}`
}

/** Found a capital on a capital tile (p13). */
function chooseCapital(c: Campaign, hexId: string): Campaign {
  if (c.phase !== 'capitals') return c
  const site = findHex(c, hexId)
  if (!site || !site.capitalSite || site.owner) return c
  const next = clone(c)
  const player = next.players[next.activePlayerIndex]
  const byId = new Map(next.hexes.map((h) => [h.id, h]))
  const capital = byId.get(hexId)!
  player.capitalHexId = capital.id
  capital.owner = player.id
  capital.settlement = 'capital'
  capital.capitalSite = false
  Object.assign(capital, toShow(capital, 'capital'))
  // Damon, 2026-12-19: each player starts holding the capital only (this replaces p13 rules 7-9, the
  // one-tile band round it, which no longer fits a map of a few tiles per player). What lies in every
  // other tile is found when it is first taken (see discover).
  addLog(
    next,
    'system',
    `${player.name} founds a capital city in the ${PACKS[capital.pack].label.toLowerCase()}.`,
    { hexId: capital.id, players: [player.id], story: foundingStory(player, capital, 1) },
  )
  const pos = next.capitalOrder.indexOf(next.activePlayerIndex)
  if (pos + 1 < next.capitalOrder.length) {
    next.activePlayerIndex = next.capitalOrder[pos + 1]
    return next
  }
  // All capitals chosen. p13 rule 6: unused capital tiles stay unexplored or become independent cities.
  for (const hex of next.hexes) {
    if (!hex.capitalSite) continue
    hex.capitalSite = false
    if (next.unusedCapitals === 'independent') {
      hex.settlement = 'city'
      Object.assign(hex, toShow(hex, 'city'))
    }
  }
  if (next.unusedCapitals === 'independent') addLog(next, 'system', 'Unused capital tiles become independent cities.')
  next.armies = next.players.map((p) => ({ playerId: p.id, hexId: p.capitalHexId, points: 30, movedThisTurn: false }))
  addLog(next, 'system', 'Each army starts at 30 points (Recon) in its capital.')
  next.phase = 'play'
  addLog(next, 'system', `The campaign opens: ${calendarOf(next).label}.`, { story: monthStory(calendarOf(next)) })
  snapshot(next)
  rollFirstPlayer(next)
  next.activePlayerIndex = next.firstPlayerIndex
  return next
}

function toShow(hex: Hex, settlement: Hex['settlement']): Pick<Hex, 'showTile' | 'showRot'> {
  const pick = pickSettlementTile(hex, settlement, settlement.length)
  return { showTile: pick.tile, showRot: pick.rot }
}

function moveArmy(c: Campaign, destId: string): Campaign {
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  const active = c.players[c.activePlayerIndex]
  const army = findArmy(c, active.id)
  if (!army || army.movedThisTurn) return c
  const from = findHex(c, army.hexId)
  const dest = findHex(c, destId)
  if (!from || !dest || hexDistance(from, dest) !== 1) return c

  const next = clone(c)
  const activeArmy = findArmy(next, active.id)
  const destHex = findHex(next, destId)!
  const enemyArmy = next.armies.find((a) => a.playerId !== active.id && a.hexId === destId)

  if (enemyArmy) {
    next.pendingBattle = {
      hexId: destId,
      attackerId: active.id,
      defenderId: enemyArmy.playerId,
      turnIndex: next.turnIndex,
      round: next.round,
      name: battleName(next, destHex),
      weather: weatherOnHex(next, destId),
      scenario:
        legendaryOf(destHex) && next.players.length > 2
          ? OBLIVION_SCENARIOS[Math.floor(Math.random() * OBLIVION_SCENARIOS.length)]
          : undefined,
    }
    const sky = next.pendingBattle.weather!
    const defender = next.players.find((p) => p.id === enemyArmy.playerId)!
    const level = encounterForPoints(Math.min(activeArmy.points, enemyArmy.points))
    const story = battleCalledStory(next, active, defender, destHex, sky.kind, level.name, level.points, next.nextLogId)
    addLog(next, 'battle', story.effect, {
      hexId: destId,
      players: [active.id, defender.id],
      story,
      battle: {
        name: next.pendingBattle.name!,
        attackerId: active.id,
        defenderId: defender.id,
        weather: sky.kind,
        level: level.name,
        points: level.points,
        scenario: next.pendingBattle.scenario,
      },
    })
    return next
  }

  activeArmy.hexId = destId
  activeArmy.movedThisTurn = true
  if (destHex.owner !== active.id) {
    const previous = destHex.owner ? (next.players.find((p) => p.id === destHex.owner) ?? null) : null
    const found = discover(destHex)
    const story = conquestStory(next, active, destHex, previous, next.nextLogId)
    destHex.owner = active.id
    if (found) addLog(next, 'system', `Tile Type roll for the new land: ${found}.`, { hexId: destId, players: [active.id] })
    addLog(next, 'conquest', story.effect, {
      hexId: destId,
      players: previous ? [active.id, previous.id] : [active.id],
      from: previous?.id ?? null,
      story,
    })
  } else {
    addLog(next, 'move', `${active.name} regroups at ${placeName(next, destHex, active.id)}.`, { hexId: destId, players: [active.id] })
  }
  return next
}

function findRetreatHex(c: Campaign, loserId: string, battleHexId: string): string | null {
  const battleHex = findHex(c, battleHexId)!
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const candidates = landNeighbors(new Map(c.hexes.map((h) => [h.id, h])), battleHex).filter(
    (h) => !occupied.has(h.id),
  )
  const owned = candidates.filter((h) => h.owner === loserId)
  if (owned.length) return owned[0].id
  const unowned = candidates.filter((h) => h.owner === null)
  if (unowned.length) return unowned[0].id
  if (candidates.length) return candidates[0].id
  return null
}

function resolveBattle(c: Campaign, side: 'attacker' | 'defender', notes: BattleNotes = {}): Campaign {
  if (!c.pendingBattle) return c
  const next = clone(c)
  const pb = next.pendingBattle!
  const winnerId = side === 'attacker' ? pb.attackerId : pb.defenderId
  const loserId = side === 'attacker' ? pb.defenderId : pb.attackerId
  const winner = next.players.find((p) => p.id === winnerId)!
  const loser = next.players.find((p) => p.id === loserId)!
  const winnerArmy = findArmy(next, winnerId)
  const loserArmy = findArmy(next, loserId)
  const hex = findHex(next, pb.hexId)!

  const winnerBefore = winnerArmy.points
  const loserBefore = loserArmy.points
  winnerArmy.points = Math.min(MAX_POINTS, winnerArmy.points + WIN_BONUS)
  loserArmy.points = Math.max(MIN_POINTS, loserArmy.points - LOSS_PENALTY)

  winnerArmy.hexId = pb.hexId
  const attackerArmy = findArmy(next, pb.attackerId)
  attackerArmy.movedThisTurn = true

  const retreatId = findRetreatHex(next, loserId, pb.hexId)
  if (retreatId) loserArmy.hexId = retreatId

  const heldBefore = hex.owner
  hex.owner = winnerId
  discover(hex)

  winner.battlesWon += 1
  next.pendingBattle = null

  const retreatHex = retreatId ? findHex(next, retreatId) : null
  const winnerGain = winnerArmy.points - winnerBefore
  const loserLoss = loserBefore - loserArmy.points
  const weather = pb.weather?.kind ?? 'clear'
  const name = notes.name?.trim() || pb.name || battleName(next, hex)
  const level = encounterForPoints(Math.min(winnerBefore, loserBefore))
  const story = battleWonStory(
    next,
    winner,
    loser,
    hex,
    weather,
    name,
    { winnerPoints: winnerArmy.points, winnerGain, loserPoints: loserArmy.points, loserLoss, retreat: retreatHex ?? null },
    next.nextLogId,
  )
  const battle: BattleRecord = {
    name,
    attackerId: pb.attackerId,
    defenderId: pb.defenderId,
    winnerId,
    weather,
    level: level.name,
    points: level.points,
    scenario: pb.scenario,
    attackerCaster: notes.attackerCaster?.trim() || undefined,
    defenderCaster: notes.defenderCaster?.trim() || undefined,
    notes: notes.notes?.trim() || undefined,
  }
  addLog(next, 'battle', story.effect, {
    hexId: pb.hexId,
    players: [winnerId, loserId],
    story,
    battle,
    from: heldBefore !== winnerId ? heldBefore : undefined,
  })
  return next
}

function runUpkeep(c: Campaign): void {
  for (const player of c.players) {
    const army = findArmy(c, player.id)
    const income = revenue(c, player)
    const upkeep = Math.max(1, Math.floor(army.points / 25))
    const net = income - upkeep
    player.warChest += net
    if (player.warChest < 0) {
      const deficit = -player.warChest
      player.warChest = 0
      const lost = Math.min(army.points - MIN_POINTS, deficit * 5)
      if (lost > 0) {
        army.points -= lost
        addLog(
          c,
          'income',
          `${player.name} cannot pay upkeep (${income} income vs ${upkeep} upkeep): the army loses ${lost} pts (now ${army.points}).`,
        )
      } else {
        addLog(c, 'income', `${player.name} cannot pay upkeep, but the army is already at its 30-point floor.`)
      }
    } else {
      addLog(
        c,
        'income',
        `${player.name}: +${income} income − ${upkeep} upkeep = ${net >= 0 ? '+' : ''}${net} WC (now ${player.warChest}).`,
      )
    }
  }
}

/**
 * Mighty Empires p42 Gathering Revenue: settlement values (capital 4, city 2, village 1, fortress 1),
 * nothing while the capital has fallen, nothing from settlements cut off from the capital by enemy or
 * razed tiles (isolated). Razing is not implemented yet.
 */
export function revenue(c: Campaign, player: Player): number {
  const capital = findHex(c, player.capitalHexId)
  if (!capital || capital.owner !== player.id) return 0
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const linked = new Set([capital.id])
  const queue = [capital]
  while (queue.length) {
    const h = queue.pop()!
    for (const n of landNeighbors(byId, h)) {
      if (n.owner !== player.id || linked.has(n.id)) continue
      linked.add(n.id)
      queue.push(n)
    }
  }
  const base = c.hexes
    .filter((h) => h.owner === player.id && linked.has(h.id) && !h.razed && !h.noRevenue)
    .reduce((sum, h) => sum + SETTLEMENTS[h.settlement].revenue, 0)
  // event effects (events.ts) until the Winter
  const mods = (player.revenueMods ?? []).reduce((sum, m) => sum + m.perRound, 0)
  return Math.max(0, base + mods)
}

function endTurn(c: Campaign): Campaign {
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  const next = clone(c)
  const count = next.players.length
  const nextIndex = (next.activePlayerIndex + 1) % count
  next.turnIndex += 1
  if (nextIndex === next.firstPlayerIndex) {
    next.round += 1
    if (next.round > next.rounds) {
      next.status = 'finished'
      addLog(next, 'system', `The campaign is over after ${next.rounds} rounds.`, { story: campaignOverStory(next.rounds) })
      snapshot(next)
      return next
    }
    if ((next.round - 1) % MONTHS_PER_SEASON === 0) {
      // p16: the sixth month ends the campaign season at the autumn equinox; p35: then the Winter.
      next.winter = 'autumn'
      next.armies.forEach((a) => {
        a.movedThisTurn = false
      })
      const story = autumnStory(calendarOf(next).year)
      addLog(next, 'system', story.effect, { story })
      snapshot(next)
      return next
    }
    beginRound(next)
  } else {
    next.activePlayerIndex = nextIndex
  }
  next.armies.forEach((a) => {
    a.movedThisTurn = false
  })
  return next
}

/**
 * A new campaign turn (one month): dice for who goes first, then revenue less army upkeep. Damon,
 * 2026-12-19: revenue every round, not once per Winter as p42 has it (short campaigns would starve).
 */
function beginRound(next: Campaign): void {
  addLog(next, 'system', `Round ${next.round} begins: ${calendarOf(next).label}.`, { story: monthStory(calendarOf(next)) })
  rollFirstPlayer(next)
  next.activePlayerIndex = next.firstPlayerIndex
  rollEvents(next, (p, e) =>
    addLog(next, 'event', `${p.name}: ${e.text}`, {
      hexId: e.hexId,
      players: [p.id],
      story: { headline: e.headline, story: e.story, effect: e.effect, source: e.source },
    }),
  )
  runUpkeep(next)
  snapshot(next)
}

/** Winter, step by step: the Autumn Equinox, the winter itself, then the Spring Equinox opens a new season. */
function advanceWinter(c: Campaign): Campaign {
  if (!c.winter || c.status !== 'active') return c
  const next = clone(c)
  if (next.winter === 'autumn') {
    next.winter = 'winter'
    addLog(next, 'system', `Winter closes in. ${calendarOf(next).label}.`, { story: winterStory(calendarOf(next)) })
    // p46 Recovery of razed settlements; then "this year" ends and event effects on revenue lapse
    recover(next, (e) =>
      addLog(next, 'event', e.text, {
        hexId: e.hexId,
        story: { headline: e.headline, story: e.story, effect: e.effect, source: e.source },
      }),
    )
    endYear(next)
    // PROPOSALS.md P1 (approved): holding a legendary site at the Winter adds 2 crowns
    for (const p of next.players) {
      const sites = next.hexes.filter((h) => h.owner === p.id && legendaryOf(h))
      if (!sites.length) continue
      p.warChest += 2 * sites.length
      addLog(next, 'income', `${p.name} holds ${sites.map((h) => legendaryOf(h)).join(', ')} through the winter: +${2 * sites.length} WC (now ${p.warChest}).`)
    }
    snapshot(next)
    return next
  }
  next.winter = null
  const spring = springStory(calendarOf(next).year)
  addLog(next, 'system', spring.effect, { story: spring })
  beginRound(next)
  return next
}

function setHeraldry(c: Campaign, playerId: string, heraldry: Heraldry): Campaign {
  const next = clone(c)
  const p = next.players.find((x) => x.id === playerId)
  if (!p) return c
  p.heraldry = { ...heraldry }
  return next
}

function reinforce(c: Campaign, playerId: string): Campaign {
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  const active = c.players[c.activePlayerIndex]
  if (active.id !== playerId) return c
  const army = findArmy(c, playerId)
  if (active.warChest < REINFORCE_COST || army.points + REINFORCE_STEP > MAX_POINTS) return c
  const next = clone(c)
  const player = next.players.find((p) => p.id === playerId)!
  const nextArmy = findArmy(next, playerId)
  player.warChest -= REINFORCE_COST
  nextArmy.points += REINFORCE_STEP
  addLog(
    next,
    'reinforce',
    `${player.name} spends ${REINFORCE_COST} WC to reinforce: army now ${nextArmy.points} pts, ${player.warChest} WC left.`,
  )
  return next
}

export function campaignReducer(state: Campaign | null, action: Action): Campaign | null {
  switch (action.type) {
    case 'START':
      return createCampaign(action.config)
    case 'RESET':
      return null
    case 'MOVE':
      return state ? moveArmy(state, action.hexId) : state
    case 'RESOLVE_BATTLE':
      return state ? resolveBattle(state, action.winner, action.record) : state
    case 'END_TURN':
      return state ? endTurn(state) : state
    case 'REINFORCE':
      return state ? reinforce(state, action.playerId) : state
    case 'CHOOSE_CAPITAL':
      return state ? chooseCapital(state, action.hexId) : state
    case 'SET_HERALDRY':
      return state ? setHeraldry(state, action.playerId, action.heraldry) : state
    case 'ADVANCE_WINTER':
      return state ? advanceWinter(state) : state
    default:
      return state
  }
}

export interface Standing {
  player: Player
  army: Army
  hexes: number
  rank: number
}

export function getStandings(c: Campaign): Standing[] {
  const rows = c.players.map((p) => ({
    player: p,
    army: findArmy(c, p.id),
    hexes: c.hexes.filter((h) => h.owner === p.id).length,
  }))
  rows.sort(
    (a, b) =>
      b.hexes - a.hexes ||
      b.army.points - a.army.points ||
      b.player.battlesWon - a.player.battlesWon,
  )
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
}
