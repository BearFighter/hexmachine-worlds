/**
 * Faces that can carry a lit window (Damon, 2026-12-20): "it should only work on flat surfaces that are
 * perpendicular to the ground so it only appears on flat building surfaces that are large enough to fit a
 * window, and never on walls", and "all buildings are 2-3 storeys max".
 *
 * A window face is a flat vertical region of the tile mesh (coplanar triangles joined edge to edge) at least
 * MIN_FACE_MM wide and tall that stands on the street and ends below HOUSE_TOP_MM. Measured on the Hexton
 * meshes: house fronts are 3-4.3 mm tall, from street level (~1.8 mm) to at most ~7.4 mm; the faces of city
 * walls (Epic Cities Wall Set) run 6-7 mm tall up to 9.4 mm, and their towers and battlements start above
 * 8 mm, so none of them qualify. Window rows are drawn one per storey of STOREY_MM, three at most
 * (terrainMaterial.ts), measured from each face's own foot.
 *
 * The triangles of window faces get their own copies of their vertices, carrying aWin = (1, foot mm, height
 * mm); every other vertex carries 0, so the flag never bleeds onto roofs and walls that share a corner.
 */
import * as THREE from 'three'

const MM = 32.5 // print mm per tile unit (circumradius 1 = 32.5 mm)
export const MIN_FACE_MM = 2.0
export const HOUSE_TOP_MM = 8.0
export const STREET_TOP_MM = 4.5
export const STOREY_MM = 2.1

export function markWindowFaces(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const index = g.getIndex()
  const nv = pos.count
  if (!index) {
    g.setAttribute('aWin', new THREE.BufferAttribute(new Float32Array(nv * 3), 3))
    return
  }
  const p = pos.array as Float32Array
  const idx = index.array
  const T = idx.length / 3
  const nx = new Float32Array(T)
  const ny = new Float32Array(T)
  const nz = new Float32Array(T)
  const d = new Float32Array(T)
  const ok = new Uint8Array(T)
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3] * 3
    const b = idx[t * 3 + 1] * 3
    const c = idx[t * 3 + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    const L = Math.hypot(x, y, z)
    if (L < 1e-12) continue
    x /= L; y /= L; z /= L
    nx[t] = x; ny[t] = y; nz[t] = z
    d[t] = x * p[a] + y * p[a + 1] + z * p[a + 2]
    ok[t] = Math.abs(y) < 0.12 ? 1 : 0 // perpendicular to the ground
  }
  // join vertical triangles that share a corner (welded by position) and lie in one plane
  const parent = new Int32Array(T)
  for (let t = 0; t < T; t++) parent[t] = t
  const find = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const byCorner = new Map<string, number[]>()
  for (let t = 0; t < T; t++) {
    if (!ok[t]) continue
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k] * 3
      const key = `${Math.round(p[i] * 4000)},${Math.round(p[i + 1] * 4000)},${Math.round(p[i + 2] * 4000)}`
      const list = byCorner.get(key)
      if (list) list.push(t)
      else byCorner.set(key, [t])
    }
  }
  for (const ts of byCorner.values())
    for (let i = 0; i < ts.length; i++)
      for (let j = i + 1; j < ts.length; j++) {
        const a = ts[i], b = ts[j]
        if (nx[a] * nx[b] + ny[a] * ny[b] + nz[a] * nz[b] < 0.99 || Math.abs(d[a] - d[b]) > 0.003) continue
        parent[find(a)] = find(b)
      }
  // each region's extent: along the face, and up
  const ext = new Map<number, { y0: number; y1: number; u0: number; u1: number }>()
  for (let t = 0; t < T; t++) {
    if (!ok[t]) continue
    const r = find(t)
    let e = ext.get(r)
    if (!e) ext.set(r, (e = { y0: Infinity, y1: -Infinity, u0: Infinity, u1: -Infinity }))
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k] * 3
      const u = -nz[r] * p[i] + nx[r] * p[i + 2]
      e.y0 = Math.min(e.y0, p[i + 1]); e.y1 = Math.max(e.y1, p[i + 1])
      e.u0 = Math.min(e.u0, u); e.u1 = Math.max(e.u1, u)
    }
  }
  const windowFace = (t: number) => {
    if (!ok[t]) return null
    const e = ext.get(find(t))!
    const w = (e.u1 - e.u0) * MM, h = (e.y1 - e.y0) * MM
    if (w < MIN_FACE_MM || h < MIN_FACE_MM) return null
    if (e.y0 * MM > STREET_TOP_MM || e.y1 * MM > HOUSE_TOP_MM) return null
    return e
  }
  const tris: number[] = []
  for (let t = 0; t < T; t++) if (windowFace(t)) tris.push(t)
  // copy the window triangles' vertices so their flag is theirs alone
  const total = nv + tris.length * 3
  // gltfpack leaves normals interleaved and quantized: read every attribute through its accessors and write
  // plain floats (normalized values already scaled by getX..getW)
  const get = ['getX', 'getY', 'getZ', 'getW'] as const
  for (const name of Object.keys(g.attributes)) {
    const attr = g.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute
    const n = attr.itemSize
    const dst = new Float32Array(total * n)
    for (let i = 0; i < nv; i++) for (let c = 0; c < n; c++) dst[i * n + c] = attr[get[c]](i)
    let v = nv
    for (const t of tris)
      for (let k = 0; k < 3; k++, v++) {
        const s = idx[t * 3 + k]
        for (let c = 0; c < n; c++) dst[v * n + c] = attr[get[c]](s)
      }
    g.setAttribute(name, new THREE.BufferAttribute(dst, n))
  }
  const win = new Float32Array(total * 3)
  const newIndex = total > 65535 ? new Uint32Array(idx.length) : new Uint16Array(idx.length)
  newIndex.set(idx)
  let v = nv
  for (const t of tris) {
    const e = windowFace(t)!
    for (let k = 0; k < 3; k++, v++) {
      newIndex[t * 3 + k] = v
      win[v * 3] = 1
      win[v * 3 + 1] = e.y0 * MM
      win[v * 3 + 2] = (e.y1 - e.y0) * MM
    }
  }
  g.setIndex(new THREE.BufferAttribute(newIndex, 1))
  g.setAttribute('aWin', new THREE.BufferAttribute(win, 3))
}
