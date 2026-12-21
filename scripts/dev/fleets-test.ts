/**
 * Fleets and Foundries (docs/rules/FLEETS-AND-FOUNDRIES.md), mode 'fleets', through the real reducer.
 *
 *   npx tsx scripts/dev/fleets-test.ts [campaigns, default 12]
 *
 * The island-chain settings below are TEST VALUES ONLY (the map's numbers are Damon's to decide,
 * ISLAND-CHAIN-MAPS.md). Every rule number checked comes from the approved document.
 *
 * 1. Setup: starting fleets, default navies, mine sites, coast cells as sea hexes.
 * 2. Each rule on a prepared position: the sea link and its cutting (F6), blockades (F6), mines (F5, ruling
 *    14), foundries fed by mines (ruling 12), the muster table and prices (F1, F4), commissioning and the
 *    fleet limit (F3), upkeep (F3), battle pay and results by game (F7, F8), the landing in two stages (F7),
 *    the weaker side's choices (F9), building in the Winter within the forest limit (F5, p46), the harbour
 *    bonus and mercenaries leaving at the Winter (F6, F10).
 * 3. Whole campaigns played at random, with invariants checked after every action.
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { campaignReducer, revenue, type Action } from '../../src/campaign/engine'
import {
  blockadedBy,
  buildLimit,
  canBuild,
  cellAt,
  DEFAULT_NAVY,
  fleetLimit,
  fleetsOf,
  fleetValue,
  foundryWorks,
  isHarbour,
  isSea,
  linkedTo,
  MAX_DW,
  MAX_FLEETS,
  MAX_WM,
  musterAt,
  seaNeighbours,
  START_DW,
  START_WM,
  stepsFrom,
} from '../../src/campaign/fleets'
import { hexDistance, isMineSite, landNeighbors } from '../../src/campaign/map'
import type { Army, Campaign, Hex } from '../../src/campaign/types'
import type { IslandChainSettings } from '../../src/world/islandgen'

const RUNS = Number(process.argv[2] ?? 12)
// TEST VALUES ONLY (see above)
const CHAIN: IslandChainSettings = { islands: 5, landPerIsland: 7, neutralIslands: 0, neutralLandPerIsland: 0, seaGap: 2, seaReach: 2, coastIsSea: false }

let failures = 0
function check(ok: unknown, what: string) {
  if (ok) return
  failures++
  console.error(`FAIL ${what}`)
  if (failures > 40) process.exit(1)
}

const FACTIONS = ['Cygnar', 'Khador', 'Protectorate of Menoth', 'Cryx', 'Skorne', 'Mercenaries']
function start(players: number, seed: number): Campaign {
  return campaignReducer(null, {
    type: 'START',
    config: {
      players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}`, faction: FACTIONS[i % FACTIONS.length], heraldry: defaultHeraldry(i) })),
      rounds: 12,
      unusedCapitals: 'unexplored',
      mode: 'fleets',
      islandChain: CHAIN,
      seed,
    },
  })!
}
const act = (c: Campaign, a: Action) => campaignReducer(c, a)!
const copy = (c: Campaign): Campaign => JSON.parse(JSON.stringify(c))
const hex = (c: Campaign, id: string) => c.hexes.find((h) => h.id === id)!
const fleet = (c: Campaign, id: string) => c.armies.find((a) => a.id === id)!
const active = (c: Campaign) => c.players[c.activePlayerIndex]

// ---- 1. setup
// the first seed from 77 on whose map has a mine site and gives some realm a forest tile (the F5 tests need both)
const fitsF5 = (c: Campaign) => c.hexes.some((h) => isMineSite(h)) && c.players.some((x) => buildLimit(c, x.id) > 0)
let c0 = start(4, 77)
for (let seed = 78; seed < 160 && !fitsF5(c0); seed++) c0 = start(4, seed)
check(c0.economy === 'fleets' && !c0.oblivion && c0.phase === 'play', 'a fleets campaign opens in play')
check(c0.armies.length === 4 && c0.armies.every((a) => a.points === START_WM && a.dw === START_DW && a.id), 'one 30/600 fleet each, with an id')
check(c0.armies.every((a) => a.hexId === c0.players.find((p) => p.id === a.playerId)!.capitalHexId), 'each first fleet in its capital')
check(c0.players.every((p) => p.navy === DEFAULT_NAVY[p.faction]), 'each realm has its faction default navy (F12)')
check(c0.hexes.filter((h) => isMineSite(h)).length >= 1, 'mine sites are on the map')
check(c0.hexes.some((h) => seaNeighbours(c0, h).length > 0), 'land touches the sea (coast cells are sea hexes)')
check(c0.armies.every((a) => !isSea(c0, a.hexId)), 'fleets start ashore')

// ---- 2. rules on prepared positions
{
  // F6: an island held across the water is linked through the sea; an enemy fleet in every sea hex cuts it
  const c = copy(c0)
  // a realm whose capital is on the coast: an inland capital (rulings 8 and 10) reaches the sea only through
  // land it holds
  const p = c.players.find((x) => seaNeighbours(c, hex(c, x.capitalHexId)).length > 0) ?? c.players[0]
  const capital = hex(c, p.capitalHexId)
  const far = c.hexes.filter((h) => !h.owner).sort((a, b) => Math.abs(b.q - capital.q) + Math.abs(b.r - capital.r) - (Math.abs(a.q - capital.q) + Math.abs(a.r - capital.r)))[0]
  far.owner = p.id
  far.settlement = 'village'
  const linked = linkedTo(c, p)
  check(linked.has(far.id), 'F6: a far island tile is linked to the capital across the sea')
  const withLink = revenue(c, p)
  const enemy = c.players[1].id
  let n = 0
  for (const w of c.waters!) c.armies.push({ id: `x${n++}`, playerId: enemy, hexId: w.id, points: 30, dw: 600, movedThisTurn: false })
  const cut = linkedTo(c, p)
  const viaLand = (() => {
    // is far reachable over own land at all?
    const seen = new Set([capital.id])
    const q = [capital]
    while (q.length) {
      const h = q.pop()!
      for (const o of c.hexes) if (o.owner === p.id && !seen.has(o.id) && Math.abs(o.q - h.q) + Math.abs(o.r - h.r) + Math.abs(o.q + o.r - h.q - h.r) === 2) (seen.add(o.id), q.push(o))
    }
    return seen.has(far.id)
  })()
  if (!viaLand) {
    check(!cut.has(far.id), 'F6: enemy fleets in the channel cut the link')
    // (the same fleets blockade the capital too, so revenue falls by at least the village)
    check(revenue(c, p) <= withLink - 1, 'F6: a cut-off village pays nothing')
  }
}
{
  // F6 blockade; F4 nothing bought in a blockaded harbour
  const c = copy(c0)
  const port = c.players.map((p) => hex(c, p.capitalHexId)).find((h) => isHarbour(c, h))
  check(!!port, 'some capital is a harbour')
  if (port) {
    const owner = c.players.find((p) => p.id === port.owner)!
    const before = revenue(c, owner)
    check(musterAt(c, port, owner.id).includes('surface'), 'F4: a harbour city builds surface ships')
    const sea = seaNeighbours(c, port)[0]
    const enemy = c.players.find((p) => p.id !== owner.id)!
    c.armies.push({ id: 'blk', playerId: enemy.id, hexId: sea.id, points: 30, dw: 600, movedThisTurn: false })
    check(blockadedBy(c, port)?.id === 'blk', 'F6: an enemy fleet beside a harbour blockades it')
    check(revenue(c, owner) === before - 4, 'F6: a blockaded capital pays nothing')
    check(musterAt(c, port, owner.id).length === 0, 'F6: nothing is bought in a blockaded harbour')
  }
}
{
  // F5 mines (ruling 14) and the foundry fed by a mine (ruling 12)
  const c = copy(c0)
  const p = c.players[0]
  const site = c.hexes.find((h) => isMineSite(h))!
  site.owner = p.id
  const capital = hex(c, p.capitalHexId)
  const base = revenue(c, p)
  const linked = linkedTo(c, p).has(site.id)
  site.works = { mine: { paysFrom: c.round + 1 } }
  check(revenue(c, p) === base, 'ruling 14: a mine does not pay in the round it is built')
  site.works = { mine: { paysFrom: c.round } }
  if (linked) check(revenue(c, p) === base + 1, 'F5: a linked mine pays 1 gc a round')
  capital.works = { foundry: true }
  if (linked) check(foundryWorks(c, capital) && musterAt(c, capital, p.id).includes('colossals'), 'ruling 12: a foundry with a held mine builds colossals')
  site.owner = c.players[1].id
  check(!foundryWorks(c, capital) && !musterAt(c, capital, p.id).includes('colossals'), 'ruling 12: no mine, no colossals')
}
{
  // F1/F4 muster: price, the cap, buying ends the move; F3 commission and limit; F3 upkeep
  let c = copy(c0)
  const me = active(c)
  me.warChest = 40
  const f = fleetsOf(c, me.id)[0]
  c = act(c, { type: 'MUSTER', armyId: f.id!, muster: 'warjacks', points: 10 })
  check(fleet(c, f.id!).points === 40 && active(c).warChest === 37, 'F1: 10 Warmachine points cost 3 gc (4 a crown, rounded up)')
  check(fleet(c, f.id!).movedThisTurn, 'F4: buying ends the fleet\'s move')
  c = act(c, { type: 'MUSTER', armyId: f.id!, muster: 'units', points: 4 })
  check(fleet(c, f.id!).points === 44 && active(c).warChest === 36, 'F4: a mustering fleet may buy again where it stands')
  const capHex = hex(c, me.capitalHexId)
  if (isHarbour(c, capHex)) {
    c = act(c, { type: 'MUSTER', armyId: f.id!, muster: 'surface', points: 160 })
    check(fleet(c, f.id!).dw === 760 && active(c).warChest === 34, 'F1: 160 Dystopian Wars points cost 2 gc (80 a crown)')
  }
  const tooMuch = act(c, { type: 'MUSTER', armyId: f.id!, muster: 'units', points: MAX_WM })
  check(tooMuch === c, 'F2: a battlegroup never passes 100 points')
  const noColossus = act(c, { type: 'MUSTER', armyId: f.id!, muster: 'colossals', points: 4 })
  check(noColossus === c, 'F4: no colossals without a working foundry')
  // commission: limit is one per city held (the capital alone allows one)
  check(fleetLimit(c, me.id) === 1, 'F3: a capital alone allows one fleet')
  check(act(c, { type: 'COMMISSION' }) === c, 'F3: no second fleet with one city')
  const town = c.hexes.find((h) => !h.owner && h.id !== capHex.id)!
  town.owner = me.id
  town.settlement = 'city'
  // the capital is occupied by the first fleet: move it out first (one fleet to a hex)
  const out = stepsFrom(c, f.hexId).find((id) => !c.armies.some((a) => a.hexId === id))
  fleet(c, f.id!).hexId = out!
  const c2 = act(c, { type: 'COMMISSION' })
  check(fleetsOf(c2, me.id).length === 2 && active(c2).warChest === active(c).warChest - 15, 'F3: a second city allows a second fleet, for 15 gc')
  check(fleetsOf(c2, me.id)[1].points === START_WM && fleetsOf(c2, me.id)[1].dw === START_DW, 'F3: a new fleet is 30 and 600 points')
}
{
  // F7/F8: a naval battle; a battle on land; the landing in two stages
  const c = copy(c0)
  const [a, d] = [c.players[0], c.players[1]]
  const fa = fleetsOf(c, a.id)[0]
  const fd = fleetsOf(c, d.id)[0]
  // two adjacent sea hexes
  const s1 = c.waters!.find((w) => seaNeighbours(c, w).length > 0)!
  const s2 = seaNeighbours(c, s1)[0]
  fa.hexId = s1.id
  fd.hexId = s2.id
  c.activePlayerIndex = 0
  let b = act(c, { type: 'MOVE', hexId: s2.id, armyId: fa.id })
  check(b.pendingBattle?.stage === 'naval', 'F7: a battle at sea is Dystopian Wars')
  const chest = [a.warChest, d.warChest]
  b = act(b, { type: 'RESOLVE_BATTLE', winner: 'attacker' })
  check(fleet(b, fa.id!).dw === 700 && fleet(b, fd.id!).dw === START_DW, 'F7: +100 to the winning battlefleet; the loser floors at 600')
  check(fleet(b, fa.id!).points === START_WM, 'F7: a sea battle leaves the battlegroups alone')
  check(b.players[0].warChest === chest[0] + 2 && b.players[1].warChest === chest[1] + 2, 'F8: both sides +2 gc')
  check(fleet(b, fa.id!).hexId === s2.id, 'the winner holds the sea hex')
  check(!b.waters!.some((w) => w.owner), 'ruling 5: sea hexes are never held')

  // the landing: a fleet at sea attacks an enemy fleet on a coastal tile
  const l = copy(c0)
  const coast = l.hexes.find((h) => seaNeighbours(l, h).length && !l.armies.some((x) => x.hexId === h.id))!
  const sea = seaNeighbours(l, coast)[0]
  const la = fleetsOf(l, l.players[0].id)[0]
  const ld = fleetsOf(l, l.players[1].id)[0]
  la.hexId = sea.id
  ld.hexId = coast.id
  coast.owner = l.players[1].id
  l.activePlayerIndex = 0
  let m = act(l, { type: 'MOVE', hexId: coast.id, armyId: la.id })
  check(m.pendingBattle?.stage === 'sea', 'F7: an attack from the sea is fought on the water first')
  const lost = act(m, { type: 'RESOLVE_BATTLE', winner: 'defender' })
  check(!lost.pendingBattle && fleet(lost, la.id!).dw === START_DW && fleet(lost, la.id!).points === START_WM && fleet(lost, la.id!).hexId === sea.id, 'ruling 13: a lost naval stage costs only the battlefleet; the fleet stays at sea')
  m = act(m, { type: 'RESOLVE_BATTLE', winner: 'attacker' })
  check(m.pendingBattle?.stage === 'shore', 'F7: the water won, the landing is fought next')
  m = act(m, { type: 'RESOLVE_BATTLE', winner: 'attacker' })
  check(!m.pendingBattle && fleet(m, la.id!).hexId === coast.id && hex(m, coast.id).owner === m.players[0].id, 'F7: the landing won, the tile is taken')
  check(fleet(m, la.id!).points === START_WM + 5 && fleet(m, la.id!).dw === START_DW + 100, 'F7: each stage pays its own game')
  check(m.players[0].warChest === l.players[0].warChest + 4, 'F8: two stages, two battles, 4 gc')
}
{
  // F9: the weaker defender chooses; flee on land; stand caps the stronger; the Mercy Rule
  const c = copy(c0)
  const [a, d] = [c.players[0], c.players[1]]
  const fa = fleetsOf(c, a.id)[0]
  const fd = fleetsOf(c, d.id)[0]
  fa.points = 75
  fa.dw = 1500 // value 150
  fd.points = 40 // value 70: 150 is more than half as much again
  const byId = new Map(c.hexes.map((h) => [h.id, h]))
  const ground = c.hexes.find((h) => landNeighbors(byId, h).filter((n) => !c.armies.some((x) => x.hexId === n.id)).length >= 2)
  check(ground, 'F9 test: a tile with two free land neighbours')
  if (ground) {
    const [back, from] = landNeighbors(byId, ground).filter((n) => !c.armies.some((x) => x.hexId === n.id))
    for (const x of c.armies.filter((x) => x.hexId === ground.id)) x.hexId = c.waters![0].id
    ground.owner = d.id
    back.owner = d.id
    from.owner = a.id
    fa.hexId = from.id
    fd.hexId = ground.id
    c.activePlayerIndex = 0
    let b = act(c, { type: 'MOVE', hexId: ground.id, armyId: fa.id })
    check(b.pendingBattle?.underdog?.choosing && b.pendingBattle.underdog.playerId === d.id, 'F9: the much weaker defender is asked first')
    check(act(b, { type: 'RESOLVE_BATTLE', winner: 'attacker' }) === b, 'F9: no result before the weaker side chooses')
    check(act(b, { type: 'UNDERDOG', choice: 'slip' }) === b, 'F9: slipping away is for the sea')
    const fled = act(b, { type: 'UNDERDOG', choice: 'flee' })
    check(!fled.pendingBattle && fleet(fled, fd.id!).hexId === back.id && fleet(fled, fd.id!).points === 35, 'F9: the weaker fleet flees to a tile of its own, −5 (half the defeat penalty)')
    check(hex(fled, ground.id).owner === a.id && fleet(fled, fa.id!).hexId === ground.id, 'F9: fleeing gives up the tile')
    check(fled.players[1].warChest === b.players[1].warChest, 'F9: fleeing is no battle, and pays nothing')
    b = act(b, { type: 'UNDERDOG', choice: 'stand' })
    check(b.pendingBattle?.underdog?.cap === 60, 'F9: standing caps the stronger side at half as much again (60 against 40)')
    const mercy = act(b, { type: 'RESOLVE_BATTLE', winner: 'attacker', mercy: true })
    check(fleet(mercy, fd.id!).points === 40 && mercy.players[1].warChest === b.players[1].warChest + 2, 'F9: the Mercy Rule spares the weaker side, and the battle still pays')
    const beaten = act(b, { type: 'RESOLVE_BATTLE', winner: 'attacker' })
    check(fleet(beaten, fd.id!).points === START_WM && fleet(beaten, fd.id!).hexId === back.id, 'F9: without the Mercy Rule it loses as any beaten fleet')
    const withdrew = act(b, { type: 'RESOLVE_BATTLE', winner: 'attacker', withdrew: true })
    check(fleet(withdrew, fd.id!).points === 35, 'F9: withdrawing off the table costs half the defeat penalty')
  }
}
{
  // F9 at sea: a D6 each, the higher decides (p33)
  const c = copy(c0)
  const [a, d] = [c.players[0], c.players[1]]
  const fa = fleetsOf(c, a.id)[0]
  const fd = fleetsOf(c, d.id)[0]
  fa.dw = 1600
  fa.points = 60
  const s1 = c.waters!.find((w) => seaNeighbours(c, w).length > 0)!
  const s2 = seaNeighbours(c, s1)[0]
  fa.hexId = s1.id
  fd.hexId = s2.id
  c.activePlayerIndex = 0
  const b = act(c, { type: 'MOVE', hexId: s2.id, armyId: fa.id })
  check(b.pendingBattle?.underdog?.choosing, 'F9: the weaker fleet at sea is asked first')
  check(act(b, { type: 'UNDERDOG', choice: 'flee' }) === b, 'F9: fleeing on land, slipping away at sea')
  const seen = { away: 0, caught: 0 }
  for (let i = 0; i < 60; i++) {
    const r = act(b, { type: 'UNDERDOG', choice: 'slip' })
    if (!r.pendingBattle) {
      seen.away++
      check(fleet(r, fd.id!).hexId === s2.id && fleet(r, fa.id!).hexId === s1.id && fleet(r, fa.id!).movedThisTurn, 'F9: slipped away, both stay put, the attacker\'s move spent')
    } else {
      seen.caught++
      check(!r.pendingBattle.underdog!.choosing && r.pendingBattle.underdog!.cap === 900, 'F9: out-sailed, the battle is fought, capped at 900 against 600')
    }
  }
  check(seen.away > 0 && seen.caught > 0, 'F9: the D6 roll goes both ways')
}
{
  // F5 building: only in the Winter, within the forest limit; ruling 10 skyport on an empty tile
  let c = copy(c0)
  const p = c.players.find((x) => buildLimit(c, x.id) > 0)!
  check(p, 'F5 test: a realm with forest')
  p.warChest = 100
  const capital = hex(c, p.capitalHexId)
  check(act(c, { type: 'BUILD', playerId: p.id, hexId: capital.id, work: 'foundry' }) === c, 'p46: nothing is built outside the Winter')
  c.winter = 'winter'
  const limit = buildLimit(c, p.id)
  const r = act(c, { type: 'BUILD', playerId: p.id, hexId: capital.id, work: 'foundry' })
  if (limit === 0) check(r === c, 'p46: no forest, no building')
  else {
    check(hex(r, capital.id).works?.foundry && r.players.find((x) => x.id === p.id)!.warChest === 85, 'F5: a Colossal Foundry costs 15 gc')
    check(r.players.find((x) => x.id === p.id)!.buildsThisYear === 1, 'p46: the build counts against the forest limit')
    if (limit === 1) check(act(r, { type: 'BUILD', playerId: p.id, hexId: capital.id, work: 'yard' }) === r, 'p46: one forest, one build a year')
  }
  const empty = c.hexes.find((h) => !h.owner && seaNeighbours(c, h).length === 0 && c.hexes.some((o) => o.owner === p.id && Math.abs(o.q - h.q) + Math.abs(o.r - h.r) + Math.abs(o.q + o.r - h.q - h.r) === 2))
  if (empty && limit > 0) {
    check(canBuild(c, p.id, empty, 'skyport') === null, 'ruling 10: a skyport on an empty tile touching held land')
    const s = act(c, { type: 'BUILD', playerId: p.id, hexId: empty.id, work: 'skyport' })
    check(hex(s, empty.id).owner === p.id && hex(s, empty.id).works?.skyport, 'ruling 10: building on an empty tile claims it')
  }
}
{
  // the Winter: harbour bonus (ruling 4), mercenaries leave (F10), the year's building resets
  let c = copy(c0)
  const p = c.players.find((x) => isHarbour(c, hex(c, x.capitalHexId)))
  if (p) {
    const f = fleetsOf(c, p.id)[0]
    f.points = 50
    f.mercs = 8
    p.buildsThisYear = 2
    c.winter = 'autumn'
    const chest = p.warChest
    c = act(c, { type: 'ADVANCE_WINTER' })
    const q = c.players.find((x) => x.id === p.id)!
    check(q.warChest >= chest + 1, 'ruling 4: a fleet wintering in harbour adds 1 gc')
    check(fleet(c, f.id!).points === 42 && !fleet(c, f.id!).mercs, 'F10: mercenaries leave at the Winter')
    check(q.buildsThisYear === 0, 'p46: a new construction phase each Winter')
  }
}

// ---- 3. whole campaigns at random
function invariants(c: Campaign, tag: string) {
  const at = new Set<string>()
  for (const a of c.armies) {
    check(a.points >= START_WM && a.points <= MAX_WM, `${tag}: battlegroup within 30-100 (${a.points})`)
    check((a.dw ?? 0) >= START_DW && (a.dw ?? 0) <= MAX_DW, `${tag}: battlefleet within 600-2000 (${a.dw})`)
    check(!at.has(a.hexId), `${tag}: one fleet to a hex`)
    at.add(a.hexId)
    check(c.hexes.some((h) => h.id === a.hexId) || isSea(c, a.hexId), `${tag}: every fleet on the map`)
  }
  for (const p of c.players) {
    check(fleetsOf(c, p.id).length <= MAX_FLEETS, `${tag}: at most 4 fleets`)
    check(p.warChest >= 0, `${tag}: no debt`)
  }
  check(!c.waters!.some((w) => w.owner), `${tag}: sea hexes never held`)
}
let battles = 0
let naval = 0
let landings = 0
let fled = 0
let slipped = 0
let bought = 0
let commissioned = 0
let built = 0
let maxValue = 0
for (let run = 0; run < RUNS; run++) {
  const players = 2 + (run % 5)
  let c = start(players, 500 + run)
  const tag = `run ${run} (${players}p)`
  for (let guard = 0; guard < 6000 && c.status === 'active'; guard++) {
    if (c.winter === 'winter') {
      for (const p of c.players)
        for (const h of c.hexes)
          for (const w of ['mine', 'foundry', 'yard', 'skyport'] as const)
            if (Math.random() < 0.05 && !canBuild(c, p.id, h, w)) {
              c = act(c, { type: 'BUILD', playerId: p.id, hexId: h.id, work: w })
              built++
            }
      c = act(c, { type: 'ADVANCE_WINTER' })
    } else if (c.winter) c = act(c, { type: 'ADVANCE_WINTER' })
    else if (c.pendingBattle) {
      const pb = c.pendingBattle
      if (pb.underdog?.choosing) {
        const choice = pb.stage === 'naval' ? (Math.random() < 0.5 ? 'slip' : 'stand') : Math.random() < 0.5 ? 'flee' : 'stand'
        const n = act(c, { type: 'UNDERDOG', choice })
        if (n === c) c = act(c, { type: 'UNDERDOG', choice: 'stand' })
        else {
          if (!n.pendingBattle) choice === 'flee' ? fled++ : slipped++
          c = n
        }
      } else {
        battles++
        if (pb.stage === 'naval') naval++
        if (pb.stage === 'sea') landings++
        c = act(c, { type: 'RESOLVE_BATTLE', winner: Math.random() < 0.5 ? 'attacker' : 'defender', withdrew: Math.random() < 0.1 })
      }
    } else {
      const me = active(c)
      if (Math.random() < 0.3) {
        const n = act(c, { type: 'COMMISSION' })
        if (n !== c) commissioned++
        c = n
      }
      for (const f of fleetsOf(c, me.id)) {
        if (c.pendingBattle) break
        const h = c.hexes.find((x) => x.id === f.hexId)
        const offer = h ? musterAt(c, h, me.id) : []
        if (offer.length && Math.random() < 0.4) {
          const kind = offer[Math.floor(Math.random() * offer.length)]
          const pts = kind === 'surface' || kind === 'escorts' || kind === 'airborne' || kind === 'flagships' ? 80 * (1 + Math.floor(Math.random() * 3)) : 4 * (1 + Math.floor(Math.random() * 3))
          const n = act(c, { type: 'MUSTER', armyId: f.id!, muster: kind, points: pts })
          if (n !== c) bought++
          c = n
          continue
        }
        const steps = stepsFrom(c, f.hexId)
        if (!steps.length) continue
        // half the time, toward the nearest enemy fleet, so battles happen
        const enemies = c.armies.filter((a) => a.playerId !== me.id).map((a) => cellAt(c, a.hexId)!)
        const dist = (id: string) => Math.min(...enemies.map((e) => hexDistance(cellAt(c, id)!, e)))
        const pick = Math.random() < 0.5 && enemies.length ? steps.reduce((x, y) => (dist(x) <= dist(y) ? x : y)) : steps[Math.floor(Math.random() * steps.length)]
        c = act(c, { type: 'MOVE', hexId: pick, armyId: f.id })
      }
      if (!c.pendingBattle) c = act(c, { type: 'END_TURN' })
    }
    invariants(c, tag)
    for (const a of c.armies) maxValue = Math.max(maxValue, fleetValue(a as Army))
  }
  check(c.status === 'finished', `${tag}: the campaign reaches its end`)
  const again = JSON.parse(JSON.stringify(c)) as Campaign
  check(JSON.stringify(again) === JSON.stringify(c), `${tag}: survives a save`)
}
console.log(
  `${RUNS} campaigns: ${battles} battles (${naval} at sea, ${landings} landings), ${fled} fled, ${slipped} slipped away, ${bought} musters, ${commissioned} fleets commissioned, ${built} works built, largest fleet value ${maxValue}`,
)
console.log(failures ? `${failures} FAILURES` : 'all checks passed')
process.exit(failures ? 1 : 0)
void ({} as Hex)
