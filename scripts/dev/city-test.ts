/**
 * Walled cities (src/world/citylayout.ts, src/campaign/construction.ts) on real maps, through the real
 * reducer: Fleets and Foundries campaigns started as the setup screen starts them, on island chains laid with
 * the setup screen's defaults for the player count (islandChainDefaults).
 *
 *   npx tsx scripts/dev/city-test.ts [seeds per player count, default 4]
 *
 * 1. Every capital: a keep on its own hex, a wall that closes round it (each end meets the next piece or the
 *    shore, the city side of every piece faces only the city), docks on its shore if it is on the coast, and
 *    no capital nearer than 5 hexes to another.
 * 2. Mighty Empires p46 through the RAISE action: only in the Winter, only in a fleets campaign, 15 gc for a
 *    village; a city raised beside the capital joins it and the wall closes round both.
 * 3. An open-war campaign draws no Epic Cities and builds none.
 */
import { defaultHeraldry } from '../../src/campaign/data'
import { cannotRaise } from '../../src/campaign/construction'
import { campaignReducer } from '../../src/campaign/engine'
import type { Campaign } from '../../src/campaign/types'
import { TILES, edgeAt, edgeClass } from '../../src/world/catalog'
import { layCities } from '../../src/world/citylayout'
import { distance, key, neighbor, parseKey } from '../../src/world/hexgrid'
import { islandChainDefaults } from '../../src/world/islandgen'

const SEEDS = Number(process.argv[2] ?? 4)
let failures = 0
const check = (ok: unknown, what: string) => {
  if (ok) return
  failures++
  console.error('FAIL ' + what)
}
const mod6 = (n: number) => ((n % 6) + 6) % 6
const FACTIONS = ['Cygnar', 'Khador', 'Protectorate of Menoth', 'Cryx', 'Skorne', 'Mercenaries']
const start = (players: number, seed: number, mode: 'fleets' | 'open'): Campaign =>
  campaignReducer(null, {
    type: 'START',
    config: {
      players: Array.from({ length: players }, (_, i) => ({ name: `P${i + 1}`, faction: FACTIONS[i % FACTIONS.length], heraldry: defaultHeraldry(i) })),
      rounds: 12,
      unusedCapitals: 'unexplored',
      mode,
      ...(mode === 'fleets' ? { islandChain: islandChainDefaults(players) } : {}),
      seed,
    },
  } as never)!

/** The wall invariants for every city on the map; returns how many wall and docks cells are drawn. */
function checkWalls(c: Campaign, label: string): { walls: number; docks: number } {
  const laid = layCities(c.hexes, c.seed, c.sea)
  const board = new Map(c.hexes.map((h) => [h.id, h]))
  const scenery = new Map(c.sea.map((s) => [key(s.q, s.r), s]))
  let walls = 0
  let docks = 0
  for (const [k, s] of laid.shown) {
    const t = TILES[s.tile]
    const cell = board.get(k) ?? scenery.get(k)!
    // whatever is drawn has the water of the tile it stands for, edge for edge
    const was = TILES[cell.tile]
    check([0, 1, 2, 3, 4, 5].every((d) => edgeClass(edgeAt(t, s.rot, d)) === edgeClass(edgeAt(was, cell.rot, d))), `${label}: ${s.tile} on ${k} keeps the edges of ${cell.tile}`)
    if (t.cityPart === 'docks') docks++
    if (!t.wall) continue
    walls++
    const at = parseKey(k)
    const cross = [mod6(t.wall.start - 1 + s.rot), mod6(t.wall.start + t.wall.len + s.rot)]
    const citySide = Array.from({ length: t.wall.len }, (_, i) => mod6(t.wall!.start + i + s.rot))
    for (let d = 0; d < 6; d++) {
      const nk = key(neighbor(at, d).q, neighbor(at, d).r)
      const ns = laid.shown.get(nk)
      const nw = ns && TILES[ns.tile].wall
      const ncell = board.get(nk) ?? scenery.get(nk)
      if (cross.includes(d)) {
        const carried = nw && [mod6(nw.start - 1 + ns!.rot), mod6(nw.start + nw.len + ns!.rot)].includes(mod6(d + 3))
        const shore = !ncell || (ns && TILES[ns.tile].cityPart === 'docks') || TILES[ncell.tile].edges.every((e) => edgeClass(e) === 'S')
        check(carried || shore, `${label}: the wall on ${k} ends at edge ${d} against ${nk}, neither wall, docks nor open sea`)
      } else if (citySide.includes(d)) check(laid.cityOf.has(nk), `${label}: wall ${k} city side faces ${nk}, not a city hex`)
      else check(!laid.cityOf.has(nk), `${label}: wall ${k} outer side faces city hex ${nk}`)
    }
  }
  return { walls, docks }
}

