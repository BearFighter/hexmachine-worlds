import { useEffect, useMemo, useState } from 'react'
import type { Campaign, LogEntry } from '../campaign/types'
import { WEATHER_NAMES } from '../campaign/data'
import { calendarOf, weatherMap } from '../campaign/weather'
import { toWorld } from '../world/hexgrid'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  /** The stories that came over the wire as the month turned, oldest first. */
  entries: LogEntry[]
  onShow: (hexId: string) => void
  onDone: () => void
  /** War Room display: the cards turn by themselves. */
  auto?: boolean
}

const COMPASS = ['the east', 'the north-east', 'the north', 'the north-west', 'the west', 'the south-west', 'the south', 'the south-east']

/** One line on the month's weather, read from the same weather the map shows (north is up the table). */
function weatherLine(c: Campaign): string {
  const sky = weatherMap(c)
  const mid = c.hexes.reduce((a, h) => ({ x: a.x + toWorld(h).x / c.hexes.length, z: a.z + toWorld(h).z / c.hexes.length }), { x: 0, z: 0 })
  const span = Math.max(1, ...c.hexes.map((h) => Math.hypot(toWorld(h).x - mid.x, toWorld(h).z - mid.z)))
  for (const kind of ['blizzard', 'storm', 'snow', 'rain'] as const) {
    const under = c.hexes.filter((h) => sky.get(h.id)?.kind === kind)
    if (under.length < 3) continue
    const at = under.reduce((a, h) => ({ x: a.x + toWorld(h).x / under.length, z: a.z + toWorld(h).z / under.length }), { x: 0, z: 0 })
    const dx = at.x - mid.x
    const dz = at.z - mid.z
    const where = Math.hypot(dx, dz) < span * 0.2 ? 'the heart of the map' : COMPASS[((Math.round(Math.atan2(-dz, dx) / (Math.PI / 4)) % 8) + 8) % 8]
    const name = kind === 'storm' ? 'Thunderstorms' : kind === 'blizzard' ? 'Blizzards' : WEATHER_NAMES[kind]
    return `${name} over ${where}.`
  }
  return 'Clear skies over the realms.'
}

/**
 * The round dispatch (CRITIQUE 4.3): as a month turns, the season's card, then each event one at a time
 * while the map goes to where it happened. Pressing anywhere turns the card.
 */
export default function Dispatch({ campaign, entries, onShow, onDone, auto }: Props) {
  const [at, setAt] = useState(0)
  const weather = useMemo(() => weatherLine(campaign), [campaign])
  const entry = entries[at]
  const last = at >= entries.length - 1
  useEffect(() => {
    if (entry?.hexId) onShow(entry.hexId)
  }, [entry]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = () => (last ? onDone() : setAt(at + 1))
  useEffect(() => {
    if (!auto) return
    const t = window.setTimeout(next, 7000)
    return () => window.clearTimeout(t)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  if (!entry?.story) return null
  const realm = entry.players?.length ? campaign.players.find((p) => p.id === entry.players![0]) : null
  const season = !entry.hexId && !realm
  return (
    <div className="rim-sheet dispatch-layer" onClick={next}>
      <div className={`dispatch paper${season ? ' season' : ''}`} key={entry.id} role="dialog" aria-label="Dispatch">
        <div className="orders-stamp">{entry.date ?? calendarOf(campaign).label}</div>
        <h2>
          {realm && <Shield heraldry={realm.heraldry} size={season ? 34 : 26} />} {entry.story.headline}
        </h2>
        <p>{entry.story.story}</p>
        {season && at === 0 && <p className="dispatch-weather">{weather}</p>}
        <p className="fx">{entry.story.effect}</p>
        {entry.story.source && <p className="fx src">{entry.story.source}</p>}
        <div className="dispatch-foot">
          <span>
            {at + 1} of {entries.length}
          </span>
          <button type="button" className="btn btn-fire">
            {last ? 'To the table' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}

