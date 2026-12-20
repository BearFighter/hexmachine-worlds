import { useEffect, useRef, useState } from 'react'
import type { Campaign } from '../campaign/types'
import { PACKS, SETTLEMENTS, WEATHER_NAMES } from '../campaign/data'
import { legendaryOf } from '../campaign/map'
import { builtSiteOf } from '../campaign/sites'
import { siteOf } from '../campaign/oblivion'
import { weatherMap } from '../campaign/weather'
import { WorldRenderer } from '../world/renderer'
import type { LoadStage, WorldOptions } from '../world/renderer'
import LoadingScreen from './LoadingScreen'

interface Props {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  highlight?: ReadonlySet<string>
  onSelectHex: (id: string) => void
  /** Double-click or double-tap on a hex: select and act in one gesture. */
  onActivateHex?: (id: string) => void
  options?: WorldOptions
  /** A new campaign: lay the map tile by tile before play. */
  lay?: boolean
  /** War Room display: the table turns by itself and takes no orders. */
  orbit?: boolean
  onWorld?: (world: WorldRenderer | null) => void
}

const EMPTY: ReadonlySet<string> = new Set()

export default function HexWorld({ campaign, selectedHexId, reachable, highlight = EMPTY, onSelectHex, onActivateHex, options, lay, orbit, onWorld }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<WorldRenderer | null>(null)
  const selectRef = useRef(onSelectHex)
  selectRef.current = onSelectHex
  const activateRef = useRef(onActivateHex)
  activateRef.current = onActivateHex
  const worldCb = useRef(onWorld)
  worldCb.current = onWorld
  // the loading screen: up until the world is ready, then it fades (LoadingScreen.tsx)
  const [loading, setLoading] = useState<{ stage: LoadStage; done: number; total: number } | null>({ stage: 'tiles', done: 0, total: 0 })
  const [leaving, setLeaving] = useState(false)
  const campaignRef = useRef(campaign)
  campaignRef.current = campaign
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)

  useEffect(() => {
    const container = containerRef.current!
    const world = new WorldRenderer(container)
    worldRef.current = world
    worldCb.current?.(world)
    world.onProgress = (stage, done, total) => setLoading({ stage, done, total })
    world.onReady = () => {
      setLeaving(true)
      window.setTimeout(() => setLoading(null), 800)
    }
    if (lay) world.layOnBuild()
    if (orbit) world.setOrbit(true)
    ;(window as unknown as { __hexWorld?: WorldRenderer }).__hexWorld = world
    const observer = new ResizeObserver(() => world.resize())
    observer.observe(container)
    world.resize()

    let downX = 0
    let downY = 0
    let lastId = ''
    let lastAt = 0
    const el = world.renderer.domElement
    const onDown = (e: PointerEvent) => {
      downX = e.clientX
      downY = e.clientY
    }
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return
      const id = world.pick(e.clientX, e.clientY)
      if (!id) return
      const now = performance.now()
      if (id === lastId && now - lastAt < 400) {
        lastId = ''
        activateRef.current?.(id)
        return
      }
      lastId = id
      lastAt = now
      selectRef.current(id)
    }
    // hover (mouse only): a small plate by the cursor says what the hex is
    let pending = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) {
        setHover(null)
        return
      }
      if (pending) return
      const { clientX, clientY } = e
      pending = requestAnimationFrame(() => {
        pending = 0
        const id = world.pick(clientX, clientY)
        const rect = container.getBoundingClientRect()
        world.setHover(id)
        setHover(id ? { id, x: clientX - rect.left, y: clientY - rect.top } : null)
      })
    }
    const onLeave = () => (world.setHover(null), setHover(null))
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(pending)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      observer.disconnect()
      world.dispose()
      worldRef.current = null
      worldCb.current?.(null)
    }
  }, [])

  useEffect(() => {
    worldRef.current?.setView({ campaign, selectedHexId, reachable, highlight })
  }, [campaign, selectedHexId, reachable, highlight])

  useEffect(() => {
    if (options) worldRef.current?.setOptions(options)
  }, [options?.clouds, options?.labels]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="hex-world" ref={containerRef}>
      {loading && <LoadingScreen stage={loading.stage} done={loading.done} total={loading.total} leaving={leaving} />}
      {hover && <HoverPlate campaign={campaign} hexId={hover.id} x={hover.x} y={hover.y} />}
    </div>
  )
}


/** What a hex is, by the cursor: the place, who holds it, the weather, and the battles fought there. */
function HoverPlate({ campaign, hexId, x, y }: { campaign: Campaign; hexId: string; x: number; y: number }) {
  const hex = campaign.hexes.find((h) => h.id === hexId)
  if (!hex) return null
  const settled = hex.settlement !== 'none' && hex.settlement !== 'barren'
  const title = legendaryOf(hex) ?? builtSiteOf(hex)?.name ?? (hex.razed ? 'Ruins' : settled ? SETTLEMENTS[hex.settlement].label : PACKS[hex.pack].label)
  const owner = hex.owner ? campaign.players.find((p) => p.id === hex.owner) : null
  const army = campaign.oblivion ? undefined : campaign.armies.find((a) => a.hexId === hex.id)
  const armyOwner = army ? campaign.players.find((p) => p.id === army.playerId) : null
  const w = weatherMap(campaign).get(hex.id)
  const battles = campaign.log.filter((e) => e.hexId === hex.id && e.battle?.winnerId)
  const scenario = siteOf(campaign, hex.id)
  return (
    <div className="hover-plate" style={{ left: x + 16, top: y + 14 }}>
      <b>{title}</b>
      {scenario && (
        <span>
          Oblivion: {scenario.name} ({scenario.page})
        </span>
      )}
      <span>{owner ? `Held by ${owner.name}` : 'Unclaimed'}</span>
      {armyOwner && <span>{armyOwner.name}'s army is here</span>}
      {w && w.kind !== 'clear' && <span>{WEATHER_NAMES[w.kind]}</span>}
      {battles.map((e) => (
        <i key={e.id}>
          {e.battle!.name}
          {e.date ? `, ${e.date.split(' · ').slice(1).join(' ')}` : ''}: {campaign.players.find((p) => p.id === e.battle!.winnerId)?.name} held the field
        </i>
      ))}
    </div>
  )
}

