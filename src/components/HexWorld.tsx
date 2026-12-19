import { useEffect, useRef, useState } from 'react'
import type { Campaign } from '../campaign/types'
import { WorldRenderer } from '../world/renderer'
import type { WorldOptions } from '../world/renderer'

interface Props {
  campaign: Campaign
  selectedHexId: string | null
  reachable: ReadonlySet<string>
  highlight?: ReadonlySet<string>
  onSelectHex: (id: string) => void
  /** Double-click or double-tap on a hex: select and act in one gesture. */
  onActivateHex?: (id: string) => void
  options?: WorldOptions
  onWorld?: (world: WorldRenderer | null) => void
}

const EMPTY: ReadonlySet<string> = new Set()

export default function HexWorld({ campaign, selectedHexId, reachable, highlight = EMPTY, onSelectHex, onActivateHex, options, onWorld }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const worldRef = useRef<WorldRenderer | null>(null)
  const selectRef = useRef(onSelectHex)
  selectRef.current = onSelectHex
  const activateRef = useRef(onActivateHex)
  activateRef.current = onActivateHex
  const worldCb = useRef(onWorld)
  worldCb.current = onWorld
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const container = containerRef.current!
    const world = new WorldRenderer(container)
    worldRef.current = world
    worldCb.current?.(world)
    world.onReady = () => setLoading(false)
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
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    return () => {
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
      {loading && <div className="hex-world-loading">Laying the tiles…</div>}
    </div>
  )
}

