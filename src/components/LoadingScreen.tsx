import type { LoadStage } from '../world/renderer'
import './LoadingScreen.css'

/**
 * The wait while a world is made (Damon, 2026-12-20: "a proper loading screen while the game is loading
 * its map generation so it can start and cleanly do the tile drop animation"). It stands over everything
 * from "Begin the war" until the tiles, the shore and the light are ready, then fades, and the tiles fall.
 * Its rings turn by CSS transform alone, so they keep turning while the page is busy drawing the map.
 */
const STAGES: { id: LoadStage; label: string }[] = [
  { id: 'map', label: 'Surveying the land' },
  { id: 'tiles', label: 'Fetching the tiles' },
  { id: 'shore', label: 'Charting the shore' },
  { id: 'light', label: 'Kindling the working' },
]

export default function LoadingScreen({ stage, done = 0, total = 0, leaving = false }: { stage: LoadStage; done?: number; total?: number; leaving?: boolean }) {
  const at = STAGES.findIndex((s) => s.id === stage)
  const part = total > 0 ? Math.min(1, done / total) : 0
  const progress = leaving ? 1 : (at + part) / STAGES.length
  // the arc of light round the working fills as the world comes
  const R = 118
  const C = 2 * Math.PI * R
  return (
    <div className={`loading-screen${leaving ? ' leaving' : ''}`} role="status" aria-live="polite">
      <div className="ls-working" aria-hidden="true">
        <svg viewBox="-150 -150 300 300">
          <g className="ls-turn ls-turn-a">
            <circle r="140" className="ls-ticks" />
            <circle r="132" className="ls-line" />
          </g>
          <g className="ls-turn ls-turn-b">
            <circle r="104" className="ls-script" />
            {Array.from({ length: 8 }, (_, i) => (
              <line key={i} x1="0" y1="-96" x2="0" y2="-112" className="ls-spoke" transform={`rotate(${i * 45})`} />
            ))}
          </g>
          <circle r={R} className="ls-track" />
          <circle r={R} className="ls-fill" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90)" />
        </svg>
      </div>
      <h1 className="ls-title">The world is being conjured</h1>
      <ol className="ls-stages">
        {STAGES.map((s, i) => (
          <li key={s.id} className={leaving || i < at ? 'done' : i === at ? 'now' : ''}>
            {s.label}
            {i === at && !leaving && total > 1 && (
              <span className="ls-count">
                {' '}
                {done} of {total}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
