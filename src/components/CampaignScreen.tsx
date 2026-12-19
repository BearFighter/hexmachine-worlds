import { useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { MAX_POINTS, REINFORCE_COST, REINFORCE_STEP } from '../campaign/engine'
import type { Campaign, Hex, LogEntry, Player } from '../campaign/types'
import { encounterForPoints, PLAYER_COLORS, TERRAIN } from '../campaign/data'
import { hexDistance } from '../campaign/map'
import { hasSeenHelp, markHelpSeen } from '../campaign/storage'
import HexMap, { TerrainGlyph } from './HexMap'
import HexWorld from './HexWorld'
import BattleDialog from './BattleDialog'
import HowToPlay from './HowToPlay'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
}

export default function CampaignScreen({ campaign, dispatch }: Props) {
  const [selectedHexId, setSelectedHexId] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(() => !hasSeenHelp())
  const [webglAvailable] = useState(() => {
    try {
      const canvas = document.createElement('canvas')
      return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
    } catch {
      return false
    }
  })
  const activePlayer = campaign.players[campaign.activePlayerIndex]
  const activeArmy = campaign.armies.find((a) => a.playerId === activePlayer.id)!
  const armyHex = campaign.hexes.find((h) => h.id === activeArmy.hexId)!
  const canMove = !activeArmy.movedThisTurn && !campaign.pendingBattle

  const reachable = new Set<string>()
  if (canMove) {
    for (const hex of campaign.hexes) {
      if (hexDistance(armyHex, hex) === 1) reachable.add(hex.id)
    }
  }

  const selectedHex = selectedHexId
    ? (campaign.hexes.find((h) => h.id === selectedHexId) ?? null)
    : null
  const canMarch = selectedHex !== null && reachable.has(selectedHex.id)

  function endTurn() {
    setSelectedHexId(null)
    dispatch({ type: 'END_TURN' })
  }

  function newCampaign() {
    if (window.confirm('Start a new campaign? The current campaign will be lost.')) {
      dispatch({ type: 'RESET' })
    }
  }

  function closeHelp() {
    setShowHelp(false)
    markHelpSeen()
  }

  const activeColor = PLAYER_COLORS[campaign.activePlayerIndex % PLAYER_COLORS.length]
  const phase = campaign.pendingBattle ? 'battle' : !activeArmy.movedThisTurn ? 'march' : 'end'
  const hint =
    phase === 'march'
      ? 'Select an adjacent hex on the map, then press March Here.'
      : phase === 'battle'
        ? 'Fight the battle with MK4 rules, then record the winner below.'
        : 'Reinforce with War Chest if you can, then End Turn.'

  return (
    <div className="campaign-screen">
      <header className="campaign-header">
        <div className="campaign-title">
          <span className="eyebrow">Warmachine MK4 · Hex Campaign</span>
          <h1>HexMachine: Worlds</h1>
        </div>
        <div className="turn-info">
          <span className="round-line">
            Round {campaign.round} of {campaign.rounds}
          </span>
          <span className="turn-badge" style={{ color: activeColor }}>
            ◆ {activePlayer.name}'s turn
          </span>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => setShowHelp(true)}>
            How to Play
          </button>
          <button
            className="btn btn-primary"
            disabled={!!campaign.pendingBattle}
            onClick={endTurn}
          >
            End Turn
          </button>
          <button className="btn btn-ghost" onClick={newCampaign}>
            New Campaign
          </button>
        </div>
      </header>

      <div className="turn-guide">
        <span className={`guide-step${phase === 'march' ? ' current' : ''}`}>1 · March</span>
        <span className="guide-sep">→</span>
        <span className={`guide-step${phase === 'battle' ? ' current' : ''}`}>2 · Battle</span>
        <span className="guide-sep">→</span>
        <span className={`guide-step${phase === 'end' ? ' current' : ''}`}>
          3 · Reinforce &amp; End Turn
        </span>
        <span className="guide-hint">{hint}</span>
      </div>

      <main className="campaign-main">
        <div className="map-wrap panel">
          {webglAvailable ? (
            <HexWorld
              campaign={campaign}
              selectedHexId={selectedHexId}
              reachable={reachable}
              onSelectHex={setSelectedHexId}
            />
          ) : (
            <HexMap
              campaign={campaign}
              selectedHexId={selectedHexId}
              reachable={reachable}
              onSelectHex={setSelectedHexId}
            />
          )}
          <MapLegend campaign={campaign} />
        </div>

        <aside className="sidebar">
          {campaign.players.map((player, i) => (
            <PlayerCard
              key={player.id}
              campaign={campaign}
              player={player}
              index={i}
              isActive={i === campaign.activePlayerIndex}
              dispatch={dispatch}
            />
          ))}
          {selectedHex && (
            <HexInfo
              campaign={campaign}
              hex={selectedHex}
              canMarch={canMarch}
              onMarch={() => dispatch({ type: 'MOVE', hexId: selectedHex.id })}
            />
          )}
          <LogPanel log={campaign.log} />
        </aside>
      </main>

      {campaign.pendingBattle && <BattleDialog campaign={campaign} dispatch={dispatch} />}
      {showHelp && <HowToPlay onClose={closeHelp} />}
    </div>
  )
}

