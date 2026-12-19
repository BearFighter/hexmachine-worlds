import type { Campaign } from '../campaign/types'
import { AGENDAS, objectiveOf } from '../campaign/oblivion'
import { Shield } from './Heraldry'

interface Props {
  campaign: Campaign
  /** Fly the map to a scenario's tile. */
  onShow: (hexId: string) => void
}

/**
 * An Oblivion campaign's place on its scenario tree, along the top of the table: the tier, and for each
 * player their Agenda and the scenario they have to play next (Oblivion p88). Pressing one shows its tile.
 */
export default function OblivionBar({ campaign, onShow }: Props) {
  const o = campaign.oblivion
  if (!o) return null
  return (
    <div className="tree-bar" aria-label="Oblivion scenario tree">
      <span className="tree-tier plate brassm engrave">
        Tier {o.tier}
        <small>of 5</small>
      </span>
      {campaign.players.map((p) => {
        const mine = o.players[p.id]
        const next = objectiveOf(campaign, p.id)
        const draws = mine.omenDraws ? ` Omen draws earned: ${mine.omenDraws}.` : ''
        return (
          <button
            type="button"
            key={p.id}
            className={`tree-chip ${mine.agenda}${next ? '' : ' done'}`}
            disabled={!next}
            title={
              next
                ? `${p.name}, ${AGENDAS[mine.agenda].label}: ${next.scenario.name} (Oblivion ${next.scenario.page}), ${next.scenario.points} points.${next.hexId ? ' Press to see its tile.' : ' Fought on whatever tile is claimed and contested.'}${draws}`
                : `${p.name}, ${AGENDAS[mine.agenda].label}: this tier's scenario is played.${draws}`
            }
            onClick={() => next?.hexId && onShow(next.hexId)}
          >
            <Shield heraldry={p.heraldry} size={24} />
            <span className="tree-who">
              <b>{p.name}</b>
              <i>{AGENDAS[mine.agenda].label}</i>
            </span>
            <span className="tree-next">
              {next ? (
                <>
                  <b>{next.scenario.name}</b>
                  <i>
                    {next.scenario.points} points · {next.scenario.page}
                  </i>
                </>
              ) : (
                <>
                  <b>Played</b>
                  <i>waiting on the tier</i>
                </>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
