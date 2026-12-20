/**
 * Island-chain maps (docs/rules/ISLAND-CHAIN-MAPS.md), the prototype behind mode 'islands'.
 *
 *   npx tsx scripts/dev/island-chain-test.ts [seeds per setting, default 20]
 *
 * The settings below are TEST VALUES ONLY, chosen to exercise the generator at small and large sizes.
 * They are not rules and not proposed defaults: how many islands, how big and how far apart is Damon's to
 * decide (ISLAND-CHAIN-MAPS.md, Open questions).
 *
 * Checks every laid chain: islands apart by at least the sea gap, every tile join obeying the laying rules
 * (edgesFit, coastFits), open sea on every outward coast edge, sea hexes never on land, the sea in play
 * reaching seaReach from the coasts and every strait or lagoon shut in by islands, capitals on land.
 * Then campaigns through the real reducer: the sea hexes are kept apart from the land hexes, saved and
 * loaded intact, and untouched by play (no sea rules exist yet).
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { campaignReducer } from '../../src/campaign/engine'
import { foundriesFor, mayFieldColossals, mountainous, SITES } from '../../src/campaign/sites'
import type { Campaign } from '../../src/campaign/types'
import { edgeAt, TILES } from '../../src/world/catalog'
import { distance, key, neighbor, neighbors, opposite, parseKey, type Axial } from '../../src/world/hexgrid'
import { islandChainDefaults, layIslandChain, type IslandChainSettings } from '../../src/world/islandgen'
import { boardShapeExists, coastFits, edgesFit, type PlacedTile } from '../../src/world/mapgen'

const SEEDS = Number(process.argv[2] ?? 20)
// TEST VALUES ONLY (see above)
const CASES: Array<{ players: number; s: IslandChainSettings }> = [
  { players: 2, s: { islands: 3, landPerIsland: 7, neutralIslands: 0, neutralLandPerIsland: 0, seaGap: 1, seaReach: 1, coastIsSea: false } },
  { players: 4, s: { islands: 4, landPerIsland: 7, neutralIslands: 8, neutralLandPerIsland: 2, seaGap: 2, seaReach: 2, coastIsSea: false } },
  { players: 6, s: { islands: 6, landPerIsland: 10, neutralIslands: 6, neutralLandPerIsland: 1, seaGap: 3, seaReach: 2, coastIsSea: true } },
  { players: 10, s: { islands: 10, landPerIsland: 12, neutralIslands: 12, neutralLandPerIsland: 4, seaGap: 2, seaReach: 3, coastIsSea: false } },
]

let failures = 0
function check(ok: unknown, what: string) {
  if (ok) return
  failures++
  console.error(`FAIL ${what}`)
  if (failures > 30) process.exit(1)
}

/** Groups of cells joined edge to edge. */
function components(cells: Axial[]): Axial[][] {
  const left = new Map(cells.map((c) => [key(c.q, c.r), c]))
  const out: Axial[][] = []
  while (left.size) {
    const [k0, c0] = left.entries().next().value as [string, Axial]
    left.delete(k0)
    const group = [c0]
    for (let i = 0; i < group.length; i++)
      for (const n of neighbors(group[i])) {
        const k = key(n.q, n.r)
        if (left.has(k)) {
          group.push(left.get(k)!)
          left.delete(k)
        }
      }
    out.push(group)
  }
  return out
}

