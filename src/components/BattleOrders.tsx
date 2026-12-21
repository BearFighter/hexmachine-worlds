import { useState } from 'react'
import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import { dwScale, fleetPlace, LOSS_PENALTY, MIN_POINTS, WIN_BONUS } from '../campaign/engine'
import { fleeHex, fleetValue, LOSS_DW, LOSS_WM, START_DW, WIN_DW, WIN_WM } from '../campaign/fleets'
import type { Campaign } from '../campaign/types'
import { AGENDAS, SCENARIO } from '../campaign/oblivion'
import { battlefieldText, encounterForPoints, WEATHER_BATTLE_EFFECTS, WEATHER_NAMES, WEATHER_ROLLS } from '../campaign/data'
import { placeName } from '../campaign/gazette'
import { calendarOf } from '../campaign/weather'
import { Shield } from './Heraldry'
import { mayFieldColossals } from '../campaign/sites'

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
  // Fleets and Foundries F9: the loser withdrew everything off the table; the weaker side lasted three rounds
  const [withdrew, setWithdrew] = useState(false)
  const [mercy, setMercy] = useState(false)
  if (!pb) return null
  const attacker = campaign.players.find((p) => p.id === pb.attackerId)!
  const defender = campaign.players.find((p) => p.id === pb.defenderId)!
  // a Fleets and Foundries battle names its two fleets, and may be fought at sea (F7)
  const fleets = campaign.economy === 'fleets'
  const attackerArmy = (fleets ? campaign.armies.find((a) => a.id === pb.attackerArmyId) : undefined) ?? campaign.armies.find((a) => a.playerId === pb.attackerId)!
  const defenderArmy = (fleets ? campaign.armies.find((a) => a.id === pb.defenderArmyId) : undefined) ?? campaign.armies.find((a) => a.playerId === pb.defenderId)!
  const hex = campaign.hexes.find((h) => h.id === pb.hexId)
  const naval = pb.stage === 'naval' || pb.stage === 'sea'
  const pts = (a: typeof attackerArmy) => (naval ? (a.dw ?? 0) : a.points)
  const level = naval
    ? { name: `Dystopian Wars · ${dwScale(Math.min(pts(attackerArmy), pts(defenderArmy)))}`, points: Math.min(pts(attackerArmy), pts(defenderArmy)), note: 'A battlefleet under 1250 points plays Small, on 36"x48".' }
    : encounterForPoints(Math.min(attackerArmy.points, defenderArmy.points))
  const underdog = pb.underdog
  const weakName = underdog ? campaign.players.find((p) => p.id === underdog.playerId)!.name : ''
  const strongName = underdog ? campaign.players.find((p) => p.id !== underdog.playerId && (p.id === pb.attackerId || p.id === pb.defenderId))!.name : ''
  // an Oblivion campaign: this battle is one of the tree's scenarios
  const o = campaign.oblivion
  const tree = pb.mission ? SCENARIO[pb.mission.scenario] : null
  const nameOf = (id?: string) => campaign.players.find((p) => p.id === id)?.name ?? ''
  const sideText = (id: string, points: number, faction: string) =>
    tree && o
      ? `${faction} · ${AGENDAS[o.players[id].agenda].label}`
      : fleets
        ? `${faction} · ${campaign.players.find((p) => p.id === id)?.navy ?? 'no navy chosen'} · ${points} points`
        : `${faction} · ${points} points`
  const journeys =
    tree?.tier === 5 && o
      ? campaign.players.filter((p) => o.players[p.id].journey?.won).map((p) => `${p.name}: ${SCENARIO[o.players[p.id].journey!.scenario].name}`)
      : []
  const weather = pb.weather ?? { kind: 'clear' as const, intensity: 0 }
  const table = WEATHER_ROLLS[weather.kind]
  const last = rolls[rolls.length - 1]
  const resolve = (winner: 'attacker' | 'defender') =>
    dispatch({ type: 'RESOLVE_BATTLE', winner, record: { name, attackerCaster, defenderCaster, notes }, withdrew: fleets && withdrew, mercy: fleets && mercy })
  const canFlee = fleets && pb.stage !== 'naval' && !!fleeHex(campaign, defenderArmy)

  return (
    <div className="rim-sheet" hidden={hidden}>
      <div className="orders paper" role="dialog" aria-label="Battle orders">
        <button type="button" className="paper-close" onClick={onMinimise} title="Put the orders away and show the map">
          To the table ▾
        </button>
        <div className="orders-stamp">Battle Orders · {calendarOf(campaign).label}</div>
        <input className="orders-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name of the battle" />
        <div className="orders-where">{hex && !naval ? `at ${placeName(campaign, hex, defender.id)}` : hex ? `in the waters off ${placeName(campaign, hex, defender.id)}` : `in ${fleetPlace(campaign, pb.hexId, defender.id)}`}</div>
        {picture && <img className="orders-picture" src={picture} alt="" />}

        <div className="orders-sides">
          <div className="orders-side">
            <Shield heraldry={attacker.heraldry} size={44} />
            <div>
              <strong>{attacker.name}</strong> <em>attacks</em>
              <span>{sideText(attacker.id, pts(attackerArmy), attacker.faction)}</span>
            </div>
          </div>
          <div className="orders-vs">⚔</div>
          <div className="orders-side right">
            <div>
              <strong>{defender.name}</strong> <em>defends</em>
              <span>{sideText(defender.id, pts(defenderArmy), defender.faction)}</span>
            </div>
            <Shield heraldry={defender.heraldry} size={44} />
          </div>
        </div>

        {underdog?.choosing && (
          <div className="orders-choice">
            <p>
              <b>{weakName}'s fleet is much the weaker</b> (value {fleetValue(defenderArmy)} against {fleetValue(attackerArmy)}: the
              stronger is half as much again or more). {weakName} chooses before the battle (Fleets and Foundries F9).
            </p>
            <div className="orders-result">
              <button type="button" className="btn btn-fire" onClick={() => dispatch({ type: 'UNDERDOG', choice: 'stand' })}>
                Stand: {strongName} fields at most {Math.floor(pts(defenderArmy) * 1.5)} points
              </button>
              {pb.stage === 'naval' ? (
                <button type="button" className="btn" onClick={() => dispatch({ type: 'UNDERDOG', choice: 'slip' })}>
                  Try to slip away: a D6 each, the higher decides
                </button>
              ) : (
                <button type="button" className="btn" disabled={!canFlee} title={canFlee ? '' : 'No free tile of your own beside this one'} onClick={() => dispatch({ type: 'UNDERDOG', choice: 'flee' })}>
                  Flee: fall back, −{LOSS_WM / 2} points, give up the tile
                </button>
              )}
            </div>
          </div>
        )}
        {!underdog?.choosing && (<>
        <dl className="orders-facts">
          {tree ? (
            <>
              <dt>Scenario</dt>
              <dd>
                <b>
                  {tree.name} · Oblivion {tree.page}
                </b>{' '}
                {tree.tier === 1 ? 'Tier 1, the prologue.' : tree.tier === 5 ? 'Tier 5, the finale.' : `${AGENDAS[tree.agenda!].label} tier ${tree.tier}.`} Setup,
                special rules and victory conditions are on that page.
              </dd>
              <dt>Armies</dt>
              <dd>
                <b>{tree.tier === 5 ? '100 points an Agenda' : `${tree.points} points each`}</b> {tree.army}
              </dd>
              <dt>Roles</dt>
              <dd>
                {pb.mission?.protagonistId ? (
                  <>
                    <b>{nameOf(pb.mission.protagonistId)}</b> is the Protagonist and <b>{nameOf(pb.mission.antagonistId)}</b> the
                    Antagonist. Antagonist Bonus [{tree.bonus}]: {tree.bonus === 1 ? 'one Omen draw' : `${tree.bonus} Omen draws`} if
                    the Antagonist wins (p90).
                  </>
                ) : tree.tier === 5 ? (
                  <>
                    Every player fights, Guardians against Corruptors; the Agenda that wins it wins the campaign (p89).{' '}
                    {journeys.length > 0 ? (
                      <>
                        The Journey (p110), for winning their last scenario as Protagonist: <b>{journeys.join('; ')}</b>.
                      </>
                    ) : (
                      'No player won their last scenario as Protagonist, so nobody has a Journey benefit (p110).'
                    )}
                  </>
                ) : (
                  'Tier 1 has no Protagonist or Antagonist, and no Antagonist Bonus (p88).'
                )}
              </dd>
              <dt>Terrain</dt>
              <dd>
                Creeping Madness (p93), in every scenario of the campaign: a model that begins its activation within a dense fog
                terrain feature must use its Normal Movement to run.
              </dd>
            </>
          ) : (
            <>
              <dt>{naval ? 'Engagement' : 'Encounter'}</dt>
              <dd>
                <b>
                  {level.name} · {level.points} points
                </b>{' '}
                {pb.stage === 'sea' && 'The fight for the water comes first; if the attacker wins it, the landing is fought next. '}
                {pb.stage === 'shore' && 'The water is won: this is the landing. '}
                {underdog?.cap ? (
                  <>
                    <b>{strongName}</b> fields at most <b>{underdog.cap}</b> points from the roster (F9). If {weakName} survives to the end of round three and loses, {weakName} loses nothing (Mercy Rule).{' '}
                  </>
                ) : null}
                {level.note} {naval ? 'The battlefleets fight from their rosters.' : 'Both players build to this level: up to 4 points under, never over.'}
                {campaign.hexes.some((h) => h.site === 'colossusFoundry') && level.points > 50 && (() => {
                  // island chains (campaign/sites.ts): colossals and gargantuans only for a realm holding a foundry
                  const may = [attacker, defender].filter((p) => mayFieldColossals(campaign, p.id)).map((p) => p.name)
                  return may.length
                    ? ` Colossals and gargantuans: only ${may.join(' and ')}, who hold${may.length === 1 ? 's' : ''} a Colossus Foundry.`
                    : ' Colossals and gargantuans: neither side holds a Colossus Foundry, so neither may field them.'
                })()}
                {!naval && level.points === 100 &&
                  ' At 100 points you may agree to play Total War instead: each player adds 1–3 free huge-based Cohort models and battle engines.'}
              </dd>
              <dt>Field</dt>
              <dd>
                {!hex || naval
                  ? pb.scenario ?? 'Open sea.'
                  : o
                    ? `A meeting on the march, not a scenario of the tree. ${battlefieldText(hex, undefined, true)}`
                    : battlefieldText(hex, pb.scenario)}
              </dd>
            </>
          )}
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

        {fleets && (
          <div className="orders-record">
            <label className="wide check">
              <input type="checkbox" checked={withdrew} onChange={(e) => setWithdrew(e.target.checked)} />
              <span>The loser withdrew everything off the table (F9: half the loss)</span>
            </label>
            {underdog && (
              <label className="wide check">
                <input type="checkbox" checked={mercy} onChange={(e) => setMercy(e.target.checked)} />
                <span>{weakName} lasted to the end of round three (Mercy Rule: {weakName} loses nothing if beaten)</span>
              </label>
            )}
          </div>
        )}
        <div className="orders-result">
          <button type="button" className="btn btn-fire" onClick={() => resolve('attacker')}>
            {tree?.tier === 5 && o ? `The ${AGENDAS[o.players[attacker.id].agenda].plural} won` : `${attacker.name} carried the field`}
          </button>
          <button type="button" className="btn btn-fire" onClick={() => resolve('defender')}>
            {tree?.tier === 5 && o ? `The ${AGENDAS[o.players[defender.id].agenda].plural} won` : `${defender.name} held the field`}
          </button>
        </div>
        {tree && (
          <p className="orders-small">
            {pb.mission?.protagonistId
              ? `The result sets ${nameOf(pb.mission.protagonistId)}'s scenario in the next tier (p88).`
              : tree.tier === 5
                ? 'This battle ends the campaign.'
                : 'The three prologue scenarios are played in order against the same opponent (p88).'}
          </p>
        )}
        {fleets ? (
          <p className="orders-small">
            {naval
              ? `The victor's battlefleet gains ${WIN_DW} points; the loser's loses ${LOSS_DW}, never below ${START_DW}.`
              : `The victor's battlegroup gains ${WIN_WM} points; the loser's loses ${LOSS_WM}, never below ${MIN_POINTS}.`}{' '}
            Both sides gain 2 gc, win or lose (F8).
          </p>
        ) : (
          <p className="orders-small">
            The victor holds the hex and gains {WIN_BONUS} army points. The loser falls back and loses {LOSS_PENALTY}, never
            below {MIN_POINTS}.
          </p>
        )}
        </>)}
      </div>
    </div>
  )
}
