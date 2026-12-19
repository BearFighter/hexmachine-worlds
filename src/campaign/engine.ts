import type { Army, Campaign, Hex, LogKind, Player, SetupConfig } from './types'
import { generateMap, hexDistance, hexId, neighborCoords } from './map'
import { TERRAIN } from './data'

export type Action =
  | { type: 'START'; config: SetupConfig }
  | { type: 'RESET' }
  | { type: 'MOVE'; hexId: string }
  | { type: 'RESOLVE_BATTLE'; winner: 'attacker' | 'defender' }
  | { type: 'END_TURN' }
  | { type: 'REINFORCE'; playerId: string }

export const MIN_POINTS = 30
export const MAX_POINTS = 100
export const REINFORCE_STEP = 5
export const REINFORCE_COST = 5
export const WIN_BONUS = 5
export const LOSS_PENALTY = 10

const COLS = 8
const ROWS = 6

export function findHex(c: Campaign, id: string): Hex | undefined {
  return c.hexes.find((h) => h.id === id)
}

export function findArmy(c: Campaign, playerId: string): Army {
  return c.armies.find((a) => a.playerId === playerId)!
}

function addLog(c: Campaign, kind: LogKind, text: string): void {
  c.log.unshift({ id: c.nextLogId++, round: c.round, turn: c.turnIndex, kind, text })
  if (c.log.length > 300) c.log.length = 300
}

function clone(c: Campaign): Campaign {
  return {
    ...c,
    players: c.players.map((p) => ({ ...p })),
    armies: c.armies.map((a) => ({ ...a })),
    hexes: c.hexes.map((h) => ({ ...h })),
    log: [...c.log],
    pendingBattle: c.pendingBattle ? { ...c.pendingBattle } : null,
  }
}

function playerName(c: Campaign, id: string): string {
  return c.players.find((p) => p.id === id)?.name ?? 'Unknown'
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

export function createCampaign(config: SetupConfig): Campaign {
  const seed = config.seed ?? Math.floor(Math.random() * 0x7fffffff)
  const { hexes, starts } = generateMap(COLS, ROWS, seed)
  const players: Player[] = [
    {
      id: 'p1',
      name: config.player1Name.trim() || 'Player 1',
      faction: config.player1Faction,
      warChest: 0,
      battlesWon: 0,
      capitalHexId: hexId(starts[0].col, starts[0].row),
    },
    {
      id: 'p2',
      name: config.player2Name.trim() || 'Player 2',
      faction: config.player2Faction,
      warChest: 0,
      battlesWon: 0,
      capitalHexId: hexId(starts[1].col, starts[1].row),
    },
  ]

  // Each realm is its capital plus the surrounding tiles (Mighty Empires).
  players.forEach((player, i) => {
    const start = starts[i]
    const realm = new Set<string>([hexId(start.col, start.row)])
    for (const n of neighborCoords(start.col, start.row, COLS, ROWS)) realm.add(hexId(n.col, n.row))
    for (const hex of hexes) {
      if (realm.has(hex.id)) hex.owner = player.id
    }
  })

  const campaign: Campaign = {
    version: 2,
    id: `c${Date.now().toString(36)}`,
    createdAt: Date.now(),
    seed,
    cols: COLS,
    rows: ROWS,
    rounds: config.rounds,
    round: 1,
    turnIndex: 0,
    firstPlayerIndex: 0,
    activePlayerIndex: 0,
    players,
    hexes,
    armies: players.map((p, i) => ({
      playerId: p.id,
      hexId: hexId(starts[i].col, starts[i].row),
      points: 30,
      movedThisTurn: false,
    })),
    log: [],
    nextLogId: 1,
    pendingBattle: null,
    status: 'active',
  }

  addLog(
    campaign,
    'system',
    `Campaign begins: ${players[0].name} (${players[0].faction}) vs ${players[1].name} (${players[1].faction}) on an ${COLS}×${ROWS} hex map.`,
  )
  for (const player of players) {
    const size = hexes.filter((h) => h.owner === player.id).length
    addLog(campaign, 'system', `${player.name}'s realm: capital plus surroundings, ${size} hexes.`)
  }
  addLog(campaign, 'system', 'Each army starts at 30 points (Recon).')
  rollFirstPlayer(campaign)
  campaign.activePlayerIndex = campaign.firstPlayerIndex
  return campaign
}

function moveArmy(c: Campaign, destId: string): Campaign {
  if (c.status !== 'active' || c.pendingBattle) return c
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
    }
    addLog(
      next,
      'battle',
      `${active.name} marches into the ${TERRAIN[destHex.terrain].label.toLowerCase()} and engages ${playerName(next, enemyArmy.playerId)}. A battle must be fought.`,
    )
    return next
  }

  activeArmy.hexId = destId
  activeArmy.movedThisTurn = true
  if (destHex.owner !== active.id) {
    const previousOwner = destHex.owner ? playerName(next, destHex.owner) : null
    destHex.owner = active.id
    addLog(
      next,
      'conquest',
      `${active.name} takes the ${TERRAIN[destHex.terrain].label.toLowerCase()}${previousOwner ? ` from ${previousOwner}` : ''}.`,
    )
  } else {
    addLog(next, 'move', `${active.name} regroups in the ${TERRAIN[destHex.terrain].label.toLowerCase()}.`)
  }
  return next
}

