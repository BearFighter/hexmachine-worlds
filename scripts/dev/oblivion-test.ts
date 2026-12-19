// Oblivion on the map (2-4 players): the layout and the walk up the scenario tree.
// npx tsx scripts/dev/oblivion-test.ts
import { campaignReducer, createCampaign, findArmy } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { agendaSplitError, allSites, missionAt, objectiveOf, oblivionLand, SCENARIO, zoneCount } from '../../src/campaign/oblivion'
import { hexDistance } from '../../src/campaign/map'
import type { Campaign } from '../../src/campaign/types'

let failed = 0
const check = (ok: boolean, what: string) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
}

check(agendaSplitError(['guardian', 'guardian']) !== null, 'two players must take one Agenda each (p88)')
check(agendaSplitError(['guardian', 'corruptor', 'corruptor']) === null, 'three players: at least one of each (p88)')
check(agendaSplitError(['guardian', 'guardian', 'guardian', 'corruptor']) !== null, 'four players: two of each (p88)')

const make = (n: number, seed: number) =>
  createCampaign({
    players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
    rounds: 10,
    unusedCapitals: 'unexplored',
    seed,
  })

for (const n of [2, 3, 4]) {
  const c = make(n, 500 + n)
  const o = c.oblivion!
  const sites = allSites(c).map((x) => x.hexId)
  const want = 13 + 3 * zoneCount(n)
  check(c.hexes.length === oblivionLand(n), `${n} players: ${oblivionLand(n)} land tiles`)
  check(sites.length === want && new Set(sites).size === want, `${n} players: ${want} scenario tiles, all different`)
  check(o.zones.length === zoneCount(n), `${n} players: ${zoneCount(n)} neutral zone${zoneCount(n) > 1 ? 's' : ''}`)
  check(o.zones.every((z) => z.hexes.every((h) => c.hexes.find((x) => x.id === h)!.owner === null)), `${n} players: the neutral zones are held by nobody`)
  check(c.hexes.find((h) => h.id === o.sites.gateway)!.owner === null, `${n} players: the Portal is held by nobody`)
  const own = (a: string) => c.players.filter((p) => o.players[p.id].agenda === a).map((p) => p.id)
  check(
    allSites(c).every((x) => !x.scenario.agenda || own(x.scenario.agenda).includes(c.hexes.find((h) => h.id === x.hexId)!.owner ?? '')),
    `${n} players: each side holds the tiles of its own scenarios`,
  )
  check(
    c.players.every((p) => hexDistance(c.hexes.find((h) => h.id === findArmy(c, p.id).hexId)!, c.hexes.find((h) => h.id === objectiveOf(c, p.id)!.hexId)!) === 1),
    `${n} players: every army starts beside its Doomed Patrol tile`,
  )
  check(!sites.some((s) => c.players.some((p) => p.capitalHexId === s)), `${n} players: no scenario on a capital`)
  check(c.hexes.find((h) => h.id === o.sites.gateway)!.tile === 'AL01', `${n} players: Gateway to Oblivion is at the Portal`)
  check(c.players.every((p) => objectiveOf(c, p.id)?.scenario.id === 'doomed-patrol'), `${n} players: everyone starts at Doomed Patrol`)
}

// two players: put both armies on a scenario's tile and fight it, up the whole tree
{
  let c: Campaign = make(2, 77)
  const [g, k] = c.players.map((p) => p.id)
  const fight = (scenario: string, protagonist: string | null, protagonistWins: boolean) => {
    const o = c.oblivion!
    const site = o.sites[scenario] ?? o.zones[0].hexes[['doomed-patrol', 'rising-tensions', 'border-war'].indexOf(scenario)]
    const next = c.hexes.find((h) => h.id !== site && Math.max(Math.abs(h.q - c.hexes.find((x) => x.id === site)!.q), Math.abs(h.r - c.hexes.find((x) => x.id === site)!.r), Math.abs(h.q + h.r - c.hexes.find((x) => x.id === site)!.q - c.hexes.find((x) => x.id === site)!.r)) === 1)!
    const attacker = c.players[c.activePlayerIndex].id
    const defender = attacker === g ? k : g
    c = structuredClone(c)
    c.winter = null
    findArmy(c, defender).hexId = site
    findArmy(c, attacker).hexId = next.id
    findArmy(c, attacker).movedThisTurn = false
    c = campaignReducer(c, { type: 'MOVE', hexId: site })!
    const m = c.pendingBattle?.mission
    if (m?.scenario !== scenario) return false
    const winner = protagonist === null ? attacker : protagonistWins ? protagonist : protagonist === g ? k : g
    c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: winner === attacker ? 'attacker' : 'defender' })!
    if (c.status === 'active') c = campaignReducer(c, { type: 'END_TURN' })!
    return true
  }
  check(fight('doomed-patrol', null, true) && fight('rising-tensions', null, true) && fight('border-war', null, true), 'the prologue is played in order')
  check(c.oblivion!.tier === 2, 'tier 2 opens when the prologue is played')
  check(objectiveOf(c, g)?.scenario.id === 'war-for-peace' && objectiveOf(c, k)?.scenario.id === 'fueling-the-fire', 'tier 2 is set by Agenda (p88)')
  check(missionAt(c, c.oblivion!.sites['seeds-of-hope'], g, k) === null, 'a battle on another scenario\'s tile is not a scenario')
  fight('war-for-peace', g, true)
  check(objectiveOf(c, g) === null && c.oblivion!.tier === 2, 'the tier waits for every player')
  fight('fueling-the-fire', k, false)
  check(c.oblivion!.players[g].omenDraws === SCENARIO['fueling-the-fire'].bonus, 'winning as Antagonist earns the Antagonist Bonus (p90)')
  check(objectiveOf(c, g)?.scenario.id === 'seeds-of-hope' && objectiveOf(c, k)?.scenario.id === 'burial-at-sea', 'tier 3 follows Victory and Defeat as Protagonist')
  fight('seeds-of-hope', g, false)
  fight('burial-at-sea', k, true)
  check(objectiveOf(c, g)?.scenario.id === 'left-behind' && objectiveOf(c, k)?.scenario.id === 'clouded-visions', 'tier 4 follows the tree (p91)')
  fight('left-behind', g, true)
  fight('clouded-visions', k, true)
  check(c.oblivion!.tier === 5 && c.players.every((p) => objectiveOf(c, p.id)?.scenario.id === 'gateway'), 'tier 5: everyone marches on Gateway to Oblivion')
  fight('gateway', null, true)
  check(c.status === 'finished' && !!c.oblivion!.winner, 'the Agenda that wins the finale wins the campaign (p89)')
  check(c.log.filter((e) => e.battle?.winnerId && e.battle.mission).length === 10, 'two players play ten scenarios')
}

// the first scenario can be fought in the first round
{
  let c: Campaign = make(4, 31)
  for (let i = 0; i < 4 && !c.pendingBattle; i++) {
    const me = c.players[c.activePlayerIndex]
    c = campaignReducer(c, { type: 'MOVE', hexId: objectiveOf(c, me.id)!.hexId })!
    if (!c.pendingBattle) c = campaignReducer(c, { type: 'END_TURN' })!
  }
  check(c.round === 1 && c.pendingBattle?.mission?.scenario === 'doomed-patrol', 'four players: Doomed Patrol is joined in round 1')
}

// five players or more: no Oblivion campaign, the open war as before
check(make(5, 9).oblivion === undefined, 'five players: open war, no scenario tree')

if (failed) {
  console.log(`${failed} failed`)
  process.exit(1)
}
console.log('oblivion ok')
