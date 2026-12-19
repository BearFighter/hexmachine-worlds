import type { Campaign, Hex, TerrainType } from '../campaign/types'
import { PLAYER_COLORS, TERRAIN } from '../campaign/data'
import { neighborCoordsOrdered } from '../campaign/map'

const SIZE = 38
const PAD = 16
const W = Math.sqrt(3) * SIZE
const INK = '#2a241c'

function cxOf(col: number, row: number): number {
  return PAD + W / 2 + col * W + (row % 2) * (W / 2)
}

function cyOf(row: number): number {
  return PAD + SIZE + row * 1.5 * SIZE
}

function hexCorners(cx: number, cy: number): Array<[number, number]> {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 90)
    return [cx + SIZE * Math.cos(angle), cy + SIZE * Math.sin(angle)]
  })
}

/** Stable pseudo-random value in [0, 1) for a hex and salt. */
function hashRand(col: number, row: number, salt: number): number {
  let h = (col * 374761393 + row * 668265263 + salt * 1442695041) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967296
}

function jitter(col: number, row: number, salt: number, amount: number): number {
  return (hashRand(col, row, salt) * 2 - 1) * amount
}

function insetPoint(p: [number, number], center: [number, number], by: number): [number, number] {
  const dx = center[0] - p[0]
  const dy = center[1] - p[1]
  const len = Math.hypot(dx, dy) || 1
  return [p[0] + (dx / len) * by, p[1] + (dy / len) * by]
}

// ---------- painted terrain art ----------

interface ArtProps {
  hex: Hex
}

function Pine({ x, y, s, o }: { x: number; y: number; s: number; o: number }) {
  return (
    <g transform={`translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${s.toFixed(3)})`}>
      <path d="M0 -11 L5.5 -1 H3 L7 7 H-7 L-3 -1 H-5.5 Z" fill={INK} opacity={o} />
      <path d="M0 7 V10" stroke={INK} strokeWidth={1} opacity={o} />
    </g>
  )
}

function ForestArt({ hex }: ArtProps) {
  const spots = [
    { x: -15, y: 2, s: 0.85 },
    { x: -2, y: -9, s: 1.0 },
    { x: 11, y: 0, s: 0.8 },
    { x: -8, y: 10, s: 0.7 },
    { x: 7, y: 10, s: 0.65 },
    { x: 4, y: 4, s: 0.75 },
  ]
  return (
    <g>
      {spots.map((sp, i) => (
        <Pine
          key={i}
          x={sp.x + jitter(hex.col, hex.row, i, 3)}
          y={sp.y + jitter(hex.col, hex.row, i + 7, 3)}
          s={sp.s * (0.9 + hashRand(hex.col, hex.row, i + 14) * 0.25)}
          o={0.45 + hashRand(hex.col, hex.row, i + 21) * 0.2}
        />
      ))}
    </g>
  )
}

function HillsArt({ hex }: ArtProps) {
  const peak = -16 + jitter(hex.col, hex.row, 2, 2)
  return (
    <g>
      <path d="M-19 10 Q-10 -12 0 10 Z" fill={INK} opacity={0.3} />
      <path d={`M-2 10 Q8 ${peak} 19 10 Z`} fill={INK} opacity={0.42} />
      <path
        d={`M-2 10 Q8 ${peak} 19 10`}
        fill="none"
        stroke={INK}
        strokeWidth={1}
        opacity={0.55}
      />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${8 + i * 3} ${7 - i * 2} l4 3`}
          stroke={INK}
          strokeWidth={0.8}
          opacity={0.45}
        />
      ))}
    </g>
  )
}

function FieldArt({ hex }: ArtProps) {
  const tilt = jitter(hex.col, hex.row, 1, 4)
  return (
    <g transform={`rotate(${tilt.toFixed(2)})`} stroke={INK} fill="none">
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M-19 ${-9 + i * 4.6} Q0 ${-12 + i * 4.6} 19 ${-9 + i * 4.6}`}
          strokeWidth={0.9}
          opacity={0.4}
        />
      ))}
      <path d="M-9 -12 V11 M8 -12 V11" strokeWidth={0.7} opacity={0.3} />
    </g>
  )
}

