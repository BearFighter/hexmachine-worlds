// Oblivion on the map (two players): the layout and the walk up the scenario tree.
// npx tsx scripts/dev/oblivion-test.ts
import { campaignReducer, createCampaign } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { agendaSplitError, challengers, claimTargets, NEUTRAL_TILES, objectiveOf, oblivionLand, REALM_TILES, SCENARIO, zoneCount } from '../../src/campaign/oblivion'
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

const touch = (c: Campaign, a: string, b: string) => hexDistance(c.hexes.find((h) => h.id === a)!, c.hexes.find((h) => h.id === b)!) === 1

for (const n of [2])
  for (const seed of [500 + n, 900 + n, 1300 + n]) {
    const c = make(n, seed)
    const o = c.oblivion!
    const tag = `${n} players, seed ${seed}`
    const realm = (id: string) => c.hexes.filter((h) => h.owner === id).map((h) => h.id)
    check(c.hexes.length === oblivionLand(n), `${tag}: ${oblivionLand(n)} land tiles`)
    check(o.zones.length === zoneCount(n), `${tag}: ${zoneCount(n)} centre tile${zoneCount(n) > 1 ? 's' : ''}`)
    check(o.zones.every((z) => c.hexes.find((x) => x.id === z.hexes[0])!.owner === null), `${tag}: the centre tiles are held by nobody`)
    check(c.hexes.find((h) => h.id === o.sites.gateway)!.owner === null, `${tag}: the Portal is held by nobody`)
    check(c.hexes.find((h) => h.id === o.sites.gateway)!.tile === 'AL01', `${tag}: Gateway to Oblivion is at the Portal`)
    check(c.players.every((p) => [REALM_TILES, REALM_TILES + 1].includes(realm(p.id).length)), `${tag}: every realm is four tiles, or five`)
    check(c.players.every((p) => realm(p.id).includes(p.capitalHexId)), `${tag}: every capital is in its realm`)
    check(
      c.players.every((p) => {
        const mine = realm(p.id)
        const seen = new Set([mine[0]])
        for (let grew = true; grew; ) {
          grew = false
          for (const h of mine) if (!seen.has(h) && [...seen].some((x) => touch(c, x, h))) (seen.add(h), (grew = true))
        }
        return seen.size === mine.length
      }),
      `${tag}: every realm is in one piece`,
    )
    check(
      c.players.every((p) => c.players.every((q) => p.id >= q.id || realm(p.id).every((a) => realm(q.id).every((b) => !touch(c, a, b))))),
      `${tag}: no realm touches another`,
    )
    check(o.zones.every((z) => z.players.every((id) => realm(id).some((h) => touch(c, h, z.hexes[0])))), `${tag}: both realms of a pair touch their centre tile`)
    check(c.hexes.filter((h) => h.owner === null).length >= NEUTRAL_TILES - n, `${tag}: the rest of the land is neutral`)
    check(c.players.every((p) => objectiveOf(c, p.id)?.scenario.id === 'doomed-patrol'), `${tag}: everyone starts at Doomed Patrol`)
    check(
      c.players.every((p) => {
        const t = claimTargets(c, p.id)
        return t.length > 0 && t.every((h) => o.zones.some((z) => z.hexes[0] === h && z.players.includes(p.id)))
      }),
      `${tag}: the first claim can only be on the centre tile`,
    )
  }

