import type { Army, BattleRecord, Campaign, Heraldry, Hex, LogEntry, LogKind, PendingBattle, Player, SetupConfig } from './types'
import { paySites } from './sites'
import { generateIslandChainMap, generateMap, hexDistance, landNeighbors, legendaryOf, pickSettlementTile, placePortal, portalSites, setsForPlayers } from './map'
import {
  AGENDAS,
  agendaSplitError,
  defaultAgenda,
  challengers,
  claimTargets,
  layOutOblivion,
  missionAt,
  OBLIVION_MAX_PLAYERS,
  oblivionLand,
  recordMission,
  sameSide,
  SCENARIO,
  startOblivion,
  type Agenda,
} from './oblivion'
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
import { destroyArmy, endAlliances, pactAllied, raiseSites, returningPoints } from './armies'
import {
  BATTLE_PAY,
  blockadedBy,
  canBuild,
  cellAt,
  COMMISSION_COST,
  DEFAULT_NAVY,
  distanceOk,
  findFleet,
  fleeHex,
  fleetLimit,
  fleetRevenue,
  fleetsOf,
  fleetValue,
  isHarbour,
  isLanding,
  isSea,
  LOSS_DW,
  LOSS_WM,
  MAX_DW,
  MAX_WM,
  MUSTER,
  musterAt,
  priceOf,
  retreatFrom,
  START_DW,
  START_WM,
  UNDERDOG_RATIO,
  underdogOf,
  UPKEEP_PER_EXTRA_FLEET,
  WIN_DW,
  WIN_WM,
  WORKS,
  type Muster,
  type Work,
} from './fleets'
import { cannotRaise, raiseCost, type Raise } from './construction'

export type Action =
  | { type: 'START'; config: SetupConfig }
  | { type: 'RESET' }
  /** `armyId`: in a Fleets and Foundries campaign, which of the player's fleets marches. */
  | { type: 'MOVE'; hexId: string; armyId?: string }
  /** Fleets and Foundries F9: the weaker defender stands, flees (on land) or tries to slip away (at sea). */
  | { type: 'UNDERDOG'; choice: 'stand' | 'flee' | 'slip' }
  /** Fleets and Foundries F4: a fleet buys points of one row of the muster table where it stands. */
  | { type: 'MUSTER'; armyId: string; muster: Muster; points: number }
  /** Fleets and Foundries F5: a work is built. */
  | { type: 'BUILD'; playerId: string; hexId: string; work: Work }
  /** Mighty Empires p46: a village or barren tile raised to a fortress, or a village to a city. */
  | { type: 'RAISE'; playerId: string; hexId: string; to: Raise }
  /** Fleets and Foundries F3: a new fleet is commissioned at the capital. */
  | { type: 'COMMISSION' }
  /** An Oblivion campaign: a player whose land touches a claimed tile tries to stop the claim. */
  | { type: 'CONTEST'; playerId: string }
  /** An Oblivion campaign: nobody stops the claim. */
  | { type: 'ALLOW_CLAIM' }
  /**
   * Fleets and Foundries: `withdrew`, the loser fled off the table with everything (F9, half the defeat
   * penalty); `mercy`, the weaker side survived to the end of round three (F9, Necromunda's Mercy Rule).
   */
  | { type: 'RESOLVE_BATTLE'; winner: 'attacker' | 'defender'; record?: BattleNotes; withdrew?: boolean; mercy?: boolean }
  | { type: 'END_TURN' }
  | { type: 'REINFORCE'; playerId: string }
  | { type: 'CHOOSE_CAPITAL'; hexId: string }
  | { type: 'SET_HERALDRY'; playerId: string; heraldry: Heraldry }
  | { type: 'ADVANCE_WINTER' }
  /** PROPOSALS.md P5: a destroyed army is raised again, at half strength, in a settlement of raiseSites. */
  | { type: 'RAISE_ARMY'; hexId: string }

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

/** A player's army; none once it has been destroyed (Mighty Empires p27, p40). */
export function findArmy(c: Campaign, playerId: string): Army | undefined {
  return c.armies.find((a) => a.playerId === playerId)
}

/**
 * Two players who never fight each other: the same Agenda in Oblivion (p88), or the temporary alliance a
 * destroyed army comes back in (PROPOSALS.md P5, armies.ts).
 */
export function allied(c: Campaign, a: string, b: string): boolean {
  return sameSide(c, a, b) || pactAllied(c, a, b)
}

