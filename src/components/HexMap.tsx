// 2D fallback map for devices without WebGL: the same flat-top hexes, coloured by Mighty Empires tile
import type { ReactElement } from 'react'
// type, with rivers and coasts drawn from each Hexton tile's measured edges.
import type { Campaign, Hex } from '../campaign/types'
import { PLAYER_COLORS } from '../campaign/data'
import { edgeAt, TILES } from '../world/catalog'
import { toWorld } from '../world/hexgrid'

const S = 30 // px per unit (circumradius)

const PACK_FILL: Record<Hex['pack'], string> = {
  lowland: '#a9b27a',
  highland: '#a08d6f',
  riverValley: '#9fb38a',
  coastal: '#c4b98e',
}
const GLYPH: Record<string, string> = { village: '⌂', fortress: '♜', city: '♛', capital: '♚' }

function corners(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy - r * Math.sin(a)).toFixed(1)}`
  }).join(' ')
}

/** Midpoint of world edge d of a hex centred at (cx, cy). */
function edgeMid(cx: number, cy: number, d: number, f = 0.866): [number, number] {
  const a = ((30 + 60 * d) * Math.PI) / 180
  return [cx + Math.cos(a) * f * S, cy - Math.sin(a) * f * S]
}

interface HexMapProps {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  highlight?: ReadonlySet<string>
  onSelectHex: (id: string) => void
}

export default function HexMap({ campaign, selectedHexId, reachable, highlight, onSelectHex }: HexMapProps) {
  const pts = [...campaign.hexes, ...campaign.sea].map((h) => toWorld(h))
  const minX = Math.min(...pts.map((p) => p.x)) - 1.2
  const maxX = Math.max(...pts.map((p) => p.x)) + 1.2
  const minZ = Math.min(...pts.map((p) => p.z)) - 1.2
  const maxZ = Math.max(...pts.map((p) => p.z)) + 1.2
  const px = (x: number) => (x - minX) * S
  const pz = (z: number) => (z - minZ) * S
  const ownerColor = (id: string | null) =>
    id ? PLAYER_COLORS[campaign.players.findIndex((p) => p.id === id) % PLAYER_COLORS.length] : '#d9822b'

  return (
    <svg
      className="hex-map"
      viewBox={`0 0 ${(maxX - minX) * S} ${(maxZ - minZ) * S}`}
      role="img"
      aria-label="Campaign map"
    >
      {campaign.sea.map((s) => {
        const w = toWorld(s)
        return <polygon key={`s${s.q},${s.r}`} points={corners(px(w.x), pz(w.z), S * 0.98)} fill="#4f7891" />
      })}
      {campaign.hexes.map((h) => {
        const w = toWorld(h)
        const cx = px(w.x)
        const cy = pz(w.z)
        const t = TILES[h.tile]
        const water: ReactElement[] = []
        if (t) {
          const rivers = [0, 1, 2, 3, 4, 5].filter((d) => edgeAt(t, h.rot, d) === 'River')
          for (const d of rivers) {
            const [ex, ey] = edgeMid(cx, cy, d)
            water.push(<line key={`r${d}`} x1={cx} y1={cy} x2={ex} y2={ey} stroke="#3f6f99" strokeWidth={3} strokeLinecap="round" />)
          }
          for (let d = 0; d < 6; d++) {
            const e = edgeAt(t, h.rot, d)
            if (e !== 'Sea' && !e.startsWith('Coast')) continue
            const [ex, ey] = edgeMid(cx, cy, d, 0.6)
            water.push(<circle key={`c${d}`} cx={ex} cy={ey} r={e === 'Sea' ? 9 : 6} fill="#4f7891" />)
          }
        }
        const owned = h.owner || h.settlement === 'city'
        return (
          <g key={h.id} onClick={() => onSelectHex(h.id)} style={{ cursor: 'pointer' }}>
            <polygon points={corners(cx, cy, S * 0.98)} fill={t?.special === 'swamp' ? '#7f8f6a' : PACK_FILL[h.pack]} />
            {water}
            {owned && (
              <polygon points={corners(cx, cy, S * 0.86)} fill="none" stroke={ownerColor(h.owner)} strokeWidth={3} />
            )}
            {(reachable.has(h.id) || highlight?.has(h.id)) && (
              <polygon points={corners(cx, cy, S * 0.9)} fill="none" stroke="#e8c547" strokeWidth={2.5} />
            )}
            {h.id === selectedHexId && (
              <polygon points={corners(cx, cy, S * 0.94)} fill="none" stroke="#fff6e0" strokeWidth={3} />
            )}
            {GLYPH[h.settlement] && (
              <text x={cx} y={cy + 6} textAnchor="middle" fontSize={17} fill="#2a2117">
                {GLYPH[h.settlement]}
              </text>
            )}
          </g>
        )
      })}
      {campaign.armies.map((a) => {
        const h = campaign.hexes.find((x) => x.id === a.hexId)
        if (!h) return null
        const w = toWorld(h)
        return (
          <g key={a.playerId} pointerEvents="none">
            <circle cx={px(w.x) - 11} cy={pz(w.z) - 9} r={9} fill="#1c1711" stroke={ownerColor(a.playerId)} strokeWidth={2.5} />
            <text x={px(w.x) - 11} y={pz(w.z) - 5.5} textAnchor="middle" fontSize={9} fill="#f4ead2">
              {a.points}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