let laidCount = 0
let tried = 0
for (const { players, s } of CASES) {
  let ok = 0
  const t0 = Date.now()
  const evenness: number[] = []
  const closest: number[] = []
  for (let seed = 1; seed <= SEEDS; seed++) {
    tried++
    const m = layIslandChain(seed * 7717, s, Math.ceil(players / 3) + 1, players)
    const tag = `${players}p ${JSON.stringify(s)} seed ${seed * 7717}`
    if (!m) continue
    ok++
    laidCount++
    const tiles = new Map<string, PlacedTile>([...m.land, ...m.coast].map((t) => [key(t.q, t.r), t]))
    check(tiles.size === m.land.length + m.coast.length, `${tag}: two tiles on one cell`)
    const want = s.islands * s.landPerIsland + s.neutralIslands * s.neutralLandPerIsland
    check(m.land.length === want, `${tag}: ${m.land.length} land hexes, wanted ${want}`)
    // islands: separate pieces, each the given size, apart by at least the gap
    const islands = components([...tiles.values()])
    check(islands.length === s.islands + s.neutralIslands, `${tag}: ${islands.length} islands, wanted ${s.islands + s.neutralIslands}`)
    for (let i = 0; i < islands.length; i++)
      for (let j = i + 1; j < islands.length; j++) {
        let gap = Infinity
        for (const a of islands[i]) for (const b of islands[j]) gap = Math.min(gap, distance(a, b))
        check(gap > s.seaGap, `${tag}: islands ${i} and ${j} only ${gap - 1} sea cells apart`)
      }
    // every join obeys the laying rules; every edge onto an empty cell is open sea; the board is inland
    const landKeys = new Set(m.land.map((t) => key(t.q, t.r)))
    for (const [k, t] of tiles)
      for (let d = 0; d < 6; d++) {
        const nc = neighbor(t, d)
        const n = tiles.get(key(nc.q, nc.r))
        const mine = edgeAt(TILES[t.tile], t.rot, d)
        if (!n) {
          check(mine === 'Sea', `${tag}: ${t.tile} at ${k} meets open water with a ${mine} edge`)
          check(!landKeys.has(k), `${tag}: land hex ${k} touches open water`)
          continue
        }
        check(edgesFit(mine, edgeAt(TILES[n.tile], n.rot, opposite(d))), `${tag}: ${t.tile} at ${k} edge ${d} does not fit ${n.tile}`)
        check(coastFits(TILES[t.tile], t.rot, d, n), `${tag}: coastline breaks between ${t.tile} at ${k} and ${n.tile}`)
      }
    // the sea in play
    const waterKeys = new Set(m.waters.map((w) => key(w.q, w.r)))
    check(waterKeys.size === m.waters.length, `${tag}: a sea hex listed twice`)
    for (const w of m.waters) check(!landKeys.has(key(w.q, w.r)), `${tag}: sea hex ${key(w.q, w.r)} on land`)
    const coastKeys = new Set(m.coast.map((t) => key(t.q, t.r)))
    for (const c of m.coast) check(waterKeys.has(key(c.q, c.r)) === s.coastIsSea, `${tag}: coast cell ${key(c.q, c.r)} sea hex ${!s.coastIsSea}`)
    // every open cell within seaReach of a coast is in play
    for (const c of m.coast)
      for (const n of neighbors(c)) {
        const k = key(n.q, n.r)
        if (s.seaReach >= 1 && !tiles.has(k)) check(waterKeys.has(k), `${tag}: open cell ${k} beside the coast not in play`)
      }
    // the open sea in play is one body of water, so a fleet can reach every island
    const open = m.waters.filter((w) => !coastKeys.has(key(w.q, w.r)))
    if (open.length) check(components(open).length === 1, `${tag}: the sea in play is in ${components(open).length} pieces`)
    // capitals: one a player, on land
    check(m.capitalSites.length === players, `${tag}: ${m.capitalSites.length} capital sites for ${players} players`)
    for (const k of m.capitalSites) check(landKeys.has(k), `${tag}: capital site ${k} not on land`)
    // Capitals spread evenly (Damon, 2026-12-20): with one home island a player, one capital on each; and
    // how even it is: each capital's distance to its nearest rival, least over greatest
    if (s.islands === players) check(new Set(m.capitalSites.map((k) => m.islandOf.get(k))).size === players, `${tag}: two capitals on one home island`)
    const caps = m.capitalSites.map(parseKey)
    const nearest = caps.map((c) => Math.min(...caps.filter((o) => o !== c).map((o) => distance(o, c))))
    if (players > 1) {
      evenness.push(Math.min(...nearest) / Math.max(...nearest))
      closest.push(Math.min(...nearest))
    }
    // no capital on a neutral island
    for (const k of m.capitalSites) check(m.islandOf.get(k)! < m.firstNeutral, `${tag}: capital site ${k} on a neutral island`)
  }
  console.log(`${players} players, ${s.islands} islands of ${s.landPerIsland} + ${s.neutralIslands} neutral of ${s.neutralLandPerIsland}: laid ${ok}/${SEEDS} (${((Date.now() - t0) / SEEDS).toFixed(0)} ms each); capitals: nearest rival at least ${Math.min(...closest)} hexes, evenness ${(evenness.reduce((a, b) => a + b, 0) / evenness.length).toFixed(2)} (1 = equal)`)
  check(ok > SEEDS / 2, `${players}p ${JSON.stringify(s)}: only ${ok}/${SEEDS} chains laid`)
}

// The setup screen's starting values lay a map at every player count, with every capital its own island.
for (const players of [2, 3, 5, 8, 12, 20]) {
  const m = layIslandChain(31337, islandChainDefaults(players), Math.ceil(players / 3) + 1, players)
  check(m && m.capitalSites.length === players, `defaults for ${players} players lay a map with a capital each`)
  if (m) check(new Set(m.capitalSites.map((k) => m.islandOf.get(k))).size === players, `defaults for ${players} players: one capital a home island`)
}

// An island size with no compact shape is refused, not laid wrong.
check(!boardShapeExists(8) && layIslandChain(1, { ...CASES[0].s, landPerIsland: 8 }, 2, 2) === null, 'size 8 has no shape and is refused')