export { raiseSites, returningPoints } from './armies'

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
    hexes: c.hexes.map((h) => ({
      ...h,
      razed: h.razed ? { ...h.razed } : undefined,
      works: h.works ? { ...h.works, mine: h.works.mine ? { ...h.works.mine } : undefined } : undefined,
    })),
    log: [...c.log],
    timeline: [...c.timeline],
    pendingBattle: c.pendingBattle
      ? { ...c.pendingBattle, underdog: c.pendingBattle.underdog ? { ...c.pendingBattle.underdog } : undefined }
      : null,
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
  // Two players: an Oblivion campaign (Damon, 2026-12-19), on a map of one tile for every scenario of
  // its tree and a capital each, or the open war if they choose it. More players: the open war over territory.
  // PROTOTYPE (docs/rules/ISLAND-CHAIN-MAPS.md): an island-chain map. Its sea hexes have no rules yet;
  // on land the open war runs unchanged.
  // Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md) is played on an island-chain map
  const fleets = config.mode === 'fleets'
  // Mighty Empires p33 puts ships "in the water portion of any coastal map tile": a fleet reaches the land
  // from the coast cells, so in Fleets and Foundries they are sea hexes (Claude's reading, FLEETS-AND-FOUNDRIES.md "As built")
  const chain = config.mode === 'islands' ? config.islandChain : fleets && config.islandChain ? { ...config.islandChain, coastIsSea: true } : undefined
  if ((config.mode === 'islands' || fleets) && !chain) throw new Error('An island-chain campaign needs its map settings (islandChain)')
  const oblivion = !chain && count <= OBLIVION_MAX_PLAYERS && config.mode !== 'open'
  let agendas: Agenda[] = config.players.map((p, i) => p.agenda ?? defaultAgenda(i))
  if (agendaSplitError(agendas)) agendas = config.players.map((_, i) => defaultAgenda(i))
  const size = oblivion ? oblivionLand(count) / count : perPlayer
  let laidChain: ReturnType<typeof generateIslandChainMap> = null
  if (chain) {
    // every player needs a capital tile (p12 rule 14): lay the chain again until there are enough
    for (let tries = 0; tries < 40; tries++, seed = (seed + 1) % 0x7fffffff) {
      const laid = generateIslandChainMap(seed, sets, count, chain, fleets)
      if (laid && laid.hexes.filter((h) => h.capitalSite).length >= count) {
        laidChain = laid
        break
      }
    }
    if (!laidChain) throw new Error('No island chain could be laid with these settings')
  }
  let { hexes, sea } = laidChain ?? generateMap(seed, sets, count, size, !oblivion)
  const setOut = (m: { hexes: Hex[]; sea: Campaign['sea'] }, s: number) =>
    layOutOblivion(
      m.hexes,
      // the Portal stands only where its tile fits
      new Set(portalSites(m.hexes, m.sea).map((h) => h.id)),
      agendas,
      s,
    )
  let layout = oblivion ? setOut({ hexes, sea }, seed) : null
  // Every player needs a capital tile (p12 rule 14), and an Oblivion campaign needs somewhere for the
  // Portal to stand; without them, lay the map again. For Oblivion the most equal of OBLIVION_MAPS maps
  // is kept (equal marches for both sides, see placeSites).
  for (
    let tries = 0, good = layout ? 1 : 0;
    (oblivion ? !layout || (good < OBLIVION_MAPS && layout.cost > 0) : hexes.filter((h) => h.capitalSite).length < count) && tries < 40;
    tries++
  ) {
    seed = (seed + 1) % 0x7fffffff
    const again = generateMap(seed, sets, count, size, !oblivion)
    const next = oblivion ? setOut(again, seed) : null
    if (next) good++
    if (oblivion && layout && (!next || next.cost >= layout.cost)) continue
    ;({ hexes, sea } = again)
    layout = next
  }
  if (layout) {
    placePortal(hexes.find((h) => h.id === layout!.sites.gateway)!)
    // the capitals stand where the realms are set out, not on the sites the map layer marked
    for (const h of hexes) h.capitalSite = layout.capitals.includes(h.id)
  }
  const players: Player[] = config.players.map((p, i) => ({
    id: `p${i + 1}`,
    name: p.name.trim() || `Player ${i + 1}`,
    faction: p.faction,
    heraldry: { ...p.heraldry },
    warChest: 0,
    battlesWon: 0,
    capitalHexId: '',
    // F12: the navy chosen, or the faction's default
    ...(fleets ? { navy: p.navy ?? DEFAULT_NAVY[p.faction] } : {}),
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
    ...(laidChain ? { waters: laidChain.waters } : {}),
    armies: [],
    log: [],
    nextLogId: 1,
    timeline: [],
    pendingBattle: null,
    winter: null,
    status: 'active',
    ...(fleets ? { economy: 'fleets' as const } : {}),
  }
  const land = hexes.length
  addLog(
    campaign,
    'system',
    laidChain
      ? `An island chain is laid for ${count} players (prototype): ${land} land tiles on ${chain!.islands} home islands and ${chain!.neutralIslands} neutral ones, ${laidChain.waters.length} sea hexes between and round them, with ${hexes.filter((h) => h.capitalSite).length} capital tiles set evenly over the land.`
      : `The map is laid for ${count} players: ${land} tiles from the highland, lowland, river valley and coastal packs, with ${hexes.filter((h) => h.capitalSite).length} capital tiles set evenly round it.`,
  )
  // Damon, 2026-12-19: capitals are evenly spaced and assigned, not chosen, so everyone starts on an
  // equal footing (this replaces p13 rule 4, the dice roll for first choice). Who gets which site is
  // drawn at random.
  const sites = hexes.filter((h) => h.capitalSite).map((h) => h.id)
  const first = Math.floor(Math.random() * sites.length)
  campaign.capitalOrder = players.map((_, i) => i)
  campaign.activePlayerIndex = 0
  addLog(campaign, 'system', 'Capitals are assigned evenly round the map.')
  if (layout) {
    campaign.oblivion = startOblivion(
      Object.fromEntries(players.map((p, i) => [p.id, agendas[i]])),
      layout.sites,
      layout.zones.map((z) => ({ players: [players[z.players[0]].id, players[z.players[1]].id], hexes: z.hexes })),
    )
    const side = (a: Agenda) => players.filter((_, i) => agendas[i] === a).map((p) => p.name).join(' and ')
    addLog(
      campaign,
      'system',
      `An Oblivion campaign, Stygian Prophecies (p92). Guardians: ${side('guardian')}. Corruptors: ${side('corruptor')}. Each realm is four tiles; the rest of the land is neutral, and the first battle is fought over the centre tile between the realms.`,
      {
        story: {
          headline: 'Stygian Prophecies',
          story: 'Patrols have gone missing on the border and the dead are not where they were left. Something is coming, and not every banner means to stop it.',
          effect: `Guardians: ${side('guardian')}. Corruptors: ${side('corruptor')}. Tier 1 opens: Doomed Patrol, then Rising Tensions, then Border War.`,
          source: 'Oblivion p88: Agendas, and Tier 1',
        },
      },
    )
  }
  let founded = campaign
  for (let i = 0; i < count && founded.phase === 'capitals'; i++)
    founded = chooseCapital(founded, layout ? layout.capitals[i] : sites[(first + i) % sites.length])
  if (layout) {
    // Damon, 2026-12-19: each realm starts as four tiles spreading out from the neutral centre tile. What
    // stands on each is rolled on the Tile Type chart, as a founding realm rolls for its tiles (p13 rules 7-9).
    for (const [hexId, p] of Object.entries(layout.territory)) {
      const hex = findHex(founded, hexId)!
      hex.owner = founded.players[p].id
      discover(hex)
    }
    addLog(founded, 'system', 'Nobody marches. On your turn, declare a claim on a tile beside your land; a player of the other Agenda whose land touches it may try to stop you.')
    founded.timeline = []
    snapshot(founded)
  }
  return founded
}

/** How many maps an Oblivion campaign is chosen from: the one with the most equal marches is kept. */
const OBLIVION_MAPS = 6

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
  if (next.economy === 'fleets') {
    // F2: one starting fleet each, a 30-point battlegroup and a 600-point battlefleet (rulings 2 and 3)
    next.armies = next.players.map((p) => ({ id: `${p.id}-f1`, playerId: p.id, hexId: p.capitalHexId, points: START_WM, dw: START_DW, movedThisTurn: false }))
    addLog(next, 'system', `Each realm's first fleet stands in its capital: a ${START_WM}-point battlegroup and a ${START_DW}-point battlefleet.`)
  } else {
    next.armies = next.players.map((p) => ({ playerId: p.id, hexId: p.capitalHexId, points: 30, movedThisTurn: false }))
    addLog(next, 'system', 'Each army starts at 30 points (Recon) in its capital.')
  }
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

/** Two players meet over a tile: the battle is called and waits for its result. */
function callBattle(next: Campaign, destId: string, attackerId: string, defenderId: string): void {
  const active = next.players.find((p) => p.id === attackerId)!
  const defender = next.players.find((p) => p.id === defenderId)!
  // a battle is called between two armies on the map
  const activeArmy = findArmy(next, attackerId)!
  const enemyArmy = findArmy(next, defenderId)!
  const destHex = findHex(next, destId)!
  const mission = missionAt(next, destId, attackerId, defenderId)
  const tree = mission ? SCENARIO[mission.scenario] : null
  next.pendingBattle = {
    hexId: destId,
    attackerId,
    defenderId,
    turnIndex: next.turnIndex,
    round: next.round,
    // a scenario of the tree goes into the record under its own name
    name: tree ? tree.name : battleName(next, destHex),
    weather: weatherOnHex(next, destId),
    scenario: tree
      ? `${tree.name} (${tree.page})`
      : legendaryOf(destHex) && !next.oblivion && next.players.length > 2
        ? OBLIVION_SCENARIOS[Math.floor(Math.random() * OBLIVION_SCENARIOS.length)]
        : undefined,
    mission: mission ?? undefined,
  }
  const sky = next.pendingBattle.weather!
  // a scenario of the tree sets its own army size (Oblivion p89); any other battle is called by the armies
  const level = tree
    ? { name: `Oblivion tier ${tree.tier}`, points: tree.points }
    : encounterForPoints(Math.min(activeArmy.points, enemyArmy.points))
  const story = battleCalledStory(next, active, defender, destHex, sky.kind, level.name, level.points, next.nextLogId)
  if (tree) story.headline = `${tree.name}: ${story.headline}`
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
      mission: next.pendingBattle.mission,
    },
  })
}