function House({
  x,
  y,
  w,
  h,
  roof,
  o,
}: {
  x: number
  y: number
  w: number
  h: number
  roof: number
  o: number
}) {
  return (
    <g fill={INK} opacity={o}>
      <path d={`M${x} ${y + h} V${y} H${x + w} V${y + h} Z`} />
      <path d={`M${x - 1.2} ${y} L${x + w / 2} ${y - roof} L${x + w + 1.2} ${y} Z`} />
      <path d={`M${x + w * 0.62} ${y - roof * 0.5} V${y - roof - 2} H${x + w * 0.62 + 1.4} V${y - roof * 0.5}`} />
    </g>
  )
}

function TownArt({ hex }: ArtProps) {
  return (
    <g>
      <path
        d="M-20 11 Q-4 7 6 11 T20 13"
        stroke={INK}
        strokeWidth={1}
        opacity={0.3}
        fill="none"
      />
      <House x={-16 + jitter(hex.col, hex.row, 1, 1.5)} y={-1} w={9} h={11} roof={5} o={0.55} />
      <House x={-4 + jitter(hex.col, hex.row, 2, 1.5)} y={-9} w={12} h={19} roof={6.5} o={0.6} />
      <House x={10 + jitter(hex.col, hex.row, 3, 1.5)} y={1} w={8} h={9} roof={4.5} o={0.5} />
      <circle cx={-1} cy={10} r={2} fill="none" stroke={INK} strokeWidth={0.8} opacity={0.5} />
    </g>
  )
}

function KeepArt({ hex }: ArtProps) {
  return (
    <g>
      <path d="M-21 12 H21" stroke={INK} strokeWidth={1} opacity={0.4} />
      <path d="M-21 12 V4 H21 V12" fill="none" stroke={INK} strokeWidth={1.2} opacity={0.55} />
      <path
        d="M-7 12 V-9 H-5 V-12 H-3 V-9 H-1 V-12 H1 V-9 H3 V-12 H5 V-9 H7 V12 Z M-2 12 V6 Q0 4 2 6 V12 Z"
        fill={INK}
        opacity={0.6}
        fillRule="evenodd"
      />
      <path d="M-17 12 V-1 H-10 V12 Z" fill={INK} opacity={0.5} />
      <path
        d={`M-18.5 -1 L-13.5 ${-10 + jitter(hex.col, hex.row, 1, 1)} L-8.5 -1 Z`}
        fill={INK}
        opacity={0.6}
      />
      <path d="M10 12 V-3 H17 V12 Z" fill={INK} opacity={0.5} />
      <path
        d={`M8.5 -3 L13.5 ${-12 + jitter(hex.col, hex.row, 2, 1)} L18.5 -3 Z`}
        fill={INK}
        opacity={0.6}
      />
      <path d="M0 -12 V-20" stroke={INK} strokeWidth={1} />
      <path d="M0 -20 L6 -18.5 L0 -17 Z" fill={INK} />
    </g>
  )
}

function TerrainArt({ hex }: ArtProps) {
  switch (hex.terrain) {
    case 'forest':
      return <ForestArt hex={hex} />
    case 'hillside':
      return <HillsArt hex={hex} />
    case 'field':
      return <FieldArt hex={hex} />
    case 'town':
      return <TownArt hex={hex} />
    case 'keep':
      return <KeepArt hex={hex} />
  }
}

