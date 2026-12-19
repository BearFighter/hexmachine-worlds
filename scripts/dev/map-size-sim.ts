/**
 * How big should the map be? Plays whole campaigns through the real rules (campaignReducer) at different
 * map sizes and counts who ever fights whom. Damon, 2026-12-19: "In a 10 player campaign you need to have
 * each player fight each other once", in 10 to 12 sessions.
 *
 *   npx tsx scripts/dev/map-size-sim.ts [campaigns per row, default 20] [players, e.g. 2,4,8] [hexes per player, e.g. 3,4]
 *
 * Two ways of playing bracket what a real table does:
 *   hunter  - every army marches straight at the nearest enemy army it has not fought yet (the most
 *             meetings the map allows)
 *   settler - an army takes free land beside it first, and fights only when an enemy army is beside it
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { campaignReducer, createCampaign } from '../../src/campaign/engine'
import { hexDistance } from '../../src/campaign/map'
import type { Campaign, Hex } from '../../src/campaign/types'

type Style = 'hunter' | 'settler'
const mean = (l: number[]) => l.reduce((s, x) => s + x, 0) / l.length
const RUNS = Number(process.argv[2] ?? 20)
const PLAYERS = (process.argv[3] ?? '2,4,6,10,14,20').split(',').map(Number)
const SIZES = (process.argv[4] ?? '3,4,5,7,10,20').split(',').map(Number)

function play(players: number, perPlayer: number, rounds: number, style: Style, seed: number) {
  let c: Campaign = createCampaign(
    {
      players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
      rounds,
      unusedCapitals: 'unexplored',
      seed,
    } as never,
    perPlayer,
  )
  const land = c.hexes.length
  const met = new Set<string>()
  const fights = new Map<string, number>()
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const beside = (h: Hex) => c.hexes.filter((o) => hexDistance(o, h) === 1)
  let firstBattleRound = 0
  let fullRound = 0
  let capitalsFallen = 0
  for (let guard = 0; guard < 5000 && c.status === 'active'; guard++) {
    if (c.winter) {
      c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!
      continue
    }
    if (c.pendingBattle) {
      const { attackerId, defenderId } = c.pendingBattle
      met.add([attackerId, defenderId].sort().join('|'))
      for (const p of [attackerId, defenderId]) fights.set(p, (fights.get(p) ?? 0) + 1)
      if (!firstBattleRound) firstBattleRound = c.round
      c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: Math.random() < 0.5 ? 'attacker' : 'defender', record: {} } as never)!
      continue
    }
    if (!fullRound && c.hexes.every((h) => h.owner)) fullRound = c.round
    const me = c.players[c.activePlayerIndex]
    const army = c.armies.find((a) => a.playerId === me.id)!
    const here = c.hexes.find((h) => h.id === army.hexId)!
    const around = beside(here)
    const foeAt = (h: Hex) => c.armies.find((a) => a.playerId !== me.id && a.hexId === h.id)
    let dest: Hex | undefined
    if (!army.movedThisTurn) {
      const fresh = (id: string) => !met.has([me.id, id].sort().join('|'))
      if (style === 'hunter') {
        // nearest enemy army not yet fought; any enemy once all have been fought
        const foes = c.armies.filter((a) => a.playerId !== me.id)
        const wanted = foes.some((a) => fresh(a.playerId)) ? foes.filter((a) => fresh(a.playerId)) : foes
        // breadth-first over land from each target, so the march goes round the sea
        const dist = new Map<string, number>()
        const queue: Hex[] = []
        for (const a of wanted) {
          dist.set(a.hexId, 0)
          queue.push(c.hexes.find((h) => h.id === a.hexId)!)
        }
        for (let i = 0; i < queue.length; i++)
          for (const n of beside(queue[i]))
            if (!dist.has(n.id)) {
              dist.set(n.id, dist.get(queue[i].id)! + 1)
              queue.push(n)
            }
        dest = around
          .filter((h) => dist.has(h.id))
          .sort((a, b) => dist.get(a.id)! - dist.get(b.id)! || Math.random() - 0.5)[0]
      } else {
        const free = around.filter((h) => !h.owner && !foeAt(h))
        const foes = around.filter((h) => foeAt(h))
        const theirs = around.filter((h) => h.owner && h.owner !== me.id && !foeAt(h))
        const pick = (l: Hex[]) => l[Math.floor(Math.random() * l.length)]
        dest = free.length ? pick(free) : foes.length ? pick(foes) : theirs.length ? pick(theirs) : pick(around)
      }
    }
    if (dest) {
      const after = campaignReducer(c, { type: 'MOVE', hexId: dest.id })!
      if (after !== c) {
        c = after
        if (c.pendingBattle) continue
      }
    }
    c = campaignReducer(c, { type: 'END_TURN' })!
  }
  void byId
  void capitalsFallen
  const pairs = (players * (players - 1)) / 2
  const opp = c.players.map((p) => [...met].filter((m) => m.split('|').includes(p.id)).length)
  return {
    land,
    metShare: met.size / pairs,
    oppMean: opp.reduce((s, x) => s + x, 0) / players,
    oppMin: Math.min(...opp),
    idle: c.players.filter((p) => !fights.get(p.id)).length / players,
    fightsEach: [...fights.values()].reduce((s, x) => s + x, 0) / players,
    firstBattleRound: firstBattleRound || rounds + 1,
    held: c.hexes.filter((h) => h.owner).length / land,
    fullRound: fullRound || rounds + 1,
    capitalLost: c.players.filter((p) => c.hexes.find((h) => h.id === p.capitalHexId)?.owner !== p.id).length / players,
    most: Math.max(...c.players.map((p) => c.hexes.filter((h) => h.owner === p.id).length)),
    least: Math.min(...c.players.map((p) => c.hexes.filter((h) => h.owner === p.id).length)),
    points: mean(c.armies.map((a) => a.points)),
    chest: mean(c.players.map((p) => p.warChest)),
  }
}

console.log(`campaigns per row: ${RUNS}. "met" = share of all pairs of players that fought at least once.`)
for (const rounds of [10, 12])
  for (const style of ['hunter', 'settler'] as Style[]) {
    console.log(`\n== ${rounds} rounds, ${style} ==`)
    console.log('players  hexes/player  land  met%  opponents each (mean, least)  battles each  never fought%  first battle (round)  land held%  map full (round)  capitals lost%  hexes most/least  army pts  war chest')
    for (const players of PLAYERS)
      for (const per of SIZES) {
        const r = Array.from({ length: RUNS }, (_, i) => play(players, per, rounds, style, 1000 + i * 7919 + players * 13 + per))
        console.log(
          `${String(players).padStart(7)}  ${String(per).padStart(12)}  ${mean(r.map((x) => x.land)).toFixed(0).padStart(4)}  ${(100 * mean(r.map((x) => x.metShare))).toFixed(0).padStart(4)}  ${mean(r.map((x) => x.oppMean)).toFixed(1).padStart(14)}, ${mean(r.map((x) => x.oppMin)).toFixed(1).padStart(4)}        ${mean(r.map((x) => x.fightsEach)).toFixed(1).padStart(12)}  ${(100 * mean(r.map((x) => x.idle))).toFixed(0).padStart(13)}  ${mean(r.map((x) => x.firstBattleRound)).toFixed(1).padStart(20)}  ${(100 * mean(r.map((x) => x.held))).toFixed(0).padStart(10)}  ${mean(r.map((x) => x.fullRound)).toFixed(1).padStart(16)}  ${(100 * mean(r.map((x) => x.capitalLost))).toFixed(0).padStart(14)}  ${mean(r.map((x) => x.most)).toFixed(1).padStart(8)}/${mean(r.map((x) => x.least)).toFixed(1)}  ${mean(r.map((x) => x.points)).toFixed(0).padStart(8)}  ${mean(r.map((x) => x.chest)).toFixed(0).padStart(9)}`,
        )
      }
  }
