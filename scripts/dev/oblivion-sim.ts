// Plays whole Oblivion campaigns (2-4 players) through the rules and reports how they run.
// npx tsx scripts/dev/oblivion-sim.ts [runs]
// The players march the way a group at a table would: everyone the scenario needs goes to its tile.
import { campaignReducer, createCampaign, findArmy } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { marchDistances, missionAt, objectiveOf, sameSide, SCENARIOS } from '../../src/campaign/oblivion'
import type { Campaign } from '../../src/campaign/types'

const runs = Number(process.argv[2] ?? 20)
const only = process.argv[3] ? process.argv[3].split(",").map(Number) : [2, 3, 4]
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)

function step(c: Campaign, fromId: string, toId: string, me: string): string | null {
  if (fromId === toId) return null
  // round allies (who cannot be fought) and round any enemy who is not at the scenario's tile
  const blocked = new Set(c.armies.filter((a) => a.playerId !== me && (sameSide(c, a.playerId, me) || a.hexId !== toId)).map((a) => a.hexId))
  const open = c.hexes.filter((h) => !blocked.has(h.id) || h.id === toId)
  const d = marchDistances(open, toId)
  const here = c.hexes.find((h) => h.id === fromId)!
  let best: string | null = null
  for (const h of open) {
    if (Math.max(Math.abs(h.q - here.q), Math.abs(h.r - here.r), Math.abs(h.q + h.r - here.q - here.r)) !== 1) continue
    if (blocked.has(h.id)) continue
    if (d.has(h.id) && (best === null || d.get(h.id)! < d.get(best)!)) best = h.id
  }
  return best
}

for (const players of only) {
  const rounds: number[] = [], missions: number[] = [], onTheWay: number[] = [], cost: number[] = [], ms: number[] = []
  const tierRounds: number[][] = [[], [], [], [], []]
  const gWins: number[] = []
  let stuck = 0
  for (let run = 0; run < runs; run++) {
    const t0 = Date.now()
    let c = createCampaign({
      players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
      rounds: 10,
      unusedCapitals: 'unexplored',
      seed: 1000 + run * 7919 + players,
    })
    ms.push(Date.now() - t0)
    const o0 = c.oblivion!
    // how equal the layout is: difference in march to the first objective and to the finale
    const caps = c.players.map((p) => marchDistances(c.hexes, p.capitalHexId))
    const fin = caps.map((m) => m.get(o0.sites.gateway)!)
    cost.push(Math.max(...fin) - Math.min(...fin))
    let lastTier = 1, tierStart = 1, guard = 0
    while (c.status === 'active' && guard++ < 4000) {
      if (c.oblivion!.tier !== lastTier) {
        tierRounds[lastTier - 1].push(c.round - tierStart + 1)
        lastTier = c.oblivion!.tier
        tierStart = c.round
      }
      if (c.winter) { c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!; continue }
      if (c.pendingBattle) { c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: Math.random() < 0.5 ? 'attacker' : 'defender' })!; continue }
      const me = c.players[c.activePlayerIndex]
      const army = findArmy(c, me.id)
      // the scenario the table plays next: the first player in order who still has one to play
      const lead = c.players.find((p) => objectiveOf(c, p.id))
      const target = lead ? objectiveOf(c, lead.id)!.hexId : null
      const wanted = lead && target && (lead.id === me.id || !!missionAt(c, target, me.id, lead.id))
      if (wanted && !army.movedThisTurn) {
        const to = step(c, army.hexId, target!, me.id)
        if (to) c = campaignReducer(c, { type: 'MOVE', hexId: to })!
        if (c.pendingBattle) continue
      }
      c = campaignReducer(c, { type: 'END_TURN' })!
    }
    if (c.status !== 'finished') { stuck++; continue }
    tierRounds[4].push(c.round - tierStart + 1)
    rounds.push(c.round)
    const fought = c.log.filter((e) => e.battle?.winnerId)
    missions.push(fought.filter((e) => e.battle!.mission).length)
    onTheWay.push(fought.filter((e) => !e.battle!.mission).length)
    gWins.push(c.oblivion!.winner === 'guardian' ? 1 : 0)
  }
  console.log(
    `players ${players}: land ${SCENARIOS.length + players} | rounds to finish ${mean(rounds).toFixed(1)} (most ${Math.max(...rounds)}) | scenarios played ${mean(missions).toFixed(1)} | battles on the way ${mean(onTheWay).toFixed(1)} | rounds per tier ${tierRounds.map((t) => mean(t).toFixed(1)).join(' / ')} | finale march differs by ${mean(cost).toFixed(2)} | guardians win ${(mean(gWins) * 100).toFixed(0)}% | not finished ${stuck} | set-up ${mean(ms).toFixed(0)} ms (most ${Math.max(...ms)})`,
  )
}