// ---------- small legend glyphs ----------

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function TerrainGlyphPaths({ type }: { type: TerrainType }) {
  switch (type) {
    case 'field':
      return (
        <g {...stroke}>
          <path d="M0 8 V-7" />
          <path d="M0 -4 L3.5 -6.5 M0 -4 L-3.5 -6.5 M0 -1 L3.5 -3.5 M0 -1 L-3.5 -3.5 M0 2 L3.5 -0.5 M0 2 L-3.5 -0.5" />
          <path d="M-3 8 H3" />
        </g>
      )
    case 'forest':
      return (
        <g>
          <path
            d="M0 -8.5 L5.5 -1 L3 -1 L6.5 5 L-6.5 5 L-3 -1 L-5.5 -1 Z"
            fill="currentColor"
            fillOpacity={0.85}
          />
          <path d="M0 5 V8" {...stroke} />
        </g>
      )
    case 'hillside':
      return (
        <path
          d="M-8.5 6 L-3 -4.5 L0 1 L3.5 -6 L8.5 6 Z"
          fill="currentColor"
          fillOpacity={0.85}
        />
      )
    case 'town':
      return (
        <g>
          <path d="M-7.5 7.5 V0 L-4 -3.5 L-0.5 0 V7.5 Z" fill="currentColor" fillOpacity={0.75} />
          <path d="M0.5 7.5 V-2.5 L4 -6 L7.5 -2.5 V7.5 Z" fill="currentColor" fillOpacity={0.9} />
          <path d="M-9 7.5 H9" {...stroke} />
        </g>
      )
    case 'keep':
      return (
        <g>
          <path
            d="M-5 7.5 V-3.5 H-3 V-5.5 H-1 V-3.5 H1 V-5.5 H3 V-3.5 H5 V7.5 Z M-1.5 7.5 V3 Q0 1.5 1.5 3 V7.5 Z"
            fill="currentColor"
            fillOpacity={0.85}
            fillRule="evenodd"
          />
          <path d="M0 -5.5 V-9 M0 -9 H3.5 L2 -7.5 L3.5 -6 H0" {...stroke} strokeWidth={1.1} />
        </g>
      )
  }
}

export function TerrainGlyph({ type, size = 16 }: { type: TerrainType; size?: number }) {
  return (
    <svg className="legend-glyph" width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true">
      <TerrainGlyphPaths type={type} />
    </svg>
  )
}

// ---------- hex rendering ----------

// Direction order is E, W, NE, NW, SE, SW (see neighborCoordsOrdered).
// Edge i runs from corner i to corner i+1, with corner 0 at the top.
const EDGE_FOR_DIR = [1, 4, 0, 5, 2, 3]

interface HexCellProps {
  campaign: Campaign
  hex: Hex
  hexByCoord: Map<string, Hex>
  selected: boolean
  reachable: boolean
  onSelect: (id: string) => void
}