let capitals = 0
let coastal = 0
let harboured = 0
let raised = 0
for (const players of [2, 4, 6, 8]) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const c = start(players, seed * 7919 + players, 'fleets')
    const label = `${players} players, seed ${seed}`
    const laid = layCities(c.hexes, c.seed, c.sea)
    checkWalls(c, label)
    const scenery = new Map(c.sea.map((s) => [key(s.q, s.r), s]))
    const caps = c.players.map((p) => c.hexes.find((h) => h.id === p.capitalHexId)!)
    for (const cap of caps) {
      capitals++
      check(laid.walled.has(cap.id), `${label}: the capital at ${cap.id} is walled`)
      check(TILES[laid.shown.get(cap.id)?.tile ?? '']?.settlement.includes('fortress'), `${label}: the capital at ${cap.id} shows a keep, not ${laid.shown.get(cap.id)?.tile}`)
      const shore = [0, 1, 2, 3, 4, 5].map((d) => key(neighbor(cap, d).q, neighbor(cap, d).r)).filter((k) => scenery.has(k) && TILES[scenery.get(k)!.tile].edges.some((e) => ['S', 'a', 'b'].includes(edgeClass(e))))
      if (shore.length) {
        coastal++
        const has = shore.every((k) => TILES[laid.shown.get(k)?.tile ?? '']?.cityPart === 'docks' || TILES[scenery.get(k)!.tile].edges.every((e) => edgeClass(e) === 'S'))
        if (has) harboured++
        check(has, `${label}: docks stand all along the shore of the capital at ${cap.id}`)
      }
      check(caps.every((o) => o === cap || distance(o, cap) >= 5), `${label}: no capital within 5 hexes of ${cap.id}`)
    }
    // p46: a village beside the capital, built up in the Winter
    for (const p of c.players) {
      const cap = c.hexes.find((h) => h.id === p.capitalHexId)!
      for (let d = 0; d < 6 && raised < 12; d++) {
        const t = JSON.parse(JSON.stringify(c)) as Campaign
        const n = neighbor(cap, d)
        const v = t.hexes.find((h) => h.q === n.q && h.r === n.r)
        if (!v || v.settlement === 'capital') continue
        // the village a realm holds after taking the tile (Tile Type chart, p13)
        v.owner = p.id
        v.settlement = 'village'
        const me = t.players.find((x) => x.id === p.id)!
        me.warChest = 20
        check(cannotRaise(t, p.id, v, 'city') !== null, `${label}: no building outside the Winter`)
        t.winter = 'winter'
        if (cannotRaise(t, p.id, v, 'city')) continue
        const after = campaignReducer(t, { type: 'RAISE', playerId: p.id, hexId: v.id, to: 'city' })!
        const av = after.hexes.find((h) => h.id === v.id)!
        check(av.settlement === 'city' && after.players.find((x) => x.id === p.id)!.warChest === 5, `${label}: the village at ${v.id} is a city for 15 gc`)
        const grown = layCities(after.hexes, after.seed, after.sea)
        check(grown.cityOf.get(v.id) === cap.id && grown.walled.has(cap.id), `${label}: the capital has grown over ${v.id} and is walled`)
        checkWalls(after, `${label}, grown over ${v.id}`)
        raised++
        break
      }
    }
  }
}
check(raised > 0, 'some capital could be grown')
{
  const open = start(4, 4242, 'open')
  const cap = open.hexes.find((h) => h.id === open.players[0].capitalHexId)!
  const v = open.hexes.find((h) => h !== cap && distance(h, cap) === 1)
  if (v) {
    v.owner = open.players[0].id
    v.settlement = 'village'
    open.winter = 'winter'
    open.players[0].warChest = 50
    check(cannotRaise(open, open.players[0].id, v, 'city') !== null, 'no city building in an open war')
    check(campaignReducer(open, { type: 'RAISE', playerId: open.players[0].id, hexId: v.id, to: 'city' }) === open, 'RAISE changes nothing in an open war')
  }
}
console.log(`${capitals} capitals, all walled with a keep; ${harboured}/${coastal} coastal capitals have docks; ${raised} capitals grown by a tile through RAISE`)
console.log(failures ? `${failures} failures` : 'all checks passed')
process.exit(failures ? 1 : 0)
