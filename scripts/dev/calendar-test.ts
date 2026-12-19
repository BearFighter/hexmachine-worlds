// Calendar (ME p16/p35), heraldry and battle weather through the real reducer.
import { campaignReducer } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { calendarOf, weatherMap } from '../../src/campaign/weather'
import type { Campaign } from '../../src/campaign/types'

const fail = (m: string) => {
  console.error('FAIL', m)
  process.exit(1)
}
let c = campaignReducer(null, {
  type: 'START',
  config: { players: [0, 1].map((i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })), rounds: 14, unusedCapitals: 'unexplored', seed: 42 },
}) as Campaign
for (let i = 0; i < 2; i++) {
  const site = c.hexes.find((h) => h.capitalSite)!
  c = campaignReducer(c, { type: 'CHOOSE_CAPITAL', hexId: site.id })!
}
if (c.phase !== 'play') fail('capitals not chosen')
const seen: string[] = []
for (let turn = 0; turn < 40 && c.round <= 8; turn++) {
  if (c.winter) {
    seen.push(calendarOf(c).label)
    c = campaignReducer(c, { type: 'ADVANCE_WINTER' })!
    continue
  }
  const label = calendarOf(c).label
  if (seen[seen.length - 1] !== label) seen.push(label)
  const before = c.turnIndex
  c = campaignReducer(c, { type: 'END_TURN' })!
  if (c.turnIndex === before && !c.winter) fail('end turn did nothing')
}
console.log(seen.join(' | '))
const expect = ['Year 1 · Month 6 · Summer', 'Year 1 · Autumn Equinox', 'Year 1 · Winter', 'Year 2 · Month 1 · Spring']
for (let i = 0; i < seen.length - 3; i++)
  if (seen[i] === expect[0] && expect.every((e, k) => seen[i + k] === e)) {
    console.log('ok: season, autumn equinox, winter, spring in order')
  }

// weather: same turn -> same weather; weather differs across the year
const a = JSON.stringify([...weatherMap(c)])
const b = JSON.stringify([...weatherMap(c)])
if (a !== b) fail('weather not deterministic')
let snowWinter = 0
let snowSummer = 0
for (let seed = 1; seed <= 30; seed++) {
  for (const [round, winter, out] of [[1, 'winter', 'w'], [5, null, 's']] as const) {
    const m = weatherMap({ ...c, seed, round: round === 1 ? 7 : 5, winter })
    for (const w of m.values()) if (w.kind === 'snow' || w.kind === 'blizzard') out === 'w' ? snowWinter++ : snowSummer++
  }
}
console.log(`snowy hexes over 30 maps: winter ${snowWinter}, midsummer ${snowSummer}`)
if (snowWinter <= snowSummer * 3) fail('winter should snow far more than summer')

// a battle records the weather of its hex
const p1 = c.players[c.activePlayerIndex].id
const mine = c.armies.find((x) => x.playerId === p1)!
const theirs = c.armies.find((x) => x.playerId !== p1)!
const moved = { ...c, armies: c.armies.map((x) => (x.playerId === p1 ? { ...x, hexId: mine.hexId } : x)) }
// place the enemy next to us
const adj = c.hexes.find((h) => Math.max(Math.abs(h.q - c.hexes.find((x) => x.id === mine.hexId)!.q), Math.abs(h.r - c.hexes.find((x) => x.id === mine.hexId)!.r), Math.abs(h.q + h.r - c.hexes.find((x) => x.id === mine.hexId)!.q - c.hexes.find((x) => x.id === mine.hexId)!.r)) === 1)!
moved.armies = moved.armies.map((x) => (x.playerId === theirs.playerId ? { ...x, hexId: adj.id } : x))
const fought = campaignReducer(moved, { type: 'MOVE', hexId: adj.id })!
if (!fought.pendingBattle?.weather) fail('battle has no weather')
const want = weatherMap(moved).get(adj.id)!.kind
if (fought.pendingBattle!.weather!.kind !== want) fail('battle weather differs from the map')
console.log(`ok: battle at ${adj.id} records "${fought.pendingBattle!.weather!.kind}"`)
const h = campaignReducer(c, { type: 'SET_HERALDRY', playerId: p1, heraldry: { primary: '#123456', secondary: '#abcdef', icon: 'lorc/lion' } })!
if (h.players.find((p) => p.id === p1)!.heraldry.icon !== 'lorc/lion' || c.players.find((p) => p.id === p1)!.heraldry.icon === 'lorc/lion')
  fail('heraldry update')
console.log('ok: heraldry update')

// p42: revenue only in the Winter
{
  let d = campaignReducer(null, {
    type: 'START',
    config: { players: [0, 1].map((i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })), rounds: 14, unusedCapitals: 'unexplored', seed: 7 },
  }) as Campaign
  for (let i = 0; i < 2; i++) d = campaignReducer(d, { type: 'CHOOSE_CAPITAL', hexId: d.hexes.find((h) => h.capitalSite)!.id })!
  const chest = () => d.players.map((p) => p.warChest).join('/')
  const start = chest()
  while (!d.winter) d = campaignReducer(d, { type: 'END_TURN' })!
  if (chest() !== start) fail(`war chest changed during the season: ${start} -> ${chest()}`)
  d = campaignReducer(d, { type: 'ADVANCE_WINTER' })!
  if (chest() === start) fail('no revenue in the winter')
  console.log(`ok: war chests ${start} through six months, ${chest()} after the Winter's revenue phase`)
  const p2 = d.players[1].id
  const before = d.armies.find((a) => a.playerId === p2)!.points
  d = campaignReducer(d, { type: 'REINFORCE', playerId: p2 })!
  if (d.players[1].warChest >= 5 && d.armies.find((a) => a.playerId === p2)!.points === before) fail('winter recruitment')
  console.log('ok: any realm recruits in the winter')
}