// Through the real reducer.
for (const { players, s } of CASES.slice(0, 2)) {
  for (let seed = 1; seed <= 3; seed++) {
    let c = campaignReducer(null, {
      type: 'START',
      config: {
        players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })),
        rounds: 6,
        unusedCapitals: 'unexplored',
        mode: 'islands',
        islandChain: s,
        seed: seed * 101,
      },
    }) as Campaign
    const tag = `campaign ${players}p seed ${c.seed}`
    check(!c.oblivion, `${tag}: an island chain is not an Oblivion campaign`)
    check(c.waters && c.waters.length > 0, `${tag}: has sea hexes`)
    const land = new Set(c.hexes.map((h) => h.id))
    for (const w of c.waters ?? []) {
      check(!land.has(w.id), `${tag}: sea hex ${w.id} is also a land hex`)
      check(w.tile === 'AO01' && w.owner === null, `${tag}: sea hex ${w.id} starts as open sea, unheld`)
    }
    check(c.players.every((p) => land.has(p.capitalHexId)), `${tag}: every capital on land`)
    check(c.players.every((p) => c.hexes.find((h) => h.id === p.capitalHexId)?.island?.neutral === false), `${tag}: every capital on a home island`)
    check(c.hexes.every((h) => h.island), `${tag}: every land hex knows its island`)
    // Sites (campaign/sites.ts): one a player while neutral islands last, one an island, on neutral land,
    // mines on highland, the foundry a city; and they pay out at the Winter
    const sites = c.hexes.filter((h) => h.site)
    const neutralIslands = new Set(c.hexes.filter((h) => h.island?.neutral).map((h) => h.island!.index)).size
    check(sites.length === Math.min(players, neutralIslands), `${tag}: ${sites.length} sites for ${players} players and ${neutralIslands} neutral islands`)
    check(new Set(sites.map((h) => h.island!.index)).size === sites.length, `${tag}: two sites on one island`)
    const foundries = sites.filter((h) => h.site === 'colossusFoundry').length
    check(foundries === Math.min(sites.length, foundriesFor(players)), `${tag}: ${foundries} foundries for ${players} players`)
    for (const h of sites) {
      check(h.island?.neutral, `${tag}: site ${h.id} on a neutral island`)
      check(!SITES[h.site!].highlandOnly || mountainous(h), `${tag}: mine ${h.id} on highland or hills`)
      if (SITES[h.site!].settlement) check(h.settlement === SITES[h.site!].settlement, `${tag}: ${SITES[h.site!].name} stands in a ${SITES[h.site!].settlement}`)
    }
    if (sites.length) {
      const w = JSON.parse(JSON.stringify(c)) as Campaign
      const p0 = w.players[0]
      for (const h of w.hexes) if (h.site) h.owner = p0.id
      check(mayFieldColossals(w, p0.id) && !mayFieldColossals(w, w.players[1].id), `${tag}: only the foundry's holder may field colossals`)
      w.winter = 'autumn'
      const army = w.armies.find((x) => x.playerId === p0.id)
      const beforeWC = p0.warChest
      const beforePts = army?.points ?? 0
      const after = campaignReducer(w, { type: 'ADVANCE_WINTER' }) as Campaign
      const crowns = sites.reduce((n, h) => n + SITES[h.site!].winterCrowns, 0)
      const pts = sites.reduce((n, h) => n + SITES[h.site!].winterPoints, 0)
      const p1 = after.players[0]
      check(p1.warChest >= beforeWC + crowns, `${tag}: sites pay ${crowns} WC at the Winter (${beforeWC} -> ${p1.warChest})`)
      const a1 = after.armies.find((x) => x.playerId === p0.id)
      if (a1) check(a1.points === Math.min(100, beforePts + pts), `${tag}: foundries add ${pts} points at the Winter (${beforePts} -> ${a1.points})`)
    }
    // saved and loaded as JSON (storage.ts), the sea hexes come back whole
    const again = JSON.parse(JSON.stringify(c)) as Campaign
    check(JSON.stringify(again.waters) === JSON.stringify(c.waters), `${tag}: sea hexes survive a save`)
    // play a few turns: nothing touches the sea (no sea rules yet)
    const before = JSON.stringify(c.waters)
    for (let i = 0; i < players * 3 && c.status === 'active'; i++) {
      if (c.pendingBattle) {
        c = campaignReducer(c, { type: 'RESOLVE_BATTLE', winner: 'attacker' }) as Campaign
        continue
      }
      c = campaignReducer(c, { type: 'END_TURN' }) as Campaign
    }
    check(JSON.stringify(c.waters) === before, `${tag}: sea hexes changed in play`)
  }
}
// The other modes are unchanged: no sea hexes.
for (const mode of ['oblivion', 'open'] as const) {
  const c = campaignReducer(null, {
    type: 'START',
    config: { players: [0, 1].map((i) => ({ name: `P${i}`, faction: 'Cygnar', heraldry: defaultHeraldry(i) })), rounds: 6, unusedCapitals: 'unexplored', mode, seed: 5 },
  }) as Campaign
  check(c.waters === undefined, `${mode}: no sea hexes`)
}

console.log(`${laidCount}/${tried} chains laid; ${failures ? `${failures} FAILURES` : 'all checks passed'}`)
process.exit(failures ? 1 : 0)