function findRetreatHex(c: Campaign, loserId: string, battleHexId: string): string | null {
  const battleHex = findHex(c, battleHexId)!
  const occupied = new Set(c.armies.map((a) => a.hexId))
  const candidates = neighborCoords(battleHex.col, battleHex.row, c.cols, c.rows)
    .map(({ col, row }) => c.hexes.find((h) => h.col === col && h.row === row)!)
    .filter((h) => !occupied.has(h.id))
  const owned = candidates.filter((h) => h.owner === loserId)
  if (owned.length) return owned[0].id
  const unowned = candidates.filter((h) => h.owner === null)
  if (unowned.length) return unowned[0].id
  if (candidates.length) return candidates[0].id
  return null
}

function resolveBattle(c: Campaign, side: 'attacker' | 'defender'): Campaign {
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

  hex.owner = winnerId

  winner.battlesWon += 1
  next.pendingBattle = null

  const retreatHex = retreatId ? findHex(next, retreatId) : null
  const winnerGain = winnerArmy.points - winnerBefore
  const loserLoss = loserBefore - loserArmy.points
  addLog(
    next,
    'battle',
    `${winner.name} wins the battle at the ${TERRAIN[hex.terrain].label.toLowerCase()}! ${winner.name} +${winnerGain} pts (${winnerArmy.points}), ${loser.name} ${loserLoss > 0 ? `−${loserLoss} pts (${loserArmy.points})` : 'was already at the 30-point floor'}.${retreatHex ? ` ${loser.name} retreats to the ${TERRAIN[retreatHex.terrain].label.toLowerCase()}.` : ''}`,
  )
  return next
}

function runUpkeep(c: Campaign): void {
  for (const player of c.players) {
    const army = findArmy(c, player.id)
    const income = c.hexes
      .filter((h) => h.owner === player.id)
      .reduce((sum, h) => sum + TERRAIN[h.terrain].income, 0)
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

function endTurn(c: Campaign): Campaign {
  if (c.status !== 'active' || c.pendingBattle) return c
  const next = clone(c)
  const count = next.players.length
  const nextIndex = (next.activePlayerIndex + 1) % count
  next.turnIndex += 1
  if (nextIndex === next.firstPlayerIndex) {
    next.round += 1
    if (next.round > next.rounds) {
      next.status = 'finished'
      addLog(next, 'system', `The campaign is over after ${next.rounds} rounds.`)
      return next
    }
    addLog(next, 'system', `Round ${next.round} begins.`)
    rollFirstPlayer(next)
    next.activePlayerIndex = next.firstPlayerIndex
    runUpkeep(next)
  } else {
    next.activePlayerIndex = nextIndex
  }
  next.armies.forEach((a) => {
    a.movedThisTurn = false
  })
  return next
}

function reinforce(c: Campaign, playerId: string): Campaign {
  if (c.status !== 'active' || c.pendingBattle) return c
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
      return state ? resolveBattle(state, action.winner) : state
    case 'END_TURN':
      return state ? endTurn(state) : state
    case 'REINFORCE':
      return state ? reinforce(state, action.playerId) : state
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