/** A tile nobody defends passes to the player who came for it. */
function takeTile(next: Campaign, active: Player, destHex: Hex): void {
  const previous = destHex.owner ? (next.players.find((p) => p.id === destHex.owner) ?? null) : null
  const found = discover(destHex)
  const story = conquestStory(next, active, destHex, previous, next.nextLogId)
  destHex.owner = active.id
  if (found) addLog(next, 'system', `Tile Type roll for the new land: ${found}.`, { hexId: destHex.id, players: [active.id] })
  addLog(next, 'conquest', story.effect, {
    hexId: destHex.id,
    players: previous ? [active.id, previous.id] : [active.id],
    from: previous?.id ?? null,
    story,
  })
}

/**
 * An Oblivion campaign (Damon, 2026-12-19): nobody marches. The player to move declares a claim on a tile
 * beside their land (oblivion.ts, claimTargets). If nobody of the other Agenda can stop it the tile is
 * theirs; if the battle cannot be declined it is called at once; otherwise the claim waits for those
 * whose land touches the tile to contest it or let it go.
 */
function declareClaim(c: Campaign, destId: string): Campaign {
  const active = c.players[c.activePlayerIndex]
  if (findArmy(c, active.id)!.movedThisTurn || c.pendingClaim || !claimTargets(c, active.id).includes(destId)) return c
  const next = clone(c)
  const me = next.players[next.activePlayerIndex]
  const against = challengers(next, destId, me.id)
  if (!against.players.length) {
    takeTile(next, me, findHex(next, destId)!)
    findArmy(next, me.id)!.movedThisTurn = true
  } else if (against.forced) callBattle(next, destId, me.id, against.players[0])
  else {
    next.pendingClaim = { hexId: destId, claimantId: me.id, challengers: against.players }
    const names = against.players.map((id) => next.players.find((p) => p.id === id)!.name).join(' or ')
    addLog(next, 'move', `${me.name} declares a claim on ${placeName(next, findHex(next, destId)!, me.id)}. ${names} may contest it.`, { hexId: destId, players: [me.id, ...against.players] })
  }
  return next
}

function contestClaim(c: Campaign, playerId: string): Campaign {
  const claim = c.pendingClaim
  if (!claim || !claim.challengers.includes(playerId)) return c
  const next = clone(c)
  next.pendingClaim = null
  callBattle(next, claim.hexId, claim.claimantId, playerId)
  return next
}

function allowClaim(c: Campaign): Campaign {
  const claim = c.pendingClaim
  if (!claim) return c
  const next = clone(c)
  next.pendingClaim = null
  const me = next.players.find((p) => p.id === claim.claimantId)!
  takeTile(next, me, findHex(next, claim.hexId)!)
  findArmy(next, me.id)!.movedThisTurn = true
  return next
}

function moveArmy(c: Campaign, destId: string, armyId?: string): Campaign {
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  if (c.oblivion) return declareClaim(c, destId)
  if (c.economy === 'fleets') return moveFleet(c, destId, armyId)
  const active = c.players[c.activePlayerIndex]
  const army = findArmy(c, active.id)
  if (!army || army.movedThisTurn) return c
  const from = findHex(c, army.hexId)
  const dest = findHex(c, destId)
  if (!from || !dest || hexDistance(from, dest) !== 1) return c

  const next = clone(c)
  const activeArmy = findArmy(next, active.id)!
  const destHex = findHex(next, destId)!
  const otherArmy = next.armies.find((a) => a.playerId !== active.id && a.hexId === destId)
  // P5 (p43 temporary alliance): an ally's army bars the hex it stands on
  if (otherArmy && allied(next, active.id, otherArmy.playerId)) return c
  if (otherArmy) {
    callBattle(next, destId, active.id, otherArmy.playerId)
    return next
  }

  activeArmy.hexId = destId
  activeArmy.movedThisTurn = true
  if (destHex.owner && destHex.owner !== active.id && allied(next, active.id, destHex.owner)) {
    // P5 (p43): an ally's land is marched through, not taken
    const ally = next.players.find((p) => p.id === destHex.owner)!
    addLog(next, 'move', `${active.name} marches through ${placeName(next, destHex, ally.id)}, the land of ${active.allyOf === ally.id ? 'their ally' : 'an ally'} ${ally.name}.`, { hexId: destId, players: [active.id, ally.id] })
  } else if (destHex.owner !== active.id) takeTile(next, next.players[next.activePlayerIndex], destHex)
  else addLog(next, 'move', `${active.name} regroups at ${placeName(next, destHex, active.id)}.`, { hexId: destId, players: [active.id] })
  return next
}

/**
 * Mighty Empires p27 Defeated, rule 3 (Damon, 2026-12-19: "Use the book's rule"): a beaten defender
 * retreats into an adjacent tile which is part of its own empire; with none, rule 4, it is destroyed (null).
 * A tile with another army on it is not a place to retreat to. The book lets the player choose among several
 * tiles; the app takes the first. Route rolls over mountains and rivers (rule 5) are not run.
 */
function findRetreatHex(c: Campaign, loserId: string, battleHexId: string): string | null {
  const battleHex = findHex(c, battleHexId)!
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const owned = landNeighbors(new Map(c.hexes.map((h) => [h.id, h])), battleHex).filter(
    (h) => !occupied.has(h.id) && h.owner === loserId,
  )
  return owned.length ? owned[0].id : null
}

