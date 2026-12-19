import { useMemo, useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { MAX_POINTS, REINFORCE_COST, REINFORCE_STEP, revenue } from '../campaign/engine'
import type { Campaign, Hex, LogEntry, Player } from '../campaign/types'
import { calendarOf, weatherMap } from '../campaign/weather'
import { battlefieldText, encounterForPoints, PACKS, SETTLEMENTS, WEATHER_NAMES } from '../campaign/data'
import { hexDistance } from '../campaign/map'
import { hasSeenHelp, markHelpSeen } from '../campaign/storage'
import { TILES } from '../world/catalog'
import HexWorld from './HexWorld'
import BattleDialog from './BattleDialog'
import HowToPlay from './HowToPlay'
import { Banner, HeraldryEditor } from './Heraldry'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
}

export default function CampaignScreen({ campaign, dispatch }: Props) {
  const [selectedHexId, setSelectedHexId] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(() => !hasSeenHelp())
  const [editing, setEditing] = useState<Player | null>(null)
  const calendar = calendarOf(campaign)
  const activePlayer = campaign.players[campaign.activePlayerIndex]
  const choosingCapitals = campaign.phase === 'capitals'
  const activeArmy = campaign.armies.find((a) => a.playerId === activePlayer.id)
  const armyHex = activeArmy ? campaign.hexes.find((h) => h.id === activeArmy.hexId) : undefined
  const canMove = !!activeArmy && !activeArmy.movedThisTurn && !campaign.pendingBattle && !campaign.winter

  const reachable = useMemo(() => {
    const set = new Set<string>()
    if (canMove && armyHex) {
      for (const hex of campaign.hexes) if (hexDistance(armyHex, hex) === 1) set.add(hex.id)
    }
    return set
  }, [campaign, canMove, armyHex])
  const capitalSites = useMemo(
    () => new Set(campaign.hexes.filter((h) => h.capitalSite).map((h) => h.id)),
    [campaign],
  )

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

  const activeColor = activePlayer.heraldry.primary
  const phase = choosingCapitals ? 'capital' : campaign.pendingBattle ? 'battle' : !activeArmy?.movedThisTurn ? 'march' : 'end'
  const hint = campaign.winter
    ? 'Winter: no campaign turns. Work through the winter at the table, then open the spring.'
    : phase === 'capital'
      ? `${activePlayer.name}: choose a gold-ringed capital tile for your realm, then press Found Capital.`
      : phase === 'march'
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
            {calendar.label} · Round {Math.min(campaign.round, campaign.rounds)} of {campaign.rounds}
          </span>
          {campaign.winter ? (
            <span className="turn-badge">◆ Winter: no campaign turns</span>
          ) : (
            <span className="turn-badge" style={{ color: activeColor }}>
              ◆ {activePlayer.name}'s turn
            </span>
          )}
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => setShowHelp(true)}>
            How to Play
          </button>
          <button
            className="btn btn-primary"
            disabled={!!campaign.pendingBattle || choosingCapitals || !!campaign.winter}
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
          <HexWorld
            campaign={campaign}
            selectedHexId={selectedHexId}
            reachable={reachable}
            highlight={choosingCapitals ? capitalSites : undefined}
            onSelectHex={setSelectedHexId}
          />
          <MapLegend campaign={campaign} />
        </div>

        <aside className="sidebar">
          <PlayerCard
            campaign={campaign}
            player={activePlayer}
            index={campaign.activePlayerIndex}
            isActive
            dispatch={dispatch}
          />
          {campaign.winter && <WinterPanel campaign={campaign} dispatch={dispatch} />}
          <RealmsTable campaign={campaign} onEdit={setEditing} />
          {selectedHex && (
            <HexInfo
              campaign={campaign}
              hex={selectedHex}
              canMarch={canMarch}
              onMarch={() => dispatch({ type: 'MOVE', hexId: selectedHex.id })}
              canFound={choosingCapitals && selectedHex.capitalSite}
              onFound={() => {
                dispatch({ type: 'CHOOSE_CAPITAL', hexId: selectedHex.id })
                setSelectedHexId(null)
              }}
            />
          )}
          <LogPanel log={campaign.log} />
        </aside>
      </main>

      {campaign.pendingBattle && <BattleDialog campaign={campaign} dispatch={dispatch} />}
      {showHelp && <HowToPlay onClose={closeHelp} />}
      {editing && (
        <HeraldryEditor
          title={editing.name}
          heraldry={editing.heraldry}
          onClose={() => setEditing(null)}
          onSave={(h) => {
            dispatch({ type: 'SET_HERALDRY', playerId: editing.id, heraldry: h })
            setEditing(null)
          }}
        />
      )}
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
      {Object.entries(SETTLEMENTS)
        .filter(([k]) => k !== 'none' && k !== 'barren')
        .map(([k, t]) => (
          <span key={k} className="legend-item">
            {t.label} <em>{t.revenue} cr</em>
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
  const army = campaign.armies.find((a) => a.playerId === player.id) ?? {
    playerId: player.id,
    hexId: '',
    points: 30,
    movedThisTurn: false,
  }
  const hexes = campaign.hexes.filter((h) => h.owner === player.id).length
  const level = encounterForPoints(army.points)
  const income = revenue(campaign, player)
  const canReinforce =
    isActive &&
    !campaign.pendingBattle &&
    !campaign.winter &&
    player.warChest >= REINFORCE_COST &&
    army.points + REINFORCE_STEP <= MAX_POINTS
  const color = player.heraldry.primary
  void index

  return (
    <section className="panel player-card" style={{ borderLeftColor: color }}>
      <div className="player-head">
        <span className="player-name-line">
          <Banner heraldry={player.heraldry} size={20} />
          <strong>{player.name}</strong>
        </span>
        {isActive && !campaign.winter && (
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
          Revenue <strong>{income}</strong>
        </span>
        <span>
          Battles won <strong>{player.battlesWon}</strong>
        </span>
      </div>
      {isActive && campaign.phase === 'play' && (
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

/** Every player at a glance, in turn order; the active player is marked. */
function RealmsTable({ campaign, onEdit }: { campaign: Campaign; onEdit: (p: Player) => void }) {
  return (
    <section className="panel realms">
      <h2 className="panel-title">Realms</h2>
      <table className="realms-table">
        <thead>
          <tr>
            <th />
            <th>Player</th>
            <th title="Hexes held">Hexes</th>
            <th title="Revenue in crowns">Rev</th>
            <th title="Army points">Army</th>
          </tr>
        </thead>
        <tbody>
          {campaign.players.map((p, i) => {
            const army = campaign.armies.find((a) => a.playerId === p.id)
            return (
              <tr key={p.id} className={i === campaign.activePlayerIndex ? 'is-active' : undefined}>
                <td>
                  <button
                    type="button"
                    className="realms-banner"
                    title={`${p.name}: colours and icon`}
                    onClick={() => onEdit(p)}
                  >
                    <Banner heraldry={p.heraldry} size={18} />
                  </button>
                </td>
                <td>
                  <div className="realms-name">{p.name}</div>
                  <div className="realms-faction">{p.faction}</div>
                </td>
                <td>{campaign.hexes.filter((h) => h.owner === p.id).length}</td>
                <td>{revenue(campaign, p)}</td>
                <td>{army ? army.points : '–'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

interface HexInfoProps {
  campaign: Campaign
  hex: Hex
  canMarch: boolean
  onMarch: () => void
  canFound: boolean
  onFound: () => void
}

function HexInfo({ campaign, hex, canMarch, onMarch, canFound, onFound }: HexInfoProps) {
  const pack = PACKS[hex.pack]
  const settlement = SETTLEMENTS[hex.settlement]
  const owner = hex.owner ? campaign.players.find((p) => p.id === hex.owner) : null
  const army = campaign.armies.find((a) => a.hexId === hex.id)
  const armyOwner = army ? campaign.players.find((p) => p.id === army.playerId) : null
  const tile = TILES[hex.showTile]

  return (
    <section className="panel hex-info">
      <h2 className="panel-title">
        {hex.settlement !== 'none' && hex.settlement !== 'barren' ? settlement.label : pack.label}
      </h2>
      <div className="hex-row">
        <span>Tile type</span>
        <span>{pack.label}</span>
      </div>
      <div className="hex-row">
        <span>Settlement</span>
        <span>
          {settlement.label}
          {settlement.revenue ? ` · ${settlement.revenue} crowns` : ''}
        </span>
      </div>
      <div className="hex-row">
        <span>Controlled by</span>
        <span>{owner ? owner.name : hex.settlement === 'city' ? 'Independent' : 'Unclaimed'}</span>
      </div>
      {hex.capitalSite && (
        <div className="hex-row">
          <span>Capital tile</span>
          <span>Unclaimed</span>
        </div>
      )}
      <div className="hex-row">
        <span>Weather</span>
        <span>
          {(() => {
            const w = weatherMap(campaign).get(hex.id)
            return w && w.kind !== 'clear' ? `${WEATHER_NAMES[w.kind]}${w.intensity > 0.5 ? ', heavy' : ''}` : 'Clear'
          })()}
        </span>
      </div>
      {army && armyOwner && (
        <div className="hex-row">
          <span>Army</span>
          <span>
            {armyOwner.name} · {army.points} pts
          </span>
        </div>
      )}
      <div className="hex-row hex-tile-code">
        <span>Hexton tile</span>
        <span>{tile ? `${tile.name}` : hex.showTile}</span>
      </div>
      <p className="hex-brief">{pack.description} {battlefieldText(hex)}</p>
      {canFound && (
        <button className="btn btn-primary" onClick={onFound}>
          Found Capital Here
        </button>
      )}
      {canMarch && (
        <button className="btn btn-primary" onClick={onMarch}>
          March Here
        </button>
      )}
    </section>
  )
}

/** Mighty Empires p35 winter phases, as printed. */
const WINTER_PHASES = [
  'Autumn Equinox', 'Winter Quarters', 'Events', 'Revenue', 'Diplomacy', 'Recruitment',
  'Recovery', 'Construction', 'Baggage', 'Deployment', 'Espionage', 'Spring Equinox',
]

/** p35: after the sixth month play ceases for the Winter. */
function WinterPanel({ campaign, dispatch }: { campaign: Campaign; dispatch: Dispatch<Action> }) {
  const autumn = campaign.winter === 'autumn'
  return (
    <section className="panel winter-panel">
      <h2 className="panel-title">{autumn ? 'Autumn Equinox' : 'Winter'}</h2>
      <p>
        The campaign season is over (Mighty Empires p16). Winter lasts six months and has twelve phases
        (p35). The app gathers revenue (p42) on entering the winter and lets every realm reinforce; work
        through the other phases at the table if you are using them.
      </p>
      <ol className="winter-phases">
        {WINTER_PHASES.map((name, i) => (
          <li key={name} className={(autumn ? i === 0 : i > 0 && i < 11) ? 'is-current' : undefined}>
            {name}
          </li>
        ))}
      </ol>
      {!autumn && (
        <div className="winter-recruit">
          <h3>Recruitment</h3>
          {campaign.players.map((p) => {
            const army = campaign.armies.find((a) => a.playerId === p.id)
            const can = !!army && p.warChest >= REINFORCE_COST && army.points + REINFORCE_STEP <= MAX_POINTS
            return (
              <div className="winter-recruit-row" key={p.id}>
                <Banner heraldry={p.heraldry} size={16} />
                <span>
                  {p.name}: {army?.points ?? 0} pts, {p.warChest} WC
                </span>
                <button
                  className="btn btn-ghost btn-small"
                  disabled={!can}
                  onClick={() => dispatch({ type: 'REINFORCE', playerId: p.id })}
                >
                  +{REINFORCE_STEP} pts ({REINFORCE_COST} WC)
                </button>
              </div>
            )
          })}
        </div>
      )}
      <button className="btn btn-primary" onClick={() => dispatch({ type: 'ADVANCE_WINTER' })}>
        {autumn ? 'Into the winter (revenue is gathered)' : 'Spring Equinox: begin the next campaign season'}
      </button>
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
