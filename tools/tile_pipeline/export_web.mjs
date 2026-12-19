// Compress the pipeline's tile GLBs for the web app with gltfpack (meshoptimizer):
//   public/tiles/hi/CODE.glb  full detail (the pipeline's 40-60k triangle visual mesh)
//   public/tiles/lo/CODE.glb  ~25% triangles, shown first and when zoomed out
// Only tiles in src/world/tile-catalog.json are exported. Skips files that are already newer.
//   node tools/tile_pipeline/export_web.mjs
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const src = path.join(root, 'assets/tiles/hexton/world')
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/world/tile-catalog.json'), 'utf8'))
const gltfpack = path.join(root, 'node_modules/gltfpack/cli.js')

const variants = [
  // -kn keeps node names so the app can skip the collision mesh (*_col); -vp 16: 16-bit positions.
  { dir: 'hi', args: ['-cc', '-kn', '-vp', '16'] },
  { dir: 'lo', args: ['-cc', '-kn', '-vp', '14', '-si', '0.25'] },
]
let done = 0
for (const code of Object.keys(catalog.tiles)) {
  const input = path.join(src, `${code}.glb`)
  if (!fs.existsSync(input)) continue
  for (const v of variants) {
    const out = path.join(root, 'public/tiles', v.dir, `${code}.glb`)
    fs.mkdirSync(path.dirname(out), { recursive: true })
    if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(input).mtimeMs) continue
    execFileSync(process.execPath, [gltfpack, '-i', input, '-o', out, ...v.args], { stdio: 'pipe' })
    done++
  }
}
const size = (d) =>
  fs.existsSync(d) ? fs.readdirSync(d).reduce((s, f) => s + fs.statSync(path.join(d, f)).size, 0) / 1e6 : 0
console.log(
  `exported ${done} files; hi ${size(path.join(root, 'public/tiles/hi')).toFixed(1)} MB, lo ${size(path.join(root, 'public/tiles/lo')).toFixed(1)} MB`,
)
