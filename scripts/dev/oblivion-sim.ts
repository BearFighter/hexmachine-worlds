// Plays whole Oblivion campaigns (two players) through the rules and reports how they run.
// npx tsx scripts/dev/oblivion-sim.ts [runs] [players,players]
// Nobody marches: the player to move declares a claim on a tile beside their land. The players here do
// what a group at a table would: claim where a scenario still to be played will be fought, and contest
// any claim that makes one.
import { campaignReducer, createCampaign } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { challengers, claimTargets, missionAt, oblivionLand } from '../../src/campaign/oblivion'

const runs = Number(process.argv[2] ?? 20)
const only = process.argv[3] ? process.argv[3].split(',').map(Number) : [2]
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)

for (const players of only) {
  const rounds: number[] = [], missions: number[] = [], other: number[] = [], taken: number[] = [], neutral: number[] = [], five: number[] = [], ms: number[] = []
  const tierRounds: number[][] = [[], [], [], [], []]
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
    five.push(c.players.filter((p) => c.hexes.filter((h) => h.owner === p.id).length > 4).length)
    let lastTier = 1, tierStart = 1, guard = 0
    while (c.status === 'active' && guard++ < 4000) {
      if (c.oblivion!.tier !== lastTier) {
        tierRounds[lastTier - 1].push(c.round - tierStart + 1)
        lastTier = c.oblivion!.tier
        tierStart = c.round
      }
      if (c.winter) { c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!; continue }
      if (c.pendingBattle) { c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: Math.random() < 0.5 ? 'attacker' : 'defender' })!; continue }
      if (c.pendingClaim) {
        const claim = c.pendingClaim
        const taker = claim.challengers.find((id) => missionAt(c, claim.hexId, claim.claimantId, id)) ?? (Math.random() < 0.5 ? claim.challengers[0] : null)
        c = campaignReducer(c, taker ? { type: 'CONTEST', playerId: taker } : { type: 'ALLOW_CLAIM' })!
        continue
      }
      const me = c.players[c.activePlayerIndex]
      const targets = claimTargets(c, me.id)
      const makes = (h: string) => challengers(c, h, me.id).players.some((id) => missionAt(c, h, me.id, id))
      const to = targets.find(makes) ?? targets[Math.floor(Math.random() * targets.length)]
      if (to) {
        const next = campaignReducer(c, { type: 'MOVE', hexId: to })!
        if (next !== c) { c = next; if (c.pendingBattle || c.pendingClaim) continue }
      }
      c = campaignReducer(c, { type: 'END_TURN' })!
    }
    if (c.status !== 'finished') { stuck++; continue }
    tierRounds[4].push(c.round - tierStart + 1)
    rounds.push(c.round)
    const fought = c.log.filter((e) => e.battle?.winnerId)
    missions.push(fought.filter((e) => e.battle!.mission).length)
    other.push(fought.filter((e) => !e.battle!.mission).length)
    taken.push(c.log.filter((e) => e.kind === 'conquest').length)
    neutral.push(c.hexes.filter((h) => !h.owner).length)
  }
  console.log(
    `players ${players}: land ${oblivionLand(players)} | rounds to finish ${mean(rounds).toFixed(1)} (most ${Math.max(...rounds)}) | scenarios ${mean(missions).toFixed(1)} | other battles ${mean(other).toFixed(1)} | tiles taken unopposed ${mean(taken).toFixed(1)} | neutral at the end ${mean(neutral).toFixed(1)} | realms of five ${mean(five).toFixed(2)} a map | rounds per tier ${tierRounds.map((t) => mean(t).toFixed(1)).join(', ')} | not finished ${stuck}/${runs} | ${mean(ms).toFixed(0)} ms a map`,
  )
}
