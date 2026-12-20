/**
 * Open war at every player count, 2 to 20 (Damon, 2026-12-19: "open war mode should be an option at 2
 * players as well ... let's make sure it's properly supported all the way up").
 *
 *   npx tsx scripts/dev/open-war-test.ts [campaigns per count, default 3] [counts, e.g. 2,3,20]
 *
 * Plays whole campaigns through the real reducer, with random marches, random winners and the odd
 * reinforcement, and checks after every action that the campaign still holds together. Fails loudly on the
 * first broken rule; prints a line per player count otherwise.
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { allied, campaignReducer, raiseSites, returningPoints } from '../../src/campaign/engine'
import { MAX_POINTS, MIN_POINTS } from '../../src/campaign/constants'
import { hexDistance } from '../../src/campaign/map'
import type { Campaign, Hex } from '../../src/campaign/types'

const RUNS = Number(process.argv[2] ?? 3)
const COUNTS = (process.argv[3] ?? Array.from({ length: 19 }, (_, i) => i + 2).join(',')).split(',').map(Number)
const ROUNDS = 10

let failures = 0
function check(ok: unknown, what: string, c: Campaign) {
  if (ok) return
  failures++
  console.error(`FAIL ${c.players.length} players, seed ${c.seed}, round ${c.round}: ${what}`)
  if (failures > 20) process.exit(1)
}

function invariants(c: Campaign) {
  const ids = new Set(c.players.map((p) => p.id))
  const hexIds = new Set(c.hexes.map((h) => h.id))
  check(!c.oblivion, 'an open war has no Oblivion state', c)
  // an army can be destroyed (p27, p40), never doubled
  check(new Set(c.armies.map((a) => a.playerId)).size === c.armies.length, 'at most one army a player', c)
  for (const a of c.armies) check(ids.has(a.playerId), `army of ${a.playerId} belongs to a player`, c)
  for (const a of c.armies) {
    check(hexIds.has(a.hexId), `army of ${a.playerId} stands on a campaign hex`, c)
    check(a.points >= MIN_POINTS && a.points <= MAX_POINTS, `army of ${a.playerId} within ${MIN_POINTS}-${MAX_POINTS} (${a.points})`, c)
  }
  // two armies share a hex only while their battle waits
  const at = new Map<string, number>()
  for (const a of c.armies) at.set(a.hexId, (at.get(a.hexId) ?? 0) + 1)
  if (c.pendingBattle) check(!allied(c, c.pendingBattle.attackerId, c.pendingBattle.defenderId), 'allies never fight', c)
  for (const [hexId, n] of at) check(n === 1 || c.pendingBattle?.hexId === hexId, `${n} armies on ${hexId} with no battle there`, c)
  for (const h of c.hexes) check(h.owner === null || ids.has(h.owner), `hex ${h.id} owned by a player who exists`, c)
  for (const p of c.players) {
    // a player is either on the map or fallen, never both (p27, p40, PROPOSALS.md P5)
    const onMap = c.armies.some((a) => a.playerId === p.id)
    check(onMap !== !!p.fallen, `${p.id} has an army exactly when not fallen`, c)
    if (p.allyOf) check(p.allyOf !== p.id && ids.has(p.allyOf), `${p.id}'s ally exists`, c)
    // P5: alliances last the campaign season only (p43 rule 7)
    if (c.winter) check(!p.allyOf, `${p.id} has no alliance over the Winter`, c)
    check(p.warChest >= 0, `${p.id} war chest not negative`, c)
    check(hexIds.has(p.capitalHexId), `${p.id} has a capital`, c)
  }
}

function connected(hexes: Hex[]): boolean {
  const seen = new Set([hexes[0].id])
  const queue = [hexes[0]]
  while (queue.length) {
    const h = queue.pop()!
    for (const n of hexes) if (!seen.has(n.id) && hexDistance(n, h) === 1) seen.add(n.id), queue.push(n)
  }
  return seen.size === hexes.length
}

const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)]

console.log('players | land | capitals touching | battles | pairs met | armies destroyed | raised as allies | raised alone | rounds played | ms to lay')
for (const count of COUNTS) {
  const rows = { land: 0, touching: 0, battles: 0, met: 0, pairs: 0, destroyed: 0, allies: 0, alone: 0, rounds: 0, ms: 0 }
  for (let run = 0; run < RUNS; run++) {
    const t = Date.now()
    let c = campaignReducer(null, {
      type: 'START',
      config: {
        players: Array.from({ length: count }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
        rounds: ROUNDS,
        unusedCapitals: 'unexplored',
        mode: 'open',
        seed: 1000 * count + run + 1,
      },
    })!
    rows.ms += Date.now() - t
    check(c.phase === 'play', 'the campaign opens in play, capitals assigned', c)
    const capitals = c.players.map((p) => c.hexes.find((h) => h.id === p.capitalHexId)!)
    check(new Set(capitals.map((h) => h.id)).size === count, 'every player a different capital', c)
    check(connected(c.hexes), 'every campaign hex reachable over land', c)
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) if (hexDistance(capitals[i], capitals[j]) === 1) rows.touching++
    rows.land += c.hexes.length
    invariants(c)

    const met = new Set<string>()
    let guard = 0
    for (; guard < 20000 && c.status === 'active'; guard++) {
      const before = c
      if (c.winter) c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!
      else if (c.pendingBattle) {
        met.add([c.pendingBattle.attackerId, c.pendingBattle.defenderId].sort().join('|'))
        rows.battles++
        const pb = c.pendingBattle
        const from = c.armies.find((a) => a.playerId === pb.attackerId)!.hexId
        const winner = Math.random() < 0.5 ? 'attacker' : 'defender'
        const armiesBefore = c.armies.length
        c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner })!
        if (c.armies.length < armiesBefore) {
          rows.destroyed++
          const lost = c.players.find((p) => p.id === pb.defenderId)!
          check(lost.fallen?.by === pb.attackerId && !lost.allyOf, 'a destroyed army remembers its destroyer and its old alliance ends', c)
        }
        // Mighty Empires p27 Defeated, rules 2-4
        const at = (id: string) => c.armies.find((a) => a.playerId === id)
        if (winner === 'defender') check(at(pb.attackerId)?.hexId === from, 'a beaten attacker goes back to the tile it came from', c)
        else {
          check(at(pb.attackerId)?.hexId === pb.hexId, 'the winning attacker holds the field', c)
          const loser = at(pb.defenderId)
          const field = c.hexes.find((h) => h.id === pb.hexId)!
          if (loser) {
            const to = c.hexes.find((h) => h.id === loser.hexId)!
            check(to.owner === pb.defenderId && hexDistance(to, field) === 1, 'a beaten defender retreats into an adjacent tile of its own', c)
          } else
            check(
              !c.hexes.some((h) => h.owner === pb.defenderId && hexDistance(h, field) === 1 && !c.armies.some((a) => a.hexId === h.id)),
              'a defender is destroyed only with no free adjacent tile of its own',
              c,
            )
        }
      } else {
        const me = c.players[c.activePlayerIndex]
        const army = c.armies.find((a) => a.playerId === me.id)
        // P5: a destroyed army is raised again most of the time it can be
        const sites = raiseSites(c, me.id)
        if (!army && me.fallen && sites.length && Math.random() < 0.8) {
          const site = pick(sites)
          const fallen = me.fallen
          const capital = c.hexes.find((h) => h.id === me.capitalHexId)!
          const capitalFree = capital.owner === me.id && !capital.razed && !c.armies.some((a) => a.hexId === capital.id)
          check(!capitalFree || (sites.length === 1 && sites[0] === capital.id), 'raised in the capital first when it is free', c)
          c = campaignReducer(c, { type: 'RAISE_ARMY', hexId: site })!
          const raised = c.armies.find((a) => a.playerId === me.id)
          const now = c.players.find((p) => p.id === me.id)!
          check(raised?.hexId === site && raised.points === returningPoints(fallen.points), `raised at half of ${fallen.points} on the chosen settlement`, c)
          check(now.allyOf === (fallen.by ?? undefined), 'allied with whoever destroyed it, or nobody', c)
          if (fallen.by) rows.allies++
          else rows.alone++
        }
        if (Math.random() < 0.1) c = campaignReducer(c, { type: 'REINFORCE', playerId: me.id })!
        if (army && !army.movedThisTurn && Math.random() < 0.85) {
          const here = c.hexes.find((h) => h.id === army.hexId)!
          const around = c.hexes.filter((h) => hexDistance(h, here) === 1)
          check(around.length > 0, `${me.id}'s army has somewhere to march`, c)
          if (around.length) {
            const dest = pick(around)
            const blocked = c.armies.find((a) => a.hexId === dest.id && a.playerId !== me.id && allied(c, a.playerId, me.id))
            const allyLand = dest.owner && dest.owner !== me.id && allied(c, dest.owner, me.id) ? dest.owner : null
            const prev = c
            c = campaignReducer(c, { type: 'MOVE', hexId: dest.id })!
            if (blocked) check(c === prev, "an ally's army bars the hex it stands on", c)
            else if (allyLand && !c.pendingBattle) check(c.hexes.find((h) => h.id === dest.id)!.owner === allyLand, "an ally's land is marched through, not taken", c)
          }
        }
        if (!c.pendingBattle) c = campaignReducer(c, { type: 'END_TURN' })!
      }
      check(c !== before, 'every action changes the campaign (nothing stalls)', before)
      invariants(c)
    }
    check(c.status === 'finished', `the campaign finishes (stopped at round ${c.round} after ${guard} actions)`, c)
    rows.met += met.size
    rows.pairs += (count * (count - 1)) / 2
    rows.rounds += Math.min(c.round, c.rounds)
  }
  const avg = (n: number) => (n / RUNS).toFixed(1)
  console.log(
    `${String(count).padStart(7)} | ${avg(rows.land).padStart(4)} | ${avg(rows.touching).padStart(17)} | ${avg(rows.battles).padStart(7)} | ${((100 * rows.met) / rows.pairs).toFixed(0).padStart(8)}% | ${avg(rows.destroyed).padStart(16)} | ${avg(rows.allies).padStart(16)} | ${avg(rows.alone).padStart(12)} | ${avg(rows.rounds).padStart(13)} | ${avg(rows.ms)}`,
  )
}
if (failures) {
  console.error(`${failures} failures`)
  process.exit(1)
}
console.log('all checks passed')