// two players: claim and contest, up the whole tree
{
  let c: Campaign = make(2, 77)
  const [g, k] = c.players.map((p) => p.id)
  /** The player to move claims a tile the other can stop, it is contested, and the battle is fought. */
  const fight = (protagonistWins: Record<string, boolean> = {}): string | null => {
    while (c.winter) c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!
    const me = c.players[c.activePlayerIndex].id
    const foe = me === g ? k : g
    const target = claimTargets(c, me).find((h) => challengers(c, h, me).players.length)
    if (!target) return null
    c = campaignReducer(c, { type: 'MOVE', hexId: target })!
    if (c.pendingClaim) c = campaignReducer(c, { type: 'CONTEST', playerId: foe })!
    const m = c.pendingBattle?.mission
    if (!m) return null
    const winner = m.protagonistId ? (protagonistWins[m.scenario] ? m.protagonistId : m.antagonistId!) : me
    c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: winner === me ? 'attacker' : 'defender' })!
    if (c.status === 'active') c = campaignReducer(c, { type: 'END_TURN' })!
    return m.scenario
  }
  const centre = c.oblivion!.zones[0].hexes[0]
  check(fight() === 'doomed-patrol' && c.hexes.find((h) => h.id === centre)!.owner !== null, 'Doomed Patrol is fought over the centre tile, and its winner holds it')
  check(fight() === 'rising-tensions' && fight() === 'border-war', 'the prologue is played in order')
  check(c.oblivion!.tier === 2, 'tier 2 opens when the prologue is played')
  check(objectiveOf(c, g)?.scenario.id === 'war-for-peace' && objectiveOf(c, k)?.scenario.id === 'fueling-the-fire', 'tier 2 is set by Agenda (p88)')
  const wins = { 'war-for-peace': true, 'fueling-the-fire': false, 'seeds-of-hope': false, 'burial-at-sea': true, 'left-behind': true, 'clouded-visions': true }
  fight(wins)
  check(c.players.filter((p) => objectiveOf(c, p.id) === null).length === 1 && c.oblivion!.tier === 2, 'the tier waits for every player')
  fight(wins)
  check(c.oblivion!.players[g].omenDraws === SCENARIO['fueling-the-fire'].bonus, 'winning as Antagonist earns the Antagonist Bonus (p90)')
  check(objectiveOf(c, g)?.scenario.id === 'seeds-of-hope' && objectiveOf(c, k)?.scenario.id === 'burial-at-sea', 'tier 3 follows Victory and Defeat as Protagonist')
  fight(wins)
  fight(wins)
  check(objectiveOf(c, g)?.scenario.id === 'left-behind' && objectiveOf(c, k)?.scenario.id === 'clouded-visions', 'tier 4 follows the tree (p91)')
  fight(wins)
  fight(wins)
  check(c.oblivion!.tier === 5 && c.players.every((p) => objectiveOf(c, p.id)?.hexId === c.oblivion!.sites.gateway), 'tier 5: Gateway to Oblivion, at the Portal')
  c = campaignReducer(c, { type: 'MOVE', hexId: c.oblivion!.sites.gateway })!
  check(c.pendingBattle?.mission?.scenario === 'gateway', 'a claim on the Portal in tier 5 is the finale')
  c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: 'attacker' })!
  check(c.status === 'finished' && !!c.oblivion!.winner, 'the Agenda that wins the finale wins the campaign (p89)')
  check(c.log.filter((e) => e.battle?.winnerId && e.battle.mission).length === 10, 'two players play ten scenarios')
}

// a claim nobody can stop is taken; one a neighbour can stop waits for their answer
{
  let c: Campaign = make(2, 78)
  const first = c.players[c.activePlayerIndex].id
  c = campaignReducer(c, { type: 'MOVE', hexId: c.oblivion!.zones[0].hexes[0] })!
  check(c.round === 1 && c.pendingBattle?.mission?.scenario === 'doomed-patrol', 'two players: Doomed Patrol is joined on the first turn of round 1')
  c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: 'attacker' })!
  c = campaignReducer(c, { type: 'END_TURN' })!
  const me = c.players[c.activePlayerIndex].id
  const free = claimTargets(c, me).find((h) => !challengers(c, h, me).players.length)
  if (free) {
    const after = campaignReducer(c, { type: 'MOVE', hexId: free })!
    check(after.hexes.find((h) => h.id === free)!.owner === me && !after.pendingBattle, 'a tile nobody else touches is taken when claimed')
  }
  const open = claimTargets(c, me).find((h) => !challengers(c, h, me).forced && challengers(c, h, me).players.length)
  if (open) {
    const waiting = campaignReducer(c, { type: 'MOVE', hexId: open })!
    check(!!waiting.pendingClaim && campaignReducer(waiting, { type: 'END_TURN' }) === waiting, 'a claim a neighbour can stop waits for their answer')
    const let_ = campaignReducer(waiting, { type: 'ALLOW_CLAIM' })!
    check(let_.hexes.find((h) => h.id === open)!.owner === me, 'let go, the tile is the claimant\'s')
    check(!!campaignReducer(waiting, { type: 'CONTEST', playerId: first })!.pendingBattle, 'contested, it is a battle')
  }
  check(!claimTargets(c, me).includes(c.oblivion!.sites.gateway), 'the Portal cannot be claimed before the finale')
}

// three players or more: no Oblivion campaign, the open war as before
for (const n of [3, 4, 5]) check(make(n, 9).oblivion === undefined && make(n, 9).phase === 'play', `${n} players: open war, no scenario tree`)

if (failed) {
  console.log(`${failed} failed`)
  process.exit(1)
}
console.log('oblivion ok')
