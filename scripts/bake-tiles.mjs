/**
 * Bake Hexton Hills STL tiles into compact binary terrain variants.
 *
 * Usage:
 *   $env:HH_STL_ROOT = "C:\...\hh_stl"; node scripts/bake-tiles.mjs
 *
 * HH_STL_ROOT must contain one folder per terrain category (field, forest,
 * hillside, town, keep), each holding tabless STL files.
 *
 * Output: public/tiles/<category>/<name>.bin + public/tiles/manifest.json
 * Binary layout (little endian):
 *   0  char[4]  magic "HXMT"
 *   4  u32      version (1)
 *   8  u32      vertex count
 *   12 u32      index count
 *   16 f32[x]   positions (xyz per vertex)
 *   .. u32[x]   triangle indices
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshoptSimplifier } from 'meshoptimizer'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STL_ROOT = process.env.HH_STL_ROOT
if (!STL_ROOT) {
  console.error('Set HH_STL_ROOT to the folder containing field/forest/hillside/town/keep STLs.')
  process.exit(1)
}
const OUT_DIR = path.resolve(__dirname, '../public/tiles')
const TARGET_TRIS = 3500

await MeshoptSimplifier.ready

const loader = new STLLoader()
const manifest = {
  version: 1,
  unit: 'hex circumradius 1, pointy-top, Y-up',
  generatedAt: new Date().toISOString(),
  categories: {},
}

const categoryDirs = fs
  .readdirSync(STL_ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)

for (const category of categoryDirs) {
  const dir = path.join(STL_ROOT, category)
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.stl'))
  fs.mkdirSync(path.join(OUT_DIR, category), { recursive: true })
  const variants = []

  for (const file of files) {
    const buf = fs.readFileSync(path.join(dir, file))
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    let geom = loader.parse(arrayBuffer)
    geom = mergeVertices(geom, 1e-4)
    geom.rotateX(-Math.PI / 2) // Z-up (print bed) -> Y-up

    geom.computeBoundingBox()
    let bb = geom.boundingBox
    if (bb.max.x - bb.min.x > bb.max.z - bb.min.z) {
      // Flat-top tile -> rotate to pointy-top to match the campaign grid.
      geom.rotateY(Math.PI / 6)
      geom.computeBoundingBox()
      bb = geom.boundingBox
    }
    const sizeX = bb.max.x - bb.min.x
    const sizeZ = bb.max.z - bb.min.z
    const scale = 2 / sizeZ // circumradius 1

    geom.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)
    geom.scale(scale, scale, scale)
    geom.computeBoundingBox()

    const posAttr = geom.getAttribute('position')
    const positions = new Float32Array(posAttr.array)
    const index = geom.getIndex()
      ? new Uint32Array(geom.getIndex().array)
      : Uint32Array.from({ length: posAttr.count }, (_, i) => i)

    const targetIndexCount = Math.min(TARGET_TRIS * 3, index.length)
    // Hexton STLs are triangle soups with T-junctions, so topology-aware
    // simplification cannot collapse them; the sloppy simplifier is built
    // for exactly this input.
    const [simplified] = MeshoptSimplifier.simplifySloppy(
      index,
      positions,
      3,
      null,
      targetIndexCount,
      0.05,
    )

    // Compact vertices that survived simplification.
    const remap = new Map()
    const outIndices = new Uint32Array(simplified.length)
    for (let i = 0; i < simplified.length; i++) {
      const v = simplified[i]
      let n = remap.get(v)
      if (n === undefined) {
        n = remap.size
        remap.set(v, n)
      }
      outIndices[i] = n
    }
    const outPositions = new Float32Array(remap.size * 3)
    for (const [oldV, newV] of remap) {
      outPositions[newV * 3] = positions[oldV * 3]
      outPositions[newV * 3 + 1] = positions[oldV * 3 + 1]
      outPositions[newV * 3 + 2] = positions[oldV * 3 + 2]
    }

    const name = path.parse(file).name.replace(/_RESIN_TABLESS_UNSUPPORTED$/, '')
    const outFile = path.join(OUT_DIR, category, `${name}.bin`)
    const header = Buffer.alloc(16)
    header.write('HXMT', 0, 'ascii')
    header.writeUInt32LE(1, 4)
    header.writeUInt32LE(remap.size, 8)
    header.writeUInt32LE(outIndices.length, 12)
    fs.writeFileSync(
      outFile,
      Buffer.concat([header, Buffer.from(outPositions.buffer), Buffer.from(outIndices.buffer)]),
    )

    const bbox = geom.boundingBox
    variants.push({
      name,
      file: `${category}/${name}.bin`,
      vertices: remap.size,
      triangles: outIndices.length / 3,
      footprint: [+sizeX.toFixed(3), +sizeZ.toFixed(3)],
      height: +(bbox.max.y - bbox.min.y).toFixed(3),
    })
    console.log(
      `${category}/${name}: ${remap.size} verts, ${outIndices.length / 3} tris, footprint ${sizeX.toFixed(2)} x ${sizeZ.toFixed(2)}, height ${(bbox.max.y - bbox.min.y).toFixed(2)}`,
    )
  }

  manifest.categories[category] = variants
}

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log('Manifest written:', path.join(OUT_DIR, 'manifest.json'))
