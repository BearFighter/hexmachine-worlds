import { useState } from 'react'
import { FACTIONS } from '../campaign/data'
import type { SetupConfig } from '../campaign/types'

interface Props {
  onStart: (config: SetupConfig) => void
}

const ROUND_OPTIONS = [
  { value: 6, label: 'Short · 6 rounds' },
  { value: 10, label: 'Standard · 10 rounds' },
  { value: 14, label: 'Long · 14 rounds' },
]

export default function SetupScreen({ onStart }: Props) {
  const [p1Name, setP1Name] = useState('')
  const [p1Faction, setP1Faction] = useState<string>('Protectorate of Menoth')
  const [p2Name, setP2Name] = useState('')
  const [p2Faction, setP2Faction] = useState<string>('Retribution of Scyrah')
  const [rounds, setRounds] = useState(10)
  const [seed, setSeed] = useState('')
  const [unusedCapitals, setUnusedCapitals] = useState<'unexplored' | 'independent'>('unexplored')

  function start() {
    const parsedSeed = seed.trim() ? Number(seed) : undefined
    onStart({
      player1Name: p1Name || 'Player 1',
      player1Faction: p1Faction,
      player2Name: p2Name || 'Player 2',
      player2Faction: p2Faction,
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
            A MK4 hex campaign across the Iron Kingdoms. Two armies march over a randomized map;
            every hex is a battlefield. Hold ground, grow your army, and decide who rules Immoren.
          </p>
          <div className="ornament">◆ ◆ ◆</div>
        </header>

        <div className="setup-grid">
          <section className="panel player-setup">
            <h2 className="panel-title">Player 1</h2>
            <label className="field">
              <span>Name</span>
              <input
                value={p1Name}
                onChange={(e) => setP1Name(e.target.value)}
                placeholder="Player 1"
              />
            </label>
            <label className="field">
              <span>Faction</span>
              <select value={p1Faction} onChange={(e) => setP1Faction(e.target.value)}>
                {FACTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="panel player-setup">
            <h2 className="panel-title">Player 2</h2>
            <label className="field">
              <span>Name</span>
              <input
                value={p2Name}
                onChange={(e) => setP2Name(e.target.value)}
                placeholder="Player 2"
              />
            </label>
            <label className="field">
              <span>Faction</span>
              <select value={p2Faction} onChange={(e) => setP2Faction(e.target.value)}>
                {FACTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          </section>
        </div>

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
