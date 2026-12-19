import { useState } from 'react'
import { defaultHeraldry, FACTIONS } from '../campaign/data'
import { setsForPlayers } from '../campaign/map'
import type { Heraldry, SetupConfig } from '../campaign/types'
import { Banner, HeraldryEditor } from './Heraldry'

interface Props {
  onStart: (config: SetupConfig) => void
}

const ROUND_OPTIONS = [
  { value: 6, label: 'Short · 6 rounds' },
  { value: 10, label: 'Standard · 10 rounds' },
  { value: 14, label: 'Long · 14 rounds' },
]

const MIN_PLAYERS = 2
const MAX_PLAYERS = 20

interface PlayerRow {
  name: string
  faction: string
  heraldry: Heraldry
}

const defaultRow = (i: number): PlayerRow => ({ name: '', faction: FACTIONS[i % FACTIONS.length], heraldry: defaultHeraldry(i) })

export default function SetupScreen({ onStart }: Props) {
  const [players, setPlayers] = useState<PlayerRow[]>(() => [defaultRow(0), defaultRow(1)])
  const [rounds, setRounds] = useState(10)
  const [seed, setSeed] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [unusedCapitals, setUnusedCapitals] = useState<'unexplored' | 'independent'>('unexplored')

  function setCount(n: number) {
    setPlayers((rows) => Array.from({ length: n }, (_, i) => rows[i] ?? defaultRow(i)))
  }
  function setRow(i: number, patch: Partial<PlayerRow>) {
    setPlayers((rows) => rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  }

  function start() {
    const parsedSeed = seed.trim() ? Number(seed) : undefined
    onStart({
      players: players.map((p, i) => ({ name: p.name || `Player ${i + 1}`, faction: p.faction, heraldry: p.heraldry })),
      rounds,
      unusedCapitals,
      seed: parsedSeed !== undefined && Number.isFinite(parsedSeed) ? parsedSeed : undefined,
    })
  }

  return (
    <div className="setup-screen">
      <div className="setup-card">
        <header className="setup-header">
          <img className="setup-logo" src="/art/warmachine-logo.png" alt="Warmachine" />
          <h1>Immoren Campaign</h1>
          <p className="setup-subtitle">
            A Warmachine MK4 campaign for 2 to 20 players. Every campaign lays a new Mighty Empires
            map from Hexton Hills tiles; the battles are fought on the tabletop.
          </p>
          <div className="ornament">◆ ◆ ◆</div>
        </header>

        <section className="panel setup-players">
          <div className="setup-players-head">
            <h2 className="panel-title">Players</h2>
            <label className="field field-inline">
              <span>Number of players</span>
              <select value={players.length} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="setup-player-list">
            {players.map((p, i) => (
              <div className="setup-player-row" key={i}>
                <button
                  type="button"
                  className="setup-player-banner"
                  title="Colours and icon"
                  aria-label={`Player ${i + 1} colours and icon`}
                  onClick={() => setEditing(i)}
                >
                  <Banner heraldry={p.heraldry} size={26} />
                </button>
                <input
                  aria-label={`Player ${i + 1} name`}
                  value={p.name}
                  onChange={(e) => setRow(i, { name: e.target.value })}
                  placeholder={`Player ${i + 1}`}
                />
                <select
                  aria-label={`Player ${i + 1} faction`}
                  value={p.faction}
                  onChange={(e) => setRow(i, { faction: e.target.value })}
                >
                  {FACTIONS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <p className="muted setup-sets">
            Map: {setsForPlayers(players.length)} Mighty Empires set{setsForPlayers(players.length) > 1 ? 's' : ''} (one
            per two or three players, p13), {6 * setsForPlayers(players.length)} capital tiles.
          </p>
        </section>

        <section className="panel setup-options">
          <h2 className="panel-title">Campaign</h2>
          <label className="field">
            <span>Length</span>
            <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
              {ROUND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Map seed (optional)</span>
            <input
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="Random"
              inputMode="numeric"
            />
          </label>
          <label className="field">
            <span>Unused capital tiles</span>
            <select
              value={unusedCapitals}
              onChange={(e) => setUnusedCapitals(e.target.value as 'unexplored' | 'independent')}
            >
              <option value="unexplored">Left unexplored</option>
              <option value="independent">Independent cities</option>
            </select>
          </label>
        </section>

        {editing !== null && (
          <HeraldryEditor
            title={players[editing].name || `Player ${editing + 1}`}
            heraldry={players[editing].heraldry}
            onClose={() => setEditing(null)}
            onSave={(h) => {
              setRow(editing, { heraldry: h })
              setEditing(null)
            }}
          />
        )}

        <button className="btn btn-primary btn-start" onClick={start}>
          Begin the Campaign
        </button>

        <footer className="setup-footer muted">
          Armies start at 30 points (Recon) and can grow to 100 (Grand Melee). Battles are played
          with the MK4 rules on the battlefield the hex provides.
        </footer>
      </div>
    </div>
  )
}