function HexCell({ campaign, hex, hexByCoord, selected, reachable, onSelect }: HexCellProps) {
  const cx = cxOf(hex.col, hex.row)
  const cy = cyOf(hex.row)
  const corners = hexCorners(cx, cy)
  const pts = corners.map((c) => `${c[0].toFixed(2)},${c[1].toFixed(2)}`).join(' ')
  const terrain = TERRAIN[hex.terrain]
  const ownerIndex = hex.owner ? campaign.players.findIndex((p) => p.id === hex.owner) : -1
  const ownerColor = ownerIndex >= 0 ? PLAYER_COLORS[ownerIndex % PLAYER_COLORS.length] : null
  const ownerName = ownerIndex >= 0 ? campaign.players[ownerIndex].name : 'Unclaimed'
  const army = campaign.armies.find((a) => a.hexId === hex.id)
  const armyIndex = army ? campaign.players.findIndex((p) => p.id === army.playerId) : -1
  const capitalOwner = campaign.players.find((p) => p.capitalHexId === hex.id)

  const title = [
    `${terrain.label} · ${ownerName} · +${terrain.income} WC`,
    capitalOwner ? `Capital of ${capitalOwner.name}` : null,
    army ? `Army: ${army.points} pts` : null,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <g className="hex" onClick={() => onSelect(hex.id)}>
      <polygon
        points={pts}
        fill={terrain.color}
        fillOpacity={0.9}
        stroke="rgba(42,36,28,0.35)"
        strokeWidth={0.8}
      />
      {ownerColor && <polygon points={pts} fill={ownerColor} opacity={0.18} pointerEvents="none" />}
      <g transform={`translate(${cx}, ${cy - 4})`} pointerEvents="none">
        <TerrainArt hex={hex} />
      </g>
      {army && (
        <g pointerEvents="none">
          <circle
            cx={cx}
            cy={cy + 18}
            r={10.5}
            fill={PLAYER_COLORS[armyIndex % PLAYER_COLORS.length]}
            stroke="#f3ead8"
            strokeWidth={1.5}
          />
          <circle
            cx={cx}
            cy={cy + 18}
            r={10.5}
            fill="none"
            stroke="#1d1a17"
            strokeWidth={0.5}
            opacity={0.6}
          />
          <text
            x={cx}
            y={cy + 21.5}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fontFamily="'EB Garamond', Georgia, serif"
            fill="#f6efe0"
          >
            {army.points}
          </text>
        </g>
      )}
      {capitalOwner && (
        <polygon
          points={`${cx - 16},${cy - 21} ${cx - 11},${cy - 16} ${cx - 16},${cy - 11} ${cx - 21},${cy - 16}`}
          fill={
            PLAYER_COLORS[
              campaign.players.findIndex((p) => p.id === capitalOwner.id) % PLAYER_COLORS.length
            ]
          }
          stroke="#1d1a17"
          strokeWidth={0.75}
          pointerEvents="none"
        />
      )}
      {ownerColor &&
        neighborCoordsOrdered(hex.col, hex.row, campaign.cols, campaign.rows).map((n, k) => {
          const neighborHex = n ? hexByCoord.get(`${n.col},${n.row}`) : undefined
          if (neighborHex && neighborHex.owner === hex.owner) return null
          const i1 = EDGE_FOR_DIR[k]
          const i2 = (i1 + 1) % 6
          const p1 = insetPoint(corners[i1], [cx, cy], 2)
          const p2 = insetPoint(corners[i2], [cx, cy], 2)
          return (
            <line
              key={k}
              x1={p1[0]}
              y1={p1[1]}
              x2={p2[0]}
              y2={p2[1]}
              stroke={ownerColor}
              strokeWidth={2.6}
              strokeLinecap="round"
              pointerEvents="none"
            />
          )
        })}
      {reachable && (
        <polygon
          points={pts}
          fill="none"
          stroke="#9a5b16"
          strokeWidth={3}
          opacity={0.85}
          pointerEvents="none"
        />
      )}
      {selected && (
        <polygon
          points={pts}
          fill="none"
          stroke="#1d1a17"
          strokeWidth={2}
          strokeDasharray="2 4"
          pointerEvents="none"
        />
      )}
      <title>{title}</title>
    </g>
  )
}

interface HexMapProps {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  onSelectHex: (id: string) => void
}

export default function HexMap({ campaign, selectedHexId, reachable, onSelectHex }: HexMapProps) {
  const width = PAD * 2 + W * (campaign.cols + 0.5)
  const height = PAD * 2 + SIZE * (1.5 * (campaign.rows - 1) + 2)
  const hexByCoord = new Map(campaign.hexes.map((h) => [`${h.col},${h.row}`, h]))
  return (
    <svg
      className="hex-map"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Campaign hex map"
    >
      <defs>
        <filter id="map-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} seed={7} result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" />
        </filter>
        <filter id="map-vignette">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      {campaign.hexes.map((hex) => (
        <HexCell
          key={hex.id}
          campaign={campaign}
          hex={hex}
          hexByCoord={hexByCoord}
          selected={hex.id === selectedHexId}
          reachable={reachable.has(hex.id)}
          onSelect={onSelectHex}
        />
      ))}
      <rect
        width={width}
        height={height}
        filter="url(#map-grain)"
        opacity={0.05}
        pointerEvents="none"
      />
    </svg>
  )
}
