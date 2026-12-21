/**
 * Measures what realms actually earn, to price the Fleets and Foundries economy from real numbers
 * (Damon, 2026-12-20: "figure out the economy and make it work well").
 *
 *   npx tsx scripts/dev/econ-sim.ts [campaigns per count, default 5] [counts, e.g. 2,6,12,20] [rounds, default 18]
 *
 * Plays open-war campaigns through the real reducer with random marches and random winners (the same
 * policy as open-war-test), and records each player's Mighty Empires revenue (p42, as the app counts it)
 * at the start of every round. Prints, per player count, the median and the 10th/90th percentile revenue
 * per round, by round, and the cumulative revenue a median player has banked.
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { allied, campaignReducer, revenue } from '../../src/campaign/engine'
import { hexDistance } from '../../src/campaign/map'
import type { Campaign } from '../../src/campaign/types'

const RUNS = Number(process.argv[2] ?? 5)
const COUNTS = (process.argv[3] ?? '2,4,6,8,12,16,20').split(',').map(Number)
const ROUNDS = Number(process.argv[4] ?? 18)
const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)]
const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

const SHOW = [1, 2, 3, 4, 6, 8, 10, 12, 15, 18].filter((r) => r <= ROUNDS)
console.log(`revenue per round (median [p10-p90]) at rounds ${SHOW.join(', ')}; ${RUNS} campaigns a count`)
for (const count of COUNTS) {
  // byRound[r] = every player's revenue at the start of round r, over all runs
  const byRound: number[][] = Array.from({ length: ROUNDS + 1 }, () => [])
  const banked: number[][] = Array.from({ length: ROUNDS + 1 }, () => [])
  let landPerPlayer = 0
  const allSeries: number[][] = []
  for (let run = 0; run < RUNS; run++) {
    let c: Campaign = campaignReducer(null, {
      type: 'START',
      config: {
        players: Array.from({ length: count }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
        rounds: ROUNDS,
        unusedCapitals: 'unexplored',
        mode: 'open',
        seed: 7000 * count + run + 1,
      },
    })!
    landPerPlayer += c.hexes.length / count
    const total = new Map(c.players.map((p) => [p.id, 0]))
    const series = new Map(c.players.map((p) => [p.id, [] as number[]]))
    const fought = new Map(c.players.map((p) => [p.id, 0]))
    let seenRound = 0
    for (let guard = 0; guard < 40000 && c.status === 'active'; guard++) {
      if (c.round !== seenRound && !c.winter) {
        seenRound = c.round
        for (const p of c.players) {
          const r = revenue(c, p)
          total.set(p.id, total.get(p.id)! + r)
          series.get(p.id)!.push(r + Number(process.env.STIPEND ?? 0) * fought.get(p.id)!)
          fought.set(p.id, 0)
          if (seenRound <= ROUNDS) {
            byRound[seenRound].push(r)
            banked[seenRound].push(total.get(p.id)!)
          }
        }
      }
      if (c.winter) c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!
      else if (c.pendingBattle) {
        for (const id of [c.pendingBattle.attackerId, c.pendingBattle.defenderId]) fought.set(id, (fought.get(id) ?? 0) + 1)
        c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: Math.random() < 0.5 ? 'attacker' : 'defender' })!
      } else {
        const me = c.players[c.activePlayerIndex]
        const army = c.armies.find((a) => a.playerId === me.id)
        if (!army && me.fallen) {
          const { raiseSites } = await import('../../src/campaign/engine')
          const sites = raiseSites(c, me.id)
          if (sites.length) c = campaignReducer(c, { type: 'RAISE_ARMY', hexId: pick(sites) })!
        }
        if (army && !army.movedThisTurn && Math.random() < 0.85) {
          const here = c.hexes.find((h) => h.id === army.hexId)!
          const around = c.hexes.filter((h) => hexDistance(h, here) === 1 && !c.armies.some((a) => a.hexId === h.id && allied(c, a.playerId, me.id) && a.playerId !== me.id))
          if (around.length) c = campaignReducer(c, { type: 'MOVE', hexId: pick(around).id })!
        }
        if (!c.pendingBattle) c = campaignReducer(c, { type: 'END_TURN' })!
      }
    }
    for (const xs of series.values()) allSeries.push(xs)
  }
  const cells = SHOW.map((r) => `${pct(byRound[r], 0.5)} [${pct(byRound[r], 0.1)}-${pct(byRound[r], 0.9)}]`)
  const bank = SHOW.map((r) => pct(banked[r], 0.5))
  console.log(`\n${count} players (${(landPerPlayer / RUNS).toFixed(1)} land tiles a player)`)
  console.log(`  revenue: ${SHOW.map((r, i) => `r${r} ${cells[i]}`).join(' | ')}`)
  spend(allSeries)
  console.log(`  banked by median player: ${SHOW.map((r, i) => `r${r} ${bank[i]}`).join(' | ')}`)
}

/**
 * The Fleets and Foundries spending model, run over the measured revenue. A fleet's value is in
 * Warmachine points (Dystopian Wars points / 20). A player fills its newest fleet toward 200 value
 * (100 + 2000/20), and commissions the next fleet at 60 value once the last is full, up to 4.
 * WM_PER_CROWN, UPKEEP (crowns per fleet beyond the first, each round) come from the environment.
 */
function spend(allSeries: number[][]) {
  const per = Number(process.env.WM_PER_CROWN ?? 4)
  const upkeep = Number(process.env.UPKEEP ?? 0)
  const firstFull: number[] = []
  const fleetsAt: Record<number, number[]> = { 6: [], 12: [], 18: [] }
  const valueAt: Record<number, number[]> = { 6: [], 12: [], 18: [] }
  for (const xs of allSeries) {
    let chest = 0
    const fleets = [60]
    let full = Infinity
    xs.forEach((r, i) => {
      chest += r - upkeep * (fleets.length - 1)
      if (chest < 0) chest = 0
      for (;;) {
        const last = fleets.length - 1
        if (fleets[last] < 200) {
          const room = 200 - fleets[last]
          const buy = Math.min(room, Math.floor(chest * per))
          if (buy <= 0) break
          fleets[last] += buy
          chest -= buy / per
        } else if (fleets.length < 4 && chest * per >= 60) {
          fleets.push(60)
          chest -= 60 / per
        } else break
      }
      if (fleets[0] >= 200 && full === Infinity) full = i + 1
      const round = i + 1
      if (fleetsAt[round]) fleetsAt[round].push(fleets.length), valueAt[round].push(fleets.reduce((a, b) => a + b, 0))
    })
    firstFull.push(full)
  }
  const f = (xs: number[]) => (xs.length ? `${pct(xs, 0.5)} [${pct(xs, 0.1)}-${pct(xs, 0.9)}]` : '-')
  const ff = firstFull.map((x) => (x === Infinity ? 99 : x))
  console.log(`  model (${per} WM pts a crown, upkeep ${upkeep}/extra fleet): first fleet full by round ${f(ff)} (99 = never); fleets r6 ${f(fleetsAt[6])} r12 ${f(fleetsAt[12])} r18 ${f(fleetsAt[18])}; total value r6 ${f(valueAt[6])} r12 ${f(valueAt[12])} r18 ${f(valueAt[18])}`)
}
