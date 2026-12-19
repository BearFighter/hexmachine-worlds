import type { Dispatch } from 'react'
import type { Action } from '../campaign/engine'
import type { Campaign } from '../campaign/types'
import { battlefieldText, encounterForPoints, PLAYER_COLORS } from '../campaign/data'
import { hexLabel } from '../campaign/engine'

interface Props {
  campaign: Campaign
  dispatch: Dispatch<Action>
}

export default function BattleDialog({ campaign, dispatch }: Props) {
  const pb = campaign.pendingBattle
  if (!pb) return null
  const attacker = campaign.players.find((p) => p.id === pb.attackerId)!
  const defender = campaign.players.find((p) => p.id === pb.defenderId)!
  const attackerIndex = campaign.players.findIndex((p) => p.id === pb.attackerId)
  const defenderIndex = campaign.players.findIndex((p) => p.id === pb.defenderId)
  const attackerArmy = campaign.armies.find((a) => a.playerId === pb.attackerId)!
  const defenderArmy = campaign.armies.find((a) => a.playerId === pb.defenderId)!
  const hex = campaign.hexes.find((h) => h.id === pb.hexId)!
  const level = encounterForPoints(Math.min(attackerArmy.points, defenderArmy.points))
  const attackerColor = PLAYER_COLORS[attackerIndex % PLAYER_COLORS.length]
  const defenderColor = PLAYER_COLORS[defenderIndex % PLAYER_COLORS.length]

  return (
    <div className="modal-backdrop">
      <div className="modal battle-dialog">
        <div className="battle-art">
          <img src="/art/trollkin-cannon.png" alt="" />
        </div>
        <div className="battle-inner">
          <div className="battle-eyebrow">Warmachine MK4 · Battle</div>
          <h2 className="battle-title battle-title-cap">The {hexLabel(hex)}</h2>

          <div className="battle-sides">
            <div className="battle-side" style={{ borderTopColor: attackerColor }}>
              <span className="side-role">Attacker</span>
              <strong>{attacker.name}</strong>
              <span className="side-faction">{attacker.faction}</span>
              <span className="side-points">
                {attackerArmy.points} pts · {encounterForPoints(attackerArmy.points).name}
              </span>
            </div>
            <div className="battle-vs">⚔</div>
            <div className="battle-side" style={{ borderTopColor: defenderColor }}>
              <span className="side-role">Defender</span>
              <strong>{defender.name}</strong>
              <span className="side-faction">{defender.faction}</span>
              <span className="side-points">
                {defenderArmy.points} pts · {encounterForPoints(defenderArmy.points).name}
              </span>
            </div>
          </div>

          <section className="battle-section">
            <h3>Encounter Level</h3>
            <p className="encounter-name">
              {level.name} · {level.points} pts
            </p>
            {level.note && <p>{level.note}</p>}
            <p>Both players build armies at this encounter level (up to 4 points under, never over).</p>
            {level.points === 100 && (
              <p>
                At 100 points you may agree to play Total War instead: each player adds 1–3 free
                huge-based Cohort models and battle engines.
              </p>
            )}
          </section>

          <section className="battle-section">
            <h3>Battlefield</h3>
            <p className="battlefield-text">{battlefieldText(hex)}</p>
          </section>

          <section className="battle-section">
            <h3>Resolution</h3>
            <p>
              Fight the battle with the MK4 rules, then record the winner. The winner keeps the hex
              and gains 5 army points; the loser retreats and loses 10 points (floor 30).
            </p>
          </section>

          <div className="winner-buttons">
            <button
              className="btn btn-battle"
              style={{ borderColor: attackerColor, color: attackerColor }}
              onClick={() => dispatch({ type: 'RESOLVE_BATTLE', winner: 'attacker' })}
            >
              ◆ {attacker.name} Won
            </button>
            <button
              className="btn btn-battle"
              style={{ borderColor: defenderColor, color: defenderColor }}
              onClick={() => dispatch({ type: 'RESOLVE_BATTLE', winner: 'defender' })}
            >
              ◆ {defender.name} Won
            </button>
          </div>

          <div className="battle-footer">◆ ◆ ◆</div>
        </div>
      </div>
    </div>
  )
}