function resolveBattle(c: Campaign, side: 'attacker' | 'defender', notes: BattleNotes = {}, withdrew = false, mercy = false): Campaign {
  if (!c.pendingBattle) return c
  if (c.economy === 'fleets') return resolveFleetBattle(c, side, notes, withdrew, mercy)
  const next = clone(c)
  const pb = next.pendingBattle!
  const winnerId = side === 'attacker' ? pb.attackerId : pb.defenderId
  const loserId = side === 'attacker' ? pb.defenderId : pb.attackerId
  const winner = next.players.find((p) => p.id === winnerId)!
  const loser = next.players.find((p) => p.id === loserId)!
  // both armies stand on the map while their battle waits
  const winnerArmy = findArmy(next, winnerId)!
  const loserArmy = findArmy(next, loserId)!
  const hex = findHex(next, pb.hexId)!

  const winnerBefore = winnerArmy.points
  const loserBefore = loserArmy.points
  winnerArmy.points = Math.min(MAX_POINTS, winnerArmy.points + WIN_BONUS)
  loserArmy.points = Math.max(MIN_POINTS, loserArmy.points - LOSS_PENALTY)

  const attackerArmy = findArmy(next, pb.attackerId)!
  attackerArmy.movedThisTurn = true

  // in an Oblivion campaign nobody marches, so no army moves up or falls back
  if (!next.oblivion) winnerArmy.hexId = pb.hexId
  // p27 Defeated, rule 2: a beaten attacker goes back to the tile it came from, which is where it still
  // stands (the battle is called before it marches in). Rules 3-4: a beaten defender retreats into an
  // adjacent tile of its own empire, or is destroyed.
  const loserDefends = loserId === pb.defenderId
  const retreatId = next.oblivion || !loserDefends ? null : findRetreatHex(next, loserId, pb.hexId)
  if (retreatId) loserArmy.hexId = retreatId
  const destroyed = !next.oblivion && loserDefends && !retreatId
  if (destroyed) destroyArmy(next, loserId, winnerId)

  const heldBefore = hex.owner
  // a battle won on an ally's land leaves it the ally's
  if (!(hex.owner && hex.owner !== winnerId && allied(next, hex.owner, winnerId))) hex.owner = winnerId
  discover(hex)

  winner.battlesWon += 1
  next.pendingBattle = null

  const retreatHex = retreatId ? findHex(next, retreatId) : null
  const winnerGain = winnerArmy.points - winnerBefore
  const loserLoss = loserBefore - loserArmy.points
  const weather = pb.weather?.kind ?? 'clear'
  const name = notes.name?.trim() || pb.name || battleName(next, hex)
  const tree = pb.mission ? SCENARIO[pb.mission.scenario] : null
  const level = tree ? { name: `Oblivion tier ${tree.tier}`, points: tree.points } : encounterForPoints(Math.min(winnerBefore, loserBefore))
  const story = battleWonStory(
    next,
    winner,
    loser,
    hex,
    weather,
    name,
    { winnerPoints: winnerArmy.points, winnerGain, loserPoints: loserArmy.points, loserLoss, retreat: destroyed ? 'destroyed' : (retreatHex ?? null) },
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
    mission: pb.mission,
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
  if (pb.mission && next.oblivion) {
    const tierBefore = next.oblivion.tier
    const lines = recordMission(next, pb.mission, winnerId, [pb.attackerId, pb.defenderId])
    const o = next.oblivion
    addLog(next, 'system', lines[0], { hexId: pb.hexId, players: [winnerId, loserId] })
    if (lines[1]?.includes('Antagonist')) addLog(next, 'system', lines[1], { players: [pb.mission.antagonistId!] })
    if (o.winner) {
      next.status = 'finished'
      const side = next.players.filter((p) => o.players[p.id].agenda === o.winner).map((p) => p.name).join(' and ')
      addLog(next, 'system', `The ${AGENDAS[o.winner].plural} win the campaign.`, {
        hexId: pb.hexId,
        story: {
          headline: `The ${AGENDAS[o.winner].plural} Have It`,
          story:
            o.winner === 'guardian'
              ? 'The ritual is broken and the gate is shut. What came through is being hunted down.'
              : 'The ritual is done and the gate stands open. Nobody on the field will say what they saw come through.',
          effect: `${side} win${side.includes(' and ') ? '' : 's'} Gateway to Oblivion, and with it the campaign.`,
          source: 'Oblivion p89: the Agenda that wins the last tier wins the campaign',
        },
      })
      snapshot(next)
    } else if (o.tier !== tierBefore) {
      const opening = lines.slice(lines.findIndex((l) => l.startsWith('Tier ')))
      addLog(next, 'system', opening.join(' '), {
        story: {
          headline: o.tier === 5 ? 'All Roads Lead to the Portal' : `Tier ${o.tier} Opens`,
          story:
            o.tier === 5
              ? 'Every banner still standing is turned toward the same place.'
              : 'The last chapter is closed. What was won and lost in it decides where each army is sent next.',
          effect: opening.join(' '),
          source: o.tier === 5 ? 'Oblivion p89: The Final Battle' : 'Oblivion p88: The Middle Tiers',
        },
      })
    }
  }
  return next
}

function runUpkeep(c: Campaign): void {
  if (c.economy === 'fleets') return fleetUpkeep(c)
  for (const player of c.players) {
    const army = findArmy(c, player.id)
    const income = revenue(c, player)
    // a destroyed army costs nothing to keep
    const upkeep = army ? Math.max(1, Math.floor(army.points / 25)) : 0
    const net = income - upkeep
    player.warChest += net
    if (player.warChest < 0) {
      const deficit = -player.warChest
      player.warChest = 0
      const lost = army ? Math.min(army.points - MIN_POINTS, deficit * 5) : 0
      if (army && lost > 0) {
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
  if (c.economy === 'fleets') return fleetRevenue(c, player)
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
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.pendingClaim || c.winter) return c
  const next = clone(c)
  const count = next.players.length
  const nextIndex = (next.activePlayerIndex + 1) % count
  next.turnIndex += 1
  if (nextIndex === next.firstPlayerIndex) {
    next.round += 1
    // an Oblivion campaign ends with its finale, not with a count of rounds (p88)
    if (!next.oblivion && next.round > next.rounds) {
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
        delete a.mustered
      })
      // P5: temporary alliances last the campaign season only (p43 rule 7)
      const name = (id: string) => next.players.find((p) => p.id === id)!.name
      for (const [a, b] of endAlliances(next))
        addLog(next, 'system', `The season is over, and with it the alliance of ${name(a)} with ${name(b)}.`, { players: [a, b] })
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
    delete a.mustered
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
    if (next.economy === 'fleets') fleetWinter(next)
    // island chains: sites with something built in pay out (campaign/sites.ts)
    for (const p of next.players) {
      const line = paySites(next, p)
      if (line) addLog(next, 'income', line)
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

/**
 * PROPOSALS.md P5 (approved): a destroyed army is raised again on a turn of its player's, at half its
 * strength when destroyed, in one of raiseSites, allied with whoever destroyed it until the Winter.
 * Claude's reading, not in P5: raising the army is that turn's march.
 */
function raiseArmy(c: Campaign, hexId: string): Campaign {
  // a Fleets and Foundries realm commissions a new fleet instead (F3)
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.pendingClaim || c.winter || c.oblivion || c.economy) return c
  const active = c.players[c.activePlayerIndex]
  if (!active.fallen || !raiseSites(c, active.id).includes(hexId)) return c
  const next = clone(c)
  const me = next.players[next.activePlayerIndex]
  const fallen = me.fallen!
  const points = returningPoints(fallen.points)
  next.armies.push({ playerId: me.id, hexId, points, movedThisTurn: true })
  delete me.fallen
  const by = fallen.by ? next.players.find((p) => p.id === fallen.by)! : null
  if (by) me.allyOf = by.id
  const hex = findHex(next, hexId)!
  addLog(
    next,
    'reinforce',
    `${me.name} raises a new army of ${points} points at ${placeName(next, hex, me.id)}${by ? `, allied with ${by.name} until the Winter` : ''}.`,
    {
      hexId,
      players: by ? [me.id, by.id] : [me.id],
      story: {
        headline: by ? `${me.name} Bends the Knee` : `${me.name} Takes the Field Again`,
        story: by
          ? 'The survivors were given terms: their lives, their banners, and a place in the line beside the ones who broke them.'
          : 'Word went round the taverns and the barracks, and enough of the old companies answered to march again.',
        effect: `A new army of ${points} points, half of the ${fallen.points} that were lost${by ? `. ${me.name} and ${by.name} will not fight each other until the Winter, and each marches through the other's land without taking it` : ''}.`,
        source: 'PROPOSALS.md P5, approved 2026-12-19; p43 temporary alliance',
      },
    },
  )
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
  // a Fleets and Foundries fleet musters instead (F4)
  if (c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter || c.economy) return c
  const active = c.players[c.activePlayerIndex]
  if (active.id !== playerId) return c
  const army = findArmy(c, playerId)
  // a destroyed army cannot be reinforced (raising it again is open: see destroyArmy)
  if (!army || active.warChest < REINFORCE_COST || army.points + REINFORCE_STEP > MAX_POINTS) return c
  const next = clone(c)
  const player = next.players.find((p) => p.id === playerId)!
  const nextArmy = findArmy(next, playerId)!
  player.warChest -= REINFORCE_COST
  nextArmy.points += REINFORCE_STEP
  addLog(
    next,
    'reinforce',
    `${player.name} spends ${REINFORCE_COST} WC to reinforce: army now ${nextArmy.points} pts, ${player.warChest} WC left.`,
  )
  return next
}

// ---- Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md; the rules themselves are in fleets.ts)

const playerOf = (c: Campaign, id: string) => c.players.find((p) => p.id === id)!

/** Where a land or sea hex is, as the gazette names it: a sea hex by the nearest land. */
export function fleetPlace(c: Campaign, id: string, realm?: string): string {
  const land = findHex(c, id)
  if (land) return placeName(c, land, realm)
  const here = cellAt(c, id)
  if (!here || !c.hexes.length) return 'the open sea'
  const near = c.hexes.reduce((a, b) => (hexDistance(a, here) <= hexDistance(b, here) ? a : b))
  return `the waters off ${placeName(c, near, realm)}`
}

/** Dystopian Wars' Engagement Scale for a battlefleet (F2): Small under 1250 points, Standard from 1250. */
export function dwScale(points: number): string {
  return points < 1250 ? 'Small engagement' : 'Standard engagement'
}

/** F7: the game a stage is fought in. */
const navalStage = (stage: PendingBattle['stage']) => stage === 'naval' || stage === 'sea'

/**
 * F2-F7: a fleet marches or sails one hex, onto land or sea. An enemy fleet there means battle. Claude's
 * reading: one fleet to a hex, as one army to a tile in the open war.
 */
function moveFleet(c: Campaign, destId: string, armyId?: string): Campaign {
  const active = c.players[c.activePlayerIndex]
  const fleet = armyId ? findFleet(c, armyId) : fleetsOf(c, active.id).find((f) => !f.movedThisTurn)
  if (!fleet || fleet.playerId !== active.id || fleet.movedThisTurn || !distanceOk(c, fleet.hexId, destId)) return c
  const other = c.armies.find((a) => a.hexId === destId)
  if (other && (other.playerId === active.id || allied(c, active.id, other.playerId))) return c
  const next = clone(c)
  const me = next.players[next.activePlayerIndex]
  const mine = findFleet(next, fleet.id!)!
  if (other) {
    callFleetBattle(next, destId, mine, findFleet(next, other.id!)!, fleet.hexId)
    return next
  }
  const from = fleet.hexId
  mine.hexId = destId
  mine.movedThisTurn = true
  if (isSea(next, destId)) {
    addLog(next, 'move', `${me.name}'s fleet sails to ${fleetPlace(next, destId, me.id)}.`, { hexId: destId, players: [me.id] })
    return next
  }
  const destHex = findHex(next, destId)!
  const landing = isLanding(next, from, destId) ? 'lands at' : 'marches to'
  if (destHex.owner && destHex.owner !== me.id && allied(next, me.id, destHex.owner)) {
    const ally = playerOf(next, destHex.owner)
    addLog(next, 'move', `${me.name}'s fleet ${landing} ${placeName(next, destHex, ally.id)}, the land of their ally ${ally.name}.`, { hexId: destId, players: [me.id, ally.id] })
  } else if (destHex.owner !== me.id) takeTile(next, me, destHex)
  else addLog(next, 'move', `${me.name}'s fleet ${landing} ${placeName(next, destHex, me.id)}.`, { hexId: destId, players: [me.id] })
  return next
}

/**
 * F7: a battle at sea is Dystopian Wars; on land, Warmachine; an attack from the sea on a coastal tile is the
 * water first, then the shore. F9: when one fleet is half as strong again as the other, the weaker defender
 * chooses first; a weaker attacker has chosen to stand by attacking (Claude's reading).
 */
function callFleetBattle(next: Campaign, destId: string, attacker: Army, defender: Army, fromId: string): void {
  const stage: PendingBattle['stage'] = isSea(next, destId) ? 'naval' : isLanding(next, fromId, destId) ? 'sea' : 'land'
  const weaker = underdogOf(attacker, defender)
  next.pendingBattle = {
    hexId: destId,
    attackerId: attacker.playerId,
    defenderId: defender.playerId,
    attackerArmyId: attacker.id,
    defenderArmyId: defender.id,
    fromHexId: fromId,
    stage,
    turnIndex: next.turnIndex,
    round: next.round,
    weather: weatherOnHex(next, destId),
    ...(weaker ? { underdog: { playerId: weaker, choosing: weaker === defender.playerId } } : {}),
  }
  const pb = next.pendingBattle
  const land = findHex(next, destId)
  pb.name = land && !navalStage(stage) ? battleName(next, land) : `The Battle of ${fleetPlace(next, destId)}`.replace('of the waters off', 'off')
  // F6: breaking a blockade of the attacker's harbour is Dystopian Wars' Blockade Run encounter
  if (stage === 'naval') {
    const sea = cellAt(next, destId)!
    const port = landNeighbors(new Map(next.hexes.map((h) => [h.id, h])), sea).find((h) => h.owner === attacker.playerId && isHarbour(next, h))
    if (port) pb.scenario = 'Blockade Run (Dystopian Wars encounter)'
  }
  if (weaker && !pb.underdog!.choosing) setCap(next)
  const a = playerOf(next, attacker.playerId)
  const d = playerOf(next, defender.playerId)
  if (pb.underdog?.choosing) {
    const ways = stage === 'naval' ? 'stand or try to slip away' : 'stand or flee'
    addLog(next, 'battle', `${a.name}'s fleet comes against ${d.name}'s at ${fleetPlace(next, destId, d.id)}. ${d.name}'s fleet is much the weaker (${fleetValue(defender)} against ${fleetValue(attacker)}): it may ${ways}.`, { hexId: destId, players: [a.id, d.id] })
    return
  }
  announceStage(next)
}

/** F9 Stand: the stronger side fields at most half as much again as the weaker side's points of the game fought. */
function setCap(next: Campaign): void {
  const pb = next.pendingBattle!
  if (!pb.underdog) return
  const weak = findFleet(next, pb.underdog.playerId === pb.attackerId ? pb.attackerArmyId! : pb.defenderArmyId!)!
  const pts = navalStage(pb.stage) ? (weak.dw ?? 0) : weak.points
  pb.underdog.cap = Math.floor(pts * UNDERDOG_RATIO)
}

/** The battle (or this stage of it) is called: the gazette and the record of the game to be played. */
function announceStage(next: Campaign): void {
  const pb = next.pendingBattle!
  const a = playerOf(next, pb.attackerId)
  const d = playerOf(next, pb.defenderId)
  const af = findFleet(next, pb.attackerArmyId!)!
  const df = findFleet(next, pb.defenderArmyId!)!
  const naval = navalStage(pb.stage)
  const pts = naval ? Math.min(af.dw ?? 0, df.dw ?? 0) : Math.min(af.points, df.points)
  const level = naval ? { name: `Dystopian Wars, ${dwScale(pts)}`, points: pts } : { ...encounterForPoints(pts), points: pts }
  const cap = pb.underdog?.cap ? ` ${playerOf(next, pb.underdog.playerId === pb.attackerId ? pb.defenderId : pb.attackerId).name} fields at most ${pb.underdog.cap} points (F9).` : ''
  const kind = pb.stage === 'sea' ? 'The fight for the water comes first; the landing follows if it is won.' : pb.stage === 'shore' ? 'The water is won: now the landing.' : ''
  const land = findHex(next, pb.hexId)
  const story = land
    ? battleCalledStory(next, a, d, land, pb.weather?.kind ?? 'clear', level.name, level.points, next.nextLogId)
    : {
        headline: `Battle Joined at Sea`,
        story: 'Smoke on the horizon at first light, and the signal flags going up along both lines.',
        effect: `${a.name} comes against ${d.name} in ${fleetPlace(next, pb.hexId, d.id)}. ${level.name}, ${level.points} points.`,
      }
  story.effect = `${story.effect} ${kind}${cap}`.trim()
  addLog(next, 'battle', story.effect, {
    hexId: pb.hexId,
    players: [a.id, d.id],
    story,
    battle: { name: pb.name!, attackerId: a.id, defenderId: d.id, weather: pb.weather?.kind ?? 'clear', level: level.name, points: level.points },
  })
}

/**
 * F9: the much weaker defender chooses. Stand: the battle is fought, the stronger side capped. Flee (land):
 * back to an adjacent tile of its own (p27), losing half the defeat penalty and the tile; Mighty Empires'
 * siege (p27) is not in the app. Slip away (sea): a D6 each, and the higher decides whether there is a battle
 * (p33); the attacker always chooses battle when it wins the roll, and ties are rolled again.
 */
function underdogChoice(c: Campaign, choice: 'stand' | 'flee' | 'slip'): Campaign {
  const pb = c.pendingBattle
  if (!pb?.underdog?.choosing) return c
  if (choice === 'flee' && pb.stage === 'naval') return c
  if (choice === 'slip' && pb.stage !== 'naval') return c
  const next = clone(c)
  const b = next.pendingBattle!
  const a = playerOf(next, b.attackerId)
  const d = playerOf(next, b.defenderId)
  const af = findFleet(next, b.attackerArmyId!)!
  const df = findFleet(next, b.defenderArmyId!)!
  b.underdog!.choosing = false
  if (choice === 'flee') {
    const to = fleeHex(next, df)
    if (!to) return c
    const wm = Math.min(LOSS_WM / 2, df.points - MIN_POINTS)
    df.points -= Math.max(0, wm)
    df.hexId = to
    next.pendingBattle = null
    af.hexId = b.hexId
    af.movedThisTurn = true
    const hex = findHex(next, b.hexId)!
    addLog(next, 'move', `${d.name}'s fleet will not stand and falls back to ${placeName(next, findHex(next, to)!, d.id)}: −${Math.max(0, wm)} points (${df.points}).`, { hexId: b.hexId, players: [d.id, a.id] })
    if (hex.owner !== a.id && !(hex.owner && allied(next, hex.owner, a.id))) takeTile(next, a, hex)
    return next
  }
  if (choice === 'slip') {
    let ra = 0
    let rd = 0
    while (ra === rd) {
      ra = 1 + Math.floor(Math.random() * 6)
      rd = 1 + Math.floor(Math.random() * 6)
    }
    if (rd > ra) {
      next.pendingBattle = null
      af.movedThisTurn = true
      addLog(next, 'move', `${d.name}'s fleet slips away from ${a.name}'s at ${fleetPlace(next, b.hexId, d.id)} (D6: ${rd} against ${ra}). There is no battle.`, { hexId: b.hexId, players: [d.id, a.id] })
      return next
    }
    addLog(next, 'move', `${a.name}'s fleet out-sails ${d.name}'s (D6: ${ra} against ${rd}) and brings it to battle.`, { hexId: b.hexId, players: [a.id, d.id] })
  }
  setCap(next)
  announceStage(next)
  return next
}

/**
 * F7-F9: the result of a fleet battle, or of one stage of an attack from the sea. Winner +5 / loser −10
 * Warmachine points on land; +100 / −200 Dystopian Wars points at sea. A side that withdrew everything off
 * the table loses half that (F9); a weaker side that stood and lasted three rounds loses nothing (F9 Mercy
 * Rule). Every battle pays both sides 2 crowns (F8). Claude's readings: a battlefleet does not fall below its
 * 600-point start, as a battlegroup does not fall below 30; a beaten defender at sea falls back to a free sea
 * hex beside it, on land to a free tile of its own (p27), and with neither the fleet is destroyed (p27 rule 4).
 */
function resolveFleetBattle(c: Campaign, side: 'attacker' | 'defender', notes: BattleNotes, withdrew: boolean, mercy: boolean): Campaign {
  const pb = c.pendingBattle!
  if (pb.underdog?.choosing) return c
  const next = clone(c)
  const b = next.pendingBattle!
  const winnerId = side === 'attacker' ? b.attackerId : b.defenderId
  const loserId = side === 'attacker' ? b.defenderId : b.attackerId
  const winner = playerOf(next, winnerId)
  const loser = playerOf(next, loserId)
  const wf = findFleet(next, side === 'attacker' ? b.attackerArmyId! : b.defenderArmyId!)!
  const lf = findFleet(next, side === 'attacker' ? b.defenderArmyId! : b.attackerArmyId!)!
  const naval = navalStage(b.stage)
  // F9 Mercy Rule: only the weaker side that stood
  const spared = mercy && b.underdog?.playerId === loserId
  const gainOf = naval ? WIN_DW : WIN_WM
  const lossOf = spared ? 0 : withdrew ? (naval ? LOSS_DW : LOSS_WM) / 2 : naval ? LOSS_DW : LOSS_WM
  const before = { w: naval ? wf.dw ?? 0 : wf.points, l: naval ? lf.dw ?? 0 : lf.points }
  if (naval) {
    wf.dw = Math.min(MAX_DW, (wf.dw ?? 0) + gainOf)
    lf.dw = Math.max(START_DW, (lf.dw ?? 0) - lossOf)
  } else {
    wf.points = Math.min(MAX_WM, wf.points + gainOf)
    lf.points = Math.max(START_WM, lf.points - lossOf)
  }
  const after = { w: naval ? wf.dw! : wf.points, l: naval ? lf.dw! : lf.points }
  // F8: every battle pays both sides
  winner.warChest += BATTLE_PAY
  loser.warChest += BATTLE_PAY
  winner.battlesWon += 1
  const attackerWon = side === 'attacker'
  const af = findFleet(next, b.attackerArmyId!)!
  af.movedThisTurn = true
  const weather = b.weather?.kind ?? 'clear'
  const name = notes.name?.trim() || b.name || 'The battle'
  const level = naval ? `Dystopian Wars, ${dwScale(Math.min(before.w, before.l))}` : encounterForPoints(Math.min(before.w, before.l)).name
  const battle: BattleRecord = {
    name,
    attackerId: b.attackerId,
    defenderId: b.defenderId,
    winnerId,
    weather,
    level,
    points: Math.min(before.w, before.l),
    attackerCaster: notes.attackerCaster?.trim() || undefined,
    defenderCaster: notes.defenderCaster?.trim() || undefined,
    notes: notes.notes?.trim() || undefined,
  }
  const game = naval ? 'battlefleet' : 'battlegroup'
  const lossText = before.l > after.l ? `${loser.name}'s ${game} −${before.l - after.l} (${after.l})` : `${loser.name}'s ${game} holds at ${after.l}${spared ? ' (it lasted three rounds: Mercy Rule)' : ''}`
  const pay = `Both sides +${BATTLE_PAY} gc.`
  let fell = ''

  if (b.stage === 'sea' && attackerWon) {
    // F7: the water is won; the landing is fought next, on the tile
    addLog(next, 'battle', `${name}: ${winner.name} wins the water. ${winner.name}'s battlefleet +${after.w - before.w} (${after.w}); ${lossText}. ${pay}`, {
      hexId: b.hexId,
      players: [winnerId, loserId],
      battle,
      story: { headline: 'The Water Is Won', story: 'The covering fleet is broken up. The boats are going in.', effect: `${winner.name} wins the fight for the water. The landing follows.` },
    })
    b.stage = 'shore'
    b.name = battleName(next, findHex(next, b.hexId)!)
    if (b.underdog) setCap(next)
    announceStage(next)
    return next
  }

  next.pendingBattle = null
  const hex = findHex(next, b.hexId)
  if (attackerWon) {
    // the defender falls back, or is destroyed; the attacker takes the hex
    const to = retreatFrom(next, lf, b.hexId)
    if (to) {
      lf.hexId = to
      fell = ` ${loser.name}'s fleet falls back to ${fleetPlace(next, to, loser.id)}.`
    } else {
      next.armies = next.armies.filter((a) => a !== lf)
      fell = ` With nowhere to fall back to, ${loser.name}'s fleet is destroyed.`
    }
    wf.hexId = b.hexId
    if (hex && !(hex.owner && hex.owner !== winnerId && allied(next, hex.owner, winnerId))) {
      const held = hex.owner
      hex.owner = winnerId
      discover(hex)
      if (held !== winnerId) fell += ` ${placeName(next, hex, winnerId).replace(/^the/, 'The')} is ${winner.name}'s.`
    }
  } else {
    // a beaten attacker stays where it came from (p27 rule 2); from the sea, only its battlefleet lost (ruling 13)
    fell = ` ${loser.name}'s fleet is thrown back to ${fleetPlace(next, lf.hexId, loser.id)}.`
  }
  const story =
    hex && !naval
      ? battleWonStory(next, winner, loser, hex, weather, name, { winnerPoints: after.w, winnerGain: after.w - before.w, loserPoints: after.l, loserLoss: before.l - after.l, retreat: null }, next.nextLogId)
      : { headline: `The Sea Is ${winner.name}'s`, story: 'By dusk one line of ships still held its course, and the other was making for home.', effect: '' }
  story.effect = `${name}: ${winner.name} over ${loser.name}${withdrew ? `, who withdrew from the table` : ''}. ${winner.name}'s ${game} +${after.w - before.w} (${after.w}); ${lossText}.${fell} ${pay}`
  addLog(next, 'battle', story.effect, { hexId: b.hexId, players: [winnerId, loserId], story, battle })
  return next
}

/**
 * F3 upkeep: 1 crown a round for each fleet past the first, in place of the open war's 1 per 25 points.
 * What happens when a realm cannot pay is not decided: the shortfall is recorded and the chest stays at 0.
 */
function fleetUpkeep(c: Campaign): void {
  for (const p of c.players) {
    const income = revenue(c, p)
    const upkeep = UPKEEP_PER_EXTRA_FLEET * Math.max(0, fleetsOf(c, p.id).length - 1)
    const net = income - upkeep
    p.warChest += net
    if (p.warChest < 0) {
      addLog(c, 'income', `${p.name}: +${income} income − ${upkeep} upkeep, ${-p.warChest} gc short (undecided what that costs). Chest 0.`, { players: [p.id] })
      p.warChest = 0
    } else addLog(c, 'income', `${p.name}: +${income} income − ${upkeep} upkeep = ${net >= 0 ? '+' : ''}${net} gc (now ${p.warChest}).`, { players: [p.id] })
  }
}

/**
 * The Winter in a Fleets and Foundries campaign: Mighty Empires' harbour bonus, +1 for each fleet marker in a
 * harbour of its own realm (p42, ruling 4); mercenaries leave (F10, p45); the year's building starts afresh
 * (p46 construction limit).
 */
function fleetWinter(next: Campaign): void {
  for (const p of next.players) {
    p.buildsThisYear = 0
    const inPort = fleetsOf(next, p.id).filter((f) => {
      const h = findHex(next, f.hexId)
      return !!h && h.owner === p.id && isHarbour(next, h) && !blockadedBy(next, h)
    }).length
    if (inPort) {
      p.warChest += inPort
      addLog(next, 'income', `${p.name} winters ${inPort} fleet${inPort === 1 ? '' : 's'} in harbour: +${inPort} gc (now ${p.warChest}).`, { players: [p.id] })
    }
  }
  for (const f of next.armies) {
    if (!f.mercs) continue
    const p = playerOf(next, f.playerId)
    f.points = Math.max(START_WM, f.points - f.mercs)
    addLog(next, 'system', `${p.name}'s mercenaries are paid off for the Winter: −${f.mercs} points (${f.points}).`, { players: [p.id] })
    f.mercs = undefined
  }
}

/**
 * F4: a fleet buys points of one row of the muster table, where it stands. It must not have marched this turn,
 * and buying ends its move (Claude's reading: a fleet may buy more than once while it stands). A fleet past
 * the realm's limit (one per city, F3) cannot buy.
 */
function muster(c: Campaign, armyId: string, kind: Muster, points: number): Campaign {
  if (c.economy !== 'fleets' || c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  const active = c.players[c.activePlayerIndex]
  const fleet = findFleet(c, armyId)
  if (!fleet || fleet.playerId !== active.id || (fleet.movedThisTurn && !fleet.mustered)) return c
  if (!Number.isInteger(points) || points <= 0) return c
  const hex = findHex(c, fleet.hexId)
  if (!hex || !musterAt(c, hex, active.id).includes(kind)) return c
  const order = fleetsOf(c, active.id).indexOf(fleet)
  if (order >= fleetLimit(c, active.id)) return c
  const game = MUSTER[kind].game
  const room = game === 'wm' ? MAX_WM - fleet.points : MAX_DW - (fleet.dw ?? 0)
  if (points > room) return c
  const cost = priceOf(game, points)
  if (cost > active.warChest) return c
  const next = clone(c)
  const me = next.players[next.activePlayerIndex]
  const f = findFleet(next, armyId)!
  me.warChest -= cost
  if (game === 'wm') f.points += points
  else f.dw = (f.dw ?? 0) + points
  if (kind === 'mercenaries') f.mercs = (f.mercs ?? 0) + points
  f.movedThisTurn = true
  f.mustered = true
  addLog(next, 'income', `${me.name}'s fleet musters at ${placeName(next, hex, me.id)}: ${MUSTER[kind].label.toLowerCase()}, ${points} points for ${cost} gc (now ${me.warChest}).`, { hexId: hex.id, players: [me.id] })
  return next
}

/**
 * Mighty Empires p46, Construction: raise a village or barren tile to a fortress, or a village to a city
 * (construction.ts). A city next to another of the realm's cities joins it, and its walls grow round both.
 */
function raise(c: Campaign, playerId: string, hexId: string, to: Raise): Campaign {
  const hex = findHex(c, hexId)
  if (!hex || cannotRaise(c, playerId, hex, to)) return c
  const next = clone(c)
  const p = playerOf(next, playerId)
  const h = findHex(next, hexId)!
  const cost = raiseCost(h, to)!
  const from = h.settlement
  p.warChest -= cost
  if (to === 'fortress') p.buildsThisYear = (p.buildsThisYear ?? 0) + 1
  h.settlement = to
  Object.assign(h, toShow(h, to))
  addLog(next, 'income', `${p.name} raises the ${from} at ${placeName(next, h, p.id)} to a ${to}: −${cost} gc (now ${p.warChest}).`, { hexId, players: [p.id] })
  return next
}

/** F5: a work is built in the Winter's construction phase (p46), by any player, within the forest limit. */
function build(c: Campaign, playerId: string, hexId: string, work: Work): Campaign {
  if (c.economy !== 'fleets' || c.status !== 'active' || c.winter !== 'winter') return c
  const hex = findHex(c, hexId)
  if (!hex || !c.players.some((p) => p.id === playerId) || canBuild(c, playerId, hex, work)) return c
  const next = clone(c)
  const p = playerOf(next, playerId)
  const h = findHex(next, hexId)!
  p.warChest -= WORKS[work].cost
  p.buildsThisYear = (p.buildsThisYear ?? 0) + 1
  if (!h.owner) takeTile(next, p, h)
  h.works = { ...h.works, ...(work === 'mine' ? { mine: { paysFrom: next.round } } : { [work]: true }) }
  addLog(next, 'income', `${p.name} builds a ${WORKS[work].label} at ${placeName(next, h, p.id)}: −${WORKS[work].cost} gc (now ${p.warChest}).`, { hexId, players: [p.id] })
  return next
}

/**
 * F3: a new fleet, 30 and 600 points, is commissioned at the capital for 15 crowns, up to one fleet for each
 * city held (at most 4). Claude's reading: it is commissioned on its player's turn and moves from the next.
 */
function commission(c: Campaign): Campaign {
  if (c.economy !== 'fleets' || c.status !== 'active' || c.phase !== 'play' || c.pendingBattle || c.winter) return c
  const active = c.players[c.activePlayerIndex]
  const capital = findHex(c, active.capitalHexId)
  if (!capital || capital.owner !== active.id || capital.razed) return c
  if (fleetsOf(c, active.id).length >= fleetLimit(c, active.id)) return c
  if (active.warChest < COMMISSION_COST || c.armies.some((a) => a.hexId === capital.id)) return c
  const next = clone(c)
  const me = next.players[next.activePlayerIndex]
  me.warChest -= COMMISSION_COST
  const n = Math.max(0, ...next.armies.filter((a) => a.playerId === me.id).map((a) => Number(a.id?.split('-f')[1] ?? 0))) + 1
  next.armies.push({ id: `${me.id}-f${n}`, playerId: me.id, hexId: capital.id, points: START_WM, dw: START_DW, movedThisTurn: true })
  addLog(next, 'income', `${me.name} commissions a new fleet at the capital: ${START_WM} and ${START_DW} points for ${COMMISSION_COST} gc (now ${me.warChest}).`, { hexId: capital.id, players: [me.id] })
  return next
}


export function campaignReducer(state: Campaign | null, action: Action): Campaign | null {
  switch (action.type) {
    case 'START':
      return createCampaign(action.config)
    case 'RESET':
      return null
    case 'MOVE':
      return state ? moveArmy(state, action.hexId, action.armyId) : state
    case 'UNDERDOG':
      return state ? underdogChoice(state, action.choice) : state
    case 'MUSTER':
      return state ? muster(state, action.armyId, action.muster, action.points) : state
    case 'BUILD':
      return state ? build(state, action.playerId, action.hexId, action.work) : state
    case 'RAISE':
      return state ? raise(state, action.playerId, action.hexId, action.to) : state
    case 'COMMISSION':
      return state ? commission(state) : state
    case 'CONTEST':
      return state ? contestClaim(state, action.playerId) : state
    case 'ALLOW_CLAIM':
      return state ? allowClaim(state) : state
    case 'RESOLVE_BATTLE':
      return state ? resolveBattle(state, action.winner, action.record, action.withdrew, action.mercy) : state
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
    case 'RAISE_ARMY':
      return state ? raiseArmy(state, action.hexId) : state
    default:
      return state
  }
}

export interface Standing {
  player: Player
  /** None once the army has been destroyed. */
  army?: Army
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
      (b.army?.points ?? 0) - (a.army?.points ?? 0) ||
      b.player.battlesWon - a.player.battlesWon,
  )
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
}
