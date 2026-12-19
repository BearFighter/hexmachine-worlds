import { useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { LOSS_PENALTY, MIN_POINTS, WIN_BONUS } from '../campaign/engine'
import type { Campaign } from '../campaign/types'
import { battlefieldText, encounterForPoints, WEATHER_BATTLE_EFFECTS, WEATHER_NAMES, WEATHER_ROLLS } from '../campaign/data'
import { placeName } from '../campaign/gazette'
import { calendarOf } from '../campaign/weather'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
  /** The weather dice rolled so far, one per battle round (a table aid; decides nothing). */
  rolls: number[]
  onRoll: () => void
  /** Put the sheet away so the map shows while the battle is played. */
  onMinimise: () => void
  /** A picture of the contested hex, when the map can give one. */
  picture?: string | null
  /** Put away: the sheet stays mounted so what was typed on it is kept. */
  hidden?: boolean
}

/** Battle orders: one sheet with everything the two players need at the table, then the result. */
export default function BattleOrders({ campaign, dispatch, rolls, onRoll, onMinimise, picture, hidden }: Props) {
  const pb = campaign.pendingBattle
  const [name, setName] = useState(pb?.name ?? '')
  const [attackerCaster, setAttackerCaster] = useState('')
  const [defenderCaster, setDefenderCaster] = useState('')
  const [notes, setNotes] = useState('')
  if (!pb) return null
  const attacker = campaign.players.find((p) => p.id === pb.attackerId)!
  const defender = campaign.players.find((p) => p.id === pb.defenderId)!
  const attackerArmy = campaign.armies.find((a) => a.playerId === pb.attackerId)!
  const defenderArmy = campaign.armies.find((a) => a.playerId === pb.defenderId)!
  const hex = campaign.hexes.find((h) => h.id === pb.hexId)!
  const level = encounterForPoints(Math.min(attackerArmy.points, defenderArmy.points))
  const weather = pb.weather ?? { kind: 'clear' as const, intensity: 0 }
  const table = WEATHER_ROLLS[weather.kind]
  const last = rolls[rolls.length - 1]
  const resolve = (winner: 'attacker' | 'defender') =>
    dispatch({ type: 'RESOLVE_BATTLE', winner, record: { name, attackerCaster, defenderCaster, notes } })

  return (
    <div className="sheet-backdrop" hidden={hidden}>
      <div className="orders paper" role="dialog" aria-label="Battle orders">
        <button type="button" className="paper-close" onClick={onMinimise} title="Put the orders away and show the map">
          To the table ▾
        </button>
        <div className="orders-stamp">Battle Orders · {calendarOf(campaign).label}</div>
        <input className="orders-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name of the battle" />
        <div className="orders-where">at {placeName(campaign, hex, defender.id)}</div>
        {picture && <img className="orders-picture" src={picture} alt="" />}

        <div className="orders-sides">
          <div className="orders-side">
            <Shield heraldry={attacker.heraldry} size={44} />
            <div>
              <strong>{attacker.name}</strong> <em>attacks</em>
              <span>
                {attacker.faction} · {attackerArmy.points} points
              </span>
            </div>
          </div>
          <div className="orders-vs">⚔</div>
          <div className="orders-side right">
            <div>
              <strong>{defender.name}</strong> <em>defends</em>
              <span>
                {defender.faction} · {defenderArmy.points} points
              </span>
            </div>
            <Shield heraldry={defender.heraldry} size={44} />
          </div>
        </div>

        <dl className="orders-facts">
          <dt>Encounter</dt>
          <dd>
            <b>
              {level.name} · {level.points} points
            </b>{' '}
            {level.note} Both players build to this level: up to 4 points under, never over.
            {level.points === 100 &&
              ' At 100 points you may agree to play Total War instead: each player adds 1–3 free huge-based Cohort models and battle engines.'}
          </dd>
          <dt>Field</dt>
          <dd>{battlefieldText(hex, pb.scenario)}</dd>
          <dt>Weather</dt>
          <dd>
            <b>
              {WEATHER_NAMES[weather.kind]}
              {weather.kind !== 'clear' && weather.intensity > 0.5 ? ', heavy' : ''}
            </b>{' '}
            {table ? (
              <>
                Each round, in the Maintenance Phase, resolve triggers step: roll a D6.
                <table className="orders-rolls">
                  <tbody>
                    {table.map((row) => (
                      <tr key={row.on[0]} className={last !== undefined && row.on.includes(last) ? 'hit' : ''}>
                        <th>{row.on.length > 1 ? `${row.on[0]}–${row.on[row.on.length - 1]}` : row.on[0]}</th>
                        <td>{row.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="orders-dice">
                  <button type="button" className="stamp-btn" onClick={onRoll}>
                    Roll for round {rolls.length + 1}
                  </button>
                  {rolls.map((r, i) => (
                    <span key={i} className={`die${i === rolls.length - 1 ? ' last' : ''}`} title={`Round ${i + 1}`}>
                      {r}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              WEATHER_BATTLE_EFFECTS[weather.kind]?.replace(/^[A-Za-z]+: /, '').replace(/^./, (ch) => ch.toUpperCase())
            )}
          </dd>
        </dl>

        <div className="orders-record">
          <label>
            <span>{attacker.name} was led by</span>
            <input value={attackerCaster} onChange={(e) => setAttackerCaster(e.target.value)} placeholder="warcaster or warlock" />
          </label>
          <label>
            <span>{defender.name} was led by</span>
            <input value={defenderCaster} onChange={(e) => setDefenderCaster(e.target.value)} placeholder="warcaster or warlock" />
          </label>
          <label className="wide">
            <span>A line for the gazette</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="what will be remembered of this battle" />
          </label>
        </div>

        <div className="orders-result">
          <button type="button" className="btn btn-fire" onClick={() => resolve('attacker')}>
            {attacker.name} carried the field
          </button>
          <button type="button" className="btn btn-fire" onClick={() => resolve('defender')}>
            {defender.name} held the field
          </button>
        </div>
        <p className="orders-small">
          The victor holds the hex and gains {WIN_BONUS} army points. The loser falls back and loses {LOSS_PENALTY}, never
          below {MIN_POINTS}.
        </p>
      </div>
    </div>
  )
}
