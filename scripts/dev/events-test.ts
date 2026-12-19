// Random events (events.ts): every table result applies or is thrown away cleanly; razing and recovery.
import { campaignReducer, revenue } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { applyEvent, endYear, raze, recover } from '../../src/campaign/events'
import { hexDistance } from '../../src/campaign/map'
import type { Campaign } from '../../src/campaign/types'

const fail = (m: string) => {
  console.error('FAIL', m)
  process.exit(1)
}
// setting a campaign up lays several maps; the same seed gives the same campaign, so each is made once
const made = new Map<number, string>()
function fresh(seed: number): Campaign {
  if (!made.has(seed)) made.set(seed, JSON.stringify(make(seed)))
  return JSON.parse(made.get(seed)!) as Campaign
}
function make(seed: number): Campaign {
  let c = campaignReducer(null, {
    type: 'START',
    config: { players: [0, 1, 2].map((i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })), rounds: 20, unusedCapitals: 'independent', seed },
  }) as Campaign
  return c
}
const applied: Record<number, number> = {}
const thrown: Record<number, number> = {}
for (let seed = 1; seed <= 25; seed++)
  for (let roll = 2; roll <= 12; roll++) {
    const c = structuredClone(fresh(seed))
    const p = c.players[0]
    const before = revenue(c, p)
    const text = applyEvent(c, p, roll)
    ;(text ? applied : thrown)[roll] = ((text ? applied : thrown)[roll] ?? 0) + 1
    if (c.armies.some((a) => a.points < 30)) fail(`army below floor after ${roll}`)
    if (revenue(c, p) < 0) fail('negative revenue')
    if (roll === 9 && text && revenue(c, p) <= before) fail('tribute did not raise revenue')
    endYear(c)
    if (c.players.some((x) => x.revenueMods?.length) || c.hexes.some((h) => h.noRevenue)) fail('effects outlived the year')
  }
console.log('applied by roll:', JSON.stringify(applied))
console.log('thrown away by roll:', JSON.stringify(thrown))

// razing and recovery (p32, p46)
const c = fresh(3)
// a realm starts as its capital only (Damon, 2026-12-19), so give the first player a village to raze
const home = c.hexes.find((h) => h.id === c.players[0].capitalHexId)!
const village = c.hexes.find((h) => !h.owner && h.settlement === 'none' && hexDistance(h, home) === 1)!
village.owner = c.players[0].id
village.settlement = 'village'
const r0 = revenue(c, c.players[0])
raze(village)
if (village.owner !== null || revenue(c, c.players[0]) !== r0 - 1) fail('razed village still pays')
let tries = 0
while (village.razed && tries++ < 200) recover(c, () => {})
if (village.razed) fail('village never recovered')
console.log(`ok: razed village pays nothing, recovered after ${tries} winter roll(s), owner ${village.owner}`)
c.players[0].famine = true
raze(village)
recover(c, () => {})
if (!village.razed) fail('famine did not stop recovery')
console.log('ok: famine stops recovery for that winter')
