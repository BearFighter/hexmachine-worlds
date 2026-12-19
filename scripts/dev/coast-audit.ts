// Audits the coast of maps as they are drawn (settlement tiles included).
// npx tsx scripts/dev/coast-audit.ts [maps] [players,...]
//  - mismatched joins: two coast edges meeting whose ground profiles differ by more than 1 mm
//    (a cliff over a beach), or a coast end meeting the wrong kind of edge
//  - raw edges: a land or coast edge facing open water with no tile to carry it on
import { createCampaign } from '../../src/campaign/engine'
import { defaultHeraldry } from '../../src/campaign/data'
import { edgeAt, edgeClass, TILES } from '../../src/world/catalog'
import { key, neighbor, opposite } from '../../src/world/hexgrid'
import type { Campaign } from '../../src/campaign/types'

export function audit(c: Campaign): { mismatched: number; raw: number; where: string[] } {
  const cells = new Map<string, { q: number; r: number; tile: string; rot: number; board: boolean }>()
  for (const h of c.hexes) cells.set(h.id, { q: h.q, r: h.r, tile: h.showTile, rot: h.showRot, board: true })
  for (const s of c.sea) cells.set(key(s.q, s.r), { ...s, board: false })
  let mismatched = 0
  let raw = 0
  const where: string[] = []
  const profile = (t: { tile: string; rot: number }, d: number) => TILES[t.tile].coastProfile?.[(((d - t.rot) % 6) + 6) % 6]
  for (const t of cells.values())
    for (let d = 0; d < 6; d++) {
      const nb = neighbor(t, d)
      const n = cells.get(key(nb.q, nb.r))
      const mine = edgeAt(TILES[t.tile], t.rot, d)
      if (!n) {
        if (mine !== 'Sea') {
          raw++
          where.push(`raw ${t.tile}@${t.q},${t.r} dir ${d} (${mine})`)
        }
        continue
      }
      if (d > 2) continue // each join once
      const theirs = edgeAt(TILES[n.tile], n.rot, opposite(d))
      const a = edgeClass(mine)
      const b = edgeClass(theirs)
      const coast = (x: string) => x === 'a' || x === 'b'
      let bad = false
      if (coast(a) || coast(b)) {
        if (!(coast(a) && coast(b) && a !== b)) bad = true
        else {
          const p = profile(t, d)
          const o = profile(n, opposite(d))
          if (p && o && !p.every((h, k) => Math.abs(h - o[o.length - 1 - k]) <= 1.0)) bad = true
        }
      } else if ((a === 'S') !== (b === 'S')) bad = true
      if (bad) {
        mismatched++
        where.push(`join ${t.tile}@${t.q},${t.r} (${mine}) | ${n.tile} (${theirs})${t.board && n.board ? '' : ' scenery'}`)
      }
    }
  return { mismatched, raw, where }
}

if (process.argv[1]?.includes('coast-audit')) {
  const maps = Number(process.argv[2] ?? 15)
  const counts = (process.argv[3] ?? '2,3,4,6').split(',').map(Number)
  for (const players of counts) {
    let mm = 0, raw = 0, clean = 0
    const sample: string[] = []
    for (let i = 0; i < maps; i++) {
      const c = createCampaign({
        players: Array.from({ length: players }, (_, k) => ({ name: `P${k + 1}`, faction: 'Cygnar', heraldry: defaultHeraldry(k) })),
        rounds: 10,
        unusedCapitals: 'unexplored',
        seed: 300 + i * 7919 + players,
      })
      const a = audit(c)
      mm += a.mismatched
      raw += a.raw
      if (!a.mismatched && !a.raw) clean++
      if (sample.length < 6) sample.push(...a.where.slice(0, 3))
    }
    console.log(`players ${players}: mismatched joins ${(mm / maps).toFixed(1)} a map, raw edges ${(raw / maps).toFixed(1)} a map, clean maps ${clean}/${maps}`)
    for (const s of sample.slice(0, 6)) console.log('   ' + s)
  }
}
