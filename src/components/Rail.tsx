/**
 * The instruments set into the war table's front rail: season dial, round track, the realms' shields,
 * the gazette ticker, the hex readout and the furnace that ends the turn.
 */
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ReactNode } from 'react'
import type { Campaign, LogEntry, Player } from '../campaign/types'
import { MONTHS_PER_SEASON } from '../campaign/weather'
import type { Calendar } from '../campaign/weather'
import { gearPath } from '../ui/materials'
import { Shield } from './Heraldry'
import { asset } from '../campaign/assets'
import { RailScene } from '../world/railScene'
import type { WorldRenderer } from '../world/renderer'

const SEASONS: [string, string][] = [
  ['#5f8a3c', 'SPR'],
  ['#c79a2a', 'SUM'],
  ['#a8491c', 'AUT'],
  ['#5c7896', 'WIN'],
]

/** A brass dial of the year: four enamel quadrants and a blued needle at the calendar's phase. */
export function SeasonDial({ calendar }: { calendar: Calendar }) {
  const bezel = useMemo(() => gearPath(28, 55, 61), [])
  const R = 45
  return (
    <svg className="dial" viewBox="-62 -62 124 124" role="img" aria-label={calendar.label} data-phase={calendar.phase}>
      <title>{calendar.label}</title>
      <path d={bezel} fill="url(#gBrass)" stroke="#2a1c08" filter="url(#fRough)" />
      <circle r="53" fill="url(#gBrass)" stroke="#2a1c08" />
      <circle r="47" fill="#0c0a08" />
      {SEASONS.map(([colour, label], i) => {
        const a0 = ((i * 90 - 90) * Math.PI) / 180
        const a1 = ((i * 90) * Math.PI) / 180
        const am = (a0 + a1) / 2
        return (
          <g key={label}>
            <path
              d={`M0 0 L${Math.cos(a0) * R} ${Math.sin(a0) * R} A${R} ${R} 0 0 1 ${Math.cos(a1) * R} ${Math.sin(a1) * R} Z`}
              fill={colour}
              stroke="#1a1206"
              strokeWidth="1.2"
            />
            <text x={Math.cos(am) * 30} y={Math.sin(am) * 30 + 3.5} textAnchor="middle" className="dial-text">
              {label}
            </text>
          </g>
        )
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const a = ((i * 30 - 90) * Math.PI) / 180
        return (
          <line
            key={i}
            x1={Math.cos(a) * 39}
            y1={Math.sin(a) * 39}
            x2={Math.cos(a) * 45}
            y2={Math.sin(a) * 45}
            stroke="#15100a"
            strokeWidth={i % 3 ? 1 : 2.2}
          />
        )
      })}
      <g className="dial-needle" style={{ transform: `rotate(${calendar.phase * 360}deg)` }}>
        <path d="M-2.6 6 L0 -40 L2.6 6 Z" fill="#1c2a44" stroke="#9fb7e0" strokeWidth=".6" />
        <circle r="6" fill="url(#gBolt)" stroke="#2a1c08" />
      </g>
      <circle r="46" fill="url(#gGlass)" />
      <path d="M-36 -22 A42 42 0 0 1 10 -41" stroke="#fff" strokeOpacity=".45" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/** One lamp per round, a frost mark where each Winter falls (after every sixth month, p16 and p35). */
export function RoundTrack({ campaign }: { campaign: Campaign }) {
  const lamps: ReactNode[] = []
  // an Oblivion campaign runs by its tree's five tiers, not by a count of rounds
  if (campaign.oblivion) {
    const tier = campaign.oblivion.tier
    return (
      <div className="track well tiers" title={`Oblivion tier ${tier} of 5 · round ${campaign.round}`} aria-label={`Oblivion tier ${tier} of 5`}>
        {[1, 2, 3, 4, 5].map((t) => (
          <span key={t} className={`bulb${t === tier ? ' now' : t < tier ? ' on' : ''}`} />
        ))}
      </div>
    )
  }
  for (let r = 1; r <= campaign.rounds; r++) {
    const now = !campaign.winter && r === campaign.round
    const past = r < campaign.round
    lamps.push(<span key={r} className={`bulb${now ? ' now' : past ? ' on' : ''}`} />)
    if (r % MONTHS_PER_SEASON === 0 && r < campaign.rounds) {
      const here = !!campaign.winter && campaign.round === r + 1
      lamps.push(
        <span key={`w${r}`} className={`frost${here ? ' now' : ''}`} title="Winter">
          ❄
        </span>,
      )
    }
  }
  const shown = Math.min(campaign.round, campaign.rounds)
  return (
    <div className="track well" title={`Round ${shown} of ${campaign.rounds}`} aria-label={`Round ${shown} of ${campaign.rounds}`}>
      {lamps}
    </div>
  )
}

interface RealmsProps {
  campaign: Campaign
  onPick: (p: Player) => void
}

/** Every realm in turn order: its shield and the hexes it holds. The lamp marks whose turn it is. */
export function Realms({ campaign, onPick }: RealmsProps) {
  const held = useMemo(() => {
    const n = new Map<string, number>()
    for (const h of campaign.hexes) if (h.owner) n.set(h.owner, (n.get(h.owner) ?? 0) + 1)
    return n
  }, [campaign.hexes])
  const pb = campaign.pendingBattle
  const many = campaign.players.length > 8
  return (
    <div className={`realms well${many ? ' many' : ''}`}>
      {campaign.players.map((p, i) => {
        const active = !campaign.winter && i === campaign.activePlayerIndex
        const fighting = pb && (pb.attackerId === p.id || pb.defenderId === p.id)
        return (
          <button
            type="button"
            key={p.id}
            className={`rs${active ? ' active' : ''}`}
            title={`${p.name} · ${p.faction} · ${held.get(p.id) ?? 0} hexes${fighting ? ' · in battle' : ''}`}
            onClick={() => onPick(p)}
            data-primary={p.heraldry.primary}
            data-secondary={p.heraldry.secondary}
            data-icon={asset(`game-icons/${p.heraldry.icon}.svg`)}
            ref={active ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}
          >
            <Shield heraldry={p.heraldry} size={many ? 24 : 30} />
            <b>{held.get(p.id) ?? 0}</b>
            {fighting && <i className="rs-battle">⚔</i>}
          </button>
        )
      })}
    </div>
  )
}

interface TickerProps {
  entries: LogEntry[]
  open: boolean
  onToggle: () => void
  /** Shown on the tape in place of the news (a battle being fought at the table). */
  notice?: ReactNode
}

/** The gazette printer: the tape shows the latest headline; pressing it pulls the whole sheet out. */
export function Ticker({ entries, open, onToggle, notice }: TickerProps) {
  const gear = useMemo(() => gearPath(12, 17, 23, 6), [])
  const [latest, ...older] = entries
  return (
    <div className={`ticker${open ? ' open' : ''}`}>
      <button type="button" className="printer brassm" onClick={onToggle} aria-label="The Campaign Gazette" aria-expanded={open}>
        <svg width="36" height="36" viewBox="-25 -25 50 50" aria-hidden="true">
          <path className="printer-gear" key={latest?.id} d={gear} fill="#3b2a0c" fillRule="evenodd" opacity=".85" />
        </svg>
      </button>
      <div className="tape-slot">
        {notice ? (
          <div className="tape">{notice}</div>
        ) : (
          <button type="button" className="tape" key={latest?.id ?? 0} onClick={onToggle}>
            {latest?.story ? (
              <>
                <b>{latest.story.headline}</b>
                <span>{latest.story.story}</span>
                {older.slice(0, 3).map((e) => (
                  <span key={e.id}>
                    <i>···</i>
                    {e.story!.headline}
                  </span>
                ))}
              </>
            ) : (
              <span>The wire is quiet.</span>
            )}
          </button>
        )}
      </div>
    </div>
  )
}

export type FurnaceMood = 'fire' | 'cold' | 'dark'

interface FurnaceProps {
  lines: string[]
  caption: string
  mood: FurnaceMood
  disabled?: boolean
  onPress: () => void
}

/** The furnace door: the one live control. Its label is whatever the turn is waiting on. */
export function Furnace({ lines, caption, mood, disabled, onPress }: FurnaceProps) {
  const ring = useMemo(() => gearPath(22, 92, 104), [])
  const fill = mood === 'fire' ? 'url(#gFire)' : mood === 'cold' ? 'url(#gCold)' : 'url(#gDark)'
  return (
    <button type="button" className={`furnace mood-${mood}`} disabled={disabled} onClick={onPress}>
      <svg viewBox="-108 -108 216 216" aria-hidden="true">
        <path className="furnace-ring" d={ring} fill="url(#gBrass)" stroke="#2a1c08" filter="url(#fRough)" />
        <circle r="90" fill="url(#gIron)" stroke="#000" strokeWidth="2" filter="url(#fRough)" />
        {Array.from({ length: 12 }, (_, i) => {
          const a = ((i * 30 + 15) * Math.PI) / 180
          return (
            <g key={i}>
              <circle cx={Math.cos(a) * 81} cy={Math.sin(a) * 81} r="4.6" fill="#000" opacity=".6" />
              <circle cx={Math.cos(a) * 81 - 0.5} cy={Math.sin(a) * 81 - 0.6} r="3.8" fill="url(#gBolt)" />
            </g>
          )
        })}
        <circle r="71" fill="url(#gBrass)" stroke="#2a1c08" strokeWidth="1.5" />
        <circle r="64" fill="#120603" />
        <circle className="furnace-glow" r="62" fill={fill} />
        <circle r="62" fill="url(#gGlass)" opacity=".7" />
        <circle r="63" fill="none" stroke="#000" strokeOpacity=".55" strokeWidth="5" />
        <path d="M-48 -34 A58 58 0 0 1 8 -58" stroke="#fff" strokeOpacity=".5" strokeWidth="4" fill="none" strokeLinecap="round" />
      </svg>
      <span className={`furnace-label lines-${lines.length}`}>
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
      <span className="furnace-caption cap">{caption}</span>
    </button>
  )
}

/** A brass toggle switch set into the wood. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="tg" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span className={`sw well${on ? '' : ' off'}`} />
      <span className="cap">{label}</span>
    </button>
  )
}

/**
 * The rail as modelled instruments (world/railScene.ts): a canvas behind the rail's DOM, which keeps every
 * word and hit target. `world` gives the illusion's light, so the rim is lit by the same season and storm.
 */
export function RailModel({ world }: { world: { current: WorldRenderer | null } }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const canvas = ref.current
    const rail = canvas?.parentElement?.querySelector<HTMLElement>('.rail')
    if (!canvas || !rail) return
    const scene = new RailScene(canvas, rail, (out: THREE.Color) => world.current?.illusionLight(out) ?? (out.set(0xffe2b8), 0))
    return () => scene.dispose()
  }, [world])
  return <canvas className="rail-model" ref={ref} aria-hidden="true" />
}
