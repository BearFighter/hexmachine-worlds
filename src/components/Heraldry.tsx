import { useEffect, useMemo, useState } from 'react'
import { asset } from '../campaign/assets'
import { contrastColor, DEFAULT_ICONS } from '../campaign/data'
import type { Heraldry } from '../campaign/types'

/** A game-icons.net icon (CC BY 3.0) in any colour: the SVG is used as a CSS mask. */
export function GameIcon({ icon, color, size = 24 }: { icon: string; color: string; size?: number }) {
  const url = `url("${asset(`game-icons/${icon}.svg`)}")`
  return (
    <span
      className="game-icon"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        WebkitMaskImage: url,
        maskImage: url,
      }}
    />
  )
}

/** A heater shield in the realm's colours with a brass rim: how a realm is shown everywhere on the table. */
export function Shield({ heraldry, size = 30 }: { heraldry: Heraldry; size?: number }) {
  const h = size * 1.2
  return (
    <span className="shield" style={{ width: size, height: h }}>
      <svg viewBox="0 0 34 40" width={size} height={h} aria-hidden="true">
        <path d="M2 2 H32 V20 C32 30 24 36 17 39 C10 36 2 30 2 20 Z" fill={heraldry.primary} stroke="url(#gBrass)" strokeWidth="2.4" />
        <path d="M4 4 H30 V12 C20 9 12 9 4 12 Z" fill="#fff" opacity=".16" />
      </svg>
      <span className="shield-charge" style={{ top: size * 0.2 }}>
        <GameIcon icon={heraldry.icon} color={heraldry.secondary} size={size * 0.6} />
      </span>
    </span>
  )
}

/** The player's flag: field in the primary colour, icon in the secondary. */
export function Banner({ heraldry, size = 28 }: { heraldry: Heraldry; size?: number }) {
  return (
    <span className="banner" style={{ width: size, height: size * 1.2, background: heraldry.primary }}>
      <GameIcon icon={heraldry.icon} color={heraldry.secondary} size={size * 0.78} />
    </span>
  )
}

let indexPromise: Promise<string[]> | null = null
function iconIndex(): Promise<string[]> {
  indexPromise ??= fetch(asset('game-icons/index.json')).then((r) => r.json() as Promise<string[]>)
  return indexPromise
}

const iconName = (id: string) => id.split('/')[1].replace(/-/g, ' ')
const iconAuthor = (id: string) => id.split('/')[0].replace(/-/g, ' ')

interface EditorProps {
  title: string
  heraldry: Heraldry
  onSave: (h: Heraldry) => void
  onClose: () => void
}

/** Pick a primary colour, a secondary colour and an icon from game-icons.net. */
export function HeraldryEditor({ title, heraldry, onSave, onClose }: EditorProps) {
  const [draft, setDraft] = useState<Heraldry>(heraldry)
  const [query, setQuery] = useState('')
  const [all, setAll] = useState<string[]>([])
  useEffect(() => {
    void iconIndex().then(setAll)
  }, [])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return [...DEFAULT_ICONS, ...all.filter((i) => !DEFAULT_ICONS.includes(i))].slice(0, 180)
    const words = q.split(/\s+/)
    return all.filter((id) => words.every((w) => id.includes(w))).slice(0, 180)
  }, [all, query])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal heraldry-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="battle-inner">
          <div className="battle-eyebrow">Heraldry</div>
          <h2 className="heraldry-title">{title}</h2>
          <div className="heraldry-top">
            <Banner heraldry={draft} size={84} />
            <div className="heraldry-fields">
              <label className="field">
                <span>Primary colour (flag and roofs)</span>
                <input
                  type="color"
                  value={draft.primary}
                  onChange={(e) => setDraft({ ...draft, primary: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Secondary colour (icon)</span>
                <input
                  type="color"
                  value={draft.secondary}
                  onChange={(e) => setDraft({ ...draft, secondary: e.target.value })}
                />
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => setDraft({ ...draft, secondary: contrastColor(draft.primary) })}
              >
                Contrast icon colour
              </button>
            </div>
          </div>
          <label className="field">
            <span>
              Icon: {iconName(draft.icon)} <em className="muted">by {iconAuthor(draft.icon)}</em>
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${all.length || ''} icons: lion, skull, hammer, tower…`}
              autoFocus
            />
          </label>
          <div className="icon-grid">
            {shown.map((id) => (
              <button
                type="button"
                key={id}
                title={`${iconName(id)} (by ${iconAuthor(id)})`}
                className={`icon-cell${id === draft.icon ? ' is-picked' : ''}`}
                onClick={() => setDraft({ ...draft, icon: id })}
              >
                <GameIcon icon={id} color="var(--ink)" size={34} />
              </button>
            ))}
            {!shown.length && <p className="muted">No icon matches “{query}”.</p>}
          </div>
          <p className="muted heraldry-credit">
            Icons from <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a> by
            their authors, CC BY 3.0.
          </p>
          <div className="heraldry-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onSave(draft)}>
              Use this heraldry
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