function CompassRose() {
  return (
    <svg className="compass" width={30} height={30} viewBox="-15 -15 30 30" aria-hidden="true">
      <circle r="13" fill="none" stroke="currentColor" strokeWidth="0.7" opacity="0.55" />
      <path d="M0 -14 L2.6 -2.6 L0 0 L-2.6 -2.6 Z" fill="currentColor" />
      <path d="M0 14 L2.6 2.6 L0 0 L-2.6 2.6 Z" fill="none" stroke="currentColor" strokeWidth="0.7" />
      <path d="M-14 0 L-2.6 2.6 L0 0 L-2.6 -2.6 Z" fill="none" stroke="currentColor" strokeWidth="0.7" />
      <path d="M14 0 L2.6 2.6 L0 0 L2.6 -2.6 Z" fill="none" stroke="currentColor" strokeWidth="0.7" />
    </svg>
  )
}

function MapLegend({ campaign }: { campaign: Campaign }) {
  return (
    <div className="map-legend">
      {campaign.players.map((p, i) => (
        <span key={p.id} className="legend-item">
          <span
            className="legend-swatch"
            style={{ background: PLAYER_COLORS[i % PLAYER_COLORS.length] }}
          />
          {p.name}
        </span>
      ))}
      {Object.values(TERRAIN).map((t) => (
        <span key={t.type} className="legend-item">
          <TerrainGlyph type={t.type} size={15} /> {t.label} <em>{t.income} WC</em>
        </span>
      ))}
      <span className="legend-item">
        <span className="legend-diamond" /> Capital
      </span>
      <span className="legend-compass">
        <CompassRose />
      </span>
    </div>
  )
}

interface PlayerCardProps {
  campaign: Campaign
  player: Player
  index: number
  isActive: boolean
  dispatch: Dispatch<Action>
}

function PlayerCard({ campaign, player, index, isActive, dispatch }: PlayerCardProps) {
  const army = campaign.armies.find((a) => a.playerId === player.id)!
  const hexes = campaign.hexes.filter((h) => h.owner === player.id).length
  const level = encounterForPoints(army.points)
  const canReinforce =
    isActive &&
    !campaign.pendingBattle &&
    player.warChest >= REINFORCE_COST &&
    army.points + REINFORCE_STEP <= MAX_POINTS
  const color = PLAYER_COLORS[index % PLAYER_COLORS.length]

  return (
    <section className="panel player-card" style={{ borderLeftColor: color }}>
      <div className="player-head">
        <strong>{player.name}</strong>
        {isActive && (
          <span className="turn-pill" style={{ color }}>
            ◆ turn
          </span>
        )}
      </div>
      <div className="player-faction">{player.faction}</div>
      <div className="player-stats">
        <span>
          Army <strong>{army.points} pts</strong>
        </span>
        <span>
          War Chest <strong>{player.warChest}</strong>
        </span>
        <span>
          Level{' '}
          <strong>
            {level.name} ({level.points})
          </strong>
        </span>
        <span>
          Hexes <strong>{hexes}</strong>
        </span>
        <span>
          Battles won <strong>{player.battlesWon}</strong>
        </span>
      </div>
      {isActive && (
        <button
          className="btn btn-ghost"
          disabled={!canReinforce}
          onClick={() => dispatch({ type: 'REINFORCE', playerId: player.id })}
        >
          Reinforce +{REINFORCE_STEP} pts ({REINFORCE_COST} WC)
        </button>
      )}
    </section>
  )
}

interface HexInfoProps {
  campaign: Campaign
  hex: Hex
  canMarch: boolean
  onMarch: () => void
}

function HexInfo({ campaign, hex, canMarch, onMarch }: HexInfoProps) {
  const terrain = TERRAIN[hex.terrain]
  const owner = hex.owner ? campaign.players.find((p) => p.id === hex.owner) : null
  const army = campaign.armies.find((a) => a.hexId === hex.id)
  const armyOwner = army ? campaign.players.find((p) => p.id === army.playerId) : null
  const capitalOwner = campaign.players.find((p) => p.capitalHexId === hex.id)

  return (
    <section className="panel hex-info">
      <h2 className="panel-title">
        <TerrainGlyph type={hex.terrain} size={14} /> {terrain.label}
      </h2>
      <div className="hex-row">
        <span>Income</span>
        <span>+{terrain.income} WC</span>
      </div>
      <div className="hex-row">
        <span>Controlled by</span>
        <span>{owner ? owner.name : 'Unclaimed'}</span>
      </div>
      {capitalOwner && (
        <div className="hex-row">
          <span>Capital</span>
          <span>{capitalOwner.name}</span>
        </div>
      )}
      {army && armyOwner && (
        <div className="hex-row">
          <span>Army</span>
          <span>
            {armyOwner.name} · {army.points} pts
          </span>
        </div>
      )}
      <p className="hex-brief">{terrain.battlefield}</p>
      {canMarch && (
        <button className="btn btn-primary" onClick={onMarch}>
          March Here
        </button>
      )}
    </section>
  )
}

function LogPanel({ log }: { log: LogEntry[] }) {
  return (
    <section className="panel log-panel">
      <h2 className="panel-title">Campaign Chronicle</h2>
      <ol className="log-list">
        {log.map((e) => (
          <li key={e.id} className={`log-entry log-${e.kind}`}>
            <span className="log-tag">R{e.round}</span>
            {e.text}
          </li>
        ))}
      </ol>
    </section>
  )
}
